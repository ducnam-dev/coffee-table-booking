import time
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, Depends, Header
from schemas import Reservation, ReservationCreate, StatusUpdateRequest
from database import db, now_iso, sort_newest_first
from middleware import get_current_user
from routers.promotions import evaluate_promotion
from booking_rules import (
    GRACE_PERIOD_MINUTES,
    VN_PHONE_REGEX,
    enrich_table,
    expire_overdue_reservations,
    extract_reservation_date,
    extract_reservation_time,
    is_table_available_for_slot,
    normalize_phone,
    sync_today_table_status,
    today_vn_ymd,
    validate_and_price_order_items,
    validate_booking_datetime,
    validate_date_param,
    validate_vn_phone,
)

router = APIRouter(prefix="/api/reservations", tags=["reservations"])


@router.get("", response_model=List[Reservation])
def get_all_reservations(
    user_id: Optional[int] = Query(None),
    date: Optional[str] = Query(None, description="Lọc theo ngày YYYY-MM-DD (UTC+7)"),
    authorization: Optional[str] = Header(None),
):
    target_date = validate_date_param(date) if date else None
    expire_overdue_reservations()
    current_user = get_current_user(authorization)
    with db.lock:
        reservations = list(db.data.get("reservations", []))

    if current_user.get("role") == "ROLE_MANAGER":
        filtered = [r for r in reservations if r.get("userId") == user_id] if user_id else reservations
    else:
        c_uid = current_user.get("id")
        filtered = [r for r in reservations if r.get("userId") == c_uid]

    if target_date:
        day_filtered = [r for r in filtered if extract_reservation_date(r) == target_date]
        day_filtered.sort(key=lambda r: (extract_reservation_time(r) or "99:99", int(r.get("id") or 0)))
        return day_filtered

    return sort_newest_first(filtered)


@router.get("/user/{user_id}", response_model=List[Reservation])
def get_reservations_by_user(user_id: int, authorization: Optional[str] = Header(None)):
    expire_overdue_reservations()
    current_user = get_current_user(authorization)
    if current_user.get("role") != "ROLE_MANAGER" and current_user.get("id") != user_id:
        raise HTTPException(status_code=403, detail="Bạn chỉ có thể xem đơn đặt bàn của mình")
    with db.lock:
        reservations = list(db.data.get("reservations", []))
    return sort_newest_first([r for r in reservations if r.get("userId") == user_id])


