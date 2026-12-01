import type { ReservationStatus, TableArea } from '../types';
import { formatDateDDMMYYYY, getTodayVnYmd, getVnNowParts, shiftYmd } from './dateTime';

export const OPENING_TIME_STR = '07:00';
export const CLOSING_TIME_STR = '22:00';
export const OPENING_MINUTES = 7 * 60;
export const CLOSING_MINUTES = 22 * 60;
export const GRACE_PERIOD_MINUTES = 15;

export const VN_PHONE_REGEX = /^0(3|5|7|8|9)[0-9]{8}$/;

export const QUICK_BOOKING_TIMES = ['07:30', '08:30', '10:00', '14:00', '17:00', '19:30', '20:30'];

export const HOLD_POLICY_NOTE =
  'Lưu ý: Quán giữ bàn tối đa 15 phút so với giờ hẹn. Nếu sau 15 phút khách chưa tới, đơn sẽ tự động hủy và bàn chuyển về trạng thái Trống.';

export const AREA_LABELS: Record<TableArea, string> = {
  INDOOR: 'Trong nhà',
  OUTDOOR: 'Sân vườn',
  BALCONY: 'Gác lửng / Ban công',
  VIP: 'Phòng VIP',
};

export const getLocalDateString = (d?: Date): string =>
  getTodayVnYmd(d ? d.getTime() : Date.now());

export const getUpcomingDays = (daysCount = 14, baseToday?: string) => {
  const dates = [];
  const dayNames = ['CN', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
  const today = baseToday || getTodayVnYmd();
  for (let i = 0; i < daysCount; i++) {
    const dateStr = shiftYmd(today, i);
    const [y, m, d] = dateStr.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d, 12, 0, 0)).getUTCDay();
    const label = dayNames[weekday];
    const ddmmyyyy = formatDateDDMMYYYY(dateStr);
    dates.push({ dateStr, label, ddmmyyyy, day: d, month: m });
  }
  return dates;
};

export const normalizeTimeInput = (raw: string): string => {
  const clean = (raw || '').trim();
  const m = /^([0-1]?[0-9]|2[0-3]):([0-5][0-9])$/.exec(clean);
  if (!m) return clean;
  return `${String(parseInt(m[1], 10)).padStart(2, '0')}:${m[2]}`;
};

export interface BookingDateTimeCheckResult {
  valid: boolean;
  normalizedDate: string;
  normalizedTime: string;
  field?: 'date' | 'time';
  message: string;
}

export const validateBookingDateTime = (
  dateStr: string,
  timeStr: string,
  now: Date = new Date()
): BookingDateTimeCheckResult => {
  const cleanDate = (dateStr || '').trim();
  const todayStr = getLocalDateString(now);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: (timeStr || '').trim(),
      field: 'date',
      message: `Vui lòng chọn ngày hợp lệ theo định dạng YYYY-MM-DD từ hôm nay (${todayStr}).`,
    };
  }
  const [y, m, d] = cleanDate.split('-').map(Number);
  const checkDate = new Date(y, m - 1, d);
  if (checkDate.getFullYear() !== y || checkDate.getMonth() !== m - 1 || checkDate.getDate() !== d) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: (timeStr || '').trim(),
      field: 'date',
      message: 'Ngày đặt bàn không tồn tại.',
    };
  }
  if (cleanDate < todayStr) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: (timeStr || '').trim(),
      field: 'date',
      message: `Không thể chọn ngày đã qua! Vui lòng chọn từ hôm nay (${todayStr}) trở đi.`,
    };
  }

  const cleanTime = (timeStr || '').trim();
  if (!cleanTime || !/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/.test(cleanTime)) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: cleanTime,
      field: 'time',
      message: 'Vui lòng nhập giờ đến đúng định dạng HH:MM (ví dụ: 09:30 hoặc 14:00).',
    };
  }

  const normTime = normalizeTimeInput(cleanTime);
  const [hh, mm] = normTime.split(':').map(Number);
  const totalMins = hh * 60 + mm;

  if (totalMins < OPENING_MINUTES || totalMins > CLOSING_MINUTES) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: normTime,
      field: 'time',
      message: `Ngoài giờ mở cửa. Quán chỉ phục vụ từ ${OPENING_TIME_STR} đến ${CLOSING_TIME_STR}.`,
    };
  }

  const vnNow = getVnNowParts(now.getTime());
  const nowMins = vnNow.hours * 60 + vnNow.minutes;
  if (cleanDate === todayStr && totalMins < nowMins) {
    return {
      valid: false,
      normalizedDate: cleanDate,
      normalizedTime: normTime,
      field: 'time',
      message: 'Khung giờ này hôm nay đã qua. Vui lòng chọn giờ từ hiện tại trở đi hoặc chọn ngày khác.',
    };
  }

  return { valid: true, normalizedDate: cleanDate, normalizedTime: normTime, message: '' };
};

export const createIdempotencyKey = (): string =>
  `pam-res-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

export const getReservationStatusText = (status?: ReservationStatus | string): string => {
  switch (status) {
    case 'PENDING':
      return 'Đã gửi yêu cầu, chờ quán duyệt';
    case 'CONFIRMED':
      return 'Đã xác nhận giữ bàn';
    case 'COMPLETED':
      return 'Khách đã nhận bàn';
    case 'NO_SHOW':
      return 'Khách không đến';
    case 'CANCELLED':
      return 'Đã hủy';
    case 'REJECTED':
      return 'Bị từ chối';
    default:
      return String(status || 'PENDING');
  }
};
