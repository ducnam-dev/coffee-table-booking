from typing import Optional, List
from fastapi import APIRouter
from pydantic import BaseModel
from database import db
from booking_rules import (
    enrich_table,
    expire_overdue_reservations,
    get_available_tables_for_slot,
)

router = APIRouter(prefix="/api/ai", tags=["ai"])

AREA_LABELS = {
    "INDOOR": "Trong nhà",
    "OUTDOOR": "Sân vườn",
    "BALCONY": "Gác lửng / Ban công",
    "VIP": "Phòng VIP",
}


class AIRecommendRequest(BaseModel):
    purpose: Optional[str] = None
    guestCount: Optional[int] = 2
    preference: Optional[str] = None
    budget: Optional[int] = 100000
    reservationDate: Optional[str] = None
    reservationTime: Optional[str] = None


class AIRecommendResponse(BaseModel):
    aiMessage: str
    moodAnalysis: str
    baristaTip: str
    recommendedTable: Optional[dict] = None
    recommendedTables: List[dict] = []
    availableTables: List[dict] = []
    availabilityMessage: Optional[str] = None
    recommendedDrinks: List[dict]
    suitabilityScore: int


def _match_drinks(available_menu: List[dict], query: str, budget: int) -> tuple[List[dict], str, str, List[str], str]:
    """Chọn đồ uống từ menu thực tế trong DB theo từ khóa ngữ cảnh và mức giá (không bịa món/giá)."""
    if not available_menu:
        return (
            [],
            "Hiện thực đơn tạm thời chưa có món sẵn sàng.",
            "Vui lòng liên hệ nhân viên quán để kiểm tra thực đơn hôm nay.",
            [],
            "50% đường",
        )

    candidates = [m for m in available_menu if (m.get("price") or 0) <= budget] or available_menu

    if any(k in query for k in ("tỉnh", "tập trung", "cà phê", "làm việc", "học", "mệt")):
        mood = "Bạn đang tìm kiếm nguồn năng lượng tập trung và sự tỉnh táo để làm việc hoặc học tập hiệu quả."
        tip = "Chọn không gian yên tĩnh có ổ cắm điện và dùng kèm chút nước lọc để giữ vị giác thanh tỉnh lâu hơn."
        keywords = ("cà phê", "ca cao", "socola", "gạo rang")
        notes = ["Đậm vị", "Tỉnh táo", "Thơm bùi"]
        sweetness = "50% đường"
    elif any(k in query for k in ("mát", "giải nhiệt", "hè", "trái cây", "dâu", "đào")):
        mood = "Bạn đang muốn một thức uống chua ngọt dịu nhẹ, thanh mát để giải nhiệt tức thì."
        tip = "Khuấy đều cùng đá lạnh để hương trái cây tự nhiên hòa quyện sảng khoái nhất."
        keywords = ("trái cây", "đào", "tắc", "dâu", "việt quất")
        notes = ["Thanh mát", "Chua ngọt dịu", "Giải nhiệt"]
        sweetness = "50% đường"
    elif any(k in query for k in ("nhẹ", "ít ngọt", "thư giãn", "thoáng", "lài")):
        mood = "Bạn đang muốn thả lỏng, thưởng thức hương vị dịu nhẹ và không quá ngọt gắt."
        tip = "Ưu tiên giảm đường về 30% để cảm nhận rõ hậu vị thanh tao của trà."
        keywords = ("trà", "lài", "gạo rang", "đào")
        notes = ["Thanh nhẹ", "Ít ngọt", "Thư thái"]
        sweetness = "30% đường"
    elif any(k in query for k in ("béo", "ngậy", "đặc sản", "hẹn", "cặp đôi", "bánh", "ngọt")):
        mood = "Bạn đang tìm hương vị béo ngậy, ngọt ngào hợp cho buổi hẹn hò hoặc thưởng thức thư thả."
        tip = "Nhấp từng ngụm chậm rãi để cảm nhận độ sánh mịn của lớp kem sữa hòa cùng nền trà/cacao."
        keywords = ("sữa tươi", "trân châu", "khoai môn", "môn", "ca cao")
        notes = ["Béo ngậy", "Thơm mịn", "Ngọt dịu"]
        sweetness = "70% đường"
    else:
        mood = "Pam AI đã phân tích nhu cầu của bạn và chọn ra những món thực tế phù hợp nhất từ thực đơn."
        tip = "Bạn có thể tăng giảm số lượng món ngay bên dưới trước khi bấm Đặt bàn."
        keywords = ()
        notes = ["Được yêu thích", "Dễ uống", "Hài hòa"]
        sweetness = "50% đường"

    matched = [
        m for m in candidates
        if keywords and any(
            kw in f"{m.get('name', '')} {m.get('category', '')} {m.get('description', '')}".lower()
            for kw in keywords
        )
    ]
    selected = (matched or candidates)[:3]

    enriched_drinks = [
        {
            **m,
            "reason": m.get("description") or f"Thức uống thuộc nhóm {m.get('category', 'đặc sản')} hiện có tại quán.",
            "flavorNotes": notes,
            "suggestedSweetness": sweetness,
        }
        for m in selected
    ]
    return enriched_drinks, mood, tip, notes, sweetness


