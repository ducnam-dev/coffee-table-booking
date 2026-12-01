import json
import os
import re
import threading
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional

DATA_FILE = os.path.join(os.path.dirname(__file__), "data", "pam_data.json")
VN_TZ = timezone(timedelta(hours=7))


def now_iso() -> str:
    """Trả về ISO 8601 theo múi giờ Việt Nam (UTC+7)."""
    return datetime.now(VN_TZ).isoformat(timespec="seconds")


def parse_created_at_ms(raw: Any) -> Optional[float]:
    """Chuyển chuỗi createdAt thành millisecond epoch theo UTC+7; trả None nếu thiếu hoặc không hợp lệ."""
    if not raw or not isinstance(raw, str):
        return None
    s = raw.strip()
    if not s or s.lower() in ("vừa xong", "hôm nay"):
        return None
    try:
        normalized = s[:-1] + "+00:00" if s.endswith("Z") else s
        if "T" in normalized or re.search(r"[+-]\d{2}:?\d{2}$", normalized):
            dt = datetime.fromisoformat(normalized)
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=VN_TZ)
            return dt.timestamp() * 1000
    except ValueError:
        pass

    m = re.match(r"^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$", s)
    if m:
        y, mo, d = int(m.group(1)), int(m.group(2)), int(m.group(3))
        hh = int(m.group(4) or 0)
        mm = int(m.group(5) or 0)
        ss = int(m.group(6) or 0)
        dt = datetime(y, mo, d, hh, mm, ss, tzinfo=VN_TZ)
        return dt.timestamp() * 1000
    return None


