import { ReservationModel } from '../models/ReservationModel';
import { Reservation, OrderItem, CoffeeTable, AppliedPromotion } from '../types';
import { getApiErrorMessage } from '../config/axiosClient';
import { VN_PHONE_REGEX, validateBookingDateTime } from '../utils/bookingRules';

export interface BookingViewInterface {
  showLoading: (loading: boolean) => void;
  showError: (message: string, statusCode?: number) => void;
  onBookingSuccess: (reservation: Reservation) => void;
}

export class BookingPresenter {
  private view: BookingViewInterface;

  constructor(view: BookingViewInterface) {
    this.view = view;
  }

  calculateTotal(orderItems: OrderItem[]): number {
    return orderItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }

  calculateDeposit(_totalDrinkAmount: number): number {
    // Không thu cọc online; khách thanh toán tại quầy khi đến quán
    return 0;
  }

  async submitReservation(bookingData: {
    userId?: number;
    customerName: string;
    phone: string;
    email?: string;
    selectedTable: CoffeeTable | null;
    reservationDate: string;
    reservationTime: string;
    guestCount: number;
    orderItems: OrderItem[];
    specialRequests?: string;
    promotion?: AppliedPromotion | null;
    idempotencyKey?: string;
  }): Promise<void> {
    const cleanName = bookingData.customerName.trim();
    const cleanPhone = bookingData.phone.replace(/[\s.-]/g, '');

    if (!cleanName) {
      this.view.showError('Vui lòng nhập họ và tên người nhận bàn');
      return;
    }
    if (!cleanPhone) {
      this.view.showError('Vui lòng nhập số điện thoại liên hệ');
      return;
    }
    if (!VN_PHONE_REGEX.test(cleanPhone)) {
      this.view.showError(
        'Số điện thoại không hợp lệ! Vui lòng nhập đúng số điện thoại di động Việt Nam gồm 10 chữ số (bắt đầu bằng 03, 05, 07, 08 hoặc 09).'
      );
      return;
    }

    const dtCheck = validateBookingDateTime(
      bookingData.reservationDate,
      bookingData.reservationTime
    );
    if (!dtCheck.valid) {
      this.view.showError(dtCheck.message);
      return;
    }

    if (!bookingData.selectedTable) {
      this.view.showError('Vui lòng chọn bàn bạn muốn ngồi');
      return;
    }

    if (!bookingData.orderItems || bookingData.orderItems.length === 0) {
      this.view.showError('Đặt bàn bắt buộc phải chọn ít nhất 1 món.');
      return;
    }

    const drinkTotal = this.calculateTotal(bookingData.orderItems);
    const discount = bookingData.promotion ? Math.min(bookingData.promotion.discountAmount, drinkTotal) : 0;
    const deposit = this.calculateDeposit(drinkTotal - discount);

    try {
      this.view.showLoading(true);
      const res = await ReservationModel.createReservation({
        userId: bookingData.userId,
        customerName: cleanName,
        phone: cleanPhone,
        email: bookingData.email,
        tableId: bookingData.selectedTable.id,
        tableNumber: bookingData.selectedTable.tableNumber,
        reservationDate: dtCheck.normalizedDate,
        reservationTime: dtCheck.normalizedTime,
        guestCount: bookingData.guestCount,
        orderItems: bookingData.orderItems,
        promoCode: bookingData.promotion?.code || null,
        discountAmount: discount,
        totalAmount: Math.max(0, drinkTotal - discount),
        depositAmount: deposit,
        specialRequests: bookingData.specialRequests,
        idempotencyKey: bookingData.idempotencyKey,
      });
      this.view.showLoading(false);
      this.view.onBookingSuccess(res);
    } catch (err: any) {
      this.view.showLoading(false);
      const statusCode = err?.response?.status;
      this.view.showError(
        getApiErrorMessage(err, 'Đặt bàn không thành công. Vui lòng kiểm tra kết nối và thử lại!'),
        statusCode
      );
    }
  }
}

export default BookingPresenter;
