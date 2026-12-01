import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  TextInput,
  RefreshControl,
  DeviceEventEmitter,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { TableModel, parseTableIdentity, findDuplicateTable, getNextTableCode } from '../../models/TableModel';
import { ReservationModel } from '../../models/ReservationModel';
import {
  buildCalendarMonthGrid,
  formatDateDDMMYYYY,
  formatVnDateHeader,
  getTodayVnYmd,
  getVnNowParts,
  shiftYmd,
} from '../../utils/dateTime';
import { NEW_BOOKING_EVENT } from '../../components/AdminBookingNotifier';
import { getApiErrorMessage } from '../../config/axiosClient';
import {
  CoffeeTable,
  TableStatus,
  TableArea,
  Reservation,
  ReservationStatus,
  TableDayBooking,
} from '../../types';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  AVAILABLE: { label: 'Trống', color: colors.success, bg: colors.successSubtle, icon: 'checkmark-circle' },
  OCCUPIED: { label: 'Có khách', color: colors.danger, bg: colors.dangerSubtle, icon: 'people' },
  RESERVED: { label: 'Đã đặt', color: colors.warning, bg: colors.warningSubtle, icon: 'calendar' },
};

const AREA_META: Record<TableArea, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  INDOOR: { label: 'Trong nhà', icon: 'home-outline' },
  OUTDOOR: { label: 'Sân vườn', icon: 'leaf-outline' },
  BALCONY: { label: 'Gác lửng', icon: 'sunny-outline' },
  VIP: { label: 'Phòng VIP', icon: 'ribbon-outline' },
};

const RES_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  PENDING: { label: 'Chờ duyệt', color: colors.warning, bg: colors.warningSubtle },
  CONFIRMED: { label: 'Đã duyệt', color: colors.success, bg: colors.successSubtle },
  COMPLETED: { label: 'Khách đã đến', color: colors.info, bg: colors.infoSubtle },
  REJECTED: { label: 'Đã từ chối', color: colors.danger, bg: colors.dangerSubtle },
  CANCELLED: { label: 'Đã hủy', color: colors.danger, bg: colors.dangerSubtle },
  NO_SHOW: { label: 'Khách không đến', color: colors.danger, bg: colors.dangerSubtle },
};

// Màn "Đơn Đặt Bàn" không sử dụng trạng thái NO_SHOW
const BOOKING_TAB_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  PENDING: RES_STATUS_CONFIG.PENDING,
  CONFIRMED: RES_STATUS_CONFIG.CONFIRMED,
  COMPLETED: RES_STATUS_CONFIG.COMPLETED,
  REJECTED: RES_STATUS_CONFIG.REJECTED,
  CANCELLED: RES_STATUS_CONFIG.CANCELLED,
};

const CALENDAR_WEEKDAYS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

type TabType = 'tables' | 'bookings';

const confirmAction = (
  title: string,
  message: string,
  confirmText: string,
  onConfirm: () => void
) => {
  if (Platform.OS === 'web') {
    if (typeof window === 'undefined' || window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'Quay lại', style: 'cancel' },
    { text: confirmText, style: 'destructive', onPress: onConfirm },
  ]);
};

