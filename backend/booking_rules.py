import re
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException
from database import db, now_iso, VN_TZ

OPENING_TIME_STR = "07:00"
CLOSING_TIME_STR = "22:00"
OPENING_MINUTES = 7 * 60
CLOSING_MINUTES = 22 * 60
GRACE_PERIOD_MINUTES = 15
SLOT_CONFLICT_WINDOW_MINUTES = 120
VN_PHONE_REGEX = re.compile(r"^0(3|5|7|8|9)[0-9]{8}$")
DEFAULT_TOPPING_PRICES: Dict[str, int] = {
    "Kem muối thêm": 10000,
    "Thạch cà phê": 8000,
    "Trân châu trắng": 10000,
}

VALID_AREAS = {"INDOOR", "OUTDOOR", "BALCONY", "VIP"}
ACTIVE_HOLD_STATUSES = ("PENDING", "CONFIRMED")


def normalize_phone(raw: Optional[str]) -> str:
    return re.sub(r"[\s.-]+", "", (raw or "").strip())


def validate_vn_phone(raw: Optional[str]) -> str:
    clean = normalize_phone(raw)
    if not VN_PHONE_REGEX.match(clean):
        raise HTTPException(
            status_code=400,
            detail="Số điện thoại phải gồm 10 chữ số (bắt đầu bằng 03, 05, 07, 08 hoặc 09).",
        )
    return clean


def local_now() -> datetime:
    """Luôn trả về thời điểm hiện tại theo múi giờ Việt Nam (UTC+7)."""
    return datetime.now(VN_TZ)


def today_vn_ymd(now: Optional[datetime] = None) -> str:
    current = (now or local_now()).astimezone(VN_TZ)
    return current.strftime("%Y-%m-%d")


def validate_date_param(date_str: Optional[str]) -> str:
    clean = (date_str or "").strip()
    if not re.match(r"^\d{4}-\d{2}-\d{2}$", clean):
        raise HTTPException(
            status_code=400,
            detail="Tham số ngày không hợp lệ (cần định dạng yyyy-MM-dd).",
        )
    try:
        datetime.strptime(clean, "%Y-%m-%d")
    except ValueError:
        raise HTTPException(status_code=400, detail="Ngày không tồn tại trong lịch.")
    return clean


def parse_booking_datetime(date_str: Optional[str], time_str: Optional[str]) -> Tuple[str, str, datetime]:
    clean_date = (date_str or "").strip()
    clean_time = (time_str or "").strip()

    if not re.match(r"^\d{4}-\d{2}-\d{2}$", clean_date):
        raise HTTPException(
            status_code=400,
            detail="Ngày đặt bàn không hợp lệ (định dạng YYYY-MM-DD).",
        )

    m_time = re.match(r"^([0-1]?[0-9]|2[0-3]):([0-5][0-9])$", clean_time)
    if not m_time:
        raise HTTPException(
            status_code=400,
            detail="Giờ đặt bàn không hợp lệ (định dạng HH:MM, ví dụ 09:30).",
        )

    hh = int(m_time.group(1))
    mm = int(m_time.group(2))
    normalized_time = f"{hh:02d}:{mm:02d}"

    try:
        slot_dt = datetime.strptime(f"{clean_date} {normalized_time}", "%Y-%m-%d %H:%M").replace(tzinfo=VN_TZ)
    except ValueError:
        raise HTTPException(status_code=400, detail="Ngày hoặc giờ đặt bàn không tồn tại.")

    return clean_date, normalized_time, slot_dt


