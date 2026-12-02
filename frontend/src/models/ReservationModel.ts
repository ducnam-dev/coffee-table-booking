import { axiosClient, isOfflineError } from '../config/axiosClient';
import { Reservation, ReservationStatus, TableStatus } from '../types';
import { TableModel } from './TableModel';
import { compareCreatedAtDesc, extractReservationDateTime, formatTableDisplay } from '../utils/dateTime';

/**
 * Trạng thái bàn tương ứng với trạng thái đơn đặt bàn:
 *  - PENDING / CONFIRMED    -> RESERVED (Đã đặt)
 *  - COMPLETED              -> OCCUPIED (Đang dùng)
 *  - CANCELLED / REJECTED   -> AVAILABLE (Trống)
 */
export const TABLE_STATUS_BY_RESERVATION: Record<ReservationStatus, TableStatus> = {
  PENDING: 'RESERVED',
  CONFIRMED: 'RESERVED',
  COMPLETED: 'OCCUPIED',
  CANCELLED: 'AVAILABLE',
  REJECTED: 'AVAILABLE',
  NO_SHOW: 'AVAILABLE',
};

let MOCK_RESERVATIONS: Reservation[] = [
  {
    id: 101,
    customerName: 'Nguyễn Văn Khách',
    phone: '0987654321',
    tableId: 1,
    tableNumber: 'B01',
    reservationDate: '2026-11-10',
    reservationTime: '09:00',
    guestCount: 2,
    orderItems: [{ menuItemId: 1, name: 'Cà Phê Muối Pam Signature', price: 45000, quantity: 2 }],
    totalAmount: 90000,
    depositAmount: 50000,
    status: 'CONFIRMED',
    specialRequests: 'Bàn cạnh cửa sổ thoáng đãng',
    qrCode: 'PAM-RES-101-CONFIRMED',
    createdAt: '2026-11-09 10:00',
  },
  {
    id: 102,
    customerName: 'Trần Thị Mai',
    phone: '0912345678',
    tableId: 3,
    tableNumber: 'B03',
    reservationDate: '2026-11-10',
    reservationTime: '15:30',
    guestCount: 4,
    orderItems: [{ menuItemId: 4, name: 'Trà Sen Vàng Hạt Dẻ', price: 49000, quantity: 4 }],
    totalAmount: 196000,
    depositAmount: 100000,
    status: 'PENDING',
    specialRequests: 'Có trẻ nhỏ đi cùng',
    qrCode: 'PAM-RES-102-PENDING',
    createdAt: '2026-11-09 11:30',
  },
];

export class ReservationModel {
  static async getAllReservations(userId?: number, date?: string): Promise<Reservation[]> {
    try {
      const params: Record<string, any> = {};
      if (userId) params.user_id = userId;
      if (date) params.date = date;
      const res = await axiosClient.get('/reservations', {
        params: Object.keys(params).length > 0 ? params : undefined,
      });
      if (Array.isArray(res.data)) {
        const mapped: Reservation[] = res.data.map((r: any) => {
          const tableId = r.coffeeTable?.id || r.tableId || 1;
          const tableInfo = formatTableDisplay(r.tableNumber, r.coffeeTable?.name, tableId);
          const { reservationDate, reservationTime } = extractReservationDateTime(r);
          return {
            id: r.id,
            userId: r.userId,
            customerName: r.customerName || 'Khách đặt',
            phone: r.customerPhone || r.phone || '0901234567',
            email: r.customerEmail || r.email || '',
            tableId,
            tableNumber: tableInfo.code,
            reservationDate,
            reservationTime,
            guestCount: r.guestNumber || r.guestCount || 2,
            orderItems: r.orderItems || [],
            promoCode: r.promoCode || null,
            discountAmount: r.discountAmount || 0,
            totalAmount: r.totalAmount ?? 0,
            depositAmount: r.depositAmount || 0,
            status: r.status || 'PENDING',
            specialRequests: r.note || r.specialRequests || '',
            cancelReason: r.cancelReason || null,
            qrCode:
              typeof r.qrCode === 'string' && r.qrCode.trim()
                ? r.qrCode.trim()
                : `PAM-RES-${r.id}`,
            createdAt: typeof r.createdAt === 'string' && r.createdAt.trim() ? r.createdAt.trim() : undefined,
            updatedAt: typeof r.updatedAt === 'string' && r.updatedAt.trim() ? r.updatedAt.trim() : undefined,
          };
        });
        // Khi lọc theo ngày, backend trả đúng thứ tự giờ tăng dần
        if (date) return mapped;
        return mapped.sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
      }
      return [];
    } catch {
      const fallback = date
        ? MOCK_RESERVATIONS.filter((r) => r.reservationDate === date)
        : MOCK_RESERVATIONS.map((r) => ({ ...r }));
      return fallback.sort((a, b) => compareCreatedAtDesc(a.createdAt, a.id, b.createdAt, b.id));
    }
  }

  static async createReservation(data: Partial<Reservation>): Promise<Reservation> {
    // Luôn gọi backend thật; không giả lập thành công khi mất mạng để khách có thể thử lại an toàn
    const res = await axiosClient.post('/reservations', data);
    return res.data;
  }

  static async updateStatus(
    reservationId: number,
    status: ReservationStatus,
    fallbackTableId?: number
  ): Promise<Reservation> {
    try {
      const res = await axiosClient.put(`/reservations/${reservationId}/status`, { status });
      return res.data;
    } catch (err) {
      if (!isOfflineError(err)) throw err;
      // Chế độ offline: tạo bản sao mới (tránh mutate object bị Redux đóng băng) và đồng bộ trạng thái bàn
      const updatedIso = new Date().toISOString();
      let updatedFound: Reservation | undefined;
      MOCK_RESERVATIONS = MOCK_RESERVATIONS.map((r) => {
        if (r.id === reservationId) {
          updatedFound = { ...r, status, updatedAt: updatedIso };
          return updatedFound;
        }
        return r;
      });
      const resolvedTableId = updatedFound?.tableId ?? fallbackTableId;
      if (resolvedTableId) {
        await TableModel.updateTableStatus(resolvedTableId, TABLE_STATUS_BY_RESERVATION[status]);
      }
      return updatedFound || ({ id: reservationId, tableId: resolvedTableId, status } as Reservation);
    }
  }
}

export default ReservationModel;