@router.post("", response_model=Reservation)
def create_reservation(
    res_data: ReservationCreate,
    current_user: dict = Depends(get_current_user),
):
    with db.lock:
        expire_overdue_reservations()
        reservations = db.data.setdefault("reservations", [])
        tables = db.data.get("tables", [])
        users = db.data.get("users", [])

        session_user = next((u for u in users if u["id"] == current_user["id"]), current_user)
        user_id = session_user["id"]

        # Chống bấm 2 lần / thử lại mạng tạo hai đơn trùng nhau
        idem_key = (res_data.idempotencyKey or "").strip()
        if idem_key:
            existing = next(
                (
                    r
                    for r in reservations
                    if r.get("userId") == user_id and r.get("idempotencyKey") == idem_key
                ),
                None,
            )
            if existing:
                return existing

        # Kiểm tra ngày, giờ, giờ mở cửa và số khách tại backend (UTC+7)
        res_date, res_time, slot_dt = validate_booking_datetime(
            res_data.reservationDate,
            res_data.reservationTime,
        )
        raw_guests = res_data.guestCount if res_data.guestCount is not None else res_data.guestNumber
        try:
            guest_count = int(raw_guests if raw_guests is not None else 2)
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Số lượng khách không hợp lệ.")
        if guest_count < 1 or guest_count > 30:
            raise HTTPException(status_code=400, detail="Số lượng khách phải từ 1 đến 30 người.")

        # Lấy thông tin khách từ phiên đăng nhập; chỉ cho bổ sung SĐT nếu tài khoản chưa có
        customer_name = (session_user.get("fullName") or session_user.get("username") or "Khách hàng").strip()
        customer_email = (session_user.get("email") or "").strip()
        account_phone = normalize_phone(session_user.get("phone"))
        if VN_PHONE_REGEX.match(account_phone):
            customer_phone = account_phone
        else:
            supplied_phone = res_data.phone or res_data.customerPhone or ""
            customer_phone = validate_vn_phone(supplied_phone)
            session_user["phone"] = customer_phone

        # Tìm bàn thật trong DB và kiểm tra sức chứa + trùng lịch dưới lock
        req_table_id = res_data.tableId or (res_data.coffeeTable.get("id") if isinstance(res_data.coffeeTable, dict) else None)
        matched_table = None
        if req_table_id:
            matched_table = next((t for t in tables if t["id"] == req_table_id), None)
        if not matched_table and res_data.tableNumber:
            target_num = res_data.tableNumber.strip().lower()
            matched_table = next(
                (
                    t
                    for t in tables
                    if (t.get("tableNumber") or "").strip().lower() == target_num
                    or (t.get("name") or "").strip().lower() == target_num
                ),
                None,
            )

        if not matched_table:
            raise HTTPException(status_code=404, detail="Bàn đã chọn không tồn tại trong hệ thống.")

        table_id = matched_table["id"]
        enriched = enrich_table(matched_table)
        is_free, reason = is_table_available_for_slot(matched_table, slot_dt, guest_count, reservations)
        if not is_free:
            if reason.startswith("Không đủ"):
                raise HTTPException(status_code=400, detail=reason)
            raise HTTPException(
                status_code=409,
                detail=f"{enriched.get('name') or enriched.get('tableNumber')} vừa có người đặt ({reason}). Vui lòng chọn bàn khác!",
            )

        # Kiểm tra từng món từ menu thật & tính giá + khuyến mãi hoàn toàn tại backend
        order_items, drink_total = validate_and_price_order_items(res_data.orderItems)
        promo_code = None
        discount_amount = 0
        if res_data.promoCode and res_data.promoCode.strip():
            promo = evaluate_promotion(res_data.promoCode, drink_total)
            promo_code = promo["code"]
            discount_amount = promo["discountAmount"]

        total_amount = max(0, drink_total - discount_amount)
        deposit_amount = 0

        note = (res_data.specialRequests or res_data.note or "").strip()[:300]
        new_id = max(
            int(time.time() * 1000),
            max((int(r.get("id") or 0) for r in reservations), default=0) + 1,
        )
        table_num = enriched.get("tableNumber") or f"B{table_id:02d}"
        qr_code = f"PAM-RES-{new_id % 100000:05d}"

        new_reservation = {
            "id": new_id,
            "customerName": customer_name,
            "customerPhone": customer_phone,
            "phone": customer_phone,
            "customerEmail": customer_email,
            "email": customer_email,
            "userId": user_id,
            "tableId": table_id,
            "tableNumber": table_num,
            "coffeeTable": enriched,
            "reservationDate": res_date,
            "reservationTime": res_time,
            "timeDisplay": None,
            "guestNumber": guest_count,
            "guestCount": guest_count,
            "note": note,
            "specialRequests": note,
            "status": "PENDING",
            "orderItems": order_items,
            "promoCode": promo_code,
            "discountAmount": discount_amount,
            "totalAmount": total_amount,
            "depositAmount": deposit_amount,
            "holdMinutes": GRACE_PERIOD_MINUTES,
            "idempotencyKey": idem_key or None,
            "cancelReason": None,
            "qrCode": qr_code,
            "createdAt": now_iso(),
        }
        reservations.insert(0, new_reservation)
        # Chỉ đồng bộ trạng thái bàn hôm nay; không ghi đè bàn hôm nay khi đặt cho ngày khác
        sync_today_table_status(matched_table, reservations)
        db.save()
        return new_reservation


