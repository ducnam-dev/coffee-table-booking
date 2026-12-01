const pad2 = (n: number): string => (n < 10 ? `0${n}` : String(n));

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const VN_WEEKDAYS = [
  'Chủ Nhật',
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
];

/**
 * Lấy ngày/giờ hiện tại theo đúng múi giờ Việt Nam (UTC+7), độc lập với múi giờ hệ điều hành.
 */
export const getVnNowParts = (nowMs: number = Date.now()) => {
  const shifted = new Date(nowMs + VN_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
};

/**
 * Ngày hôm nay YYYY-MM-DD theo múi giờ Việt Nam (UTC+7).
 */
export const getTodayVnYmd = (nowMs: number = Date.now()): string => {
  const p = getVnNowParts(nowMs);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
};

/**
 * Cộng/trừ số ngày trên lịch YYYY-MM-DD dùng UTC noon (tránh hoàn toàn lỗi lệch ngày quanh nửa đêm/DST).
 */
export const shiftYmd = (ymd: string, deltaDays: number): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return getTodayVnYmd();
  const baseMs = Date.UTC(parseInt(m[1], 10), parseInt(m[2], 10) - 1, parseInt(m[3], 10), 12, 0, 0);
  const next = new Date(baseMs + deltaDays * 24 * 60 * 60 * 1000);
  return `${next.getUTCFullYear()}-${pad2(next.getUTCMonth() + 1)}-${pad2(next.getUTCDate())}`;
};

/**
 * Hiển thị ngày dạng "Thứ Tư, 02/12/2026".
 */
export const formatVnDateHeader = (ymd: string): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return '';
  const y = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const d = parseInt(m[3], 10);
  const weekdayIdx = new Date(Date.UTC(y, mo - 1, d, 12, 0, 0)).getUTCDay();
  return `${VN_WEEKDAYS[weekdayIdx]}, ${pad2(d)}/${pad2(mo)}/${y}`;
};

/**
 * Tạo lưới ô lịch tháng bắt đầu từ Thứ Hai (để chọn ngày trong Modal).
 */
export const buildCalendarMonthGrid = (
  year: number,
  month1Based: number
): Array<{ ymd: string | null; day: number | null }> => {
  const firstWeekday = new Date(Date.UTC(year, month1Based - 1, 1, 12, 0, 0)).getUTCDay();
  const leadingEmpty = firstWeekday === 0 ? 6 : firstWeekday - 1; // T2 = 0 .. CN = 6
  const daysInMonth = new Date(Date.UTC(year, month1Based, 0, 12, 0, 0)).getUTCDate();
  const cells: Array<{ ymd: string | null; day: number | null }> = [];
  for (let i = 0; i < leadingEmpty; i++) {
    cells.push({ ymd: null, day: null });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({ ymd: `${year}-${pad2(month1Based)}-${pad2(d)}`, day: d });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ ymd: null, day: null });
  }
  return cells;
};

const isIsoDateOnly = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s);
const isTimeOnly = (s: string): boolean => /^([01]?\d|2[0-3]):[0-5]\d$/.test(s);

/**
 * Chuyển chuỗi thời điểm createdAt/updatedAt sang epoch milliseconds theo đúng múi giờ.
 * Trả về null nếu thiếu hoặc là chuỗi hiển thị giả ("Vừa xong", "Hôm nay", ...). Không bao giờ tự gán Date.now().
 */
export const parseTimestampMs = (raw?: string | null): number | null => {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s) return null;
  const lower = s.toLowerCase();
  if (lower === 'vừa xong' || lower === 'hôm nay') return null;

  if (s.includes('T') || /(?:Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const parsed = Date.parse(s);
    if (Number.isFinite(parsed)) return parsed;
  }

  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (m) {
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    const hh = parseInt(m[4] || '0', 10);
    const mm = parseInt(m[5] || '0', 10);
    const ss = parseInt(m[6] || '0', 10);
    return Date.UTC(y, mo - 1, d, hh, mm, ss, 0) - VN_OFFSET_MS;
  }

  return null;
};

/**
 * Định dạng YYYY-MM-DD (hoặc ISO datetime) sang dd/MM/yyyy. Trả về '' nếu không có ngày hợp lệ.
 */
export const formatDateDDMMYYYY = (raw?: string | null): string => {
  if (!raw || typeof raw !== 'string') return '';
  const datePart = raw.trim().split(/[T ]/)[0];
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(datePart);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
};

/**
 * Tách chuẩn reservationDate (YYYY-MM-DD) và reservationTime (HH:mm) từ dữ liệu backend (kể cả dữ liệu cũ).
 */
