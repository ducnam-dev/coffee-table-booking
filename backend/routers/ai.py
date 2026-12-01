from fastapi import APIRouter
from pydantic import BaseModel
from typing import Optional, List
from database import db

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AIRecommendRequest(BaseModel):
    purpose: Optional[str] = None  # làm việc, hẹn hò, học nhóm, gia đình, thư giãn
    guestCount: Optional[int] = 2
    preference: Optional[str] = None  # mô tả tâm trạng / sở thích từ app
    budget: Optional[int] = 100000


class AIRecommendResponse(BaseModel):
    aiMessage: str
    moodAnalysis: str
    baristaTip: str
    recommendedTable: dict
    recommendedDrinks: List[dict]
    suitabilityScore: int


def _match_drinks(available_menu: List[dict], query: str, budget: int) -> tuple[List[dict], str, str, List[str], str]:
    """Chọn đồ uống từ menu thực tế trong DB theo từ khóa ngữ cảnh và mức giá."""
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
        mood = "Pam AI đã phân tích nhu cầu của bạn và chọn ra những món được yêu thích nhất hiện có trong thực đơn."
        tip = "Bạn có thể tùy chỉnh thêm mức đường, đá và topping trực tiếp khi đặt trước để hợp khẩu vị riêng."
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
            "reason": m.get("description") or f"Thức uống thuộc nhóm {m.get('category', 'đặc sản')} phù hợp với tâm trạng hiện tại của bạn.",
            "flavorNotes": notes,
            "suggestedSweetness": sweetness,
        }
        for m in selected
    ]
    return enriched_drinks, mood, tip, notes, sweetness


@router.post("/recommend", response_model=AIRecommendResponse)
def get_ai_recommendation(req: AIRecommendRequest):
    tables = db.data.get("tables", [])
    menu = db.data.get("menu", [])
    available_menu = [m for m in menu if m.get("available", True)]

    query = f"{req.purpose or ''} {req.preference or ''}".strip().lower()
    raw_intent = (req.preference or req.purpose or "thưởng thức tại quán").strip()
    guest_count = req.guestCount or 2
    budget = req.budget or 100000

    # AI Heuristic matching bàn phù hợp
    best_table = None
    if any(k in query for k in ("làm việc", "học", "tập trung", "tỉnh")):
        for t in tables:
            if t.get("hasSocket") and t.get("status") == "AVAILABLE":
                best_table = t
                break
        ai_message = (
            f"Pam AI gợi ý: Với nhu cầu '{raw_intent}' cho {guest_count} người, "
            f"tôi đã chọn bàn có ổ cắm điện và không gian yên tĩnh để bạn tập trung hiệu quả nhất."
        )
    elif any(k in query for k in ("hẹn hò", "cặp đôi", "bánh ngọt", "cửa sổ")):
        for t in tables:
            if t.get("isNearWindow") and t.get("status") == "AVAILABLE":
                best_table = t
                break
        ai_message = (
            f"Pam AI gợi ý: Góc bàn cạnh cửa sổ ánh sáng dịu nhẹ rất phù hợp cho '{raw_intent}'."
        )
    elif any(k in query for k in ("sân vườn", "thoáng", "mát", "giải nhiệt", "thư giãn")):
        for t in tables:
            if t.get("isOutdoor") and t.get("status") == "AVAILABLE":
                best_table = t
                break
        ai_message = (
            "Pam AI gợi ý: Không gian sân vườn xanh mát ngoài trời giúp bạn thư giãn và thoải mái trò chuyện."
        )
    else:
        for t in tables:
            if t.get("seats", 2) >= guest_count and t.get("status") == "AVAILABLE":
                best_table = t
                break
        ai_message = f"Pam AI gợi ý: Vị trí bàn phù hợp cho '{raw_intent}' ({guest_count} khách)."

    if not best_table:
        best_table = next((t for t in tables if t.get("status") == "AVAILABLE"), None)
    if not best_table:
        best_table = tables[0] if tables else {"id": 1, "name": "Bàn 01 (Cửa sổ)", "seats": 2, "type": "Phòng lạnh"}

    recommended_drinks, mood_analysis, barista_tip, _, _ = _match_drinks(available_menu, query, budget)

    return AIRecommendResponse(
        aiMessage=ai_message,
        moodAnalysis=f"{mood_analysis} Gợi ý bàn: {best_table.get('name', 'Bàn 01')}.",
        baristaTip=barista_tip,
        recommendedTable=best_table,
        recommendedDrinks=recommended_drinks,
        suitabilityScore=98,
    )