def _rank_available_tables(
    available_tables: List[dict],
    query: str,
    guest_count: int,
    norm_time: str,
) -> List[dict]:
    """Xếp hạng và giải thích lý do dựa trên danh sách bàn THẬT còn trống & đủ chỗ."""
    wants_work = any(k in query for k in ("làm việc", "học", "tập trung", "laptop", "ổ cắm", "tỉnh"))
    wants_window = any(k in query for k in ("hẹn hò", "cặp đôi", "cửa sổ", "ngắm", "yên tĩnh", "bánh"))
    wants_outdoor = any(k in query for k in ("sân vườn", "thoáng", "mát", "ngoài trời", "thư giãn"))
    wants_vip = any(k in query for k in ("vip", "riêng", "họp nhóm", "gia đình", "tiệc"))

    scored = []
    for raw in available_tables:
        t = enrich_table(raw)
        cap = int(t.get("capacity") or 2)
        area_code = t.get("area", "INDOOR")
        area_label = AREA_LABELS.get(area_code, "Trong nhà")
        reasons: List[str] = []
        score = 0

        if wants_work and t.get("hasPowerOutlet"):
            score += 4
            reasons.append("Có ổ cắm điện tiện làm việc/học")
        if wants_window and t.get("isWindowView"):
            score += 4
            reasons.append("View cửa sổ sáng thoáng")
        if wants_outdoor and area_code == "OUTDOOR":
            score += 4
            reasons.append("Không gian sân vườn thoáng mát")
        if wants_vip and area_code == "VIP":
            score += 4
            reasons.append("Khu vực riêng tư, rộng rãi")

        seat_diff = cap - guest_count
        if seat_diff == 0:
            score += 3
            reasons.append(f"Vừa đúng {guest_count} chỗ")
        elif seat_diff <= 2:
            score += 2
            reasons.append(f"Thoải mái cho {guest_count} người ({cap} chỗ)")
        else:
            reasons.append(f"Đủ rộng cho {guest_count} người ({cap} chỗ)")

        if not reasons:
            reasons.append(f"Khu vực {area_label.lower()}")
        if t.get("hasPowerOutlet") and "ổ cắm" not in " ".join(reasons).lower():
            reasons.append("Có ổ cắm điện")
        if t.get("isWindowView") and "cửa sổ" not in " ".join(reasons).lower():
            reasons.append("View cửa sổ")

        reasons.append(f"Còn trống lúc {norm_time}")
        scored.append((
            -score,
            seat_diff,
            int(t.get("id") or 0),
            {
                **t,
                "areaLabel": area_label,
                "suggestReason": " • ".join(reasons),
            },
        ))

    scored.sort(key=lambda x: (x[0], x[1], x[2]))
    return [entry[3] for entry in scored]


@router.post("/recommend", response_model=AIRecommendResponse)
def get_ai_recommendation(req: AIRecommendRequest):
    expire_overdue_reservations()
    with db.lock:
        menu = list(db.data.get("menu", []))
    available_menu = [m for m in menu if m.get("available", True)]

    query = f"{req.purpose or ''} {req.preference or ''}".strip().lower()
    raw_intent = (req.preference or req.purpose or "thưởng thức tại quán").strip()
    guest_count = max(1, int(req.guestCount or 2))
    budget = req.budget or 100000

    recommended_drinks, mood_analysis, barista_tip, _, _ = _match_drinks(available_menu, query, budget)

    recommended_tables: List[dict] = []
    available_tables: List[dict] = []
    best_table: Optional[dict] = None
    availability_message: Optional[str] = None

    if req.reservationDate and req.reservationTime:
        clean_date, norm_time, _, free_tables = get_available_tables_for_slot(
            req.reservationDate,
            req.reservationTime,
            guest_count,
        )
        ranked = _rank_available_tables(free_tables, query, guest_count, norm_time)
        available_tables = ranked
        recommended_tables = ranked[:3]
        best_table = recommended_tables[0] if recommended_tables else None
        if recommended_tables:
            ai_message = (
                f"Pam AI tìm thấy {len(available_tables)} bàn còn trống phù hợp cho {guest_count} người "
                f"lúc {norm_time} ngày {clean_date[8:10]}/{clean_date[5:7]}/{clean_date[:4]}. "
                f"Bạn có thể chọn bàn gợi ý hoặc xem toàn bộ bàn trống phù hợp."
            )
            availability_message = f"Có {len(available_tables)} bàn trống đủ {guest_count} chỗ trong khung giờ {norm_time}."
        else:
            ai_message = (
                f"Hiện không còn bàn trống nào đủ {guest_count} chỗ vào lúc {norm_time} "
                f"ngày {clean_date[8:10]}/{clean_date[5:7]}/{clean_date[:4]}. Vui lòng chọn khung giờ khác hoặc điều chỉnh số người."
            )
            availability_message = ai_message
    else:
        ai_message = (
            f"Pam AI đã chọn các thức uống thực tế phù hợp cho nhu cầu '{raw_intent}'. "
            f"Bạn chọn món bên dưới rồi bấm Đặt bàn để chọn khung giờ và bàn trống thực tế nhé."
        )

    return AIRecommendResponse(
        aiMessage=ai_message,
        moodAnalysis=mood_analysis,
        baristaTip=barista_tip,
        recommendedTable=best_table,
        recommendedTables=recommended_tables,
        availableTables=available_tables,
        availabilityMessage=availability_message,
        recommendedDrinks=recommended_drinks,
        suitabilityScore=98 if recommended_drinks else 0,
    )