@router.put("/{res_id}/status", response_model=Reservation)
def update_reservation_status(
    res_id: int,
    status: Optional[str] = Query(None),
    body: Optional[StatusUpdateRequest] = None,
    authorization: Optional[str] = Header(None),
):
    target_status = body.status if body and body.status else status
    if not target_status:
        raise HTTPException(status_code=400, detail="Thiếu trạng thái status")

    if target_status not in ("PENDING", "CONFIRMED", "COMPLETED", "CANCELLED", "REJECTED", "NO_SHOW"):
        raise HTTPException(status_code=400, detail="Trạng thái đơn không hợp lệ")

    user = get_current_user(authorization)

    with db.lock:
        expire_overdue_reservations()
        today_ymd = today_vn_ymd()
        reservations = db.data.get("reservations", [])
        tables = db.data.get("tables", [])

        for r in reservations:
            if r["id"] == res_id:
                if user.get("role") != "ROLE_MANAGER":
                    if target_status != "CANCELLED":
                        raise HTTPException(
                            status_code=403,
                            detail="Chỉ quản lý mới được cập nhật trạng thái này",
                        )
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

                current_status = r.get("status")
                res_date = extract_reservation_date(r)

                if res_date and res_date < today_ymd:
                    raise HTTPException(
                        status_code=400,
                        detail="Không thể thay đổi trạng thái đơn của ngày đã qua (chỉ xem lịch sử).",
                    )

                if target_status in ("COMPLETED", "OCCUPIED"):
                    target_status = "COMPLETED"
                    if not res_date or res_date != today_ymd:
                        raise HTTPException(
                            status_code=400,
                            detail="Chỉ có thể xác nhận khách đã đến cho đơn của ngày hôm nay.",
                        )
                    if current_status == "COMPLETED":
                        raise HTTPException(
                            status_code=409,
                            detail="Đơn này đã được xác nhận khách đã đến trước đó.",
                        )
                    if current_status in ("CANCELLED", "REJECTED", "NO_SHOW"):
                        raise HTTPException(
                            status_code=400,
                            detail="Đơn này đã bị hủy hoặc từ chối, không thể xác nhận khách đã đến.",
                        )
                    if current_status != "CONFIRMED":
                        raise HTTPException(
                            status_code=400,
                            detail="Chỉ có thể xác nhận khách đã đến khi đơn đã được phê duyệt.",
                        )
                else:
                    if current_status == target_status:
                        raise HTTPException(
                            status_code=409,
                            detail="Trạng thái đơn đã được cập nhật trước đó.",
                        )
                    if current_status == "COMPLETED":
                        raise HTTPException(
                            status_code=400,
                            detail="Đơn đã hoàn tất (khách đã đến), không thể chuyển sang trạng thái này.",
                        )

                r["status"] = target_status
                if target_status == "NO_SHOW":
                    r["cancelReason"] = "Khách không đến"
                r["updatedAt"] = now_iso()

                table_id = r.get("tableId") or (
                    r.get("coffeeTable", {}).get("id") if isinstance(r.get("coffeeTable"), dict) else None
                )
                matched_table = None
                if table_id:
                    matched_table = next((t for t in tables if t["id"] == table_id), None)
                if not matched_table:
                    ref_name = (
                        r.get("tableNumber")
                        or (r.get("coffeeTable", {}).get("name") if isinstance(r.get("coffeeTable"), dict) else None)
                        or ""
                    ).strip().lower()
                    if ref_name:
                        matched_table = next(
                            (
                                t
                                for t in tables
                                if (t.get("tableNumber") or "").strip().lower() == ref_name
                                or (t.get("name") or "").strip().lower() == ref_name
                                or f"b{int(t['id']):02d}" == ref_name
                            ),
                            None,
                        )
                if not matched_table and tables:
                    matched_table = next((t for t in tables if t["id"] == 1), tables[0])

                if matched_table:
                    if target_status in ("COMPLETED", "OCCUPIED"):
                        if not res_date or res_date == today_ymd:
                            matched_table["status"] = "OCCUPIED"
                    elif target_status in ("PENDING", "CONFIRMED", "CANCELLED", "REJECTED", "NO_SHOW"):
                        sync_today_table_status(matched_table, reservations)

                    if not r.get("tableId"):
                        r["tableId"] = matched_table["id"]
                    if not r.get("tableNumber"):
                        r["tableNumber"] = matched_table.get("tableNumber") or f"B{int(matched_table['id']):02d}"
                    if not isinstance(r.get("coffeeTable"), dict) or not r["coffeeTable"].get("id"):
                        r["coffeeTable"] = matched_table

                db.save()
                return r

    raise HTTPException(status_code=404, detail="Reservation not found")