def sort_newest_first(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Sắp xếp mới nhất -> cũ nhất theo createdAt (ms), tie-break bằng id giảm dần."""
    def _key(item: Dict[str, Any]):
        ts = parse_created_at_ms(item.get("createdAt"))
        item_id = int(item.get("id") or 0)
        return (1 if ts is not None else 0, ts if ts is not None else 0.0, item_id)

    return sorted(items, key=_key, reverse=True)

# Initial Seed Data
DEFAULT_USERS = [
    {
        "id": 1,
        "username": "manager",
        "email": "manager@pamcoffeetea.com",
        "password": "manager",
        "fullName": "Quản Lý Pam Coffee",
        "phone": "0901234567",
        "role": "ROLE_MANAGER",
        "locked": False
    },
    {
        "id": 2,
        "username": "customer",
        "email": "customer@gmail.com",
        "password": "customer",
        "fullName": "Nguyễn Khách Hàng",
        "phone": "0988776655",
        "role": "ROLE_CUSTOMER",
        "locked": False
    }
]

DEFAULT_TABLES = [
    {"id": 1, "name": "Bàn 01 (Cửa sổ)", "seats": 2, "type": "Cặp đôi", "status": "AVAILABLE", "isNearWindow": True, "isOutdoor": False, "hasSocket": True},
    {"id": 2, "name": "Bàn 02 (Sân vườn)", "seats": 4, "type": "Sân vườn", "status": "RESERVED", "isNearWindow": False, "isOutdoor": True, "hasSocket": False},
    {"id": 3, "name": "Bàn 03 (Phòng lạnh)", "seats": 6, "type": "Phòng lạnh", "status": "RESERVED", "isNearWindow": False, "isOutdoor": False, "hasSocket": True},
    {"id": 4, "name": "Bàn 04 (Gác lửng)", "seats": 2, "type": "Gác lửng", "status": "AVAILABLE", "isNearWindow": True, "isOutdoor": False, "hasSocket": True},
    {"id": 5, "name": "Bàn 05 (Sân vườn VIP)", "seats": 8, "type": "Sân vườn", "status": "AVAILABLE", "isNearWindow": False, "isOutdoor": True, "hasSocket": True},
    {"id": 6, "name": "Bàn 06 (Cửa sổ tầng 2)", "seats": 4, "type": "Cặp đôi", "status": "OCCUPIED", "isNearWindow": True, "isOutdoor": False, "hasSocket": True}
]

DEFAULT_MENU = [
    {"id": 1, "name": "Trà Sữa Gạo Rang", "category": "Trà Sữa", "price": 18000, "description": "Trà sữa gạo rang thơm bùi, ngọt ngào đặc trưng.", "available": True},
    {"id": 2, "name": "Trà Sữa Thái", "category": "Trà Sữa", "price": 15000, "description": "Trà sữa Thái xanh/đỏ thơm mát đậm đà vị trà thảo mộc.", "available": True},
    {"id": 3, "name": "Trà Sữa Môn", "category": "Trà Sữa", "price": 15000, "description": "Trà sữa khoai môn ngọt bùi, béo ngậy sắc tím.", "available": True},
    {"id": 4, "name": "Trà Sữa Socola", "category": "Trà Sữa", "price": 15000, "description": "Trà sữa hương vị Socola đậm vị đắng ngọt hòa quyện.", "available": True},
    {"id": 5, "name": "Trà Sữa Truyền Thống", "category": "Trà Sữa", "price": 15000, "description": "Trà sữa truyền thống thơm ngon đậm vị trà béo vị sữa.", "available": True},
    {"id": 6, "name": "Ca Cao Dầm Trân Châu", "category": "Ca Cao", "price": 20000, "description": "Ca cao dầm đậm đặc kèm trân châu dai ngon sần sật.", "available": True},
    {"id": 7, "name": "Sữa Tươi Dâu Tằm", "category": "Sữa Tươi", "price": 20000, "description": "Sữa tươi béo ngậy quyện mứt dâu tằm chua ngọt tự nhiên.", "available": True},
    {"id": 8, "name": "Sữa Tươi Việt Quất", "category": "Sữa Tươi", "price": 20000, "description": "Sữa tươi thơm béo kết hợp sốt việt quất chua ngọt tươi mát.", "available": True},
    {"id": 9, "name": "Sữa Tươi Trân Châu Đường Đen", "category": "Sữa Tươi", "price": 20000, "description": "Sữa tươi trân châu đường đen trứ danh ngọt ngào thơm ngon.", "available": True},
    {"id": 10, "name": "Trà Đào", "category": "Trà Trái Cây", "price": 15000, "description": "Trà đào thơm thanh mát cùng những lát đào giòn ngọt.", "available": True},
    {"id": 11, "name": "Trà Tắc", "category": "Trà Trái Cây", "price": 15000, "description": "Trà tắc/quất chua chua ngọt ngọt giải nhiệt cực đã.", "available": True},
    {"id": 12, "name": "Trà Dâu", "category": "Trà Trái Cây", "price": 15000, "description": "Trà dâu tây tươi mát ngập tràn vị dâu ngọt ngào.", "available": True}
]

DEFAULT_RESERVATIONS = [
    {
        "id": 1,
        "customerName": "Lê Hoàng Khách VIP",
        "customerPhone": "0901234567",
        "customerEmail": "vip@pamcoffeetea.com",
        "userId": 2,
        "coffeeTable": {"id": 1, "name": "Bàn 01 (Cửa sổ)"},
        "reservationDate": "2026-11-10",
        "reservationTime": "19:00",
        "guestNumber": 2,
        "status": "PENDING",
        "note": "Cần góc yên tĩnh gần cửa sổ",
        "orderItems": [{"menuItem": {"id": 1, "name": "Trà Sữa Gạo Rang", "price": 18000}, "quantity": 2}]
    },
    {
        "id": 2,
        "customerName": "Nguyễn Trần Huy",
        "customerPhone": "0988776655",
        "customerEmail": "huy@gmail.com",
        "userId": 2,
        "coffeeTable": {"id": 3, "name": "Bàn 03 (Phòng lạnh)"},
        "reservationDate": "2026-11-10",
        "reservationTime": "20:30",
        "guestNumber": 5,
        "status": "CONFIRMED",
        "note": "Họp nhóm có mang laptop",
        "orderItems": [{"menuItem": {"id": 9, "name": "Sữa Tươi Trân Châu Đường Đen", "price": 20000}, "quantity": 4}]
    }
]

DEFAULT_TRACKING = [
    {"userId": 2, "menuItemId": 1, "action": "favorite", "timestamp": 1731400000000},
    {"userId": 2, "menuItemId": 1, "action": "view", "timestamp": 1731400010000},
    {"userId": 2, "menuItemId": 1, "action": "order", "timestamp": 1731400020000},
    {"userId": 2, "menuItemId": 2, "action": "view", "timestamp": 1731400030000},
    {"userId": 2, "menuItemId": 3, "action": "view", "timestamp": 1731400040000},
    {"userId": 2, "menuItemId": 9, "action": "favorite", "timestamp": 1731400050000},
    {"userId": 2, "menuItemId": 9, "action": "order", "timestamp": 1731400060000},
    {"userId": 1, "menuItemId": 6, "action": "order", "timestamp": 1731400070000},
    {"userId": 1, "menuItemId": 10, "action": "view", "timestamp": 1731400080000},
]

DEFAULT_FAVORITES = [
    {"userId": 2, "menuItemId": 1, "timestamp": 1731400000000},
    {"userId": 2, "menuItemId": 9, "timestamp": 1731400050000},
]

DEFAULT_PROMOTIONS = [
    {
        "id": 1,
        "code": "PAMWELCOME",
        "title": "Ưu đãi khách hàng mới",
        "description": "Giảm ngay 20% cho đơn đặt bàn đầu tiên tại Pam Coffee & Tea",
        "discountPercent": 20,
        "maxDiscount": 50000,
        "minOrderValue": 50000,
        "validUntil": "2026-12-31",
        "isActive": True
    },
    {
        "id": 2,
        "code": "HAPPYHOUR",
        "title": "Happy Hour Sáng Vàng",
        "description": "Giảm 15% tổng hóa đơn khung giờ 08:00 - 11:00 các ngày trong tuần",
        "discountPercent": 15,
        "maxDiscount": 40000,
        "minOrderValue": 40000,
        "validUntil": "2026-12-31",
        "isActive": True
    },
    {
        "id": 3,
        "code": "WEEKENDVIP",
        "title": "Cuối tuần tụ họp VIP",
        "description": "Giảm 10% cho bàn tiệc từ 4 người trở lên vào Thứ 7 & Chủ Nhật",
        "discountPercent": 10,
        "maxDiscount": 100000,
        "minOrderValue": 100000,
        "validUntil": "2026-12-31",
        "isActive": True
    }
]

class Database:
    def __init__(self, data_file: Optional[str] = None):
        self.data_file = data_file or DATA_FILE
        self.lock = threading.RLock()
        self.data: Dict[str, List[Dict[str, Any]]] = {
            "users": DEFAULT_USERS,
            "tables": DEFAULT_TABLES,
            "menu": DEFAULT_MENU,
            "reservations": DEFAULT_RESERVATIONS,
            "user_tracking": DEFAULT_TRACKING,
            "user_favorites": DEFAULT_FAVORITES,
            "promotions": DEFAULT_PROMOTIONS
        }
        self.load()

    def load(self):
        with self.lock:
            os.makedirs(os.path.dirname(self.data_file), exist_ok=True)
            if os.path.exists(self.data_file):
                try:
                    with open(self.data_file, "r", encoding="utf-8") as f:
                        loaded = json.load(f)
                        self.data.update(loaded)
                except Exception as e:
                    print("Error loading database file:", e)
            else:
                self.save()

    def save(self):
        with self.lock:
            try:
                os.makedirs(os.path.dirname(self.data_file), exist_ok=True)
                tmp_file = f"{self.data_file}.tmp"
                with open(tmp_file, "w", encoding="utf-8") as f:
                    json.dump(self.data, f, ensure_ascii=False, indent=2)
                os.replace(tmp_file, self.data_file)
            except Exception as e:
                print("Error saving database file:", e)

db = Database()

