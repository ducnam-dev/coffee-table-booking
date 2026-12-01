import { axiosClient } from '../config/axiosClient';
import { Reservation, ReservationStatus } from '../types';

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

function mapReservation(r: any, fallback?: Partial<Reservation>): Reservation {
  const tableId = r.tableId || r.coffeeTable?.id || fallback?.tableId || 1;
  let rawTableNum =
    r.tableNumber ||
    r.coffeeTable?.tableNumber ||
    r.coffeeTable?.name ||
    fallback?.tableNumber ||
    `B0${tableId}`;
  if (typeof rawTableNum === 'string') {
    rawTableNum = rawTableNum.replace(/^Bàn\s+/i, '').trim();
  }

  const rawTime = r.reservationTime || fallback?.reservationTime || '';
  const hasIsoT = typeof rawTime === 'string' && rawTime.includes('T');
  const reservationDate =
    r.reservationDate ||
    fallback?.reservationDate ||
    (hasIsoT ? rawTime.split('T')[0] : 'Hôm nay');
  const reservationTime =
    !hasIsoT && rawTime
      ? rawTime
      : hasIsoT
      ? rawTime.split('T')[1]?.slice(0, 5) || '09:00'
      : r.timeDisplay || '09:00';

  const rawItems = Array.isArray(r.orderItems)
    ? r.orderItems
    : fallback?.orderItems || [];
  const orderItems = rawItems.map((item: any) =>
    item.menuItem
      ? {
          menuItemId: item.menuItem.id,
          name: item.menuItem.name,
          price: item.menuItem.price,
          quantity: item.quantity || 1,
        }
      : {
          menuItemId: item.menuItemId || item.id || 1,
          name: item.name || 'Món đặt trước',
          price: item.price || 0,
          quantity: item.quantity || 1,
        }
  );

  return {
    id: r.id || Date.now(),
    userId: r.userId ?? fallback?.userId,
    customerName: r.customerName || fallback?.customerName || 'Khách đặt',
    phone: r.phone || r.customerPhone || fallback?.phone || '',
    email: r.email || r.customerEmail || fallback?.email || '',
    tableId,
    tableNumber: rawTableNum || `B0${tableId}`,
    reservationDate,
    reservationTime,
    guestCount: r.guestCount ?? r.guestNumber ?? fallback?.guestCount ?? 2,
    orderItems,
    totalAmount: r.totalAmount ?? fallback?.totalAmount ?? 0,
    depositAmount: r.depositAmount ?? fallback?.depositAmount ?? 50000,
    status: r.status || 'PENDING',
    specialRequests: r.specialRequests || r.note || fallback?.specialRequests || '',
    qrCode: r.qrCode || `PAM-RES-${String(r.id || Date.now()).slice(-4)}`,
    createdAt: r.createdAt || 'Vừa xong',
  };
}

export class ReservationModel {
  static async getAllReservations(userId?: number): Promise<Reservation[]> {
    try {
      const url = userId ? `/reservations?user_id=${userId}` : '/reservations';
      const res = await axiosClient.get(url);
      if (Array.isArray(res.data)) {
        const mapped = res.data.map((r: any) => mapReservation(r));
        if (!userId && mapped.length > 0) {
          MOCK_RESERVATIONS = mapped;
        }
        return mapped;
      }
      return MOCK_RESERVATIONS;
    } catch {
      return userId
        ? MOCK_RESERVATIONS.filter((r) => !r.userId || r.userId === userId)
        : MOCK_RESERVATIONS;
    }
  }

  static async createReservation(data: Partial<Reservation>): Promise<Reservation> {
    try {
      const res = await axiosClient.post('/reservations', data);
      const created = mapReservation(res.data, data);
      MOCK_RESERVATIONS = [created, ...MOCK_RESERVATIONS];
      return created;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      const newRes = mapReservation(
        {
          ...data,
          id: Date.now(),
          status: 'PENDING',
          createdAt: new Date().toLocaleString(),
        },
        data
      );
      MOCK_RESERVATIONS = [newRes, ...MOCK_RESERVATIONS];
      return newRes;
    }
  }

  static async updateStatus(reservationId: number, status: ReservationStatus): Promise<Reservation> {
    try {
      const res = await axiosClient.put(`/reservations/${reservationId}/status`, { status });
      const updated = mapReservation(res.data, { id: reservationId, status });
      MOCK_RESERVATIONS = MOCK_RESERVATIONS.map((r) =>
        r.id === reservationId ? { ...r, status } : r
      );
      return updated;
    } catch (err: any) {
      if (err?.response) {
        throw err;
      }
      let updatedItem: Reservation | undefined;
      MOCK_RESERVATIONS = MOCK_RESERVATIONS.map((r) => {
        if (r.id === reservationId) {
          updatedItem = { ...r, status };
          return updatedItem;
        }
        return r;
      });
      return updatedItem || ({ id: reservationId, status } as Reservation);
    }
  }
}

export default ReservationModel;

