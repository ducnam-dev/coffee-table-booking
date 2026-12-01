import { axiosClient, isOfflineError } from '../config/axiosClient';
import { compareCreatedAtDesc } from '../utils/dateTime';
import { Promotion, AppliedPromotion } from '../types';

let MOCK_PROMOTIONS: Promotion[] = [
  {
    id: 1,
    code: 'PAMWELCOME',
    title: 'Ưu đãi khách hàng mới',
    description: 'Giảm ngay 20% cho đơn đặt bàn đầu tiên tại Pam Coffee & Tea',
    discountPercent: 20,
    maxDiscount: 50000,
    minOrderValue: 50000,
    validUntil: '2026-12-31',
    isActive: true,
  },
  {
    id: 2,
    code: 'HAPPYHOUR',
    title: 'Happy Hour Sáng Vàng',
    description: 'Giảm 15% tổng hóa đơn khung giờ 08:00 - 11:00 các ngày trong tuần',
    discountPercent: 15,
    maxDiscount: 40000,
    minOrderValue: 40000,
    validUntil: '2026-12-31',
    isActive: true,
  },
  {
    id: 3,
    code: 'WEEKENDVIP',
    title: 'Cuối tuần tụ họp VIP',
    description: 'Giảm 10% cho bàn tiệc từ 4 người trở lên vào Thứ 7 & Chủ Nhật',
    discountPercent: 10,
    maxDiscount: 100000,
    minOrderValue: 100000,
    validUntil: '2026-12-31',
    isActive: true,
  },
];

const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Tính khuyến mãi cục bộ (dùng khi offline). Ném Error kèm lý do nếu không áp được. */
export const evaluatePromotionLocally = (promo: Promotion | undefined, code: string, orderValue: number): AppliedPromotion => {
  const clean = code.trim().toUpperCase();
  if (!promo) throw new Error(`Mã ${clean} không tồn tại`);
  if (!promo.isActive) throw new Error(`Mã ${clean} đang tạm ngưng áp dụng`);
  if (promo.validUntil && promo.validUntil < todayStr()) throw new Error(`Mã ${clean} đã hết hạn (${promo.validUntil})`);
  const min = promo.minOrderValue || 0;
  if (orderValue < min) {
    throw new Error(`Mã ${clean} chỉ áp dụng cho món đặt trước từ ${vnd(min)} (hiện tại ${vnd(orderValue)})`);
  }
  let discount = Math.round((orderValue * (promo.discountPercent || 0)) / 100);
  if (promo.maxDiscount) discount = Math.min(discount, promo.maxDiscount);
  discount = Math.max(0, Math.min(discount, orderValue));
  return {
    code: promo.code,
    title: promo.title,
    discountPercent: promo.discountPercent,
    maxDiscount: promo.maxDiscount,
    minOrderValue: min,
    discountAmount: discount,
  };
};

export class PromotionModel {
  /**
   * Kiểm tra mã khuyến mãi với giá trị món đặt trước.
   * Ném Error có message tiếng Việt nếu mã không hợp lệ.
   */
  static async validateCode(code: string, orderValue: number): Promise<AppliedPromotion> {
    const clean = code.trim().toUpperCase();
    if (!clean) throw new Error('Vui lòng nhập mã khuyến mãi');
    try {
      const res = await axiosClient.post('/promotions/validate', { code: clean, orderValue });
      return res.data;
    } catch (err: any) {
      if (isOfflineError(err)) {
        throw new Error('Không thể kiểm tra mã khuyến mãi khi mất kết nối mạng.');
      }
      const detail = err?.response?.data?.detail;
      throw new Error(typeof detail === 'string' ? detail : 'Không thể áp dụng mã khuyến mãi');
    }
  }

  static async getAllPromotions(): Promise<Promotion[]> {
    try {
      const res = await axiosClient.get('/promotions');
      if (Array.isArray(res.data) && res.data.length > 0) {
        return [...res.data].sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
      }
      return [...MOCK_PROMOTIONS].sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
    } catch {
      return [...MOCK_PROMOTIONS].sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
    }
  }

  static async getActivePromotions(): Promise<Promotion[]> {
    try {
      const res = await axiosClient.get('/promotions/active');
      if (Array.isArray(res.data)) {
        return [...res.data].sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
      }
      return MOCK_PROMOTIONS.filter((p) => p.isActive).sort((a, b) =>
        compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id)
      );
    } catch {
      return MOCK_PROMOTIONS.filter((p) => p.isActive).sort((a, b) =>
        compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id)
      );
    }
  }

  static async createPromotion(data: Partial<Promotion>): Promise<Promotion> {
    try {
      const res = await axiosClient.post('/promotions', data);
      return res.data;
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      const newPromo: Promotion = {
        id: Date.now(),
        code: (data.code || 'PROMO').toUpperCase(),
        title: data.title || 'Ưu đãi mới',
        description: data.description || '',
        discountPercent: data.discountPercent || 10,
        maxDiscount: data.maxDiscount || 50000,
        minOrderValue: data.minOrderValue || 0,
        validUntil: data.validUntil || '2026-12-31',
        isActive: data.isActive !== undefined ? data.isActive : true,
        createdAt: new Date().toISOString(),
      };
      MOCK_PROMOTIONS = [newPromo, ...MOCK_PROMOTIONS];
      return newPromo;
    }
  }

  static async togglePromotion(promoId: number): Promise<Promotion | null> {
    try {
      const res = await axiosClient.put(`/promotions/${promoId}/toggle`);
      return res.data;
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      const p = MOCK_PROMOTIONS.find((item) => item.id === promoId);
      if (p) p.isActive = !p.isActive;
      return p || null;
    }
  }

  static async deletePromotion(promoId: number): Promise<void> {
    try {
      await axiosClient.delete(`/promotions/${promoId}`);
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      MOCK_PROMOTIONS = MOCK_PROMOTIONS.filter((item) => item.id !== promoId);
    }
  }
}

export default PromotionModel;