def validate_booking_datetime(
    date_str: Optional[str],
    time_str: Optional[str],
    now: Optional[datetime] = None,
) -> Tuple[str, str, datetime]:
    clean_date, normalized_time, slot_dt = parse_booking_datetime(date_str, time_str)
    current = (now or local_now()).astimezone(VN_TZ)
    current_minute = current.replace(second=0, microsecond=0)

    hh, mm = map(int, normalized_time.split(":"))
    total_mins = hh * 60 + mm
    if total_mins < OPENING_MINUTES or total_mins > CLOSING_MINUTES:
        raise HTTPException(
            status_code=400,
            detail=f"Ngoài giờ mở cửa. Quán phục vụ từ {OPENING_TIME_STR} đến {CLOSING_TIME_STR}.",
        )

    if slot_dt < current_minute:
        raise HTTPException(
            status_code=400,
            detail="Không thể đặt bàn cho thời gian đã qua. Vui lòng chọn khung giờ từ hiện tại trở đi.",
        )

    return clean_date, normalized_time, slot_dt


def extract_reservation_date(res: Dict[str, Any]) -> Optional[str]:
    """Lấy ngày đặt chuẩn YYYY-MM-DD (không gán ngày giả cho dữ liệu cũ thiếu ngày)."""
    raw_date = (res.get("reservationDate") or "").strip() if isinstance(res.get("reservationDate"), str) else ""
    if re.match(r"^\d{4}-\d{2}-\d{2}$", raw_date):
        return raw_date

    raw_time = (res.get("reservationTime") or "").strip() if isinstance(res.get("reservationTime"), str) else ""
    if "T" in raw_time:
        d_part = raw_time.split("T", 1)[0]
        if re.match(r"^\d{4}-\d{2}-\d{2}$", d_part):
            return d_part

    raw_display = (res.get("timeDisplay") or "").strip() if isinstance(res.get("timeDisplay"), str) else ""
    m = re.search(r"(\d{4}-\d{2}-\d{2})", raw_display)
    if m:
        return m.group(1)

    return None


def extract_reservation_time(res: Dict[str, Any]) -> str:
    raw_time = (res.get("reservationTime") or "").strip() if isinstance(res.get("reservationTime"), str) else ""
    if "T" in raw_time:
        raw_time = raw_time.split("T", 1)[1][:5]
    m_time = re.match(r"^([0-1]?[0-9]|2[0-3]):([0-5][0-9])", raw_time)
    if m_time:
        return f"{int(m_time.group(1)):02d}:{m_time.group(2)}"
    return ""


def parse_reservation_slot_dt(res: Dict[str, Any], tz=None) -> Optional[datetime]:
    raw_date = extract_reservation_date(res)
    raw_time = extract_reservation_time(res)
    if not raw_date or not raw_time:
        return None

    try:
        tzinfo = tz or VN_TZ
        return datetime(
            int(raw_date[0:4]),
            int(raw_date[5:7]),
            int(raw_date[8:10]),
            int(raw_time[0:2]),
            int(raw_time[3:5]),
            tzinfo=tzinfo,
        )
    except ValueError:
        return None


def enrich_table(t: Dict[str, Any]) -> Dict[str, Any]:
    enriched = dict(t)
    if not enriched.get("tableNumber"):
        m = re.search(r"(\d+)", enriched.get("name", ""))
        num = int(m.group(1)) if m else enriched.get("id", 1)
        enriched["tableNumber"] = f"B{num:02d}"
    elif re.match(r"^(?:bàn|ban)\s*0*(\d+)$", enriched["tableNumber"], re.IGNORECASE):
        num = int(re.match(r"^(?:bàn|ban)\s*0*(\d+)$", enriched["tableNumber"], re.IGNORECASE).group(1))
        enriched["tableNumber"] = f"B{num:02d}"

    if not enriched.get("capacity"):
        enriched["capacity"] = int(enriched.get("seats") or 4)
    if not enriched.get("seats"):
        enriched["seats"] = int(enriched["capacity"])

    area = enriched.get("area")
    if area not in VALID_AREAS:
        ttype = (enriched.get("type") or "").lower()
        if "vip" in ttype:
            enriched["area"] = "VIP"
        elif "sân vườn" in ttype or enriched.get("isOutdoor"):
            enriched["area"] = "OUTDOOR"
        elif "gác" in ttype or "cửa sổ" in ttype or "ban công" in ttype:
            enriched["area"] = "BALCONY"
        else:
            enriched["area"] = "INDOOR"

    if not enriched.get("description"):
        enriched["description"] = f"{enriched.get('name', 'Bàn quán')} - Không gian thoáng mát, ấm cúng"
    if enriched.get("hasPowerOutlet") is None:
        enriched["hasPowerOutlet"] = bool(enriched.get("hasSocket", True))
    if enriched.get("isWindowView") is None:
        enriched["isWindowView"] = bool(enriched.get("isNearWindow", False))
    return enriched


