import hashlib
import hmac
import os
import time
from typing import Optional
from fastapi import HTTPException, Header, Depends, status
from database import db

AUTH_SECRET = os.environ.get("PAM_AUTH_SECRET", "pam-coffee-dev-hmac-secret-2026")


def _sign_payload(user_id: int, ts: int) -> str:
    msg = f"{user_id}:{ts}".encode("utf-8")
    return hmac.new(AUTH_SECRET.encode("utf-8"), msg, hashlib.sha256).hexdigest()[:24]


def create_access_token(user_id: int) -> str:
    ts = int(time.time())
    sig = _sign_payload(user_id, ts)
    return f"jwt-token-{user_id}-{ts}-{sig}"


def get_current_user(authorization: Optional[str] = Header(None)) -> dict:
    """Xác thực token ký HMAC từ header Authorization và trả về thông tin tài khoản hiện tại."""
    if not authorization:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Vui lòng đăng nhập để thực hiện thao tác này",
        )

    parts = authorization.strip().split(" ")
    if len(parts) != 2 or parts[0] != "Bearer":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Định dạng phiên đăng nhập không hợp lệ",
        )

    token = parts[1].strip()
    token_parts = token.split("-")
    # jwt-token-{userId}-{timestamp}-{sig}
    if len(token_parts) != 5 or token_parts[0] != "jwt" or token_parts[1] != "token":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập không hợp lệ hoặc đã hết hạn. Vui lòng đăng nhập lại",
        )

    try:
        user_id = int(token_parts[2])
        ts = int(token_parts[3])
        sig = token_parts[4]
    except (ValueError, IndexError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập không hợp lệ",
        )

    expected_sig = _sign_payload(user_id, ts)
    if not hmac.compare_digest(sig, expected_sig):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Phiên đăng nhập không hợp lệ. Vui lòng đăng nhập lại",
        )

    with db.lock:
        users = db.data.get("users", [])
        for u in users:
            if u["id"] == user_id:
                if u.get("locked"):
                    raise HTTPException(
                        status_code=status.HTTP_403_FORBIDDEN,
                        detail="Tài khoản đã bị khóa",
                    )
                return u

    raise HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Tài khoản không tồn tại",
    )


def require_role(*roles: str):
    """Dependency factory: checks that the current user has one of the required roles."""
    def role_checker(current_user: dict = Depends(get_current_user)) -> dict:
        user_role = current_user.get("role", "")
        if user_role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Bạn không có quyền thực hiện thao tác này",
            )
        return current_user
    return role_checker
