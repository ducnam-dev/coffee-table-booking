import time
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends
from schemas import Promotion, PromotionCreate, PromotionValidateRequest, PromotionValidateResponse
from database import db, now_iso, sort_newest_first, VN_TZ
from datetime import datetime
from middleware import require_role

router = APIRouter(prefix="/api/promotions", tags=["promotions"])

@router.get("", response_model=List[Promotion])
def get_all_promotions():
    return sort_newest_first(db.data.get("promotions", []))

@router.get("/active", response_model=List[Promotion])
def get_active_promotions():
    promos = [p for p in db.data.get("promotions", []) if p.get("isActive", True)]
    return sort_newest_first(promos)

def evaluate_promotion(code: str, order_value: int) -> dict:
    """Kiểm tra mã khuyến mãi và tính số tiền được giảm. Lỗi -> HTTPException 400/404."""
    clean = (code or "").strip().upper()
    if not clean:
        raise HTTPException(status_code=400, detail="Vui lòng nhập mã khuyến mãi")

    promo = next((p for p in db.data.get("promotions", []) if p.get("code", "").upper() == clean), None)
    if not promo:
        raise HTTPException(status_code=404, detail=f"Mã {clean} không tồn tại")
    if not promo.get("isActive", True):
        raise HTTPException(status_code=400, detail=f"Mã {clean} đang tạm ngưng áp dụng")

    valid_until = promo.get("validUntil") or ""
    today_vn = datetime.now(VN_TZ).strftime("%Y-%m-%d")
    if valid_until and valid_until < today_vn:
        raise HTTPException(status_code=400, detail=f"Mã {clean} đã hết hạn ({valid_until})")

    min_order = promo.get("minOrderValue") or 0
    if order_value < min_order:
        raise HTTPException(
            status_code=400,
            detail=f"Mã {clean} chỉ áp dụng cho món đặt trước từ {min_order:,}đ (hiện tại {order_value:,}đ)".replace(",", "."),
        )

    discount = round(order_value * (promo.get("discountPercent") or 0) / 100)
    max_discount = promo.get("maxDiscount")
    if max_discount:
        discount = min(discount, max_discount)
    discount = max(0, min(discount, order_value))

    return {
        "code": promo["code"],
        "title": promo.get("title", ""),
        "discountPercent": promo.get("discountPercent") or 0,
        "maxDiscount": max_discount,
        "minOrderValue": min_order,
        "discountAmount": discount,
    }


@router.post("/validate", response_model=PromotionValidateResponse)
def validate_promotion(data: PromotionValidateRequest):
    """Khách hàng kiểm tra mã trước khi đặt bàn."""
    return evaluate_promotion(data.code, max(0, data.orderValue))


@router.post("", response_model=Promotion)
def create_promotion(data: PromotionCreate, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    promos = db.data.setdefault("promotions", [])
    code = data.code.strip().upper()
    for p in promos:
        if p.get("code", "").upper() == code:
            raise HTTPException(status_code=400, detail="Mã khuyến mãi đã tồn tại!")

    new_id = int(time.time() * 1000)
    new_promo = {
        "id": new_id,
        "code": code,
        "title": data.title,
        "description": data.description or "",
        "discountPercent": data.discountPercent,
        "maxDiscount": data.maxDiscount,
        "minOrderValue": data.minOrderValue,
        "validUntil": data.validUntil or "2026-12-31",
        "isActive": data.isActive,
        "createdAt": now_iso(),
    }
    promos.insert(0, new_promo)
    db.save()
    return new_promo

@router.put("/{promo_id}", response_model=Promotion)
def update_promotion(promo_id: int, data: PromotionCreate, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    promos = db.data.setdefault("promotions", [])
    for p in promos:
        if p["id"] == promo_id:
            p["code"] = data.code.strip().upper()
            p["title"] = data.title
            p["description"] = data.description or ""
            p["discountPercent"] = data.discountPercent
            p["maxDiscount"] = data.maxDiscount
            p["minOrderValue"] = data.minOrderValue
            p["validUntil"] = data.validUntil or p.get("validUntil", "2026-12-31")
            p["isActive"] = data.isActive
            db.save()
            return p
    raise HTTPException(status_code=404, detail="Promotion not found")

@router.put("/{promo_id}/toggle", response_model=Promotion)
def toggle_promotion(promo_id: int, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    promos = db.data.setdefault("promotions", [])
    for p in promos:
        if p["id"] == promo_id:
            p["isActive"] = not p.get("isActive", True)
            db.save()
            return p
    raise HTTPException(status_code=404, detail="Promotion not found")

@router.delete("/{promo_id}")
def delete_promotion(promo_id: int, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    promos = db.data.setdefault("promotions", [])
    initial_len = len(promos)
    db.data["promotions"] = [p for p in promos if p["id"] != promo_id]
    if len(db.data["promotions"]) < initial_len:
        db.save()
        return {"message": "Xóa khuyến mãi thành công"}
    raise HTTPException(status_code=404, detail="Promotion not found")