def reservation_matches_table(res: Dict[str, Any], table: Dict[str, Any]) -> bool:
    r_table_id = res.get("tableId")
    if not r_table_id and isinstance(res.get("coffeeTable"), dict):
        r_table_id = res["coffeeTable"].get("id")
    if r_table_id is not None and r_table_id == table.get("id"):
        return True

    r_num = (res.get("tableNumber") or "").strip().lower()
    if not r_num:
        return False
    enriched = enrich_table(table)
    return r_num in (
        (enriched.get("tableNumber") or "").strip().lower(),
        (enriched.get("name") or "").strip().lower(),
    )


def sync_today_table_status(
    table: Dict[str, Any],
    reservations: List[Dict[str, Any]],
    now: Optional[datetime] = None,
) -> None:
    """Chỉ đồng bộ trạng thái bàn hôm nay; giữ nguyên trạng thái OCCUPIED nếu khách đang ngồi."""
    if (table.get("status") or "").upper() == "OCCUPIED":
        return
    today = today_vn_ymd(now)
    has_today_hold = any(
        r.get("status") in ACTIVE_HOLD_STATUSES
        and extract_reservation_date(r) == today
        and reservation_matches_table(r, table)
        for r in reservations
    )
    table["status"] = "RESERVED" if has_today_hold else "AVAILABLE"


