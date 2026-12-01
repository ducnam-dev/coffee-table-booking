import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
  KeyboardAvoidingView,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { BookingPresenter, BookingViewInterface } from '../../presenters/BookingPresenter';
import { useAppDispatch, useAppSelector } from '../../store';
import { addReservation, clearCurrentBooking } from '../../store/slices/bookingsSlice';
import { logout, setPendingReturnScreen } from '../../store/slices/authSlice';
import { clearCart } from '../../store/slices/menuSlice';
import { setTables, updateTableStatusInStore } from '../../store/slices/tablesSlice';
import { TableModel } from '../../models/TableModel';
import { PromotionModel } from '../../models/PromotionModel';
import {
  QUICK_BOOKING_TIMES,
  HOLD_POLICY_NOTE,
  createIdempotencyKey,
  getLocalDateString,
  getUpcomingDays,
  validateBookingDateTime,
} from '../../utils/bookingRules';
import { formatDateDDMMYYYY } from '../../utils/dateTime';
import { CoffeeTable, Reservation, Promotion, AppliedPromotion } from '../../types';

const QUICK_TIMES = QUICK_BOOKING_TIMES;

interface BookingViewProps {
  route?: { params?: { preselectedTable?: CoffeeTable } };
  navigation: any;
}

export const BookingView: React.FC<BookingViewProps> = ({ route, navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const user = useAppSelector((state) => state.auth.user);
  const tables = useAppSelector((state) => state.tables.tables);
  const cart = useAppSelector((state) => state.menu.cart);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const sectionY = useRef({ dateTime: 180, table: 520, cart: 720 });
  const nameInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const dateInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const timeInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [customerName, setCustomerName] = useState(user?.fullName || '');
  const [nameError, setNameError] = useState('');
  const [phone, setPhone] = useState(user?.phone || '');
  const [phoneError, setPhoneError] = useState('');
  const [tableError, setTableError] = useState('');
  const [cartError, setCartError] = useState('');

  useEffect(() => {
    if (cart.length > 0 && cartError) setCartError('');
  }, [cart.length, cartError]);

  const handlePhoneChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '').slice(0, 10);
    setPhone(cleaned);
    if (cleaned.length === 10) {
      const vnPhoneRegex = /^0(3|5|7|8|9)[0-9]{8}$/;
      if (!vnPhoneRegex.test(cleaned)) {
        setPhoneError('Đầu số không hợp lệ (cần bắt đầu bằng 03, 05, 07, 08, 09).');
      } else {
        setPhoneError('');
      }
    } else if (cleaned.length > 0 && !cleaned.startsWith('0')) {
      setPhoneError('Số điện thoại phải bắt đầu bằng chữ số 0.');
    } else {
      setPhoneError('');
    }
  };
  const [guestCount, setGuestCount] = useState(2);
  const todayStr = getLocalDateString();
  const upcomingDays = useMemo(() => getUpcomingDays(14, todayStr), [todayStr]);
  const [reservationDate, setReservationDate] = useState(() => getLocalDateString());
  const [dateError, setDateError] = useState('');

  const handleDateSelect = (dateStr: string) => {
    if (dateStr < todayStr) {
      setDateError('Không thể chọn ngày trong quá khứ! Vui lòng chọn từ hôm nay trở đi.');
      return;
    }
    setDateError('');
    setReservationDate(dateStr);
  };

  const handleDateTextChange = (text: string) => {
    setReservationDate(text);
    if (text.length === 10) {
      if (text < todayStr) {
        setDateError('Không thể chọn ngày trong quá khứ! Vui lòng chọn từ hôm nay trở đi.');
      } else {
        setDateError('');
      }
    } else {
      setDateError('');
    }
  };
  const [reservationTime, setReservationTime] = useState('');
  const [timeError, setTimeError] = useState('');

  const handleTimeChange = (text: string) => {
    setReservationTime(text);
    if (text.length >= 4) {
      const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
      if (!timeRegex.test(text.trim())) {
        setTimeError('Định dạng giờ không hợp lệ (ví dụ: 08:30 hoặc 14:00).');
      } else {
        setTimeError('');
      }
    } else {
      setTimeError('');
    }
  };
  const [selectedTable, setSelectedTable] = useState<CoffeeTable | null>(
    route?.params?.preselectedTable || null
  );
  const [specialRequests, setSpecialRequests] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey());

  // Mã khuyến mãi
  const [promoInput, setPromoInput] = useState('');
  const [promoError, setPromoError] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromotion | null>(null);
  const [activePromos, setActivePromos] = useState<Promotion[]>([]);

  useEffect(() => {
    idempotencyKeyRef.current = createIdempotencyKey();
  }, [reservationDate, reservationTime, guestCount, selectedTable?.id, appliedPromo?.code, cart]);

  useEffect(() => {
    PromotionModel.getActivePromotions().then(setActivePromos).catch(() => setActivePromos([]));
  }, []);

  const loadLatestTables = useCallback(async () => {
    setLoadingTables(true);
    try {
      const data = await TableModel.getAllTables();
      dispatch(setTables(data));
      setSelectedTable((prev) => {
        if (!prev) return route?.params?.preselectedTable || null;
        const fresh = data.find((t) => t.id === prev.id);
        return fresh && fresh.status === 'AVAILABLE' ? fresh : null;
      });
    } finally {
      setLoadingTables(false);
    }
  }, [dispatch, route?.params?.preselectedTable]);

  useFocusEffect(
    useCallback(() => {
      loadLatestTables();
    }, [loadLatestTables])
  );

  useEffect(() => {
    const pre = route?.params?.preselectedTable;
    if (pre) {
      if (pre.status === 'AVAILABLE') {
        setSelectedTable(pre);
        setTableError('');
      } else {
        setSelectedTable(null);
        setTableError('Bàn vừa chọn hiện đang có khách hoặc đã được đặt. Vui lòng chọn bàn Trống.');
      }
    }
  }, [route?.params?.preselectedTable]);

  const viewCallbacks: BookingViewInterface = {
    showLoading: (l) => setLoading(l),
    showError: (msg, statusCode) => {
      if (statusCode === 409) {
        idempotencyKeyRef.current = createIdempotencyKey();
        loadLatestTables();
      }
      if (statusCode === 401) {
        Alert.alert('Cần đăng nhập', 'Vui lòng đăng nhập để hoàn tất đặt bàn. Món bạn chọn vẫn được giữ nguyên.', [
          {
            text: 'Đăng nhập ngay',
            onPress: () => {
              dispatch(setPendingReturnScreen('Booking'));
              dispatch(logout());
            },
          },
          { text: 'Đóng', style: 'cancel' },
        ]);
        return;
      }
      Alert.alert('Lỗi đặt bàn', msg);
    },
    onBookingSuccess: (reservation: Reservation) => {
      dispatch(addReservation(reservation));
      if (reservation.tableId) {
        dispatch(updateTableStatusInStore({ tableId: reservation.tableId, status: 'RESERVED' }));
      }
      setSelectedTable(null);
      setTableError('');
      idempotencyKeyRef.current = createIdempotencyKey();
      dispatch(clearCart());
      dispatch(clearCurrentBooking());
      navigation.navigate('BookingDetail', { booking: reservation });
    },
  };

  const presenter = new BookingPresenter(viewCallbacks);

  const drinkTotal = presenter.calculateTotal(cart);
  const discountAmount = appliedPromo ? Math.min(appliedPromo.discountAmount, drinkTotal) : 0;
  const payableTotal = Math.max(0, drinkTotal - discountAmount);

  const applyPromo = async (rawCode: string) => {
    const code = rawCode.trim().toUpperCase();
    setPromoInput(code);
    setPromoError('');
    if (!code) {
      setPromoError('Vui lòng nhập mã khuyến mãi');
      return;
    }
    setApplyingPromo(true);
    try {
      const result = await PromotionModel.validateCode(code, drinkTotal);
      setAppliedPromo(result);
    } catch (err: any) {
      setAppliedPromo(null);
      setPromoError(err?.message || 'Không thể áp dụng mã khuyến mãi');
    } finally {
      setApplyingPromo(false);
    }
  };

  const removePromo = () => {
    setAppliedPromo(null);
    setPromoInput('');
    setPromoError('');
  };

  // Giỏ món thay đổi -> tính lại mức giảm (hoặc gỡ mã nếu không còn đủ điều kiện)
  useEffect(() => {
    if (!appliedPromo) return;
    PromotionModel.validateCode(appliedPromo.code, drinkTotal)
      .then(setAppliedPromo)
      .catch((err: any) => {
        setAppliedPromo(null);
        setPromoError(err?.message || 'Mã khuyến mãi không còn hợp lệ');
      });
  }, [drinkTotal]);

  const availableTables = tables.filter((t) => t.status === 'AVAILABLE');

  const insets = useSafeAreaInsets();

  const handleValidateAndSubmit = () => {
    if (!user) {
      Alert.alert('Cần đăng nhập', 'Vui lòng đăng nhập để đặt bàn. Món bạn đã chọn vẫn được giữ nguyên.', [
        {
          text: 'Đăng nhập',
          onPress: () => {
            dispatch(setPendingReturnScreen('Booking'));
            dispatch(logout());
          },
        },
        { text: 'Hủy', style: 'cancel' },
      ]);
      return;
    }

    let firstInvalid: 'name' | 'phone' | 'date' | 'time' | 'table' | 'cart' | null = null;
    if (!customerName.trim()) {
      setNameError('Vui lòng nhập họ và tên người nhận bàn.');
      firstInvalid = 'name';
    } else {
      setNameError('');
    }
    const vnPhoneRegex = /^0(3|5|7|8|9)[0-9]{8}$/;
    if (!vnPhoneRegex.test(phone.trim())) {
      setPhoneError('Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.');
      if (!firstInvalid) firstInvalid = 'phone';
    } else {
      setPhoneError('');
    }
    const dtCheck = validateBookingDateTime(reservationDate, reservationTime);
    if (!dtCheck.valid) {
      if (dtCheck.field === 'date') {
        setDateError(dtCheck.message);
        setTimeError('');
      } else {
        setDateError('');
        setTimeError(dtCheck.message);
      }
      if (!firstInvalid) firstInvalid = dtCheck.field;
    } else {
      setDateError('');
      setTimeError('');
    }
    if (!selectedTable) {
      setTableError('Vui lòng chọn một bàn còn trống trước khi xác nhận.');
      if (!firstInvalid) firstInvalid = 'table';
    } else {
      setTableError('');
    }
    if (cart.length === 0) {
      setCartError('Đặt bàn bắt buộc phải chọn ít nhất 1 món.');
      if (!firstInvalid) firstInvalid = 'cart';
    } else {
      setCartError('');
    }

    if (firstInvalid === 'name') {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      nameInputRef.current?.focus();
      Alert.alert('Thiếu thông tin', 'Vui lòng nhập họ và tên người nhận bàn.');
      return;
    }
    if (firstInvalid === 'phone') {
      scrollRef.current?.scrollTo({ y: 80, animated: true });
      phoneInputRef.current?.focus();
      Alert.alert('Số điện thoại chưa hợp lệ', 'Vui lòng nhập số điện thoại Việt Nam gồm 10 chữ số (03, 05, 07, 08, 09).');
      return;
    }
    if (firstInvalid === 'date') {
      scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current.dateTime - 16), animated: true });
      dateInputRef.current?.focus();
      Alert.alert('Ngày đặt bàn chưa hợp lệ', dtCheck.valid ? `Vui lòng chọn ngày từ hôm nay (${todayStr}).` : dtCheck.message);
      return;
    }
    if (firstInvalid === 'time') {
      scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current.dateTime - 16), animated: true });
      timeInputRef.current?.focus();
      Alert.alert('Khung giờ chưa hợp lệ', dtCheck.valid ? 'Vui lòng chọn giờ mở cửa 07:00 - 22:00.' : dtCheck.message);
      return;
    }
    if (firstInvalid === 'table') {
      scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current.table - 16), animated: true });
      Alert.alert(
        'Chưa chọn bàn',
        availableTables.length === 0
          ? 'Hiện chưa có bàn trống khả dụng. Vui lòng thử tải lại danh sách bàn ở mục 3.'
          : 'Vui lòng chọn một bàn còn trống ở mục 3 trước khi xác nhận.'
      );
      return;
    }
    if (firstInvalid === 'cart') {
      scrollRef.current?.scrollTo({ y: Math.max(0, sectionY.current.cart - 16), animated: true });
      Alert.alert('Chưa chọn món', 'Đặt bàn bắt buộc phải chọn ít nhất 1 món đồ uống trước khi xác nhận.');
      return;
    }

    presenter.submitReservation({
      userId: user?.id,
      customerName,
      phone,
      email: user?.email,
      selectedTable,
      reservationDate,
      reservationTime,
      guestCount,
      orderItems: cart,
      specialRequests,
      promotion: appliedPromo,
      idempotencyKey: idempotencyKeyRef.current,
    });
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          {
            paddingHorizontal: responsive.horizontalPadding,
            paddingTop: Math.max(insets.top, 16) + spacing.xs,
            paddingBottom: 170,
          },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.headerTitle} accessibilityRole="header">Đặt Bàn Thưởng Thức</Text>
          <Text style={styles.headerSub}>
            {HOLD_POLICY_NOTE}
          </Text>
        </View>

        {/* 1. Contact Information */}
        <View style={styles.sectionWrap}>
          <Text style={styles.sectionHeading}>1. Thông Tin Khách Hàng</Text>
          <BentoCard variant="elevated" padding="md">
            <Text nativeID="booking-name-label" style={styles.label}>Họ và tên người nhận bàn *</Text>
            <TextInput
              ref={nameInputRef}
              style={[styles.input, nameError ? styles.inputError : null]}
              value={customerName}
              onChangeText={(t) => {
                setCustomerName(t);
                if (nameError) setNameError('');
              }}
              placeholder="Nhập họ và tên..."
              placeholderTextColor={colors.textMuted}
              autoComplete="name"
              accessibilityLabelledBy="booking-name-label"
            />
            {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}

            <Text nativeID="booking-phone-label" style={[styles.label, { marginTop: spacing.md }]}>Số điện thoại liên hệ *</Text>
            <TextInput
              ref={phoneInputRef}
              style={[styles.input, phoneError ? styles.inputError : null]}
              value={phone}
              onChangeText={handlePhoneChange}
              placeholder="Ví dụ: 0901234567"
              placeholderTextColor={colors.textMuted}
              keyboardType="phone-pad"
              inputMode="tel"
              autoComplete="tel"
              maxLength={10}
              accessibilityLabelledBy="booking-phone-label"
            />
            {phoneError ? (
              <Text style={styles.errorText}>{phoneError}</Text>
            ) : (
              <Text style={styles.phoneHint}>Quy tắc: 10 chữ số (bắt đầu bằng 03, 05, 07, 08, 09)</Text>
            )}
          </BentoCard>
        </View>

        {/* 2. Date, Time & Guests */}
        <View
          style={styles.sectionWrap}
          onLayout={(e) => {
            sectionY.current.dateTime = e.nativeEvent.layout.y;
          }}
        >
          <Text style={styles.sectionHeading}>2. Thời Gian & Số Lượng Khách</Text>
          <BentoCard variant="elevated" padding="md">
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Số người tham gia:</Text>
              <View style={styles.guestCounter}>
                <AnimatedScaleButton
                  onPress={() => setGuestCount(Math.max(1, guestCount - 1))}
                  style={styles.counterBtn}
                  accessibilityLabel="Giảm số khách"
                >
                  <Ionicons name="remove" size={18} color={colors.textPrimary} />
                </AnimatedScaleButton>
                <Text style={styles.guestValue}>{guestCount} người</Text>
                <AnimatedScaleButton
                  onPress={() => setGuestCount(guestCount + 1)}
                  style={styles.counterBtn}
                  accessibilityLabel="Tăng số khách"
                >
                  <Ionicons name="add" size={18} color={colors.textPrimary} />
                </AnimatedScaleButton>
              </View>
            </View>

            <View style={styles.dateHeaderRow}>
              <Text style={styles.label}>Ngày đặt bàn: *</Text>
              <View style={styles.selectedDateBadge}>
                <Ionicons name="calendar" size={13} color={colors.primaryDark} />
                <Text style={styles.selectedDateBadgeText}>
                  {formatDateDDMMYYYY(reservationDate) || reservationDate}
                </Text>
              </View>
            </View>

            {/* Quick date selector chips */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              {...(Platform.OS === 'web'
                ? {
                    onWheel: (e: any) => {
                      if (e.deltaY !== 0 && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
                        e.currentTarget.scrollLeft += e.deltaY;
                      }
                    },
                  }
                : {})}
              contentContainerStyle={styles.dateScroll}
            >
              {upcomingDays.map((item) => {
                const isSelected = reservationDate === item.dateStr;
                return (
                  <AnimatedScaleButton
                    key={item.dateStr}
                    onPress={() => handleDateSelect(item.dateStr)}
                    style={[styles.dateChip, isSelected && styles.dateChipActive]}
                    accessibilityLabel={`Chọn ngày ${item.label}, ${item.ddmmyyyy}`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text style={[styles.dateChipDay, isSelected && styles.dateChipDayActive]}>
                      {item.label}
                    </Text>
                    <Text style={[styles.dateChipDate, isSelected && styles.dateChipDateActive]}>
                      {item.ddmmyyyy}
                    </Text>
                  </AnimatedScaleButton>
                );
              })}
            </ScrollView>

            <View style={styles.customDateRow}>
              <Text nativeID="booking-date-label" style={styles.customTimeLabel}>Hoặc nhập ngày khác (YYYY-MM-DD):</Text>
              <TextInput
                ref={dateInputRef}
                style={[styles.customTimeInput, dateError ? styles.inputError : null]}
                value={reservationDate}
                onChangeText={handleDateTextChange}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={colors.textMuted}
                maxLength={10}
                accessibilityLabelledBy="booking-date-label"
              />
              {dateError ? (
                <Text style={styles.errorText}>{dateError}</Text>
              ) : (
                <Text style={styles.phoneHint}>
                  Chỉ nhận đặt từ {formatDateDDMMYYYY(todayStr)} trở đi
                </Text>
              )}
            </View>

            <Text nativeID="booking-time-label" style={[styles.label, { marginTop: spacing.md }]}>Khung giờ đến: *</Text>
            <View style={styles.quickTimeRow}>
              {QUICK_TIMES.map((t) => {
                const isSelected = reservationTime.trim() === t;
                return (
                  <AnimatedScaleButton
                    key={t}
                    onPress={() => handleTimeChange(t)}
                    style={[styles.quickTimeChip, isSelected && styles.quickTimeChipActive]}
                    accessibilityLabel={`Chọn giờ ${t}`}
                    accessibilityState={{ selected: isSelected }}
                  >
                    <Text style={[styles.quickTimeText, isSelected && styles.quickTimeTextActive]}>{t}</Text>
                  </AnimatedScaleButton>
                );
              })}
            </View>
            <TextInput
              ref={timeInputRef}
              style={[styles.input, timeError ? styles.inputError : null]}
              value={reservationTime}
              onChangeText={handleTimeChange}
              placeholder="Hoặc nhập giờ khác (ví dụ: 08:30, 14:15)"
              placeholderTextColor={colors.textMuted}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              accessibilityLabelledBy="booking-time-label"
            />
            {timeError ? (
              <Text style={styles.errorText}>{timeError}</Text>
            ) : (
              <Text style={styles.phoneHint}>Chọn nhanh ở trên hoặc nhập giờ:phút (ví dụ: 08:30)</Text>
            )}
          </BentoCard>
        </View>

        {/* 3. Table Choice */}
        <View
          style={styles.sectionWrap}
          onLayout={(e) => {
            sectionY.current.table = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.rowBetween}>
            <Text style={styles.sectionHeading}>3. Chọn Bàn Trống</Text>
            <AnimatedScaleButton
              onPress={() => navigation.navigate('Tables')}
              style={styles.sectionActionBtn}
              accessibilityLabel="Xem sơ đồ bàn chi tiết"
            >
              <Text style={styles.viewMapText}>Xem sơ đồ</Text>
            </AnimatedScaleButton>
          </View>

          {availableTables.length === 0 ? (
            <BentoCard variant="elevated" padding="md">
              <View style={styles.emptyTableBox}>
                <Ionicons name="cafe-outline" size={24} color={colors.textMuted} />
                <Text style={styles.emptyTableText}>
                  {loadingTables
                    ? 'Đang tải danh sách bàn trống...'
                    : 'Hiện chưa có bàn trống nào khả dụng.'}
                </Text>
                {!loadingTables && (
                  <AnimatedScaleButton
                    onPress={loadLatestTables}
                    style={styles.retryTableBtn}
                    accessibilityLabel="Tải lại danh sách bàn"
                  >
                    <Text style={styles.retryTableBtnText}>Tải lại bàn</Text>
                  </AnimatedScaleButton>
                )}
              </View>
            </BentoCard>
          ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            {...(Platform.OS === 'web'
              ? {
                  onWheel: (e: any) => {
                    if (e.deltaY !== 0 && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
                      e.currentTarget.scrollLeft += e.deltaY;
                    }
                  },
                }
              : {})}
            contentContainerStyle={styles.tableScroll}
          >
            {availableTables.map((t) => {
              const isSelected = selectedTable?.id === t.id;
              return (
                <AnimatedScaleButton
                  key={t.id}
                  onPress={() => {
                    setSelectedTable(t);
                    setTableError('');
                  }}
                  style={[styles.tableChoiceCard, isSelected && styles.tableChoiceCardActive]}
                  accessibilityLabel={`Chọn bàn ${t.tableNumber || t.id}, sức chứa ${t.capacity || (t as any).seats || 4} chỗ`}
                  accessibilityState={{ selected: isSelected }}
                >
                  <View style={[styles.tableNumberBox, isSelected && styles.tableNumberBoxActive]}>
                    <Text style={[styles.tableNumberBoxText, isSelected && styles.tableNumberBoxTextActive]}>
                      {t.tableNumber || `B0${t.id}`}
                    </Text>
                  </View>
                  <Text style={styles.tableChoiceCap}>{t.capacity || (t as any).seats || 4} chỗ</Text>
                  <Text style={styles.tableChoiceArea} numberOfLines={1} ellipsizeMode="tail">
                    {t.name || t.area}
                  </Text>
                </AnimatedScaleButton>
              );
            })}
          </ScrollView>
          )}
          {tableError ? <Text style={styles.errorText}>{tableError}</Text> : null}
        </View>

        {/* 4. Pre-ordered Drinks */}
        <View
          style={styles.sectionWrap}
          onLayout={(e) => {
            sectionY.current.cart = e.nativeEvent.layout.y;
          }}
        >
          <View style={styles.rowBetween}>
            <Text style={styles.sectionHeading}>4. Món Đặt Trước * ({cart.length})</Text>
            <AnimatedScaleButton
              style={styles.sectionActionBtn}
              accessibilityLabel="Thêm món đặt trước từ thực đơn"
              onPress={() =>
                navigation.navigate('CustomerTabs', {
                  screen: 'Menu',
                  params: { fromBooking: true },
                })
              }
            >
              <Text style={styles.viewMapText}>+ Thêm món</Text>
            </AnimatedScaleButton>
          </View>

          <BentoCard variant="elevated" padding="md">
            {cart.length === 0 ? (
              <View style={styles.emptyCartBox}>
                <Ionicons name="cafe-outline" size={32} color={colors.textMuted} />
                <Text style={styles.emptyCartText}>Chưa chọn món nước nào (bắt buộc ít nhất 1 món)</Text>
                <AnimatedScaleButton
                  onPress={() =>
                    navigation.navigate('CustomerTabs', {
                      screen: 'Menu',
                      params: { fromBooking: true },
                    })
                  }
                  style={styles.pickDrinkBtn}
                  accessibilityLabel="Mở thực đơn để chọn món"
                >
                  <Text style={styles.pickDrinkBtnText}>Chọn món ngay</Text>
                </AnimatedScaleButton>
              </View>
            ) : (
              <View style={styles.cartList}>
                {cart.map((item, idx) => (
                  <View key={idx} style={styles.cartItemRow}>
                    <View style={styles.cartItemLeft}>
                      <Text style={styles.cartItemName} numberOfLines={2}>
                        {item.name}
                      </Text>
                      <Text style={styles.cartItemSub}>
                        Số lượng: {item.quantity} x {item.price.toLocaleString('vi-VN')} đ
                      </Text>
                    </View>
                    <Text style={styles.cartItemPrice}>
                      {(item.price * item.quantity).toLocaleString('vi-VN')} đ
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </BentoCard>
          {cartError ? <Text style={styles.errorText}>{cartError}</Text> : null}
        </View>

        {/* 5. Special Notes */}
        <View style={styles.sectionWrap}>
          <Text nativeID="booking-notes-label" style={styles.sectionHeading}>5. Ghi Chú Đặc Biệt (Tùy chọn)</Text>
          <BentoCard variant="elevated" padding="md">
            <TextInput
              style={styles.textArea}
              value={specialRequests}
              onChangeText={setSpecialRequests}
              placeholder="Ví dụ: Bàn yên tĩnh để học bài, cần ổ cắm sạc laptop, chuẩn bị bánh sinh nhật..."
              placeholderTextColor={colors.textMuted}
              multiline
              numberOfLines={3}
              accessibilityLabelledBy="booking-notes-label"
            />
          </BentoCard>
        </View>

        {/* 6. Promotion Code */}
        <View style={styles.sectionWrap}>
          <Text nativeID="booking-promo-label" style={styles.sectionHeading}>6. Mã Khuyến Mãi</Text>
          <BentoCard variant="elevated" padding="md">
            {appliedPromo ? (
              <View style={styles.promoApplied}>
                <Ionicons name="pricetag" size={20} color={colors.success} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.promoAppliedCode}>{appliedPromo.code}</Text>
                  <Text style={styles.promoAppliedDesc}>
                    {appliedPromo.title} • Giảm {appliedPromo.discountAmount.toLocaleString('vi-VN')} đ
                  </Text>
                </View>
                <AnimatedScaleButton
                  onPress={removePromo}
                  style={styles.promoRemoveBtn}
                  accessibilityLabel={`Gỡ mã khuyến mãi ${appliedPromo.code}`}
                >
                  <Text style={styles.promoRemoveText}>Gỡ</Text>
                </AnimatedScaleButton>
              </View>
            ) : (
              <>
                <View style={styles.promoRow}>
                  <TextInput
                    style={[styles.input, styles.promoInput, promoError ? styles.promoInputError : null]}
                    value={promoInput}
                    onChangeText={(t) => {
                      setPromoInput(t.toUpperCase());
                      if (promoError) setPromoError('');
                    }}
                    placeholder="Nhập mã, VD: PAMWELCOME"
                    placeholderTextColor={colors.textMuted}
                    autoCapitalize="characters"
                    autoCorrect={false}
                    returnKeyType="done"
                    onSubmitEditing={() => applyPromo(promoInput)}
                    accessibilityLabelledBy="booking-promo-label"
                  />
                  <AnimatedScaleButton
                    onPress={() => applyPromo(promoInput)}
                    style={styles.promoApplyBtn}
                    disabled={applyingPromo}
                    accessibilityLabel="Áp dụng mã khuyến mãi"
                  >
                    {applyingPromo ? (
                      <ActivityIndicator color={colors.textInverse} size="small" />
                    ) : (
                      <Text style={styles.promoApplyText}>Áp dụng</Text>
                    )}
                  </AnimatedScaleButton>
                </View>
                {promoError ? <Text style={styles.promoErrorText}>{promoError}</Text> : null}

                {activePromos.length > 0 && (
                  <View style={styles.promoList}>
                    <Text style={styles.promoListTitle}>Mã đang có:</Text>
                    {activePromos.map((p) => {
                      const enough = drinkTotal >= (p.minOrderValue || 0);
                      return (
                        <AnimatedScaleButton
                          key={p.id}
                          onPress={() => applyPromo(p.code)}
                          style={[styles.promoChip, !enough && styles.promoChipDisabled]}
                          accessibilityLabel={`Áp dụng mã ${p.code}, giảm ${p.discountPercent}%`}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={styles.promoChipCode}>{p.code} • -{p.discountPercent}%</Text>
                            <Text style={styles.promoChipDesc} numberOfLines={2}>
                              {p.minOrderValue
                                ? `Món đặt trước từ ${p.minOrderValue.toLocaleString('vi-VN')} đ`
                                : 'Không yêu cầu tối thiểu'}
                              {p.maxDiscount ? ` • Giảm tối đa ${p.maxDiscount.toLocaleString('vi-VN')} đ` : ''}
                            </Text>
                          </View>
                          <Text style={[styles.promoChipAction, !enough && { color: colors.textMuted }]}>
                            {enough ? 'Dùng' : 'Chưa đủ'}
                          </Text>
                        </AnimatedScaleButton>
                      );
                    })}
                  </View>
                )}
                <Text style={styles.promoHint}>
                  * Mã giảm giá áp dụng trên tiền món đặt trước ở mục 4.
                </Text>
              </>
            )}
          </BentoCard>
        </View>

        {/* Pre-order Payment Summary */}
        <View style={styles.sectionWrap}>
          <BentoCard variant="amber" padding="lg">
            <Text style={styles.summaryTitle}>Tạm Tính Món Đặt Trước & Thanh Toán</Text>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Phí đặt bàn giữ chỗ:</Text>
              <Text style={[styles.summaryVal, { color: colors.success }]}>Miễn phí (0 đ)</Text>
            </View>
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Tạm tính món đặt trước ({cart.length} món):</Text>
              <Text style={styles.summaryVal}>{drinkTotal.toLocaleString('vi-VN')} đ</Text>
            </View>
            {discountAmount > 0 && (
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { color: colors.success }]}>
                  Giảm giá ({appliedPromo?.code}):
                </Text>
                <Text style={[styles.summaryVal, { color: colors.success }]}>
                  -{discountAmount.toLocaleString('vi-VN')} đ
                </Text>
              </View>
            )}
            <View style={styles.summaryDivider} />
            <View style={styles.summaryRow}>
              <Text style={styles.summaryTotalLabel}>Tạm tính thanh toán tại quầy:</Text>
              <Text style={styles.summaryTotalVal}>{payableTotal.toLocaleString('vi-VN')} đ</Text>
            </View>
            <Text style={styles.summaryNote}>
              * Không cần thanh toán hay đặt cọc trước trên app. Bạn thanh toán trực tiếp tại quầy khi đến quán.
            </Text>
          </BentoCard>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action */}
      <View style={styles.bottomBarOuter}>
        <View
          style={[
            styles.bottomBar,
            {
              minHeight: 76 + Math.max(insets.bottom, 8),
              paddingBottom: Math.max(insets.bottom, 8),
              paddingHorizontal: responsive.horizontalPadding,
            },
            responsive.pageContainerStyle,
          ]}
        >
          <View>
            <Text style={styles.bottomDepositLabel}>Tạm tính tại quầy</Text>
            <Text style={styles.bottomDepositPrice}>{payableTotal.toLocaleString('vi-VN')} đ</Text>
          </View>

          <AnimatedScaleButton
            onPress={handleValidateAndSubmit}
            style={[styles.submitBtn, loading && { opacity: 0.7 }]}
            disabled={loading}
            accessibilityLabel={`Xác nhận đặt bàn, tạm tính ${payableTotal.toLocaleString('vi-VN')} đồng thanh toán tại quầy`}
          >
            {loading ? (
              <ActivityIndicator color={colors.textInverse} />
            ) : (
              <>
                <Text style={styles.submitBtnText}>Xác Nhận Đặt Bàn</Text>
                <Ionicons name="checkmark-circle" size={18} color={colors.textInverse} />
              </>
            )}
          </AnimatedScaleButton>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scroll: {
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: 110,
  },
  header: {
    marginBottom: spacing.lg,
  },
  headerTitle: {
    ...typography.h1,
  },
  headerSub: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginTop: 2,
  },
  sectionWrap: {
    marginBottom: spacing.lg,
  },
  sectionHeading: {
    ...typography.bodyLarge,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionActionBtn: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  viewMapText: {
    ...typography.bodySmall,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  label: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    ...typography.body,
    color: colors.textPrimary,
  },
  inputError: {
    borderColor: colors.danger,
    borderWidth: 1.5,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    marginTop: 4,
    fontWeight: '600',
  },
  phoneHint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
  textArea: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 88,
    ...typography.body,
    color: colors.textPrimary,
    textAlignVertical: 'top',
  },
  guestCounter: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  counterBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  guestValue: {
    ...typography.bodyLarge,
    fontWeight: '700',
    paddingHorizontal: spacing.md,
  },
  dateHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  selectedDateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  selectedDateBadgeText: {
    ...typography.caption,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  dateScroll: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.xl,
  },
  dateChip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 84,
  },
  dateChipActive: {
    backgroundColor: colors.espresso,
    borderColor: colors.espresso,
  },
  dateChipDay: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  dateChipDayActive: {
    color: colors.textInverse,
  },
  dateChipDate: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 2,
  },
  dateChipDateActive: {
    color: colors.accentHighlight,
  },
  customDateRow: {
    marginTop: spacing.sm,
  },
  customTimeLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    marginBottom: 6,
    fontWeight: '600',
  },
  customTimeInput: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    minHeight: 48,
    ...typography.body,
    color: colors.textPrimary,
  },
  tableScroll: {
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.xl,
  },
  tableChoiceCard: {
    width: 104,
    minHeight: 106,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  tableChoiceCardActive: {
    backgroundColor: colors.primarySubtle,
    borderColor: colors.primary,
    borderWidth: 2,
  },
  tableNumberBox: {
    paddingHorizontal: 8,
    height: 28,
    minWidth: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  tableNumberBoxActive: {
    backgroundColor: colors.primary,
  },
  tableNumberBoxText: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  tableNumberBoxTextActive: {
    color: colors.textInverse,
  },
  tableChoiceCap: {
    ...typography.caption,
    fontWeight: '600',
  },
  tableChoiceArea: {
    ...typography.caption,
    color: colors.textMuted,
  },
  quickTimeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginBottom: spacing.sm,
  },
  quickTimeChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickTimeChipActive: {
    backgroundColor: colors.espresso,
    borderColor: colors.espresso,
  },
  quickTimeText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  quickTimeTextActive: {
    color: colors.textInverse,
  },
  emptyTableBox: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  emptyTableText: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: 'center',
  },
  retryTableBtn: {
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryTableBtnText: {
    ...typography.bodySmall,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  emptyCartBox: {
    alignItems: 'center',
    paddingVertical: spacing.lg,
  },
  emptyCartText: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  pickDrinkBtn: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderRadius: radius.full,
    backgroundColor: colors.primarySubtle,
    justifyContent: 'center',
  },
  pickDrinkBtnText: {
    ...typography.bodySmall,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  cartList: {
    gap: spacing.sm,
  },
  cartItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cartItemLeft: {
    flex: 1,
  },
  cartItemName: {
    ...typography.bodyLarge,
    fontWeight: '600',
  },
  cartItemSub: {
    ...typography.caption,
    color: colors.textMuted,
  },
  cartItemPrice: {
    ...typography.bodyLarge,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  promoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  promoInput: { flex: 1, marginBottom: 0, letterSpacing: 1 },
  promoInputError: { borderColor: colors.danger },
  promoApplyBtn: {
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.espresso,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 96,
  },
  promoApplyText: { ...typography.bodySmall, color: colors.textInverse, fontWeight: '800' },
  promoErrorText: { ...typography.caption, color: colors.danger, marginTop: spacing.xs, fontWeight: '600' },
  promoList: { marginTop: spacing.md, gap: spacing.sm },
  promoListTitle: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '700' },
  promoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 48,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.primarySubtle,
  },
  promoChipDisabled: { borderColor: colors.border, backgroundColor: colors.surfaceSubtle },
  promoChipCode: { ...typography.bodySmall, fontWeight: '800', color: colors.textPrimary },
  promoChipDesc: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  promoChipAction: { ...typography.bodySmall, fontWeight: '800', color: colors.primaryDark },
  promoHint: { ...typography.caption, color: colors.textMuted, marginTop: spacing.sm, fontStyle: 'italic' },
  promoApplied: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.successSubtle,
  },
  promoAppliedCode: { ...typography.bodyLarge, fontWeight: '800', color: colors.success },
  promoAppliedDesc: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  promoRemoveBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  promoRemoveText: { ...typography.bodySmall, fontWeight: '700', color: colors.danger },
  summaryTitle: {
    ...typography.bodyLarge,
    fontWeight: '800',
    color: colors.espresso,
    marginBottom: spacing.sm,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 4,
    flexWrap: 'wrap',
    gap: 4,
  },
  summaryLabel: {
    ...typography.bodySmall,
    color: colors.textSecondary,
  },
  summaryVal: {
    ...typography.bodySmall,
    fontWeight: '600',
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.borderStrong,
    marginVertical: spacing.sm,
  },
  summaryTotalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.espresso,
    flex: 1,
    minWidth: 160,
  },
  summaryTotalVal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.primaryDark,
  },
  summaryNote: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: spacing.xs,
  },
  bottomBarOuter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    ...shadows.medium,
  },
  bottomBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  bottomDepositLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  bottomDepositPrice: {
    ...typography.h2,
    color: colors.primaryDark,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    height: 48,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    ...shadows.soft,
  },
  submitBtnText: {
    ...typography.bodyLarge,
    color: colors.textInverse,
    fontWeight: '700',
  },
});

export default BookingView;