export const extractReservationDateTime = (raw: any): { reservationDate: string; reservationTime: string } => {
  const rawDate = typeof raw?.reservationDate === 'string' ? raw.reservationDate.trim() : '';
  const rawTime = typeof raw?.reservationTime === 'string' ? raw.reservationTime.trim() : '';
  const rawDisplay = typeof raw?.timeDisplay === 'string' ? raw.timeDisplay.trim() : '';

  let dateOut = '';
  let timeOut = '';

  if (isIsoDateOnly(rawDate)) {
    dateOut = rawDate;
  }

  if (rawTime.includes('T')) {
    const [dPart, tPart] = rawTime.split('T');
    if (!dateOut && isIsoDateOnly(dPart)) dateOut = dPart;
    const hhmm = (tPart || '').slice(0, 5);
    if (isTimeOnly(hhmm)) timeOut = hhmm;
  } else {
    const timeMatch = /^([01]?\d|2[0-3]):[0-5]\d/.exec(rawTime);
    if (timeMatch) {
      const [h, m] = timeMatch[0].split(':');
      timeOut = `${pad2(parseInt(h, 10))}:${m}`;
    }
  }

  if (rawDisplay) {
    if (!dateOut) {
      const dateInDisplay = /(\d{4}-\d{2}-\d{2})/.exec(rawDisplay);
      if (dateInDisplay) dateOut = dateInDisplay[1];
    }
    if (!timeOut) {
      const timeInDisplay = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(rawDisplay);
      if (timeInDisplay) timeOut = `${pad2(parseInt(timeInDisplay[1], 10))}:${timeInDisplay[2]}`;
    }
  }

  return { reservationDate: dateOut, reservationTime: timeOut };
};

/**
 * Chuẩn hóa mã bàn và tên hiển thị: không bao giờ lặp "Bàn Bàn 03".
 */
export const formatTableDisplay = (
  rawTableNumber?: string | null,
  rawTableName?: string | null,
  fallbackId?: number
): { code: string; withLabel: string } => {
  const cleanNum = (rawTableNumber || '').trim();
  const cleanName = (rawTableName || '').trim();
  const source = cleanNum || cleanName || (fallbackId ? `B${pad2(fallbackId)}` : 'B01');

  const stdNameMatch = /^bàn\s+0*(\d+)(?:\s+.*)?$/i.exec(source);
  if (stdNameMatch) {
    const code = `B${pad2(parseInt(stdNameMatch[1], 10))}`;
    return { code, withLabel: source };
  }

  if (/^bàn\b/i.test(source)) {
    return { code: source, withLabel: source };
  }

  return { code: source, withLabel: `Bàn ${source}` };
};

/**
 * Định dạng mốc thời gian thực theo múi giờ Việt Nam (UTC+7), luôn hiển thị dd/MM/yyyy.
 */
export const formatCreatedAtDisplay = (createdAt?: string | null, _nowMs?: number): string => {
  const ts = parseTimestampMs(createdAt);
  if (ts === null) return 'Chưa có thời gian tạo';

  const vn = getVnNowParts(ts);
  const hhmm = `${pad2(vn.hours)}:${pad2(vn.minutes)}`;
  const ddmmyyyy = `${pad2(vn.day)}/${pad2(vn.month)}/${vn.year}`;
  return `Lúc ${hhmm} • ${ddmmyyyy}`;
};

/**
 * Ghép chuỗi giờ + ngày đặt bàn dạng "lúc 10:00 ngày 02/12/2026".
 */
export const formatBookingSlotText = (reservationTime?: string | null, reservationDate?: string | null): string => {
  const timeStr = (reservationTime || '').trim();
  const dateStr = formatDateDDMMYYYY(reservationDate);
  if (timeStr && dateStr) return `lúc ${timeStr} ngày ${dateStr}`;
  if (timeStr) return `lúc ${timeStr}`;
  if (dateStr) return `ngày ${dateStr}`;
  return '';
};

/**
 * So sánh 2 mục theo thời điểm tạo thực (createdAt) giảm dần; thiếu createdAt xếp sau; tie-break bằng id giảm dần.
 */
export const compareCreatedAtDesc = (
  aCreatedAt?: string | null,
  aId: number = 0,
  bCreatedAt?: string | null,
  bId: number = 0
): number => {
  const aTs = parseTimestampMs(aCreatedAt);
  const bTs = parseTimestampMs(bCreatedAt);

  if (aTs !== null && bTs === null) return -1;
  if (aTs === null && bTs !== null) return 1;
  if (aTs !== null && bTs !== null && aTs !== bTs) return bTs - aTs;

  return (bId || 0) - (aId || 0);
};

