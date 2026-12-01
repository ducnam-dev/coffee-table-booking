import { axiosClient, getApiErrorMessage, isOfflineError } from '../config/axiosClient';
import { API_CONFIG } from '../config/api';
import { AICoffeeRecommendation, AIRecommendedTable } from '../types';

const VALID_AREAS = new Set(['INDOOR', 'OUTDOOR', 'BALCONY', 'VIP']);

const mapTableItem = (t: any): AIRecommendedTable => {
  const area = typeof t.area === 'string' && VALID_AREAS.has(t.area) ? t.area : 'INDOOR';
  return {
    id: t.id,
    tableNumber: t.tableNumber || t.name || `B0${t.id}`,
    name: t.name || t.tableNumber,
    capacity: Number(t.capacity || t.seats || 2),
    area: area as AIRecommendedTable['area'],
    status: t.status || 'AVAILABLE',
    description: t.description || '',
    hasPowerOutlet: t.hasPowerOutlet !== undefined ? t.hasPowerOutlet : Boolean(t.hasSocket),
    isWindowView: t.isWindowView !== undefined ? t.isWindowView : Boolean(t.isNearWindow),
    areaLabel: t.areaLabel,
    suggestReason: t.suggestReason,
  };
};

export interface AIRecommendParams {
  preference: string;
  purpose?: string;
  guestCount?: number;
  reservationDate?: string;
  reservationTime?: string;
}

export class AIModel {
  static async getRecommendation(input: string | AIRecommendParams): Promise<AICoffeeRecommendation> {
    const params: AIRecommendParams =
      typeof input === 'string' ? { preference: input, purpose: input } : input;

    // Chỉ gửi ngữ cảnh đồ uống & chỗ ngồi, KHÔNG gửi thông tin cá nhân (tên, SĐT, email, userId)
    const payload = {
      preference: params.preference,
      purpose: params.purpose || params.preference,
      guestCount: params.guestCount,
      reservationDate: params.reservationDate,
      reservationTime: params.reservationTime,
    };

    try {
      const res = await axiosClient.post(API_CONFIG.ENDPOINTS.AI_RECOMMEND, payload);
      const data = res.data || {};
      const rawDrinks = Array.isArray(data.recommendedDrinks) ? data.recommendedDrinks : [];
      const rawRecTables = Array.isArray(data.recommendedTables) ? data.recommendedTables : [];
      const rawAvailTables = Array.isArray(data.availableTables) ? data.availableTables : [];

      return {
        aiMessage: data.aiMessage,
        moodAnalysis: data.moodAnalysis || data.aiMessage || 'Pam AI đã chọn các món phù hợp từ thực đơn quán.',
        baristaTip: data.baristaTip || 'Bạn có thể thêm, bớt hoặc đổi số lượng món trước khi bấm Đặt bàn.',
        recommendedTable: data.recommendedTable ? mapTableItem(data.recommendedTable) : null,
        recommendedTables: rawRecTables.map(mapTableItem),
        availableTables: rawAvailTables.map(mapTableItem),
        availabilityMessage: data.availabilityMessage,
        recommendedDrinks: rawDrinks.map((d: any) => ({
          id: typeof d.id === 'number' ? d.id : undefined,
          name: d.name,
          reason: d.reason || d.description || 'Thức uống hiện có trong thực đơn quán.',
          flavorNotes: Array.isArray(d.flavorNotes)
            ? d.flavorNotes
            : d.category
              ? [d.category]
              : ['Đặc sản quán'],
          suggestedSweetness: d.suggestedSweetness || '50% đường',
          price: Number(d.price) || 0,
        })),
      };
    } catch (err) {
      if (isOfflineError(err)) {
        throw new Error('Không thể kết nối Pam AI. Vui lòng kiểm tra mạng và thử lại.');
      }
      throw new Error(getApiErrorMessage(err, 'Pam AI tạm thời không thể phản hồi. Vui lòng thử lại.'));
    }
  }
}

export default AIModel;
