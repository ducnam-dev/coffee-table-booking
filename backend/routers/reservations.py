import time
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, Depends, Header
from schemas import Reservation, ReservationCreate, StatusUpdateRequest
from database import db
from middleware import get_current_user, require_role

router = APIRouter(prefix="/api/reservations", tags=["reservations"])

@router.get("", response_model=List[Reservation])
def get_all_reservations(
    user_id: Optional[int] = Query(None),
    authorization: Optional[str] = Header(None)
):
    reservations = db.data.get("reservations", [])
    if authorization:
        try:
            current_user = get_current_user(authorization)
            if current_user.get("role") == "ROLE_MANAGER":
                if user_id:
                    return [r for r in reservations if r.get("userId") == user_id]
                return reservations
            # If customer, return their reservations
            c_uid = current_user.get("id")
            user_res = [r for r in reservations if r.get("userId") == c_uid]
            return user_res
        except Exception:
            pass
    if user_id:
        return [r for r in reservations if r.get("userId") == user_id]
    return reservations

@router.get("/user/{user_id}", response_model=List[Reservation])
def get_reservations_by_user(user_id: int, authorization: Optional[str] = Header(None)):
    reservations = db.data.get("reservations", [])
    if authorization:
        try:
            current_user = get_current_user(authorization)
            if current_user.get("role") != "ROLE_MANAGER" and current_user.get("id") != user_id:
                raise HTTPException(status_code=403, detail="Bạn chỉ có thể xem đơn đặt bàn của mình")
        except HTTPException:
            raise
        except Exception:
            pass
    return [r for r in reservations if r.get("userId") == user_id]

@router.post("", response_model=Reservation)
def create_reservation(
    res_data: ReservationCreate,
    authorization: Optional[str] = Header(None)
):
    reservations = db.data.get("reservations", [])
    tables = db.data.get("tables", [])

    resolved_user_id = res_data.userId
    if not resolved_user_id and authorization:
        try:
            current_user = get_current_user(authorization)
            resolved_user_id = current_user.get("id")
        except Exception:
            pass

    new_id = int(time.time() * 1000)
    customer_phone = res_data.phone or res_data.customerPhone or ""
    customer_email = res_data.email or res_data.customerEmail or ""
    guest_count = res_data.guestCount or res_data.guestNumber or 2
    note = res_data.specialRequests or res_data.note or ""
    table_id = res_data.tableId or (res_data.coffeeTable.get("id") if res_data.coffeeTable else None)

    # Find selected table (keep table AVAILABLE while PENDING until Manager approves)
    matched_table = None
    if table_id:
        for t in tables:
            if t["id"] == table_id:
                matched_table = t
                break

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
        "userId": resolved_user_id or 2,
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
        "orderItems": res_data.orderItems or [],
        "totalAmount": res_data.totalAmount or 0,
        "depositAmount": res_data.depositAmount or 50000,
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

    reservations = db.data.get("reservations", [])
    tables = db.data.get("tables", [])

    for r in reservations:
        if r["id"] == res_id:
            if authorization:
                try:
                    user = get_current_user(authorization)
                    if user.get("role") not in ("ROLE_MANAGER", "ROLE_ADMIN"):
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
                except HTTPException as exc:
                    if exc.status_code == 403:
                        raise
                except Exception:
                    pass
            r["status"] = target_status

            # Reflect reservation status on corresponding table
            table_id = r.get("tableId") or (r.get("coffeeTable", {}).get("id") if isinstance(r.get("coffeeTable"), dict) else None)
            if not table_id and r.get("tableNumber"):
                raw_num = str(r.get("tableNumber")).strip().upper()
                for t in tables:
                    if str(t.get("tableNumber", "")).upper() == raw_num or str(t.get("name", "")).upper() == raw_num:
                        table_id = t["id"]
                        break
            if not table_id:
                table_id = 1
                r["tableId"] = 1
                r["tableNumber"] = r.get("tableNumber") or "B01"

            if table_id:
                for t in tables:
                    if t["id"] == table_id:
                        if target_status == "CANCELLED":
                            has_other_confirmed = any(
                                other["id"] != res_id
                                and other.get("status") == "CONFIRMED"
                                and (
                                    other.get("tableId") == table_id
                                    or (isinstance(other.get("coffeeTable"), dict) and other["coffeeTable"].get("id") == table_id)
                                )
                                for other in reservations
                            )
                            if not has_other_confirmed:
                                t["status"] = "AVAILABLE"
                        elif target_status == "CONFIRMED":
                            t["status"] = "RESERVED"
                        elif target_status == "OCCUPIED":
                            t["status"] = "OCCUPIED"
                        if isinstance(r.get("coffeeTable"), dict):
                            r["coffeeTable"] = dict(t)
                        break

            db.save()
            return r

    raise HTTPException(status_code=404, detail="Reservation not found")
