import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('.') && !path.extname(specifier) && context.parentURL) {
      const parentPath = path.dirname(fileURLToPath(context.parentURL));
      const candidateTs = path.resolve(parentPath, `${specifier}.ts`);
      if (existsSync(candidateTs)) {
        return nextResolve(`./${path.relative(parentPath, candidateTs).replace(/\\/g, '/')}`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});

import test from 'node:test';
import assert from 'node:assert/strict';
const {
  HOLD_POLICY_NOTE,
  VN_PHONE_REGEX,
  createIdempotencyKey,
  getReservationStatusText,
  getUpcomingDays,
  validateBookingDateTime,
} = await import('../src/utils/bookingRules.ts');
const {
  buildCalendarMonthGrid,
  formatCreatedAtDisplay,
  formatDateDDMMYYYY,
  formatVnDateHeader,
  getTodayVnYmd,
  shiftYmd,
} = await import('../src/utils/dateTime.ts');
const { generateQrMatrix } = await import('../src/utils/qrCode.ts');

test('validateBookingDateTime rejects past dates, invalid dates, and today past times', () => {
  const now = new Date(2026, 11, 2, 14, 0, 0); // 2026-12-02 14:00 local

  const pastDate = validateBookingDateTime('2026-12-01', '10:00', now);
  assert.equal(pastDate.valid, false);
  assert.equal(pastDate.field, 'date');

  const fakeDate = validateBookingDateTime('2026-02-31', '10:00', now);
  assert.equal(fakeDate.valid, false);
  assert.equal(fakeDate.field, 'date');

  const pastTimeToday = validateBookingDateTime('2026-12-02', '13:59', now);
  assert.equal(pastTimeToday.valid, false);
  assert.equal(pastTimeToday.field, 'time');

  const okToday = validateBookingDateTime('2026-12-02', '14:30', now);
  assert.equal(okToday.valid, true);
  assert.equal(okToday.normalizedTime, '14:30');
});

test('validateBookingDateTime enforces opening hours 07:00 - 22:00 and normalizes HH:MM', () => {
  const now = new Date(2026, 11, 2, 6, 0, 0);

  const tooEarly = validateBookingDateTime('2026-12-03', '06:59', now);
  assert.equal(tooEarly.valid, false);
  assert.equal(tooEarly.field, 'time');

  const tooLate = validateBookingDateTime('2026-12-03', '22:01', now);
  assert.equal(tooLate.valid, false);
  assert.equal(tooLate.field, 'time');

  const openEdge = validateBookingDateTime('2026-12-03', '7:00', now);
  assert.equal(openEdge.valid, true);
  assert.equal(openEdge.normalizedTime, '07:00');

  const closeEdge = validateBookingDateTime('2026-12-03', '22:00', now);
  assert.equal(closeEdge.valid, true);
});

test('status display, VN phone regex, idempotency key, and 15-minute auto-cancel notice text', () => {
  assert.equal(getReservationStatusText('PENDING'), 'Đã gửi yêu cầu, chờ quán duyệt');
  assert.equal(getReservationStatusText('CONFIRMED'), 'Đã xác nhận giữ bàn');
  assert.equal(getReservationStatusText('NO_SHOW'), 'Khách không đến');
  assert.equal(VN_PHONE_REGEX.test('0988776655'), true);
  assert.equal(VN_PHONE_REGEX.test('0123456789'), false);
  assert.notEqual(createIdempotencyKey(), createIdempotencyKey());
  assert.match(HOLD_POLICY_NOTE, /15 phút/);
  assert.match(HOLD_POLICY_NOTE, /tự động hủy/);
  assert.match(HOLD_POLICY_NOTE, /Trống/);
});

test('UTC+7 date helpers handle midnight rollover, date shifting, header formatting, and calendar grid', () => {
  // 16:59 UTC == 23:59 VN (same day), 17:01 UTC == 00:01 VN (next day)
  const beforeMidnightVn = Date.parse('2026-12-01T16:59:00Z');
  const afterMidnightVn = Date.parse('2026-12-01T17:01:00Z');
  assert.equal(getTodayVnYmd(beforeMidnightVn), '2026-12-01');
  assert.equal(getTodayVnYmd(afterMidnightVn), '2026-12-02');

  assert.equal(shiftYmd('2026-12-02', -1), '2026-12-01');
  assert.equal(shiftYmd('2026-12-31', 1), '2027-01-01');
  assert.equal(formatVnDateHeader('2026-12-02'), 'Thứ Tư, 02/12/2026');

  const decCells = buildCalendarMonthGrid(2026, 12);
  // 2026-12-01 is Tuesday => 1 leading empty cell + 31 days + 3 trailing empty cells = 35 cells (5 full weeks)
  assert.equal(decCells.length, 35);
  assert.equal(decCells.length % 7, 0);
  assert.equal(decCells[0].ymd, null);
  assert.equal(decCells[1].ymd, '2026-12-01');
  assert.equal(decCells[31].ymd, '2026-12-31');
  assert.equal(decCells[34].ymd, null);

  // 2026-11-01 is Sunday => 6 leading empty cells + 30 days + 6 trailing empty cells = 42 cells
  const novCells = buildCalendarMonthGrid(2026, 11);
  assert.equal(novCells.length, 42);
  assert.equal(novCells[5].ymd, null);
  assert.equal(novCells[6].ymd, '2026-11-01');
  assert.equal(novCells[35].ymd, '2026-11-30');
  assert.equal(novCells[36].ymd, null);

  // 2021-02-01 is Monday => 0 leading + 28 days + 0 trailing = 28 cells
  const febCells = buildCalendarMonthGrid(2021, 2);
  assert.equal(febCells.length, 28);
  assert.equal(febCells[0].ymd, '2021-02-01');
  assert.equal(febCells[27].ymd, '2021-02-28');

  // Relative "Hôm nay"/"Ngày mai" labels are removed; days always show weekday + dd/MM/yyyy in UTC+7
  const upcoming = getUpcomingDays(3, '2026-12-02');
  assert.equal(upcoming[0].label, 'Thứ 4');
  assert.equal(upcoming[0].ddmmyyyy, '02/12/2026');
  assert.equal(upcoming[1].label, 'Thứ 5');
  assert.equal(upcoming[1].ddmmyyyy, '03/12/2026');
  assert.equal(upcoming.some((d) => /hôm nay|ngày mai/i.test(d.label)), false);

  assert.equal(formatDateDDMMYYYY('2026-12-02'), '02/12/2026');
  assert.equal(formatCreatedAtDisplay('2026-12-01T17:05:00Z'), 'Lúc 00:05 • 02/12/2026');
  assert.equal(formatCreatedAtDisplay('2026-12-02 09:30'), 'Lúc 09:30 • 02/12/2026');
});

test('generateQrMatrix produces valid scannable QR dimensions and finder patterns per order code', () => {
  const mShort = generateQrMatrix('PAM-RES-01308');
  const mOther = generateQrMatrix('PAM-RES-01309');
  const mLong = generateQrMatrix('PAM-RES-1796158474761');

  assert.equal(mShort.length, 21);
  assert.equal(mShort[0].length, 21);
  assert.equal(mLong.length, 25);
  assert.notEqual(JSON.stringify(mShort), JSON.stringify(mOther));

  // Verify 7x7 finder corners + center 3x3 dark square
  for (const [r0, c0] of [
    [0, 0],
    [0, 14],
    [14, 0],
  ]) {
    assert.equal(mShort[r0][c0], true);
    assert.equal(mShort[r0 + 3][c0 + 3], true);
    assert.equal(mShort[r0 + 1][c0 + 1], false);
  }
});
