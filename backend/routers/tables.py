import time
import re
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query, Depends
from schemas import CoffeeTable, CoffeeTableCreate, StatusUpdateRequest
from database import db
from middleware import require_role
from booking_rules import (
    compute_table_day_view,
    enrich_table,
    expire_overdue_reservations,
    get_available_tables_for_slot,
    sync_today_table_status,
    today_vn_ymd,
    validate_date_param,
)

router = APIRouter(prefix="/api/tables", tags=["tables"])

def _parse_table_identity(raw: str) -> dict:
    """Chuẩn hóa tên/mã bàn theo mã số (VD: '9', '09', 'B9', 'Bàn 09' -> code='B09', name='Bàn 09', key='B09')."""
    collapsed = re.sub(r"\s+", " ", (raw or "").strip())
    if not collapsed or not re.search(r"\d", collapsed):
        raise HTTPException(
            status_code=400,
            detail="Vui lòng đặt tên hoặc mã bàn kèm mã số (ví dụ: B09, 09, Bàn 09, VIP 01).",
        )

    m_std = re.match(r"^(?:(?:bàn|ban|b)\s*-?\s*)?0*(\d+)$", collapsed, re.IGNORECASE)
    if m_std:
        num = int(m_std.group(1))
        if num < 1:
            raise HTTPException(status_code=400, detail="Mã số bàn phải từ 01 trở lên.")
        padded = f"{num:02d}"
        code = f"B{padded}"
        return {"tableNumber": code, "name": f"Bàn {padded}", "key": code}

    m_pref = re.match(r"^([^\d\s-]+(?:\s+[^\d\s-]+)*?)\s*-?\s*0*(\d+)(?:\s+(.*))?$", collapsed)
    if m_pref:
        prefix = m_pref.group(1).strip()
        num = int(m_pref.group(2))
        if num < 1:
            raise HTTPException(status_code=400, detail="Mã số bàn phải từ 01 trở lên.")
        rest = (m_pref.group(3) or "").strip()
        padded = f"{num:02d}"
        if prefix.lower() in ("bàn", "ban", "b"):
            code = f"B{padded}"
            full_name = f"Bàn {padded}" + (f" {rest}" if rest else "")
            return {"tableNumber": code, "name": full_name, "key": code}
        clean_prefix = prefix.upper() if len(prefix) <= 4 and prefix.isascii() else prefix
        code = f"{clean_prefix} {padded}"
        full_name = f"{code} {rest}".strip() if rest else code
        key_prefix = re.sub(r"\s+", "", prefix).lower()
        return {"tableNumber": code, "name": full_name, "key": f"{key_prefix}:{padded}"}

    norm_key = re.sub(r"0*(\d+)", lambda m: f"{int(m.group(1)):02d}", collapsed)
    norm_key = re.sub(r"\s+", "", norm_key).lower()
    return {"tableNumber": collapsed.upper(), "name": collapsed, "key": norm_key}


def _existing_table_key(t: dict) -> str:
    raw = (t.get("tableNumber") or t.get("name") or "").strip()
    if raw and re.search(r"\d", raw):
        try:
            return _parse_table_identity(raw)["key"]
        except HTTPException:
            pass
    fallback_name = (t.get("name") or "").strip()
    if fallback_name and re.search(r"\d", fallback_name):
        try:
            return _parse_table_identity(fallback_name)["key"]
        except HTTPException:
            pass
    return (raw or fallback_name).lower()


@router.get("", response_model=List[CoffeeTable])
def get_all_tables(date: Optional[str] = Query(None, description="Ngày xem YYYY-MM-DD (UTC+7)")):
    target_date = validate_date_param(date) if date else today_vn_ymd()
    expire_overdue_reservations()
    with db.lock:
        tables = db.data.get("tables", [])
        reservations = db.data.get("reservations", [])
        return [compute_table_day_view(t, target_date, reservations) for t in tables]


@router.get("/available", response_model=List[CoffeeTable])
def get_available_tables(
    date: str = Query(..., description="Ngày đặt YYYY-MM-DD"),
    time: str = Query(..., description="Giờ đến HH:MM"),
    guestCount: int = Query(2, ge=1, le=30),
):
    _, _, _, available = get_available_tables_for_slot(date, time, guestCount)
    return available