export const AdminTablesView: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const initialTab: TabType | undefined = route?.params?.initialTab;
  const [activeTab, setActiveTab] = useState<TabType>(initialTab || 'tables');
  const nameInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab, route?.params]);

  // Ngày đang xem (UTC+7 Việt Nam, đồng bộ cả 2 tab)
  const [todayYmd, setTodayYmd] = useState<string>(() => getTodayVnYmd());
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayVnYmd());
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;

  const isToday = selectedDate === todayYmd;
  const isPastDate = selectedDate < todayYmd;

  // Lịch tháng chọn ngày & tập ngày có đơn đặt bàn
  const [calendarVisible, setCalendarVisible] = useState(false);
  const [calYear, setCalYear] = useState<number>(() => getVnNowParts().year);
  const [calMonth, setCalMonth] = useState<number>(() => getVnNowParts().month);
  const [bookingDateSet, setBookingDateSet] = useState<Set<string>>(() => new Set());

  const [tables, setTables] = useState<CoffeeTable[]>([]);
  const [tableFilter, setTableFilter] = useState<TableStatus | 'ALL'>('ALL');
  const [loadingTables, setLoadingTables] = useState(true);
  const [refreshingTables, setRefreshingTables] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [checkingOutId, setCheckingOutId] = useState<number | null>(null);
  const [busyTableId, setBusyTableId] = useState<number | null>(null);
  const [menuTable, setMenuTable] = useState<CoffeeTable | null>(null);

  // Thao tác theo từng đơn trên thẻ bàn
  const [bookingActionTarget, setBookingActionTarget] = useState<{
    table: CoffeeTable;
    booking: TableDayBooking;
  } | null>(null);
  const [bookingChooserTable, setBookingChooserTable] = useState<CoffeeTable | null>(null);

  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loadingRes, setLoadingRes] = useState(true);
  const [refreshingRes, setRefreshingRes] = useState(false);
  const [approvingId, setApprovingId] = useState<number | null>(null);
  const [resFilter, setResFilter] = useState<ReservationStatus | 'ALL'>('ALL');

  const [modalVisible, setModalVisible] = useState(false);
  const [tableNumber, setTableNumber] = useState('');
  const [tableError, setTableError] = useState('');
  const [capacity, setCapacity] = useState('4');
  const [area, setArea] = useState<TableArea>('INDOOR');
  const [hasSocket, setHasSocket] = useState(true);
  const [isWindow, setIsWindow] = useState(false);
  const [saving, setSaving] = useState(false);

  const loadSeqRef = useRef(0);
  const bookingActionLockRef = useRef<Set<number>>(new Set());

  // Cập nhật todayYmd nếu qua nửa đêm theo giờ UTC+7
  useEffect(() => {
    const timer = setInterval(() => {
      const freshToday = getTodayVnYmd();
      setTodayYmd((prev) => (prev === freshToday ? prev : freshToday));
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (
      (!modalVisible && !menuTable && !calendarVisible && !bookingActionTarget && !bookingChooserTable) ||
      Platform.OS !== 'web' ||
      typeof window === 'undefined'
    ) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModalVisible(false);
        setMenuTable(null);
        setCalendarVisible(false);
        setBookingActionTarget(null);
        setBookingChooserTable(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalVisible, menuTable, calendarVisible, bookingActionTarget, bookingChooserTable]);

  const loadDayData = useCallback(async (targetDate: string, isRefresh = false) => {
    const seq = ++loadSeqRef.current;
    setTodayYmd(getTodayVnYmd());
    if (isRefresh) {
      setRefreshingTables(true);
      setRefreshingRes(true);
    } else {
      setLoadingTables(true);
      setLoadingRes(true);
    }

    try {
      const [tablesData, resData] = await Promise.all([
        TableModel.getAllTables(targetDate),
        ReservationModel.getAllReservations(undefined, targetDate),
      ]);
      if (seq !== loadSeqRef.current) return;
      setTables(tablesData);
      setReservations(resData);
      const hasActiveDayBooking = resData.some(
        (r) => r.status === 'PENDING' || r.status === 'CONFIRMED' || r.status === 'COMPLETED'
      );
      setBookingDateSet((prev) => {
        const next = new Set(prev);
        if (hasActiveDayBooking) next.add(targetDate);
        else next.delete(targetDate);
        return next;
      });
    } finally {
      if (seq === loadSeqRef.current) {
        setLoadingTables(false);
        setLoadingRes(false);
        setRefreshingTables(false);
        setRefreshingRes(false);
      }
    }
  }, []);

  useEffect(() => {
    loadDayData(selectedDate);
  }, [selectedDate, loadDayData]);

  useFocusEffect(
    useCallback(() => {
      loadDayData(selectedDateRef.current);
    }, [loadDayData])
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(NEW_BOOKING_EVENT, () => {
      loadDayData(selectedDateRef.current, true);
    });
    return () => sub.remove();
  }, [loadDayData]);

  const refreshCalendarBookingDates = useCallback(async () => {
    try {
      const allRes = await ReservationModel.getAllReservations();
      const next = new Set<string>();
      for (const r of allRes) {
        if (
          r.reservationDate &&
          (r.status === 'PENDING' || r.status === 'CONFIRMED' || r.status === 'COMPLETED')
        ) {
          next.add(r.reservationDate);
        }
      }
      setBookingDateSet(next);
    } catch {
      // Giữ tập ngày hiện có nếu tạm mất mạng
    }
  }, []);

  useEffect(() => {
    refreshCalendarBookingDates();
  }, [refreshCalendarBookingDates]);

  const handleOpenCalendar = () => {
    const parts = selectedDate.split('-').map(Number);
    if (parts.length === 3 && !Number.isNaN(parts[0]) && !Number.isNaN(parts[1])) {
      setCalYear(parts[0]);
      setCalMonth(parts[1]);
    }
    setCalendarVisible(true);
    refreshCalendarBookingDates();
  };

  const handleShiftCalendarMonth = (delta: number) => {
    let nextM = calMonth + delta;
    let nextY = calYear;
    if (nextM < 1) {
      nextM = 12;
      nextY -= 1;
    } else if (nextM > 12) {
      nextM = 1;
      nextY += 1;
    }
    setCalYear(nextY);
    setCalMonth(nextM);
  };

  const performDeleteTable = async (table: CoffeeTable) => {
    setDeletingId(table.id);
    try {
      await TableModel.deleteTable(table.id);
      await loadDayData(selectedDate, true);
    } catch (err) {
      Alert.alert('Không thể xóa bàn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteTable = (table: CoffeeTable) => {
    const label = table.name && table.name !== table.tableNumber
      ? `${table.tableNumber} (${table.name})`
      : table.tableNumber;
    const statusHint =
      table.status === 'OCCUPIED'
        ? '\nLưu ý: Bàn này hiện đang có khách.'
        : table.status === 'RESERVED'
          ? '\nLưu ý: Bàn này hiện có đơn đặt trong ngày.'
          : '';
    confirmAction('Xác nhận xóa bàn', `Bạn có chắc chắn muốn xóa ${label}?${statusHint}`, 'Xóa bàn', () => {
      performDeleteTable(table);
    });
  };

  const handleGuestLeft = async (table: CoffeeTable) => {
    setCheckingOutId(table.id);
    try {
      await TableModel.updateTableStatus(table.id, 'AVAILABLE');
      await loadDayData(selectedDate, true);
      Alert.alert('Đã trả bàn', `${table.name || table.tableNumber} đã được cập nhật.`);
    } catch (err) {
      Alert.alert('Không thể cập nhật bàn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
    } finally {
      setCheckingOutId(null);
    }
  };

  const runBookingStatusAction = async (
    bookingId: number,
    targetStatus: ReservationStatus,
    table?: CoffeeTable,
    customerLabel?: string,
    slotTime?: string
  ) => {
    if (bookingActionLockRef.current.has(bookingId)) return;
    if (isPastDate) {
      Alert.alert('Chỉ xem lịch sử', 'Không thể thay đổi đơn của ngày đã qua.');
      return;
    }
    bookingActionLockRef.current.add(bookingId);
    if (table) setBusyTableId(table.id);
    setApprovingId(bookingId);
    try {
      await ReservationModel.updateStatus(bookingId, targetStatus, table?.id);
      await loadDayData(selectedDate, true);
      const tableName = table ? (table.name || table.tableNumber) : 'Bàn';
      const slotInfo = slotTime ? ` lúc ${slotTime}` : '';
      const whoInfo = customerLabel ? ` của ${customerLabel}` : '';
      const msgMap: Partial<Record<ReservationStatus, string>> = {
        CONFIRMED: `Đã duyệt đơn${whoInfo}${slotInfo} (${tableName}).`,
        COMPLETED: `Khách${whoInfo} đã đến nhận ${tableName}${slotInfo}.`,
        NO_SHOW: `Đã ghi nhận khách${whoInfo}${slotInfo} không đến.`,
        REJECTED: `Đã từ chối đơn${whoInfo}${slotInfo}.`,
        CANCELLED: `Đã hủy đơn${whoInfo}${slotInfo}.`,
      };
      if (msgMap[targetStatus]) Alert.alert('Cập nhật thành công', msgMap[targetStatus]);
    } catch (err) {
      await loadDayData(selectedDate, true).catch(() => {});
      Alert.alert('Không thể cập nhật đơn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
    } finally {
      bookingActionLockRef.current.delete(bookingId);
      setBusyTableId(null);
      setApprovingId(null);
    }
  };

  const handleBookingAction = (
    booking: Pick<TableDayBooking, 'id' | 'customerName' | 'reservationTime'> & {
      reservationDate?: string;
      tableNumber?: string;
    },
    table: CoffeeTable | undefined,
    targetStatus: ReservationStatus
  ) => {
    if (bookingActionLockRef.current.has(booking.id)) return;
    const slotTimeText = booking.reservationTime || '--:--';
    const slotText = booking.reservationTime ? ` lúc ${booking.reservationTime}` : '';
    const dateFormatted = booking.reservationDate ? formatDateDDMMYYYY(booking.reservationDate) : '';
    const dateSuffix = dateFormatted ? ` ngày ${dateFormatted}` : '';
    const whoText = booking.customerName || 'khách đặt';
    const tableLabel =
      (table?.name && table.name.trim()) ||
      table?.tableNumber ||
      (booking.tableNumber ? `Bàn ${booking.tableNumber}` : 'Chưa rõ bàn');

    if (targetStatus === 'COMPLETED') {
      const realVnToday = getTodayVnYmd();
      const targetBookingDate = booking.reservationDate || selectedDate;
      if (targetBookingDate !== realVnToday) {
        Alert.alert('Chưa tới ngày hẹn', 'Chỉ có thể xác nhận khách đã đến cho đơn của ngày hôm nay.');
        return;
      }
      runBookingStatusAction(booking.id, 'COMPLETED', table, whoText, booking.reservationTime);
      return;
    }
    if (targetStatus === 'NO_SHOW') {
      confirmAction(
        'Xác nhận khách không đến',
        `Đánh dấu đơn${slotText} của ${whoText} là "Khách không đến"?`,
        'Khách không đến',
        () => runBookingStatusAction(booking.id, 'NO_SHOW', table, whoText, booking.reservationTime)
      );
      return;
    }
    if (targetStatus === 'CANCELLED') {
      confirmAction(
        'Xác nhận hủy đơn',
        `Hủy đơn của ${whoText} • ${tableLabel} • Giờ hẹn ${slotTimeText}${dateSuffix}?`,
        'Hủy đơn',
        () => runBookingStatusAction(booking.id, 'CANCELLED', table, whoText, booking.reservationTime)
      );
      return;
    }
    if (targetStatus === 'REJECTED') {
      confirmAction(
        'Xác nhận từ chối đơn',
        `Từ chối đơn của ${whoText} • ${tableLabel} • Giờ hẹn ${slotTimeText}${dateSuffix}?`,
        'Từ chối',
        () => runBookingStatusAction(booking.id, 'REJECTED', table, whoText, booking.reservationTime)
      );
      return;
    }
    runBookingStatusAction(booking.id, targetStatus, table, whoText, booking.reservationTime);
  };

  const handleCreateTable = async () => {
    const rawInput = tableNumber.trim();
    if (!rawInput) {
      const msg = 'Vui lòng nhập mã số bàn (ví dụ: B09, 09, Bàn 09, VIP 01).';
      setTableError(msg);
      nameInputRef.current?.focus();
      Alert.alert('Thiếu mã số bàn', msg);
      return;
    }
    const parsed = parseTableIdentity(rawInput);
    if ('error' in parsed) {
      setTableError(parsed.error);
      nameInputRef.current?.focus();
      Alert.alert('Mã bàn chưa hợp lệ', parsed.error);
      return;
    }
    const duplicate = findDuplicateTable(rawInput, tables);
    if (duplicate) {
      const existingName = duplicate.name || duplicate.tableNumber;
      const msg = `Mã bàn ${parsed.tableNumber} đã tồn tại (${existingName}). Vui lòng chọn mã số khác!`;
      setTableError(msg);
      nameInputRef.current?.focus();
      Alert.alert('Trùng mã số bàn', msg);
      return;
    }
    const parsedCapacity = parseInt(capacity, 10);
    if (!Number.isFinite(parsedCapacity) || parsedCapacity < 1 || parsedCapacity > 30) {
      const msg = 'Sức chứa bàn phải là số nguyên từ 1 đến 30 người.';
      setTableError(msg);
      Alert.alert('Sức chứa chưa hợp lệ', msg);
      return;
    }
    setTableError('');
    setSaving(true);
    try {
      await TableModel.createTable({
        tableNumber: parsed.tableNumber,
        name: parsed.name,
        capacity: parsedCapacity,
        area,
        status: 'AVAILABLE',
        hasPowerOutlet: hasSocket,
        isWindowView: isWindow,
      });
      setModalVisible(false);
      setTableNumber('');
      setCapacity('4');
      setArea('INDOOR');
      setHasSocket(true);
      setIsWindow(false);
      await loadDayData(selectedDate, true);
      Alert.alert('Thêm bàn thành công', `${parsed.tableNumber} (${parsed.name}) đã sẵn sàng phục vụ khách.`);
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Không thể thêm bàn lúc này.');
      setTableError(msg);
      Alert.alert('Không thể thêm bàn', msg);
    } finally {
      setSaving(false);
    }
  };

  const filteredRes = reservations.filter((r) => {
    if (resFilter === 'ALL') return true;
    if (resFilter === 'CANCELLED') {
      return r.status === 'CANCELLED' || r.status === 'REJECTED';
    }
    return r.status === resFilter;
  });
  const pendingCount = reservations.filter(r => r.status === 'PENDING').length;

  const renderDateSelectorBar = () => {
    const isSingleRowDateBar = responsive.width >= 560;
    return (
      <View style={styles.dateBarShell}>
        <View
          style={[
            styles.dateBarInner,
            isSingleRowDateBar && styles.dateBarInnerSingleRow,
            responsive.pageContainerStyle,
            { paddingHorizontal: responsive.horizontalPadding },
          ]}
        >
          <View style={[styles.dateNavGroup, isSingleRowDateBar && styles.dateNavGroupInline]}>
            <Pressable
              onPress={() => setSelectedDate((d) => shiftYmd(d, -1))}
              accessibilityRole="button"
              accessibilityLabel="Ngày trước"
              hitSlop={4}
              style={({ pressed }) => [styles.dateArrowBtn, pressed && styles.pressedSoft]}
            >
              <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
            </Pressable>

            <Pressable
              onPress={handleOpenCalendar}
              accessibilityRole="button"
              accessibilityLabel={`Đang chọn ${formatVnDateHeader(selectedDate)}, bấm để mở lịch`}
              style={({ pressed }) => [styles.dateDisplayBtn, pressed && styles.pressedSoft]}
            >
              <Ionicons name="calendar-outline" size={16} color={colors.primaryDark} />
              <Text style={styles.dateDisplayText}>{formatVnDateHeader(selectedDate)}</Text>
            </Pressable>

            <Pressable
              onPress={() => setSelectedDate((d) => shiftYmd(d, 1))}
              accessibilityRole="button"
              accessibilityLabel="Ngày sau"
              hitSlop={4}
              style={({ pressed }) => [styles.dateArrowBtn, pressed && styles.pressedSoft]}
            >
              <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>

          <View style={[styles.dateTodayRow, isSingleRowDateBar && styles.dateTodayRowInline]}>
            <Pressable
              disabled={isToday}
              onPress={() => setSelectedDate(getTodayVnYmd())}
              accessibilityRole="button"
              accessibilityState={{ disabled: isToday }}
              accessibilityLabel={isToday ? 'Đang xem ngày hôm nay' : 'Hôm nay'}
              style={({ pressed }) => [
                styles.todayBtn,
                isToday ? styles.todayBtnCurrent : styles.todayBtnAction,
                !isToday && pressed && styles.pressedSoft,
              ]}
            >
              <Ionicons
                name={isToday ? 'checkmark-circle-outline' : 'today-outline'}
                size={15}
                color={isToday ? colors.textMuted : colors.textInverse}
              />
              <Text style={[styles.todayBtnText, isToday ? styles.todayBtnTextCurrent : styles.todayBtnTextAction]}>
                {isToday ? 'Hôm nay • Đang xem' : 'Hôm nay'}
              </Text>
            </Pressable>
          </View>
        </View>

        {isPastDate && (
          <View
            style={[
              styles.historyBanner,
              responsive.pageContainerStyle,
              { marginHorizontal: responsive.horizontalPadding },
            ]}
          >
            <Ionicons name="time-outline" size={16} color={colors.textSecondary} />
            <Text style={styles.historyBannerText}>
              Lịch sử ngày {formatDateDDMMYYYY(selectedDate)} • Chỉ xem, không thay đổi trạng thái
            </Text>
          </View>
        )}
      </View>
    );
  };

  const renderTablesTab = () => {
    const counts = {
      ALL: tables.length,
      AVAILABLE: tables.filter(t => t.status === 'AVAILABLE').length,
      OCCUPIED: tables.filter(t => t.status === 'OCCUPIED').length,
      RESERVED: tables.filter(t => t.status === 'RESERVED').length,
    };
    const filterItems: Array<{
      key: TableStatus | 'ALL';
      label: string;
      bg: string;
      text: string;
      activeBg: string;
      activeText: string;
    }> = [
      {
        key: 'ALL',
        label: `Tất cả ${counts.ALL}`,
        bg: colors.surface,
        text: colors.textSecondary,
        activeBg: colors.primaryDark,
        activeText: colors.textInverse,
      },
      {
        key: 'AVAILABLE',
        label: `Trống ${counts.AVAILABLE}`,
        bg: colors.successSubtle,
        text: colors.success,
        activeBg: colors.success,
        activeText: colors.textInverse,
      },
      {
        key: 'OCCUPIED',
        label: `Có khách ${counts.OCCUPIED}`,
        bg: colors.dangerSubtle,
        text: colors.danger,
        activeBg: colors.danger,
        activeText: colors.textInverse,
      },
      {
        key: 'RESERVED',
        label: `Đã đặt ${counts.RESERVED}`,
        bg: colors.warningSubtle,
        text: colors.warning,
        activeBg: colors.warning,
        activeText: colors.textInverse,
      },
    ];
    const filteredTables = tableFilter === 'ALL' ? tables : tables.filter(t => t.status === tableFilter);

    return (
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          responsive.pageContainerStyle,
          { paddingHorizontal: responsive.horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshingTables}
            onRefresh={() => loadDayData(selectedDate, true)}
            colors={[colors.primary]}
          />
        }
      >
        <View style={styles.tableFilterRow}>
          {filterItems.map((f) => {
            const isSelected = tableFilter === f.key;
            return (
              <AnimatedScaleButton
                key={f.key}
                onPress={() => setTableFilter(f.key)}
                selected={isSelected}
                accessibilityRole="tab"
                accessibilityLabel={f.label}
                style={[
                  styles.tableFilterPill,
                  {
                    backgroundColor: isSelected ? f.activeBg : f.bg,
                    borderColor: isSelected
                      ? f.activeBg
                      : f.key === 'ALL'
                        ? colors.borderMedium
                        : f.bg,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.tableFilterText,
                    { color: isSelected ? f.activeText : f.text },
                  ]}
                >
                  {f.label}
                </Text>
              </AnimatedScaleButton>
            );
          })}
        </View>

        {loadingTables ? (
          <View style={styles.loadingStateBox}>
            <ActivityIndicator color={colors.primary} size="large" />
            <Text style={styles.emptyText}>
              Đang tải trạng thái bàn ngày {formatDateDDMMYYYY(selectedDate)}...
            </Text>
          </View>
        ) : tables.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="grid-outline" size={48} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Chưa có bàn nào trong hệ thống</Text>
            <Text style={styles.emptyText}>Nhấn nút dấu cộng ở góc phải trên để tạo bàn đầu tiên.</Text>
          </View>
        ) : filteredTables.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="grid-outline" size={44} color={colors.textMuted} />
            <Text style={styles.emptyTitle}>Không có bàn phù hợp</Text>
            <Text style={styles.emptyText}>
              Ngày {formatDateDDMMYYYY(selectedDate)} chưa có bàn nào ở trạng thái đã chọn.
            </Text>
          </View>
        ) : (
          filteredTables.map((t, i) => {
            const cfg = STATUS_CONFIG[t.status] || STATUS_CONFIG.AVAILABLE;
            const areaInfo = AREA_META[t.area] || AREA_META.INDOOR;
            const tableTitle = t.name && t.name.trim() ? t.name : t.tableNumber;
            const isBusy =
              busyTableId === t.id || checkingOutId === t.id || deletingId === t.id;
            const dayBookings = t.dayBookings || [];

            return (
              <FadeInView key={`${selectedDate}-${t.id}`} delay={i * 20}>
                <View style={styles.tableCard}>
                  {/* Dòng 1: Tên bàn + nhãn trạng thái + nút ⋮ (ẩn nút sửa/xóa khi xem quá khứ) */}
                  <View style={styles.cardTopRow}>
                    <Text style={styles.tableCardName}>{tableTitle}</Text>
                    <View style={styles.cardTopRight}>
                      <View style={[styles.statusPill, { backgroundColor: cfg.bg }]}>
                        <Text style={[styles.statusPillText, { color: cfg.color }]}>{cfg.label}</Text>
                      </View>
                      {!isPastDate && (
                        <AnimatedScaleButton
                          onPress={() => setMenuTable(t)}
                          disabled={isBusy}
                          accessibilityLabel={`Tùy chọn cho ${tableTitle}`}
                          style={styles.moreBtn}
                        >
                          <Ionicons name="ellipsis-vertical" size={18} color={colors.textSecondary} />
                        </AnimatedScaleButton>
                      )}
                    </View>
                  </View>

                  {/* Dòng 2: Vị trí, số chỗ và icon tiện ích ở cuối dòng 2 */}
                  <View style={styles.tableMetaRow}>
                    <Text style={styles.tableCardMeta}>
                      {areaInfo.label} • {t.capacity} chỗ
                    </Text>
                    {t.hasPowerOutlet ? (
                      <View
                        accessible
                        accessibilityLabel="Có ổ cắm điện"
                        style={styles.perkBadge}
                      >
                        <Ionicons name="flash-outline" size={14} color={colors.primaryDark} />
                      </View>
                    ) : null}
                    {t.isWindowView ? (
                      <View
                        accessible
                        accessibilityLabel="View cửa sổ"
                        style={styles.perkBadge}
                      >
                        <Ionicons name="sunny-outline" size={14} color={colors.primaryDark} />
                      </View>
                    ) : null}
                  </View>

                  {/* Thông tin phục vụ hiện tại (chỉ hôm nay nếu Có khách) */}
                  {t.status === 'OCCUPIED' && isToday && (
                    <Text style={styles.tableStatusNote}>
                      {t.occupiedCustomerName ? `Đang phục vụ • ${t.occupiedCustomerName}` : 'Đang phục vụ'}
                    </Text>
                  )}

                  {/* Danh sách khung giờ đặt trong ngày theo thứ tự tăng dần */}
                  {dayBookings.length > 0 && (
                    <View style={styles.dayBookingsWrap}>
                      {dayBookings.map((b) => {
                        const slotLabel = `${b.reservationTime || '--:--'} · ${b.customerName} · ${b.guestCount} người`;
                        const bStatusLabel = b.status === 'PENDING' ? 'Chờ duyệt' : 'Đã duyệt';
                        return !isPastDate ? (
                          <AnimatedScaleButton
                            key={b.id}
                            onPress={() => setBookingActionTarget({ table: t, booking: b })}
                            disabled={isBusy}
                            accessibilityLabel={`Thao tác đơn ${slotLabel}`}
                            style={styles.bookingSlotRow}
                          >
                            <View style={styles.bookingSlotLeft}>
                              <Text style={styles.bookingSlotText}>{slotLabel}</Text>
                              <Text style={styles.bookingSlotStatus}>{bStatusLabel}</Text>
                            </View>
                            <Ionicons name="ellipsis-horizontal" size={18} color={colors.primaryDark} />
                          </AnimatedScaleButton>
                        ) : (
                          <View key={b.id} style={styles.bookingSlotRowStatic}>
                            <Text style={styles.bookingSlotText}>{slotLabel}</Text>
                            <Text style={styles.bookingSlotStatus}>{bStatusLabel}</Text>
                          </View>
                        );
                      })}
                    </View>
                  )}

                  {/* Nút chính (không hiển thị khi xem lịch sử quá khứ) */}
                  {!isPastDate && isToday && t.status === 'OCCUPIED' && (
                    <View style={styles.cardActionWrap}>
                      <AnimatedScaleButton
                        onPress={() => handleGuestLeft(t)}
                        disabled={isBusy}
                        accessibilityLabel={`Khách đã về, trả ${tableTitle} về Trống`}
                        style={styles.primaryActionBtn}
                      >
                        {checkingOutId === t.id ? (
                          <ActivityIndicator size="small" color={colors.primaryDark} />
                        ) : (
                          <Text style={styles.primaryActionBtnText}>Khách đã về</Text>
                        )}
                      </AnimatedScaleButton>
                    </View>
                  )}

                  {!isPastDate && isToday && t.status !== 'OCCUPIED' && dayBookings.length > 0 && (
                    <View style={styles.cardActionWrap}>
                      <AnimatedScaleButton
                        onPress={() => {
                          if (dayBookings.length === 1) {
                            handleBookingAction(dayBookings[0], t, 'COMPLETED');
                          } else {
                            setBookingChooserTable(t);
                          }
                        }}
                        disabled={isBusy}
                        accessibilityLabel={`Xác nhận khách đã đến nhận ${tableTitle}`}
                        style={styles.primaryActionBtn}
                      >
                        {busyTableId === t.id ? (
                          <ActivityIndicator size="small" color={colors.primaryDark} />
                        ) : (
                          <Text style={styles.primaryActionBtnText}>
                            {dayBookings.length === 1
                              ? 'Khách đã đến'
                              : `Khách đã đến (${dayBookings.length} đơn)`}
                          </Text>
                        )}
                      </AnimatedScaleButton>
                    </View>
                  )}
                </View>
              </FadeInView>
            );
          })
        )}
      </ScrollView>
    );
  };

  const renderBookingsTab = () => (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        responsive.pageContainerStyle,
        { paddingHorizontal: responsive.horizontalPadding },
      ]}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshingRes}
          onRefresh={() => loadDayData(selectedDate, true)}
          colors={[colors.primary]}
        />
      }
    >
      <View style={styles.filterRow}>
        {(['ALL', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const).map(s => {
          const isSelected = resFilter === s;
          const label =
            s === 'ALL'
              ? `Tất cả (${reservations.length})`
              : s === 'PENDING'
                ? `Chờ duyệt${pendingCount > 0 ? ` (${pendingCount})` : ''}`
                : s === 'CONFIRMED'
                  ? 'Đã duyệt'
                  : s === 'COMPLETED'
                    ? 'Đã đến'
                    : 'Đã hủy';
          return (
            <AnimatedScaleButton
              key={s}
              onPress={() => setResFilter(s)}
              selected={isSelected}
              accessibilityLabel={`Lọc đơn ${label}`}
              style={[styles.filterChip, isSelected && styles.filterChipActive]}
            >
              <Text style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}>
                {label}
              </Text>
            </AnimatedScaleButton>
          );
        })}
      </View>

      {loadingRes ? (
        <View style={styles.loadingStateBox}>
          <ActivityIndicator color={colors.primary} size="large" />
          <Text style={styles.emptyText}>
            Đang tải đơn đặt bàn ngày {formatDateDDMMYYYY(selectedDate)}...
          </Text>
        </View>
      ) : reservations.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="calendar-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Ngày {formatDateDDMMYYYY(selectedDate)} chưa có đơn nào</Text>
          <Text style={styles.emptyText}>Hãy chuyển ngày khác hoặc kéo xuống để làm mới.</Text>
        </View>
      ) : filteredRes.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="calendar-outline" size={44} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Không có đơn thuộc bộ lọc này</Text>
          <Text style={styles.emptyText}>
            Ngày {formatDateDDMMYYYY(selectedDate)} có {reservations.length} đơn ở các trạng thái khác.
          </Text>
        </View>
      ) : (
        filteredRes.map((r, i) => {
          const rcfg = BOOKING_TAB_STATUS_CONFIG[r.status] || BOOKING_TAB_STATUS_CONFIG.CANCELLED;
          const isApproving = approvingId === r.id;
          const matchedTable = tables.find(tb => tb.id === r.tableId);
          const isBookingToday = r.reservationDate === getTodayVnYmd();
          return (
            <FadeInView key={`${selectedDate}-res-${r.id}`} delay={i * 20}>
              <View style={styles.resCard}>
                <View style={styles.resCardTop}>
                  <View style={styles.resAvatarBox}>
                    <Text style={styles.resAvatarText}>
                      {(r.customerName || 'K').charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={styles.resInfo}>
                    <Text style={styles.resCustName}>{r.customerName || 'Khách hàng'}</Text>
                    <View style={styles.phoneInline}>
                      <Ionicons name="call-outline" size={14} color={colors.textSecondary} />
                      <Text style={styles.resPhone}>{r.phone || 'Chưa cung cấp'}</Text>
                    </View>
                  </View>
                  <View style={[styles.resBadge, { backgroundColor: rcfg.bg }]}>
                    <Text style={[styles.resBadgeText, { color: rcfg.color }]}>{rcfg.label}</Text>
                  </View>
                </View>

                <View style={styles.resMeta}>
                  <View style={styles.resMetaItem}>
                    <Ionicons name="grid-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.resMetaText}>Bàn <Text style={{ fontWeight: '700' }}>{r.tableNumber}</Text></Text>
                  </View>
                  <View style={styles.resMetaItem}>
                    <Ionicons name="people-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.resMetaText}>{r.guestCount} người</Text>
                  </View>
                  <View style={styles.resMetaItem}>
                    <Ionicons name="calendar-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.resMetaText}>
                      {r.reservationDate ? formatDateDDMMYYYY(r.reservationDate) : 'Chưa rõ ngày'}
                    </Text>
                  </View>
                  <View style={styles.resMetaItem}>
                    <Ionicons name="time-outline" size={14} color={colors.textMuted} />
                    <Text style={styles.resMetaText}>{r.reservationTime}</Text>
                  </View>
                </View>

                {r.specialRequests ? (
                  <View style={styles.resNote}>
                    <Ionicons name="chatbubble-ellipses-outline" size={14} color={colors.primaryDark} />
                    <Text style={styles.resNoteText}>{r.specialRequests}</Text>
                  </View>
                ) : null}

                <View style={styles.resFooter}>
                  <Text style={styles.resDepositLabel}>Tạm tính tại quầy</Text>
                  <Text style={styles.resDepositVal}>
                    {(r.totalAmount || 0).toLocaleString('vi-VN')} đ
                  </Text>
                </View>

                {!isPastDate && r.status === 'PENDING' && (
                  <View style={styles.resActions}>
                    {isApproving ? (
                      <ActivityIndicator style={{ flex: 1, minHeight: 44 }} color={colors.primary} />
                    ) : (
                      <>
                        <AnimatedScaleButton
                          style={[styles.approveBtn, styles.resActionItem]}
                          disabled={isApproving}
                          accessibilityLabel={`Phê duyệt đơn của ${r.customerName}`}
                          onPress={() => handleBookingAction(r, matchedTable, 'CONFIRMED')}
                        >
                          <Ionicons name="checkmark-circle-outline" size={18} color={colors.textInverse} />
                          <Text style={styles.approveBtnText}>Phê Duyệt</Text>
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          style={[styles.rejectBtn, styles.resActionItem]}
                          disabled={isApproving}
                          accessibilityLabel={`Từ chối đơn của ${r.customerName}`}
                          onPress={() => handleBookingAction(r, matchedTable, 'REJECTED')}
                        >
                          <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                          <Text style={styles.rejectBtnText}>Từ Chối</Text>
                        </AnimatedScaleButton>
                      </>
                    )}
                  </View>
                )}

                {!isPastDate && r.status === 'CONFIRMED' && (
                  <View style={styles.resActions}>
                    {isApproving ? (
                      <ActivityIndicator style={{ flex: 1, minHeight: 44 }} color={colors.primary} />
                    ) : (
                      <>
                        {isBookingToday && (
                          <AnimatedScaleButton
                            style={[styles.checkinBtn, styles.resActionItem]}
                            disabled={isApproving}
                            accessibilityLabel={`Xác nhận khách ${r.customerName} đã đến nhận bàn`}
                            onPress={() => handleBookingAction(r, matchedTable, 'COMPLETED')}
                          >
                            <Ionicons name="enter-outline" size={18} color={colors.textInverse} />
                            <Text style={styles.approveBtnText}>Đã đến</Text>
                          </AnimatedScaleButton>
                        )}
                        <AnimatedScaleButton
                          style={[styles.rejectBtn, styles.resActionItem]}
                          disabled={isApproving}
                          accessibilityLabel={`Hủy đơn đã duyệt của ${r.customerName}`}
                          onPress={() => handleBookingAction(r, matchedTable, 'CANCELLED')}
                        >
                          <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                          <Text style={styles.rejectBtnText}>Hủy đơn</Text>
                        </AnimatedScaleButton>
                      </>
                    )}
                  </View>
                )}

                {!isPastDate && isBookingToday && r.status === 'COMPLETED' && (() => {
                  const occupiedTable = tables.find(tb => tb.id === r.tableId && tb.status === 'OCCUPIED');
                  if (!occupiedTable) return null;
                  const isCheckingOut = checkingOutId === occupiedTable.id;
                  return (
                    <View style={styles.resActions}>
                      <View style={{ flex: 1 }}>
                        <AnimatedScaleButton
                          style={styles.checkoutResBtn}
                          disabled={isCheckingOut}
                          accessibilityLabel={`Khách đã về, trả bàn ${occupiedTable.tableNumber} về trạng thái Trống`}
                          onPress={() => handleGuestLeft(occupiedTable)}
                        >
                          {isCheckingOut ? (
                            <ActivityIndicator color={colors.success} />
                          ) : (
                            <>
                              <Ionicons name="log-out-outline" size={18} color={colors.success} />
                              <Text style={styles.checkoutResBtnText}>Khách Đã Về • Trả Bàn</Text>
                            </>
                          )}
                        </AnimatedScaleButton>
                      </View>
                    </View>
                  );
                })()}
              </View>
            </FadeInView>
          );
        })
      )}
    </ScrollView>
  );

  const calendarCells = buildCalendarMonthGrid(calYear, calMonth);
  const calendarWeeks: Array<Array<{ ymd: string | null; day: number | null }>> = [];
  for (let i = 0; i < calendarCells.length; i += 7) {
    calendarWeeks.push(calendarCells.slice(i, i + 7));
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.headerShell}>
        <View style={[styles.header, responsive.pageContainerStyle, { paddingHorizontal: responsive.horizontalPadding }]}>
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            accessibilityLabel="Quay lại trang trước"
            style={styles.backBtn}
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <Text accessibilityRole="header" style={styles.headerTitle}>
            {activeTab === 'tables' ? 'Quản Lý Bàn' : 'Đơn Đặt Bàn'}
          </Text>
          {activeTab === 'tables' ? (
            <AnimatedScaleButton
              accessibilityLabel="Thêm bàn mới"
              onPress={() => {
                setTableError('');
                setTableNumber(getNextTableCode(tables));
                setCapacity('4');
                setArea('INDOOR');
                setHasSocket(true);
                setIsWindow(false);
                setModalVisible(true);
              }}
              style={styles.addBtn}
            >
              <Ionicons name="add" size={22} color={colors.textInverse} />
            </AnimatedScaleButton>
          ) : (
            <AnimatedScaleButton
              accessibilityLabel="Làm mới danh sách đơn đặt bàn"
              onPress={() => loadDayData(selectedDate, true)}
              style={styles.refreshBtn}
            >
              <Ionicons name="refresh" size={20} color={colors.textPrimary} />
            </AnimatedScaleButton>
          )}
        </View>
      </View>

      {renderDateSelectorBar()}

      <View style={styles.tabBarShell}>
        <View style={[styles.tabBar, responsive.pageContainerStyle, { paddingHorizontal: responsive.horizontalPadding }]}>
          <View style={{ flex: 1 }}>
            <AnimatedScaleButton
              accessibilityRole="tab"
              selected={activeTab === 'tables'}
              accessibilityLabel={`Tab Bàn, hiện có ${tables.length} bàn`}
              style={[styles.tab, activeTab === 'tables' && styles.tabActive]}
              onPress={() => setActiveTab('tables')}
            >
              <Ionicons name="grid" size={16} color={activeTab === 'tables' ? colors.primaryDark : colors.textMuted} />
              <Text style={[styles.tabText, activeTab === 'tables' && styles.tabTextActive]}>
                Bàn ({tables.length})
              </Text>
            </AnimatedScaleButton>
          </View>
          <View style={{ flex: 1 }}>
            <AnimatedScaleButton
              accessibilityRole="tab"
              selected={activeTab === 'bookings'}
              accessibilityLabel={`Tab Đặt bàn${pendingCount > 0 ? `, ${pendingCount} đơn chờ duyệt` : ''}`}
              style={[styles.tab, activeTab === 'bookings' && styles.tabActive]}
              onPress={() => setActiveTab('bookings')}
            >
              <Ionicons name="calendar" size={16} color={activeTab === 'bookings' ? colors.primaryDark : colors.textMuted} />
              <Text style={[styles.tabText, activeTab === 'bookings' && styles.tabTextActive]}>
                Đặt bàn{pendingCount > 0 ? ` (${pendingCount})` : ''}
              </Text>
            </AnimatedScaleButton>
          </View>
        </View>
      </View>

      {activeTab === 'tables' ? renderTablesTab() : renderBookingsTab()}

      {/* Modal thêm bàn */}
      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { maxWidth: responsive.formMaxWidth + 80, width: '100%', alignSelf: 'center' }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <Text accessibilityRole="header" style={styles.modalTitle}>Thêm Bàn Mới</Text>
              <AnimatedScaleButton
                accessibilityLabel="Đóng hộp thoại thêm bàn"
                onPress={() => setModalVisible(false)}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </AnimatedScaleButton>
            </View>

            <ScrollView
              style={{ flexShrink: 1 }}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalScrollContent}
            >
              <Text style={styles.inputLabel}>Mã số / tên bàn *</Text>
              <TextInput
                ref={nameInputRef}
                accessibilityLabel="Mã số hoặc tên bàn"
                style={[styles.input, tableError ? styles.inputError : null]}
                placeholder="Ví dụ: B09, 09, Bàn 09, VIP 01..."
                placeholderTextColor={colors.textMuted}
                value={tableNumber}
                onChangeText={(val) => {
                  setTableNumber(val);
                  if (tableError) setTableError('');
                }}
              />
              {tableError ? (
                <Text style={styles.fieldErrorText}>{tableError}</Text>
              ) : tableNumber.trim() ? (() => {
                const preview = parseTableIdentity(tableNumber);
                if ('error' in preview) {
                  return <Text style={styles.fieldErrorText}>{preview.error}</Text>;
                }
                const dup = findDuplicateTable(tableNumber, tables);
                if (dup) {
                  return (
                    <Text style={styles.fieldErrorText}>
                      Mã {preview.tableNumber} đã trùng với {dup.name || dup.tableNumber}
                    </Text>
                  );
                }
                return (
                  <Text style={styles.fieldHintSuccessText}>
                    Mã chuẩn hóa: {preview.tableNumber} • {preview.name}
                  </Text>
                );
              })() : null}

              <Text style={styles.inputLabel}>Sức chứa (số người)</Text>
              <TextInput
                accessibilityLabel="Sức chứa số người"
                style={styles.input}
                placeholder="4"
                keyboardType="numeric"
                inputMode="numeric"
                placeholderTextColor={colors.textMuted}
                value={capacity}
                onChangeText={setCapacity}
              />

              <Text style={styles.inputLabel}>Khu vực</Text>
              <View style={styles.areaGrid}>
                {(['INDOOR', 'OUTDOOR', 'BALCONY', 'VIP'] as TableArea[]).map(a => {
                  const meta = AREA_META[a];
                  const isSelected = area === a;
                  return (
                    <AnimatedScaleButton
                      key={a}
                      selected={isSelected}
                      accessibilityLabel={`Khu vực ${meta.label}`}
                      onPress={() => setArea(a)}
                      style={[styles.areaBtn, isSelected && styles.areaBtnActive]}
                    >
                      <Ionicons
                        name={meta.icon}
                        size={16}
                        color={isSelected ? colors.textInverse : colors.textSecondary}
                      />
                      <Text style={[styles.areaBtnText, isSelected && styles.areaBtnTextActive]}>
                        {meta.label}
                      </Text>
                    </AnimatedScaleButton>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Tiện ích đi kèm</Text>
              <View style={styles.toggleRow}>
                <View style={{ flex: 1 }}>
                  <AnimatedScaleButton
                    selected={hasSocket}
                    accessibilityLabel="Tiện ích ổ cắm điện"
                    style={[styles.toggleBtn, hasSocket && styles.toggleBtnActive]}
                    onPress={() => setHasSocket(!hasSocket)}
                  >
                    <Ionicons name={hasSocket ? 'flash' : 'flash-outline'} size={18} color={hasSocket ? colors.textInverse : colors.textSecondary} />
                    <Text style={[styles.toggleBtnText, hasSocket && { color: colors.textInverse }]}>Ổ cắm điện</Text>
                  </AnimatedScaleButton>
                </View>
                <View style={{ flex: 1 }}>
                  <AnimatedScaleButton
                    selected={isWindow}
                    accessibilityLabel="Tiện ích view cửa sổ"
                    style={[styles.toggleBtn, isWindow && styles.toggleBtnActive]}
                    onPress={() => setIsWindow(!isWindow)}
                  >
                    <Ionicons name={isWindow ? 'sunny' : 'sunny-outline'} size={18} color={isWindow ? colors.textInverse : colors.textSecondary} />
                    <Text style={[styles.toggleBtnText, isWindow && { color: colors.textInverse }]}>View cửa sổ</Text>
                  </AnimatedScaleButton>
                </View>
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
              {tableError ? (
                <View style={styles.modalErrorBanner}>
                  <Ionicons name="alert-circle" size={16} color={colors.danger} />
                  <Text style={styles.modalErrorBannerText}>{tableError}</Text>
                </View>
              ) : null}
              <AnimatedScaleButton
                style={styles.submitBtn}
                accessibilityLabel="Lưu và đưa bàn mới vào hoạt động"
                onPress={handleCreateTable}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <>
                    <Ionicons name="add-circle-outline" size={20} color={colors.textInverse} />
                    <Text style={styles.submitBtnText}>Lưu Bàn Mới</Text>
                  </>
                )}
              </AnimatedScaleButton>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Modal chọn ngày trên lịch tháng */}
      <Modal
        visible={calendarVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setCalendarVisible(false)}
      >
        <Pressable
          style={styles.centerModalOverlay}
          onPress={() => setCalendarVisible(false)}
          accessibilityLabel="Đóng hộp lịch"
        >
          <Pressable
            onPress={(e) => {
              e?.stopPropagation?.();
            }}
            style={styles.calendarCard}
          >
            <View style={styles.calendarHeaderRow}>
              <Pressable
                onPress={() => handleShiftCalendarMonth(-1)}
                accessibilityRole="button"
                accessibilityLabel="Tháng trước"
                hitSlop={4}
                style={({ pressed }) => [styles.dateArrowBtn, pressed && styles.pressedSoft]}
              >
                <Ionicons name="chevron-back" size={20} color={colors.textPrimary} />
              </Pressable>
              <Text style={styles.calendarMonthTitle}>
                Tháng {String(calMonth).padStart(2, '0')}/{calYear}
              </Text>
              <Pressable
                onPress={() => handleShiftCalendarMonth(1)}
                accessibilityRole="button"
                accessibilityLabel="Tháng sau"
                hitSlop={4}
                style={({ pressed }) => [styles.dateArrowBtn, pressed && styles.pressedSoft]}
              >
                <Ionicons name="chevron-forward" size={20} color={colors.textPrimary} />
              </Pressable>
            </View>

            <View style={styles.calendarWeekRow}>
              {CALENDAR_WEEKDAYS.map((wd) => (
                <View key={wd} style={styles.calendarWeekdayCell}>
                  <Text numberOfLines={1} style={styles.calendarWeekdayText}>
                    {wd}
                  </Text>
                </View>
              ))}
            </View>

            <View style={styles.calendarGrid}>
              {calendarWeeks.map((week, wIdx) => (
                <View key={`week-${wIdx}`} style={styles.calendarWeekGridRow}>
                  {week.map((cell, cIdx) => {
                    if (!cell.ymd) {
                      return <View key={`empty-${wIdx}-${cIdx}`} style={styles.calendarDayCell} />;
                    }
                    const isSel = cell.ymd === selectedDate;
                    const isCellToday = cell.ymd === todayYmd;
                    const hasBooking = bookingDateSet.has(cell.ymd);
                    return (
                      <Pressable
                        key={cell.ymd}
                        onPress={() => {
                          setSelectedDate(cell.ymd!);
                          setCalendarVisible(false);
                        }}
                        accessibilityRole="button"
                        accessibilityLabel={`Chọn ngày ${formatDateDDMMYYYY(cell.ymd)}`}
                        accessibilityState={{ selected: isSel }}
                        style={({ pressed }) => [styles.calendarDayCell, pressed && styles.pressedSoft]}
                      >
                        <View
                          style={[
                            styles.calendarDayBadge,
                            isCellToday && !isSel && styles.calendarDayToday,
                            isSel && styles.calendarDaySelected,
                          ]}
                        >
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.calendarDayText,
                              isCellToday && !isSel && styles.calendarDayTodayText,
                              isSel && styles.calendarDaySelectedText,
                            ]}
                          >
                            {cell.day}
                          </Text>
                          {hasBooking && (
                            <View
                              style={[
                                styles.calendarBookingDot,
                                isSel && styles.calendarBookingDotSelected,
                              ]}
                            />
                          )}
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>

            <View style={styles.calendarFooter}>
              <Pressable
                onPress={() => {
                  const t = getTodayVnYmd();
                  const parts = t.split('-').map(Number);
                  if (parts.length === 3) {
                    setCalYear(parts[0]);
                    setCalMonth(parts[1]);
                  }
                  setSelectedDate(t);
                  setCalendarVisible(false);
                }}
                accessibilityRole="button"
                accessibilityLabel="Về hôm nay"
                style={({ pressed }) => [styles.calendarTodayBtn, pressed && styles.pressedSoft]}
              >
                <Text style={styles.calendarTodayBtnText}>Về hôm nay</Text>
              </Pressable>
              <Pressable
                onPress={() => setCalendarVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Đóng"
                style={({ pressed }) => [styles.calendarCloseBtn, pressed && styles.pressedSoft]}
              >
                <Text style={styles.calendarCloseBtnText}>Đóng</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal ⋮ menu của thẻ bàn */}
      <Modal
        visible={!!menuTable}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuTable(null)}
      >
        <Pressable style={styles.actionMenuOverlay} onPress={() => setMenuTable(null)}>
          <Pressable
            onPress={() => {}}
            style={[
              styles.actionMenuSheet,
              { paddingBottom: Math.max(insets.bottom, spacing.lg) },
            ]}
          >
            <View style={styles.modalHandle} />
            <View style={styles.actionMenuHeader}>
              <Text style={styles.actionMenuTitle}>
                {menuTable?.name && menuTable.name.trim() ? menuTable.name : menuTable?.tableNumber}
              </Text>
              <AnimatedScaleButton
                onPress={() => setMenuTable(null)}
                accessibilityLabel="Đóng menu tùy chọn"
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </AnimatedScaleButton>
            </View>

            {menuTable && (menuTable.dayBookings || []).length === 1 && (() => {
              const onlyBooking = menuTable.dayBookings![0];
              return (
                <>
                  {isToday && menuTable.status !== 'OCCUPIED' && (
                    <AnimatedScaleButton
                      accessibilityLabel="Khách đã đến"
                      style={styles.actionMenuBtn}
                      onPress={() => {
                        const t = menuTable;
                        setMenuTable(null);
                        handleBookingAction(onlyBooking, t, 'COMPLETED');
                      }}
                    >
                      <Ionicons name="enter-outline" size={20} color={colors.success} />
                      <Text style={[styles.actionMenuBtnText, { color: colors.success }]}>
                        Khách đã đến ({onlyBooking.reservationTime || ''} · {onlyBooking.customerName})
                      </Text>
                    </AnimatedScaleButton>
                  )}
                  <AnimatedScaleButton
                    accessibilityLabel="Khách không đến"
                    style={styles.actionMenuBtn}
                    onPress={() => {
                      const t = menuTable;
                      setMenuTable(null);
                      handleBookingAction(onlyBooking, t, 'NO_SHOW');
                    }}
                  >
                    <Ionicons name="person-remove-outline" size={20} color={colors.warning} />
                    <Text style={[styles.actionMenuBtnText, { color: colors.warning }]}>
                      Khách không đến ({onlyBooking.reservationTime || ''} · {onlyBooking.customerName})
                    </Text>
                  </AnimatedScaleButton>
                  <AnimatedScaleButton
                    accessibilityLabel="Hủy đặt bàn"
                    style={styles.actionMenuBtn}
                    onPress={() => {
                      const t = menuTable;
                      setMenuTable(null);
                      handleBookingAction(onlyBooking, t, 'CANCELLED');
                    }}
                  >
                    <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
                    <Text style={[styles.actionMenuBtnText, { color: colors.danger }]}>
                      Hủy đặt ({onlyBooking.reservationTime || ''} · {onlyBooking.customerName})
                    </Text>
                  </AnimatedScaleButton>
                </>
              );
            })()}

            {menuTable && (menuTable.dayBookings || []).length > 1 && (
              <AnimatedScaleButton
                accessibilityLabel="Chọn đơn để thao tác"
                style={styles.actionMenuBtn}
                onPress={() => {
                  const t = menuTable;
                  setMenuTable(null);
                  setBookingChooserTable(t);
                }}
              >
                <Ionicons name="list-outline" size={20} color={colors.primaryDark} />
                <Text style={styles.actionMenuBtnText}>
                  Chọn đơn thao tác ({menuTable.dayBookings!.length} đơn trong ngày)
                </Text>
              </AnimatedScaleButton>
            )}

            <AnimatedScaleButton
              accessibilityLabel="Xóa bàn"
              style={[styles.actionMenuBtn, styles.actionMenuDangerBtn]}
              onPress={() => {
                if (!menuTable) return;
                const target = menuTable;
                setMenuTable(null);
                handleDeleteTable(target);
              }}
            >
              <Ionicons name="trash-outline" size={20} color={colors.danger} />
              <Text style={[styles.actionMenuBtnText, { color: colors.danger }]}>Xóa bàn</Text>
            </AnimatedScaleButton>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal chọn đúng đơn khi bàn có nhiều đơn trong ngày */}
      <Modal
        visible={!!bookingChooserTable}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingChooserTable(null)}
      >
        <Pressable style={styles.actionMenuOverlay} onPress={() => setBookingChooserTable(null)}>
          <Pressable
            onPress={() => {}}
            style={[styles.actionMenuSheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          >
            <View style={styles.modalHandle} />
            <View style={styles.actionMenuHeader}>
              <Text style={styles.actionMenuTitle}>
                Chọn đơn ({bookingChooserTable?.name || bookingChooserTable?.tableNumber})
              </Text>
              <AnimatedScaleButton
                onPress={() => setBookingChooserTable(null)}
                accessibilityLabel="Đóng danh sách đơn"
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </AnimatedScaleButton>
            </View>
            {(bookingChooserTable?.dayBookings || []).map((b) => (
              <AnimatedScaleButton
                key={b.id}
                style={styles.actionMenuBtn}
                onPress={() => {
                  const tbl = bookingChooserTable!;
                  setBookingChooserTable(null);
                  setBookingActionTarget({ table: tbl, booking: b });
                }}
              >
                <Ionicons name="time-outline" size={20} color={colors.primaryDark} />
                <Text style={styles.actionMenuBtnText}>
                  {b.reservationTime || '--:--'} · {b.customerName} · {b.guestCount} người
                </Text>
                <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
              </AnimatedScaleButton>
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal thao tác cho ĐÚNG ĐƠN đã chọn */}
      <Modal
        visible={!!bookingActionTarget}
        transparent
        animationType="fade"
        onRequestClose={() => setBookingActionTarget(null)}
      >
        <Pressable style={styles.actionMenuOverlay} onPress={() => setBookingActionTarget(null)}>
          <Pressable
            onPress={() => {}}
            style={[styles.actionMenuSheet, { paddingBottom: Math.max(insets.bottom, spacing.lg) }]}
          >
            <View style={styles.modalHandle} />
            <View style={styles.actionMenuHeader}>
              <Text style={styles.actionMenuTitle}>
                {bookingActionTarget?.booking.reservationTime || ''} · {bookingActionTarget?.booking.customerName}
              </Text>
              <AnimatedScaleButton
                onPress={() => setBookingActionTarget(null)}
                accessibilityLabel="Đóng thao tác đơn"
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </AnimatedScaleButton>
            </View>
            {bookingActionTarget && (
              <Text style={styles.bookingActionSub}>
                {bookingActionTarget.table.name || bookingActionTarget.table.tableNumber} •{' '}
                {bookingActionTarget.booking.guestCount} người •{' '}
                {bookingActionTarget.booking.status === 'PENDING' ? 'Chờ duyệt' : 'Đã duyệt'}
              </Text>
            )}

            {bookingActionTarget && isToday && bookingActionTarget.table.status !== 'OCCUPIED' && (
              <AnimatedScaleButton
                style={styles.actionMenuBtn}
                onPress={() => {
                  const target = bookingActionTarget;
                  setBookingActionTarget(null);
                  handleBookingAction(target.booking, target.table, 'COMPLETED');
                }}
              >
                <Ionicons name="enter-outline" size={20} color={colors.success} />
                <Text style={[styles.actionMenuBtnText, { color: colors.success }]}>Khách đã đến</Text>
              </AnimatedScaleButton>
            )}

            {bookingActionTarget && (
              <>
                <AnimatedScaleButton
                  style={styles.actionMenuBtn}
                  onPress={() => {
                    const target = bookingActionTarget;
                    setBookingActionTarget(null);
                    handleBookingAction(target.booking, target.table, 'NO_SHOW');
                  }}
                >
                  <Ionicons name="person-remove-outline" size={20} color={colors.warning} />
                  <Text style={[styles.actionMenuBtnText, { color: colors.warning }]}>Khách không đến</Text>
                </AnimatedScaleButton>
                <AnimatedScaleButton
                  style={[styles.actionMenuBtn, styles.actionMenuDangerBtn]}
                  onPress={() => {
                    const target = bookingActionTarget;
                    setBookingActionTarget(null);
                    handleBookingAction(target.booking, target.table, 'CANCELLED');
                  }}
                >
                  <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
                  <Text style={[styles.actionMenuBtnText, { color: colors.danger }]}>Hủy đặt</Text>
                </AnimatedScaleButton>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerShell: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    ...shadows.soft,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: spacing.sm,
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  refreshBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSubtle },
  addBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryDark, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h2, fontWeight: '800' },
  pressedSoft: { opacity: 0.78 },
  dateBarShell: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingVertical: spacing.xs,
  },
  dateBarInner: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: spacing.xs,
  },
  dateBarInnerSingleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  dateNavGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    gap: spacing.xs,
  },
  dateNavGroupInline: {
    flex: 1,
    width: 'auto',
    minWidth: 0,
  },
  dateArrowBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateDisplayBtn: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dateDisplayText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    flexShrink: 1,
    minWidth: 0,
  },
  dateTodayRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTodayRowInline: {
    width: 'auto',
  },
  todayBtn: {
    minHeight: 44,
    maxWidth: '100%',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  todayBtnAction: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  todayBtnCurrent: {
    backgroundColor: colors.surfaceSubtle,
    borderColor: colors.border,
    opacity: 0.78,
  },
  todayBtnText: { fontSize: 13, lineHeight: 18 },
  todayBtnTextAction: { fontWeight: '700', color: colors.textInverse },
  todayBtnTextCurrent: { fontWeight: '600', color: colors.textMuted },
  historyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    marginTop: spacing.xs,
  },
  historyBannerText: { fontSize: 13, lineHeight: 18, color: colors.textSecondary, flex: 1 },
  tabBarShell: { backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  tabBar: { flexDirection: 'row' },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: { borderBottomColor: colors.primaryDark },
  tabText: { ...typography.caption, fontWeight: '600', color: colors.textMuted },
  tabTextActive: { color: colors.primaryDark, fontWeight: '800' },
  scroll: { paddingTop: spacing.md, paddingBottom: 80 },
  loadingStateBox: { alignItems: 'center', paddingTop: 48, gap: spacing.sm },
  tableFilterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  tableFilterPill: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableFilterText: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  tableCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  cardTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  tableCardName: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.textPrimary,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 80,
  },
  cardTopRight: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  moreBtn: {
    width: 44,
    height: 44,
    minWidth: 44,
    minHeight: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tableMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tableCardMeta: { fontSize: 14, lineHeight: 20, fontWeight: '400', color: colors.textSecondary, flexShrink: 1 },
  perkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.full, flexShrink: 0 },
  statusPillText: { fontSize: 13, lineHeight: 18, fontWeight: '700' },
  tableStatusNote: { fontSize: 14, lineHeight: 20, fontWeight: '400', color: colors.textPrimary, marginTop: 8 },
  dayBookingsWrap: { marginTop: spacing.sm, gap: 6 },
  bookingSlotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
  },
  bookingSlotRowStatic: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    gap: 2,
  },
  bookingSlotLeft: { flex: 1, minWidth: 0, gap: 2 },
  bookingSlotText: { fontSize: 14, lineHeight: 20, fontWeight: '400', color: colors.textPrimary },
  bookingSlotStatus: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: colors.primaryDark },
  cardActionWrap: { marginTop: spacing.md },
  primaryActionBtn: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.borderMedium,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionBtnText: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.textPrimary },
  actionMenuOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  actionMenuSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.md,
  },
  actionMenuHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
  },
  actionMenuTitle: { ...typography.h2, fontWeight: '700', flex: 1, minWidth: 0 },
  bookingActionSub: { fontSize: 14, lineHeight: 20, color: colors.textSecondary, marginBottom: spacing.xs },
  actionMenuBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    marginTop: spacing.sm,
  },
  actionMenuDangerBtn: { backgroundColor: colors.dangerSubtle, borderColor: colors.danger },
  actionMenuBtnText: { fontSize: 15, lineHeight: 22, fontWeight: '700', color: colors.textPrimary, flex: 1 },
  centerModalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing.md,
  },
  calendarCard: {
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    ...shadows.prominent,
  },
  calendarHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  calendarMonthTitle: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.textPrimary,
    textAlign: 'center',
    flex: 1,
  },
  calendarWeekRow: { flexDirection: 'row', width: '100%', marginTop: spacing.xs, marginBottom: 4 },
  calendarWeekdayCell: {
    width: `${100 / 7}%`,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  calendarWeekdayText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: colors.textMuted,
    textAlign: 'center',
  },
  calendarGrid: { width: '100%' },
  calendarWeekGridRow: { flexDirection: 'row', width: '100%' },
  calendarDayCell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarDayBadge: {
    width: '92%',
    aspectRatio: 1,
    borderRadius: radius.full,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  calendarDayToday: { borderWidth: 1.5, borderColor: colors.primaryDark, backgroundColor: colors.primarySubtle },
  calendarDaySelected: { backgroundColor: colors.primaryDark },
  calendarDayText: {
    fontSize: 16,
    lineHeight: 20,
    color: colors.textPrimary,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  calendarDayTodayText: { color: colors.primaryDark, fontWeight: '700' },
  calendarDaySelectedText: { color: colors.textInverse, fontWeight: '700' },
  calendarBookingDot: {
    position: 'absolute',
    bottom: 2,
    alignSelf: 'center',
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.primaryDark,
  },
  calendarBookingDotSelected: {
    backgroundColor: colors.textInverse,
  },
  calendarFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  calendarTodayBtn: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 130,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarTodayBtnText: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.primaryDark, textAlign: 'center' },
  calendarCloseBtn: {
    flexGrow: 1,
    flexShrink: 0,
    flexBasis: 110,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMedium,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarCloseBtnText: { fontSize: 14, lineHeight: 20, fontWeight: '700', color: colors.textPrimary, textAlign: 'center' },
  emptyBox: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing.lg, gap: spacing.xs },
  emptyTitle: { ...typography.bodyLarge, fontWeight: '700', marginTop: spacing.xs, textAlign: 'center' },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },
  filterRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md, flexWrap: 'wrap' },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  filterChipText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  filterChipTextActive: { color: colors.textInverse, fontWeight: '800' },
  resCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  resCardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  resAvatarBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.espresso,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resAvatarText: { color: colors.textInverse, fontWeight: '800', fontSize: 16 },
  resInfo: { flex: 1 },
  resCustName: { ...typography.bodyLarge, fontWeight: '800' },
  phoneInline: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  resPhone: { ...typography.caption, color: colors.textSecondary },
  resBadge: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  resBadgeText: { ...typography.caption, fontWeight: '800' },
  resMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.sm, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  resMetaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  resMetaText: { ...typography.caption, color: colors.textSecondary },
  resNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: spacing.sm, backgroundColor: colors.surfaceSubtle, padding: spacing.sm, borderRadius: radius.sm },
  resNoteText: { ...typography.caption, color: colors.primaryDark, flex: 1 },
  resFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  resDepositLabel: { ...typography.caption, color: colors.textSecondary },
  resDepositVal: { ...typography.bodyLarge, fontWeight: '800', color: colors.primaryDark },
  resActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.md },
  resActionItem: { flexGrow: 1, minWidth: 120, paddingHorizontal: spacing.sm },
  approveBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, minHeight: 44, borderRadius: radius.lg,
    backgroundColor: colors.success,
  },
  approveBtnText: { color: colors.textInverse, fontWeight: '800', fontSize: 14 },
  rejectBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, minHeight: 44, borderRadius: radius.lg,
    backgroundColor: colors.dangerSubtle, borderWidth: 1, borderColor: colors.danger,
  },
  rejectBtnText: { color: colors.danger, fontWeight: '800', fontSize: 14 },
  checkinBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, minHeight: 44, borderRadius: radius.lg,
    backgroundColor: colors.info,
  },
  checkoutResBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.lg,
    backgroundColor: colors.successSubtle,
    borderWidth: 1,
    borderColor: colors.success,
  },
  checkoutResBtnText: {
    color: colors.success,
    fontWeight: '800',
    fontSize: 14,
  },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    maxHeight: '90%',
  },
  modalScrollContent: { paddingBottom: spacing.md },
  modalFooter: {
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  modalErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.dangerSubtle,
    borderRadius: radius.md,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  modalErrorBannerText: { ...typography.caption, color: colors.danger, fontWeight: '700', flex: 1 },
  modalHandle: { width: 40, height: 4, backgroundColor: colors.borderMedium, borderRadius: 2, alignSelf: 'center', marginBottom: spacing.md },
  modalHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.md },
  modalTitle: { ...typography.h2 },
  modalCloseBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  inputLabel: { ...typography.bodySmall, fontWeight: '700', color: colors.textPrimary, marginTop: spacing.md, marginBottom: spacing.xs },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    ...typography.body,
    color: colors.textPrimary,
  },
  inputError: { borderColor: colors.danger, borderWidth: 1.5 },
  fieldErrorText: { ...typography.caption, color: colors.danger, fontWeight: '600', marginTop: 4 },
  fieldHintSuccessText: { ...typography.caption, color: colors.success, fontWeight: '600', marginTop: 4 },
  areaGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  areaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
  },
  areaBtnActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  areaBtnText: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  areaBtnTextActive: { color: colors.textInverse },
  toggleRow: { flexDirection: 'row', gap: spacing.sm },
  toggleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, minHeight: 46, borderRadius: radius.md,
    borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceSubtle,
  },
  toggleBtnActive: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  toggleBtnText: { ...typography.caption, fontWeight: '700', color: colors.textSecondary },
  submitBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, minHeight: 50, borderRadius: radius.lg,
    backgroundColor: colors.primaryDark,
  },
  submitBtnText: { ...typography.bodyLarge, color: colors.textInverse, fontWeight: '800' },
});

export default AdminTablesView;
