import time
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, Depends, Header
from schemas import Reservation, ReservationCreate, StatusUpdateRequest
from database import db
from middleware import get_current_user, require_role
from routers.promotions import evaluate_promotion

router = APIRouter(prefix="/api/reservations", tags=["reservations"])

@router.get("", response_model=List[Reservation])
def get_all_reservations(
    user_id: Optional[int] = Query(None),
    authorization: Optional[str] = Header(None)
):
    reservations = db.data.get("reservations", [])
    # Bắt buộc đăng nhập: không lộ thông tin khách (SĐT, email) cho người lạ
    current_user = get_current_user(authorization)
    if current_user.get("role") == "ROLE_MANAGER":
        if user_id:
            return [r for r in reservations if r.get("userId") == user_id]
        return reservations
    # Khách hàng chỉ xem được đơn của chính mình
    c_uid = current_user.get("id")
    return [r for r in reservations if r.get("userId") == c_uid]

@router.get("/user/{user_id}", response_model=List[Reservation])
def get_reservations_by_user(user_id: int, authorization: Optional[str] = Header(None)):
    reservations = db.data.get("reservations", [])
    current_user = get_current_user(authorization)
    if current_user.get("role") != "ROLE_MANAGER" and current_user.get("id") != user_id:
        raise HTTPException(status_code=403, detail="Bạn chỉ có thể xem đơn đặt bàn của mình")
    return [r for r in reservations if r.get("userId") == user_id]

@router.post("", response_model=Reservation)
def create_reservation(res_data: ReservationCreate):
    reservations = db.data.get("reservations", [])
    tables = db.data.get("tables", [])

    new_id = int(time.time() * 1000)
    customer_phone = res_data.phone or res_data.customerPhone or ""
    customer_email = res_data.email or res_data.customerEmail or ""
    guest_count = res_data.guestCount or res_data.guestNumber or 2
    note = res_data.specialRequests or res_data.note or ""
    table_id = res_data.tableId or (res_data.coffeeTable.get("id") if res_data.coffeeTable else None)

    # Update table status to RESERVED if table selected
    matched_table = None
    if table_id:
        for t in tables:
            if t["id"] == table_id:
                matched_table = t
                t["status"] = "RESERVED"
                break

    # Áp mã khuyến mãi: server tự tính lại, không tin số tiền client gửi lên
    order_items = res_data.orderItems or []
    promo_code = None
    discount_amount = 0
    total_amount = res_data.totalAmount or 0
    deposit_amount = res_data.depositAmount or 50000
    if res_data.promoCode:
        drink_total = sum(int(i.get("price", 0)) * int(i.get("quantity", 1)) for i in order_items)
        promo = evaluate_promotion(res_data.promoCode, drink_total)
        promo_code = promo["code"]
        discount_amount = promo["discountAmount"]
        total_amount = drink_total - discount_amount
        deposit_amount = 50000 + round(total_amount * 0.3)

    table_num = res_data.tableNumber or (matched_table.get("tableNumber") if matched_table else (f"B0{table_id}" if table_id else "B01"))
    today_str = time.strftime("%Y-%m-%d")
    res_date = res_data.reservationDate or today_str
    qr_code = res_data.qrCode or f"PAM-RES-{new_id % 10000:04d}"

    new_reservation = {
        "id": new_id,
        "customerName": res_data.customerName or "Khách hàng",
        "customerPhone": customer_phone,
        "phone": customer_phone,
        "customerEmail": customer_email,
        "email": customer_email,
        "userId": res_data.userId or 2,
        "tableId": table_id or 1,
        "tableNumber": table_num,
        "coffeeTable": matched_table or {"id": table_id, "name": f"Bàn {table_num}"},
        "reservationDate": res_date,
        "reservationTime": res_data.reservationTime or "09:00",
        "timeDisplay": f"{res_data.reservationTime or '09:00'} - {res_date}",
        "guestNumber": guest_count,
        "guestCount": guest_count,
        "note": note,
        "specialRequests": note,
        "status": res_data.status or "PENDING",
        "orderItems": order_items,
        "promoCode": promo_code,
        "discountAmount": discount_amount,
        "totalAmount": total_amount,
        "depositAmount": deposit_amount,
        "qrCode": qr_code,
        "createdAt": time.strftime("%Y-%m-%d %H:%M")
    }
    reservations.insert(0, new_reservation)
    db.save()
    return new_reservation

@router.put("/{res_id}/status", response_model=Reservation)
def update_reservation_status(
    res_id: int,
    status: Optional[str] = Query(None),
    body: Optional[StatusUpdateRequest] = None,
    authorization: Optional[str] = Header(None)
):
    target_status = (body.status if body and body.status else status)
    if not target_status:
        raise HTTPException(status_code=400, detail="Thiếu trạng thái status")

    if target_status not in ("PENDING", "CONFIRMED", "COMPLETED", "CANCELLED"):
        raise HTTPException(status_code=400, detail="Trạng thái đơn không hợp lệ")

    reservations = db.data.get("reservations", [])
    tables = db.data.get("tables", [])

    # Bắt buộc đăng nhập để thay đổi trạng thái đơn
    user = get_current_user(authorization)

    for r in reservations:
        if r["id"] == res_id:
            if user.get("role") != "ROLE_MANAGER":
                # Khách hàng chỉ được HỦY đơn của chính mình, không được tự duyệt
                if target_status != "CANCELLED":
                    raise HTTPException(status_code=403, detail="Chỉ quản lý mới được duyệt đơn đặt bàn")
                res_user_id = r.get("userId")
                if res_user_id is not None and res_user_id != user.get("id"):
                    user_phone = user.get("phone", "")
                    res_phone = r.get("phone") or r.get("customerPhone") or ""
                    user_email = user.get("email", "").lower()
                    res_email = (r.get("email") or r.get("customerEmail") or "").lower()
                    phone_matches = user_phone and res_phone and user_phone == res_phone
                    email_matches = user_email and res_email and user_email == res_email
                    if not (phone_matches or email_matches):
                        raise HTTPException(status_code=403, detail="Không có quyền cập nhật đơn đặt bàn này")
            r["status"] = target_status

            # Đồng bộ trạng thái bàn theo trạng thái đơn:
            #   PENDING / CONFIRMED -> RESERVED (Đã đặt)
            #   COMPLETED           -> OCCUPIED (Khách đã đến, đang dùng)
            #   CANCELLED           -> AVAILABLE (Trống)
            table_id = r.get("tableId") or (r.get("coffeeTable", {}).get("id") if isinstance(r.get("coffeeTable"), dict) else None)
            table_status_map = {
                "PENDING": "RESERVED",
                "CONFIRMED": "RESERVED",
                "COMPLETED": "OCCUPIED",
                "OCCUPIED": "OCCUPIED",
                "CANCELLED": "AVAILABLE",
            }
            if table_id and target_status in table_status_map:
                for t in tables:
                    if t["id"] == table_id:
                        t["status"] = table_status_map[target_status]
                        break

            db.save()
            return r

    raise HTTPException(status_code=404, detail="Reservation not found")