@router.get("/status/{status_val}", response_model=List[CoffeeTable])
def get_tables_by_status(
    status_val: str,
    date: Optional[str] = Query(None, description="Ngày xem YYYY-MM-DD (UTC+7)"),
):
    target_date = validate_date_param(date) if date else today_vn_ymd()
    expire_overdue_reservations()
    with db.lock:
        tables = db.data.get("tables", [])
        reservations = db.data.get("reservations", [])
        computed = [compute_table_day_view(t, target_date, reservations) for t in tables]
        return [item for item in computed if item.get("status", "").upper() == status_val.upper()]


@router.get("/{table_id}", response_model=CoffeeTable)
def get_table_by_id(
    table_id: int,
    date: Optional[str] = Query(None, description="Ngày xem YYYY-MM-DD (UTC+7)"),
):
    target_date = validate_date_param(date) if date else today_vn_ymd()
    expire_overdue_reservations()
    with db.lock:
        tables = db.data.get("tables", [])
        reservations = db.data.get("reservations", [])
        for t in tables:
            if t["id"] == table_id:
                return compute_table_day_view(t, target_date, reservations)
    raise HTTPException(status_code=404, detail="Table not found")

@router.post("", response_model=CoffeeTable)
def create_table(table_data: CoffeeTableCreate, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    raw_input = (table_data.tableNumber or table_data.name or "").strip()
    parsed = _parse_table_identity(raw_input)

    with db.lock:
        tables = db.data.get("tables", [])
        for existing in tables:
            if _existing_table_key(existing) == parsed["key"]:
                existing_label = existing.get("name") or existing.get("tableNumber") or parsed["tableNumber"]
                raise HTTPException(
                    status_code=400,
                    detail=f"Mã bàn {parsed['tableNumber']} đã tồn tại ({existing_label}). Vui lòng chọn mã số khác!",
                )

        new_id = max(
            int(time.time() * 1000),
            max((int(t.get("id") or 0) for t in tables), default=0) + 1,
        )
        new_table = {
            "id": new_id,
            "name": parsed["name"],
            "seats": table_data.seats,
            "type": table_data.type,
            "status": table_data.status or "AVAILABLE",
            "isNearWindow": table_data.isNearWindow,
            "isOutdoor": table_data.isOutdoor,
            "hasSocket": table_data.hasSocket,
            "tableNumber": parsed["tableNumber"],
            "capacity": table_data.capacity or table_data.seats,
            "area": table_data.area or "INDOOR",
            "description": table_data.description or f"{parsed['name']} - Không gian mới",
            "hasPowerOutlet": table_data.hasPowerOutlet if table_data.hasPowerOutlet is not None else table_data.hasSocket,
            "isWindowView": table_data.isWindowView if table_data.isWindowView is not None else table_data.isNearWindow
        }
        tables.append(new_table)
        db.save()
        return enrich_table(new_table)

@router.put("/{table_id}/status", response_model=CoffeeTable)
def update_table_status(
    table_id: int,
    status: Optional[str] = Query(None),
    body: Optional[StatusUpdateRequest] = None,
    current_user: dict = Depends(require_role("ROLE_MANAGER"))
):
    target_status = (body.status if body and body.status else status)
    if not target_status:
        raise HTTPException(status_code=400, detail="Thiếu trạng thái status")

    with db.lock:
        tables = db.data.get("tables", [])
        reservations = db.data.get("reservations", [])
        for t in tables:
            if t["id"] == table_id:
                t["status"] = target_status
                if target_status == "AVAILABLE":
                    sync_today_table_status(t, reservations)
                db.save()
                return compute_table_day_view(t, today_vn_ymd(), reservations)
    raise HTTPException(status_code=404, detail="Table not found")

@router.delete("/{table_id}")
def delete_table(table_id: int, current_user: dict = Depends(require_role("ROLE_MANAGER"))):
    with db.lock:
        tables = db.data.get("tables", [])
        initial_len = len(tables)
        db.data["tables"] = [t for t in tables if t["id"] != table_id]
        if len(db.data["tables"]) < initial_len:
            db.save()
            return {"message": "Table deleted successfully"}
    raise HTTPException(status_code=404, detail="Table not found")