def compute_table_day_view(
    table: Dict[str, Any],
    target_date: str,
    reservations: List[Dict[str, Any]],
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Tính trạng thái bàn và danh sách đơn hiệu lực (chỉ PENDING/CONFIRMED, sắp xếp giờ tăng dần) cho một ngày."""
    enriched = enrich_table(table)
    today = today_vn_ymd(now)

    active_day_bookings: List[Dict[str, Any]] = []
    occupied_customer_name: Optional[str] = None

    for r in reservations:
        if not reservation_matches_table(r, enriched):
            continue
        r_date = extract_reservation_date(r)
        if r_date != target_date:
            continue
        r_status = r.get("status")
        if r_status in ACTIVE_HOLD_STATUSES:
            active_day_bookings.append(
                {
                    "id": r["id"],
                    "reservationTime": extract_reservation_time(r),
                    "customerName": r.get("customerName") or "Khách đặt",
                    "guestCount": int(r.get("guestCount") or r.get("guestNumber") or 2),
                    "status": r_status,
                    "phone": r.get("phone") or r.get("customerPhone") or "",
                    "specialRequests": r.get("specialRequests") or r.get("note") or "",
                    "totalAmount": int(r.get("totalAmount") or 0),
                }
            )

    active_day_bookings.sort(key=lambda b: (b.get("reservationTime") or "99:99", int(b.get("id") or 0)))

    if target_date == today:
        if (enriched.get("status") or "").upper() == "OCCUPIED":
            day_status = "OCCUPIED"
            completed_today = next(
                (
                    r
                    for r in reservations
                    if r.get("status") == "COMPLETED"
                    and reservation_matches_table(r, enriched)
                    and extract_reservation_date(r) == today
                ),
                None,
            )
            if completed_today and completed_today.get("customerName"):
                occupied_customer_name = str(completed_today["customerName"])
        elif active_day_bookings:
            day_status = "RESERVED"
        else:
            day_status = "AVAILABLE"
    else:
        # Ngày tương lai hoặc quá khứ không dùng cờ OCCUPIED hôm nay
        day_status = "RESERVED" if active_day_bookings else "AVAILABLE"

    enriched["status"] = day_status
    enriched["date"] = target_date
    enriched["dayBookings"] = active_day_bookings
    enriched["occupiedCustomerName"] = occupied_customer_name
    return enriched


def expire_overdue_reservations(now: Optional[datetime] = None) -> int:
    """
    Sau 15 phút kể từ giờ hẹn mà khách chưa đến (đơn vẫn ở PENDING/CONFIRMED),
    tự động hủy đơn và đồng bộ lại trạng thái bàn hôm nay.
    """
    current = (now or local_now()).astimezone(VN_TZ)
    changed = 0

    with db.lock:
        reservations = db.data.get("reservations", [])
        tables = db.data.get("tables", [])

        for r in reservations:
            if r.get("status") not in ACTIVE_HOLD_STATUSES:
                continue
            slot_dt = parse_reservation_slot_dt(r, tz=VN_TZ)
            if slot_dt is None:
                continue
            if current > slot_dt + timedelta(minutes=GRACE_PERIOD_MINUTES):
                r["status"] = "CANCELLED"
                r["cancelReason"] = f"Tự động hủy do quá {GRACE_PERIOD_MINUTES} phút khách chưa đến"
                r["updatedAt"] = now_iso()
                changed += 1

        if changed > 0:
            for t in tables:
                sync_today_table_status(t, reservations, now=current)
            db.save()

    return changed


def is_table_available_for_slot(
    table: Dict[str, Any],
    slot_dt: datetime,
    guest_count: int,
    reservations: List[Dict[str, Any]],
    now: Optional[datetime] = None,
) -> Tuple[bool, str]:
    enriched = enrich_table(table)
    cap = int(enriched.get("capacity") or 2)
    if cap < guest_count:
        return False, f"Không đủ {guest_count} chỗ (bàn có {cap} chỗ)"

    current = (now or local_now()).astimezone(VN_TZ)
    slot_vn = slot_dt.astimezone(VN_TZ)
    target_date_str = slot_vn.strftime("%Y-%m-%d")
    today_str = current.strftime("%Y-%m-%d")
    table_status = (enriched.get("status") or "").upper()

    # Ngày hôm nay: bàn đang Có khách (OCCUPIED) hoặc bị khóa thủ công không thể đặt
    if target_date_str == today_str:
        if table_status == "OCCUPIED":
            return False, "Bàn hiện đang có khách"
        if table_status == "RESERVED":
            return False, "Bàn hiện đã được đặt"

    # Kiểm tra trùng lịch theo từng ngày & khung giờ (±120 phút) với các đơn PENDING / CONFIRMED / COMPLETED
    for r in reservations:
        status = r.get("status")
        if status not in ("PENDING", "CONFIRMED", "COMPLETED"):
            continue
        if not reservation_matches_table(r, enriched):
            continue
        r_dt = parse_reservation_slot_dt(r, tz=VN_TZ)
        if r_dt is None:
            continue
        if abs((slot_vn - r_dt).total_seconds()) < SLOT_CONFLICT_WINDOW_MINUTES * 60:
            return False, f"Đã có đơn đặt lúc {r_dt.strftime('%H:%M')} ngày {r_dt.strftime('%d/%m/%Y')}"

    return True, "Còn trống"


def get_available_tables_for_slot(
    date_str: str,
    time_str: str,
    guest_count: int,
    now: Optional[datetime] = None,
) -> Tuple[str, str, datetime, List[Dict[str, Any]]]:
    clean_date, norm_time, slot_dt = validate_booking_datetime(date_str, time_str, now=now)
    if guest_count < 1 or guest_count > 30:
        raise HTTPException(status_code=400, detail="Số lượng khách phải từ 1 đến 30 người.")

    with db.lock:
        expire_overdue_reservations(now=now)
        tables = db.data.get("tables", [])
        reservations = db.data.get("reservations", [])

        available: List[Dict[str, Any]] = []
        for t in tables:
            ok, _ = is_table_available_for_slot(t, slot_dt, guest_count, reservations, now=now)
            if ok:
                available.append(enrich_table(t))

    available.sort(key=lambda item: (int(item.get("capacity") or 4), int(item.get("id") or 0)))
    return clean_date, norm_time, slot_dt, available


def validate_and_price_order_items(raw_items: Optional[List[Dict[str, Any]]]) -> Tuple[List[Dict[str, Any]], int]:
    """Đối chiếu từng món với menu thật trong DB, kiểm tra còn hàng và tính đơn giá tại backend."""
    if not raw_items:
        raise HTTPException(
            status_code=400,
            detail="Đặt bàn bắt buộc phải chọn ít nhất 1 món đồ uống.",
        )

    menu = db.data.get("menu", [])
    menu_by_id = {int(m["id"]): m for m in menu if m.get("id") is not None}

    normalized_items: List[Dict[str, Any]] = []
    drink_total = 0

    for idx, raw in enumerate(raw_items):
        if not isinstance(raw, dict):
            raise HTTPException(status_code=400, detail=f"Món thứ {idx + 1} không hợp lệ.")

        item_id = raw.get("menuItemId")
        if item_id is None and isinstance(raw.get("menuItem"), dict):
            item_id = raw["menuItem"].get("id")
        try:
            item_id_int = int(item_id)
        except (TypeError, ValueError):
            raise HTTPException(
                status_code=400,
                detail="Món đặt trước phải là món thực tế từ thực đơn của quán.",
            )

        menu_item = menu_by_id.get(item_id_int)
        if not menu_item:
            raise HTTPException(
                status_code=400,
                detail=f"Món (ID {item_id_int}) không tồn tại trong thực đơn hiện tại.",
            )
        if not menu_item.get("available", True):
            raise HTTPException(
                status_code=400,
                detail=f"Món '{menu_item.get('name')}' hiện đã tạm hết hàng.",
            )

        try:
            qty = int(raw.get("quantity", 1))
        except (TypeError, ValueError):
            raise HTTPException(status_code=400, detail="Số lượng món không hợp lệ.")
        if qty < 1 or qty > 50:
            raise HTTPException(
                status_code=400,
                detail=f"Số lượng của '{menu_item.get('name')}' phải từ 1 đến 50.",
            )

        size = raw.get("size")
        if size is not None:
            size = str(size).strip().upper()
            if size not in ("M", "L"):
                raise HTTPException(status_code=400, detail="Kích cỡ đồ uống chỉ hỗ trợ M hoặc L.")
        size_up = 8000 if size == "L" else 0

        allowed_toppings = dict(DEFAULT_TOPPING_PRICES)
        for t in menu_item.get("toppings") or []:
            if isinstance(t, dict) and t.get("name"):
                allowed_toppings[t["name"]] = int(t.get("price") or 0)

        toppings_in = raw.get("toppings") or []
        if not isinstance(toppings_in, list):
            raise HTTPException(status_code=400, detail="Danh sách topping không hợp lệ.")
        clean_toppings: List[str] = []
        topping_total = 0
        for top_name in toppings_in:
            tname = str(top_name).strip()
            if tname not in allowed_toppings:
                raise HTTPException(status_code=400, detail=f"Topping '{tname}' không có trong thực đơn.")
            clean_toppings.append(tname)
            topping_total += allowed_toppings[tname]

        unit_price = int(menu_item.get("price") or 0) + size_up + topping_total
        display_name = menu_item["name"]
        if size and f"(Size {size})" not in display_name:
            display_name = f"{display_name} (Size {size})"

        item_out: Dict[str, Any] = {
            "menuItemId": item_id_int,
            "name": display_name,
            "price": unit_price,
            "quantity": qty,
        }
        if size:
            item_out["size"] = size
        if raw.get("sugar"):
            item_out["sugar"] = str(raw["sugar"]).strip()
        if raw.get("ice"):
            item_out["ice"] = str(raw["ice"]).strip()
        if clean_toppings:
            item_out["toppings"] = clean_toppings
        if raw.get("note"):
            item_out["note"] = str(raw["note"]).strip()[:200]

        normalized_items.append(item_out)
        drink_total += unit_price * qty

    return normalized_items, drink_total
