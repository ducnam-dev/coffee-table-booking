import time
from fastapi import APIRouter, HTTPException, Depends, status
from schemas import (
    LoginRequest,
    SignupRequest,
    JwtResponse,
    UserProfileResponse,
    UserProfileUpdateRequest,
)
from database import db
from middleware import create_access_token, get_current_user
from booking_rules import normalize_phone, validate_vn_phone

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _to_jwt_response(user: dict) -> JwtResponse:
    return JwtResponse(
        token=create_access_token(user["id"]),
        id=user["id"],
        email=user.get("email", ""),
        username=user["username"],
        fullName=user.get("fullName") or user["username"],
        phone=user.get("phone") or "",
        role=user.get("role", "ROLE_CUSTOMER"),
    )


@router.post("/signin", response_model=JwtResponse)
@router.post("/login", response_model=JwtResponse)
def signin(login_data: LoginRequest):
    raw_id = login_data.email or login_data.username or ""
    email_or_user = raw_id.strip().lower()

    with db.lock:
        users = db.data.get("users", [])
        matched = None
        for u in users:
            if (
                u.get("email", "").lower() == email_or_user
                or u.get("username", "").lower() == email_or_user
            ):
                matched = u
                break

    # Bắt buộc đúng tài khoản VÀ mật khẩu
    if not matched or matched.get("password") != login_data.password:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sai tài khoản hoặc mật khẩu")

    if matched.get("locked"):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Tài khoản đã bị khóa")

    return _to_jwt_response(matched)


@router.post("/signup", response_model=JwtResponse)
def signup(signup_data: SignupRequest):
    clean_phone = normalize_phone(signup_data.phone)
    if clean_phone:
        clean_phone = validate_vn_phone(clean_phone)

    with db.lock:
        users = db.data.setdefault("users", [])
        for u in users:
            if u.get("email", "").lower() == signup_data.email.strip().lower():
                raise HTTPException(status_code=400, detail="Email đã được sử dụng!")
            if u.get("username", "").lower() == signup_data.username.strip().lower():
                raise HTTPException(status_code=400, detail="Tên đăng nhập đã được sử dụng!")

        next_id = max(int(time.time() * 1000), max((int(u.get("id") or 0) for u in users), default=0) + 1)
        new_user = {
            "id": next_id,
            "username": signup_data.username.strip(),
            "email": signup_data.email.strip(),
            "password": signup_data.password,
            "fullName": (signup_data.fullName or signup_data.username).strip(),
            "phone": clean_phone,
            "role": "ROLE_CUSTOMER",
            "locked": False,
        }
        users.append(new_user)
        db.save()

    return _to_jwt_response(new_user)


@router.get("/me", response_model=UserProfileResponse)
def get_my_profile(current_user: dict = Depends(get_current_user)):
    return UserProfileResponse(
        id=current_user["id"],
        email=current_user.get("email", ""),
        username=current_user["username"],
        fullName=current_user.get("fullName") or current_user["username"],
        phone=current_user.get("phone") or "",
        role=current_user.get("role", "ROLE_CUSTOMER"),
    )


@router.put("/me", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdateRequest,
    current_user: dict = Depends(get_current_user),
):
    clean_phone = validate_vn_phone(payload.phone)
    with db.lock:
        users = db.data.get("users", [])
        target = next((u for u in users if u["id"] == current_user["id"]), None)
        if not target:
            raise HTTPException(status_code=404, detail="Tài khoản không tồn tại")
        target["phone"] = clean_phone
        if payload.fullName and payload.fullName.strip():
            target["fullName"] = payload.fullName.strip()
        db.save()
        return UserProfileResponse(
            id=target["id"],
            email=target.get("email", ""),
            username=target["username"],
            fullName=target.get("fullName") or target["username"],
            phone=target.get("phone") or "",
            role=target.get("role", "ROLE_CUSTOMER"),
        )
