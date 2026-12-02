import React, { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  Pressable,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Alert,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { QrCodeMatrix } from '../../components/QrCodeMatrix';
import { AIModel } from '../../models/AIModel';
import { TableModel } from '../../models/TableModel';
import { UserModel } from '../../models/UserModel';
import { PromotionModel } from '../../models/PromotionModel';
import { ReservationModel } from '../../models/ReservationModel';
import { MenuModel } from '../../models/MenuModel';
import { getApiErrorMessage, isOfflineError } from '../../config/axiosClient';
import { useAppDispatch, useAppSelector } from '../../store';
import {
  addToCart,
  removeFromCart,
  updateCartItemQuantity,
  clearCart,
} from '../../store/slices/menuSlice';
import { logout, setPendingReturnScreen, updateUser } from '../../store/slices/authSlice';
import { addReservation } from '../../store/slices/bookingsSlice';
import { updateTableStatusInStore } from '../../store/slices/tablesSlice';
import {
  AICoffeeRecommendation,
  AIRecommendedTable,
  AppliedPromotion,
  MenuItem,
  Promotion,
  Reservation,
  User,
} from '../../types';
import {
  AREA_LABELS,
  HOLD_POLICY_NOTE,
  QUICK_BOOKING_TIMES,
  VN_PHONE_REGEX,
  createIdempotencyKey,
  getLocalDateString,
  getReservationStatusText,
  getUpcomingDays,
  validateBookingDateTime,
} from '../../utils/bookingRules';
import { formatDateDDMMYYYY } from '../../utils/dateTime';
import {
  AIBookingStep,
  loadAIBookingDraft,
  saveAIBookingDraft,
} from '../../utils/aiDraftStorage';

interface Message {
  id: string;
  sender: 'ai' | 'user';
  text: string;
  recommendation?: AICoffeeRecommendation;
}

const QUICK_MOODS: { label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { label: 'Cần tỉnh táo tập trung cao độ', icon: 'flash-outline' },
  { label: 'Thư giãn nhẹ nhàng, ít ngọt', icon: 'leaf-outline' },
  { label: 'Tìm vị béo ngậy đặc sản', icon: 'cafe-outline' },
  { label: 'Thanh mát giải nhiệt mùa hè', icon: 'sunny-outline' },
  { label: 'Hẹn hò nhẹ nhàng ấm cúng', icon: 'heart-outline' },
];

export const AICoffeeAssistantView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const authUser = useAppSelector((state) => state.auth.user);
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);
  const cart = useAppSelector((state) => state.menu.cart);

  // Chat state
  const [inputText, setInputText] = useState('');
  const [loadingAI, setLoadingAI] = useState(false);
  const [lastPreference, setLastPreference] = useState('');
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: 'Xin chào! Tôi là Pam AI. Hãy chọn nhu cầu hoặc gõ sở thích đồ uống của bạn — bạn có thể thêm nhiều món ngay tại đây rồi bấm Đặt bàn ở thanh dưới nhé!',
    },
  ]);

  // Cart drawer (Step 1: edit cart items freely)
  const [cartModalVisible, setCartModalVisible] = useState(false);
  const [menuList, setMenuList] = useState<MenuItem[]>([]);

  // Multi-step AI Booking Flow state (Steps 2–7)
  const [bookingModalVisible, setBookingModalVisible] = useState(false);
  const [step, setStep] = useState<AIBookingStep>('time');

  const todayStr = getLocalDateString();
  const upcomingDays = useMemo(() => getUpcomingDays(14, todayStr), [todayStr]);

  const [reservationDate, setReservationDate] = useState(() => getLocalDateString());
  const [reservationTime, setReservationTime] = useState('14:00');
  const [guestCount, setGuestCount] = useState(2);
  const [note, setNote] = useState('');
  const [timeValidationError, setTimeValidationError] = useState('');

  // Committed slot snapshot để phát hiện thay đổi ngày / giờ / số người
  const [committedSlot, setCommittedSlot] = useState<{
    date: string;
    time: string;
    guests: number;
  } | null>(null);

  // Step 3 & 4: Tables
  const [wantsSuggestion, setWantsSuggestion] = useState<boolean | null>(null);
  const [showAllSuitable, setShowAllSuitable] = useState(false);
  const [suggestedTables, setSuggestedTables] = useState<AIRecommendedTable[]>([]);
  const [allSuitableTables, setAllSuitableTables] = useState<AIRecommendedTable[]>([]);
  const [loadingTables, setLoadingTables] = useState(false);
  const [tablesError, setTablesError] = useState('');
  const [selectedTable, setSelectedTable] = useState<AIRecommendedTable | null>(null);

  // Step 5: Account & Promo
  const [sessionUser, setSessionUser] = useState<User | null>(authUser);
  const [loadingSession, setLoadingSession] = useState(false);
  const [needsLoginPrompt, setNeedsLoginPrompt] = useState(false);
  const [supplementPhone, setSupplementPhone] = useState(authUser?.phone || '');
  const [phoneError, setPhoneError] = useState('');

  const [activePromos, setActivePromos] = useState<Promotion[]>([]);
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<AppliedPromotion | null>(null);
  const [promoError, setPromoError] = useState('');
  const [applyingPromo, setApplyingPromo] = useState(false);

  // Step 6 & 7: Confirm & Result
  const [idempotencyKey, setIdempotencyKey] = useState(() => createIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const submittingLockRef = useRef(false);
  const [submitError, setSubmitError] = useState('');
  const [createdOrder, setCreatedOrder] = useState<Reservation | null>(null);
  const [showEditMenuInConfirm, setShowEditMenuInConfirm] = useState(false);

  const totalItemsCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );
  const drinkSubtotal = useMemo(
    () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cart]
  );
  const discountAmount = appliedPromo ? Math.min(appliedPromo.discountAmount, drinkSubtotal) : 0;
  const estimatedPayable = Math.max(0, drinkSubtotal - discountAmount);

  // Tải menu thật để phục vụ chọn thêm món trong giỏ
  useEffect(() => {
    MenuModel.getAllMenuItems().then(setMenuList).catch(() => setMenuList([]));
  }, []);

  // Tự động khôi phục bản nháp đặt bàn sau khi khách vừa quay lại từ màn Đăng nhập
  useFocusEffect(
    useCallback(() => {
      let active = true;
      loadAIBookingDraft().then((draft) => {
        if (!active || !draft || !draft.resumeAfterLogin || !isAuthenticated) return;
        setReservationDate(draft.reservationDate || getLocalDateString());
        setReservationTime(draft.reservationTime || '14:00');
        setGuestCount(draft.guestCount || 2);
        setNote(draft.note || '');
        setWantsSuggestion(draft.wantsSuggestion ?? null);
        setSelectedTable((draft.selectedTable as AIRecommendedTable) || null);
        setPromoCodeInput(draft.promoCode || '');
        setAppliedPromo(draft.appliedPromo || null);
        setSupplementPhone(draft.supplementPhone || authUser?.phone || '');
        setIdempotencyKey(draft.idempotencyKey || createIdempotencyKey());
        setCommittedSlot({
          date: draft.reservationDate,
          time: draft.reservationTime,
          guests: draft.guestCount,
        });
        setBookingModalVisible(true);
        const restoredStep = draft.selectedTable ? 'account_promo' : 'pick_table';
        setStep(restoredStep);
        if (restoredStep === 'account_promo') {
          PromotionModel.getActivePromotions().then(setActivePromos).catch(() => setActivePromos([]));
          UserModel.fetchMe()
            .then((me) => {
              setSessionUser(me);
              dispatch(updateUser(me));
              setSupplementPhone(me.phone || '');
              setNeedsLoginPrompt(false);
            })
            .catch(() => {
              setSessionUser(authUser);
              setSupplementPhone(authUser?.phone || '');
              setNeedsLoginPrompt(!authUser);
            });
        }
        saveAIBookingDraft({ ...draft, resumeAfterLogin: false });
      });
      return () => {
        active = false;
      };
    }, [isAuthenticated, authUser, dispatch])
  );

  // Khi giỏ hàng đổi, tính lại khuyến mãi đang áp dụng
  useEffect(() => {
    if (!appliedPromo) return;
    if (drinkSubtotal <= 0) {
      setAppliedPromo(null);
      return;
    }
    PromotionModel.validateCode(appliedPromo.code, drinkSubtotal)
      .then(setAppliedPromo)
      .catch((err: any) => {
        setAppliedPromo(null);
        setPromoError(err?.message || 'Mã khuyến mãi không còn đủ điều kiện sau khi đổi món.');
      });
  }, [drinkSubtotal]);

  // Bước 1: Gửi prompt gợi ý món
  const handleSendPrompt = async (userPrompt: string) => {
    const prompt = (userPrompt || inputText).trim();
    if (!prompt) return;

    setMessages((prev) => [
      ...prev,
      { id: String(Date.now()), sender: 'user', text: prompt },
    ]);
    setLastPreference(prompt);
    setInputText('');
    setLoadingAI(true);

    try {
      const rec = await AIModel.getRecommendation({ preference: prompt, purpose: prompt });
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          sender: 'ai',
          text: rec.moodAnalysis,
          recommendation: rec,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 1),
          sender: 'ai',
          text: err?.message || 'Không thể kết nối Pam AI. Vui lòng thử lại sau.',
        },
      ]);
    } finally {
      setLoadingAI(false);
    }
  };

  const getCartQty = (menuItemId?: number) => {
    if (typeof menuItemId !== 'number') return 0;
    return cart.find((i) => i.menuItemId === menuItemId)?.quantity || 0;
  };

  const handleAddDrinkToCart = (drink: { id?: number; name: string; price: number }) => {
    if (typeof drink.id !== 'number') {
      Alert.alert('Món chưa đồng bộ', 'Vui lòng chọn món trực tiếp từ thực đơn quán.');
      return;
    }
    dispatch(
      addToCart({
        menuItemId: drink.id,
        name: drink.name,
        price: drink.price,
        quantity: 1,
      })
    );
  };

  const handleChangeCartQty = (menuItemId: number, nextQty: number) => {
    if (nextQty <= 0) {
      dispatch(removeFromCart(menuItemId));
    } else {
      dispatch(updateCartItemQuantity({ menuItemId, quantity: nextQty }));
    }
  };

  const openBookingFlow = () => {
    if (cart.length === 0) {
      Alert.alert(
        'Chưa chọn món',
        'Vui lòng chọn ít nhất 1 đồ uống từ gợi ý của Pam AI hoặc thêm món trong giỏ trước khi đặt bàn.'
      );
      return;
    }
    setTimeValidationError('');
    setSubmitError('');
    setCreatedOrder(null);
    setShowEditMenuInConfirm(false);
    setBookingModalVisible(true);
    setStep('time');
  };

  // Kiểm tra bước 2 (ngày, giờ, số người) và dò bàn nếu khung giờ thay đổi
  const handleContinueFromTimeStep = async () => {
    const check = validateBookingDateTime(reservationDate, reservationTime);
    if (!check.valid) {
      setTimeValidationError(check.message);
      return;
    }
    setTimeValidationError('');
    setReservationTime(check.normalizedTime);

    const slotChanged =
      !committedSlot ||
      committedSlot.date !== check.normalizedDate ||
      committedSlot.time !== check.normalizedTime ||
      committedSlot.guests !== guestCount;

    if (slotChanged) {
      setIdempotencyKey(createIdempotencyKey());
      setCommittedSlot({
        date: check.normalizedDate,
        time: check.normalizedTime,
        guests: guestCount,
      });

      // Nếu khách đã chọn bàn trước khi sửa ngày/giờ/số người -> kiểm tra lại bàn có còn trống & đủ chỗ không
      if (selectedTable) {
        setLoadingTables(true);
        try {
          const freshAvailable = await TableModel.getAvailableTablesForSlot(
            check.normalizedDate,
            check.normalizedTime,
            guestCount
          );
          const stillValid = freshAvailable.find((t) => t.id === selectedTable.id);
          if (!stillValid) {
            setSelectedTable(null);
            Alert.alert(
              'Cần chọn lại bàn',
              `Bàn ${selectedTable.name || selectedTable.tableNumber} không còn trống hoặc không đủ ${guestCount} chỗ cho khung giờ mới. Vui lòng chọn bàn khác.`
            );
            setAllSuitableTables(freshAvailable);
            setSuggestedTables([]);
            setWantsSuggestion(null);
            setStep('suggest_prompt');
            return;
          }
          setSelectedTable({ ...selectedTable, ...stillValid });
        } catch (err: any) {
          setTimeValidationError(
            getApiErrorMessage(err, 'Không thể kiểm tra bàn trống lúc này. Vui lòng thử lại.')
          );
          return;
        } finally {
          setLoadingTables(false);
        }
      }
    }

    setStep('suggest_prompt');
  };

  // Bước 3: Hỏi có muốn AI gợi ý bàn hay tự xem tất cả bàn phù hợp
  const handleChooseSuggestionMode = async (suggest: boolean) => {
    const check = validateBookingDateTime(reservationDate, reservationTime);
    if (!check.valid) {
      setStep('time');
      setTimeValidationError(check.message);
      return;
    }

    setWantsSuggestion(suggest);
    setShowAllSuitable(!suggest);
    setTablesError('');
    setLoadingTables(true);
    setStep('pick_table');

    try {
      if (suggest) {
        const rec = await AIModel.getRecommendation({
          preference: `${lastPreference} ${note}`.trim() || 'thưởng thức tại quán',
          purpose: lastPreference || undefined,
          guestCount,
          reservationDate: check.normalizedDate,
          reservationTime: check.normalizedTime,
        });
        const recList = (rec.recommendedTables || []).filter(
          (t) => t.status === 'AVAILABLE' && t.capacity >= guestCount
        );
        const allList = (rec.availableTables || recList).filter(
          (t) => t.status === 'AVAILABLE' && t.capacity >= guestCount
        );
        setSuggestedTables(recList);
        setAllSuitableTables(allList);
        if (allList.length === 0) {
          setTablesError(
            rec.availabilityMessage ||
              `Không còn bàn trống đủ ${guestCount} chỗ lúc ${check.normalizedTime} ngày ${formatDateDDMMYYYY(check.normalizedDate)}.`
          );
        }
      } else {
        const free = await TableModel.getAvailableTablesForSlot(
          check.normalizedDate,
          check.normalizedTime,
          guestCount
        );
        const formatted: AIRecommendedTable[] = free
          .filter((t) => t.status === 'AVAILABLE' && t.capacity >= guestCount)
          .map((t) => ({
            ...t,
            areaLabel: AREA_LABELS[t.area] || 'Trong nhà',
          }));
        setSuggestedTables([]);
        setAllSuitableTables(formatted);
        if (formatted.length === 0) {
          setTablesError(
            `Không còn bàn trống đủ ${guestCount} chỗ lúc ${check.normalizedTime} ngày ${formatDateDDMMYYYY(check.normalizedDate)}.`
          );
        }
      }
    } catch (err: any) {
      setTablesError(
        getApiErrorMessage(err, err?.message || 'Không thể tải danh sách bàn trống. Vui lòng thử lại.')
      );
    } finally {
      setLoadingTables(false);
    }
  };

  // Bước 4 -> 5: Kiểm tra phiên đăng nhập & lấy thông tin tài khoản thật
  const handleContinueToAccountStep = async () => {
    if (!selectedTable || selectedTable.status !== 'AVAILABLE') {
      Alert.alert(
        'Bàn không khả dụng',
        'Vui lòng chạm chọn một bàn đang Trống và đủ chỗ cho nhóm của bạn.'
      );
      setSelectedTable(null);
      return;
    }
    setStep('account_promo');
    setPhoneError('');
    setPromoError('');
    PromotionModel.getActivePromotions().then(setActivePromos).catch(() => setActivePromos([]));

    const hasToken = await UserModel.hasToken();
    if (!isAuthenticated || !authUser || !hasToken) {
      setNeedsLoginPrompt(true);
      setSessionUser(null);
      return;
    }

    setLoadingSession(true);
    setNeedsLoginPrompt(false);
    try {
      const me = await UserModel.fetchMe();
      setSessionUser(me);
      dispatch(updateUser(me));
      setSupplementPhone(me.phone || '');
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401 || status === 403) {
        setNeedsLoginPrompt(true);
        setSessionUser(null);
      } else if (isOfflineError(err)) {
        setSessionUser(authUser);
        setSupplementPhone(authUser.phone || '');
      }
    } finally {
      setLoadingSession(false);
    }
  };

  const handleGoToLoginPreservingCart = async () => {
    await saveAIBookingDraft({
      step: 'account_promo',
      reservationDate,
      reservationTime,
      guestCount,
      note,
      wantsSuggestion,
      selectedTable,
      promoCode: promoCodeInput,
      appliedPromo,
      supplementPhone,
      idempotencyKey,
      resumeAfterLogin: true,
    });
    setBookingModalVisible(false);
    dispatch(setPendingReturnScreen('AICoffeeAssistant'));
    dispatch(logout());
  };

  const handleApplyPromo = async (rawCode: string) => {
    const clean = rawCode.trim().toUpperCase();
    setPromoCodeInput(clean);
    setPromoError('');
    if (!clean) {
      setPromoError('Vui lòng nhập mã khuyến mãi');
      return;
    }
    setApplyingPromo(true);
    try {
      const validated = await PromotionModel.validateCode(clean, drinkSubtotal);
      setAppliedPromo(validated);
    } catch (err: any) {
      setAppliedPromo(null);
      setPromoError(err?.message || 'Mã khuyến mãi không hợp lệ');
    } finally {
      setApplyingPromo(false);
    }
  };

  // Bước 5 -> 6: Kiểm tra SĐT (lưu bổ sung lên tài khoản nếu thiếu) rồi mở Thẻ Tóm Tắt
  const handleContinueToSummary = async () => {
    if (needsLoginPrompt || !sessionUser) {
      await handleGoToLoginPreservingCart();
      return;
    }

    const existingValidPhone = VN_PHONE_REGEX.test((sessionUser.phone || '').trim());
    if (!existingValidPhone) {
      const cleaned = supplementPhone.replace(/[^0-9]/g, '');
      if (!VN_PHONE_REGEX.test(cleaned)) {
        setPhoneError('Số điện thoại phải gồm 10 chữ số, bắt đầu bằng 03, 05, 07, 08 hoặc 09.');
        return;
      }
      setPhoneError('');
      setLoadingSession(true);
      try {
        const updatedMe = await UserModel.updateMyPhone(cleaned);
        setSessionUser(updatedMe);
        dispatch(updateUser({ phone: updatedMe.phone }));
        setSupplementPhone(updatedMe.phone || cleaned);
      } catch (err: any) {
        if (err?.response?.status === 401) {
          setNeedsLoginPrompt(true);
          return;
        }
        setPhoneError(
          getApiErrorMessage(err, 'Không thể lưu số điện thoại. Vui lòng kiểm tra kết nối và thử lại.')
        );
        return;
      } finally {
        setLoadingSession(false);
      }
    }

    if (cart.length === 0) {
      Alert.alert('Chưa chọn món', 'Đặt bàn bắt buộc phải chọn ít nhất 1 món đồ uống.');
      setBookingModalVisible(false);
      return;
    }

    const slotCheck = validateBookingDateTime(reservationDate, reservationTime);
    if (!slotCheck.valid) {
      setStep('time');
      setTimeValidationError(slotCheck.message);
      return;
    }

    setSubmitError('');
    setShowEditMenuInConfirm(false);
    setStep('confirm');
  };

  // Bước 7: CHỈ gọi tạo đơn khi khách bấm nút "Xác nhận đặt bàn"
  const handleConfirmCreateOrder = async () => {
    if (submittingLockRef.current || submitting) return;
    if (!selectedTable || !sessionUser) return;
    if (!cart || cart.length === 0) {
      setSubmitError('Đặt bàn bắt buộc phải chọn ít nhất 1 món đồ uống.');
      return;
    }

    const slotCheck = validateBookingDateTime(reservationDate, reservationTime);
    if (!slotCheck.valid) {
      setStep('time');
      setTimeValidationError(slotCheck.message);
      return;
    }

    submittingLockRef.current = true;
    setSubmitting(true);
    setSubmitError('');

    try {
      const res = await ReservationModel.createReservation({
        tableId: selectedTable.id,
        tableNumber: selectedTable.tableNumber,
        reservationDate: slotCheck.normalizedDate,
        reservationTime: slotCheck.normalizedTime,
        guestCount,
        orderItems: cart,
        promoCode: appliedPromo?.code || null,
        specialRequests: note.trim(),
        phone: (sessionUser.phone || supplementPhone).trim(),
        idempotencyKey,
      });

      // Thành công thật từ backend
      dispatch(addReservation(res));
      if (res.tableId && slotCheck.normalizedDate === getLocalDateString()) {
        dispatch(updateTableStatusInStore({ tableId: res.tableId, status: 'RESERVED' }));
      }
      dispatch(clearCart());
      await saveAIBookingDraft(null);
      setCreatedOrder(res);
      setStep('result');
      setIdempotencyKey(createIdempotencyKey());

      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 2),
          sender: 'ai',
          text: `Đã tạo đơn đặt bàn #${res.id} (${res.tableNumber || selectedTable.tableNumber}) lúc ${res.reservationTime} ngày ${formatDateDDMMYYYY(res.reservationDate)}. Trạng thái: ${getReservationStatusText(res.status)}.`,
        },
      ]);
    } catch (err: any) {
      const status = err?.response?.status;
      if (status === 401) {
        setSubmitError('Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại — món và thông tin bạn chọn vẫn được giữ nguyên.');
        setNeedsLoginPrompt(true);
        setStep('account_promo');
      } else if (status === 409) {
        // Bàn vừa bị đặt -> giữ toàn bộ thông tin khác, chỉ cho chọn bàn khác
        const conflictMsg = getApiErrorMessage(
          err,
          'Bàn này vừa có người đặt trong khung giờ bạn chọn. Vui lòng chọn bàn khác!'
        );
        setSelectedTable(null);
        setIdempotencyKey(createIdempotencyKey());
        setTablesError(conflictMsg);
        setStep('pick_table');
        setLoadingTables(true);
        TableModel.getAvailableTablesForSlot(slotCheck.normalizedDate, slotCheck.normalizedTime, guestCount)
          .then((free) => {
            const list: AIRecommendedTable[] = free.map((t) => ({
              ...t,
              areaLabel: AREA_LABELS[t.area] || 'Trong nhà',
            }));
            setAllSuitableTables(list);
            setSuggestedTables((prev) =>
              prev.filter((st) => list.some((avail) => avail.id === st.id))
            );
          })
          .catch(() => {})
          .finally(() => setLoadingTables(false));
      } else if (isOfflineError(err)) {
        // Lỗi mạng -> KHÔNG báo thành công, giữ nguyên idempotencyKey để thử lại an toàn
        setSubmitError(
          'Mất kết nối hoặc máy chủ không phản hồi — đơn CHƯA được tạo. Bạn có thể bấm "Xác nhận đặt bàn" để thử lại mà không sợ trùng đơn.'
        );
      } else {
        setSubmitError(
          getApiErrorMessage(err, 'Không thể tạo đơn đặt bàn. Vui lòng kiểm tra lại thông tin.')
        );
      }
    } finally {
      submittingLockRef.current = false;
      setSubmitting(false);
    }
  };

  const tablesDisplayed = showAllSuitable || !wantsSuggestion ? allSuitableTables : suggestedTables;

  const renderDrinkQuantityControl = (drink: { id?: number; name: string; price: number }) => {
    const qty = getCartQty(drink.id);
    if (qty === 0) {
      return (
        <AnimatedScaleButton
          onPress={() => handleAddDrinkToCart(drink)}
          style={styles.pickDrinkBtn}
          accessibilityLabel={`Thêm ${drink.name} vào đặt trước`}
        >
          <Ionicons name="add-circle-outline" size={18} color={colors.textInverse} />
          <Text style={styles.pickDrinkBtnText}>Thêm món này</Text>
        </AnimatedScaleButton>
      );
    }

    return (
      <View style={styles.qtyStepperRow}>
        <Text style={styles.qtyPickedLabel}>Đã chọn:</Text>
        <View style={styles.qtyStepperControls}>
          <AnimatedScaleButton
            onPress={() => handleChangeCartQty(drink.id!, qty - 1)}
            style={styles.qtyStepBtn}
            accessibilityLabel={`Giảm số lượng ${drink.name}`}
          >
            <Ionicons name={qty === 1 ? 'trash-outline' : 'remove'} size={16} color={colors.primaryDark} />
          </AnimatedScaleButton>
          <Text style={styles.qtyStepValue}>{qty}</Text>
          <AnimatedScaleButton
            onPress={() => handleChangeCartQty(drink.id!, qty + 1)}
            style={styles.qtyStepBtn}
            accessibilityLabel={`Tăng số lượng ${drink.name}`}
          >
            <Ionicons name="add" size={16} color={colors.primaryDark} />
          </AnimatedScaleButton>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.container}
    >
      {/* Header */}
      <View style={[styles.headerOuter, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <View style={styles.headerLeft}>
            <View style={styles.sparkleWrap}>
              <Ionicons name="sparkles" size={20} color={colors.primaryDark} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle} accessibilityRole="header">Pam AI Chọn Món</Text>
              <Text style={styles.headerSub}>Gợi ý theo tâm trạng • Đặt bàn theo giờ trống thật</Text>
            </View>
          </View>
          <Badge label="AI BASIC" variant="amber" />
        </View>
      </View>

      {/* Messages Feed */}
      <ScrollView
        ref={scrollRef}
        onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          styles.messagesScroll,
          { paddingHorizontal: responsive.horizontalPadding },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {messages.map((msg) => (
          <View
            key={msg.id}
            style={[styles.msgWrapper, msg.sender === 'user' ? styles.msgUser : styles.msgAI]}
          >
            {msg.sender === 'ai' ? (
              <View style={styles.aiBubbleContainer}>
                <View style={styles.aiAvatar}>
                  <Ionicons name="sparkles" size={14} color={colors.textInverse} />
                </View>
                <View style={styles.aiBubble}>
                  <Text style={styles.aiBubbleText}>{msg.text}</Text>

                  {msg.recommendation && (msg.recommendation.recommendedDrinks || []).length > 0 && (
                    <View style={styles.recContainer}>
                      <Text style={styles.recHeading}>Gợi ý món hiện có từ thực đơn:</Text>
                      {msg.recommendation.recommendedDrinks.map((drink, i) => (
                        <BentoCard key={drink.id || i} variant="elevated" padding="md" style={styles.recDrinkCard}>
                          <View style={styles.recDrinkHeader}>
                            <Text style={styles.recDrinkName}>{drink.name}</Text>
                            <Text style={styles.recDrinkPrice}>
                              {(drink.price || 0).toLocaleString('vi-VN')} đ
                            </Text>
                          </View>
                          {drink.reason ? (
                            <Text style={styles.recDrinkReason}>{drink.reason}</Text>
                          ) : null}

                          <View style={styles.flavorRow}>
                            {(drink.flavorNotes || []).map((noteText, idx) => (
                              <View key={idx} style={styles.flavorBadge}>
                                <Text style={styles.flavorText}>{noteText}</Text>
                              </View>
                            ))}
                            {drink.suggestedSweetness ? (
                              <View style={styles.sweetnessBadge}>
                                <Text style={styles.sweetnessText}>{drink.suggestedSweetness}</Text>
                              </View>
                            ) : null}
                          </View>

                          {renderDrinkQuantityControl(drink)}
                        </BentoCard>
                      ))}

                      {msg.recommendation.baristaTip ? (
                        <View style={styles.tipBox}>
                          <Ionicons name="bulb-outline" size={16} color={colors.primaryDark} />
                          <Text style={styles.tipText}>
                            <Text style={{ fontWeight: '700' }}>Lời khuyên Barista: </Text>
                            {msg.recommendation.baristaTip}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  )}
                </View>
              </View>
            ) : (
              <View style={styles.userBubble}>
                <Text style={styles.userBubbleText}>{msg.text}</Text>
              </View>
            )}
          </View>
        ))}

        {loadingAI && (
          <View style={styles.loadingBubble}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={styles.loadingText}>Pam AI đang tìm món phù hợp trong thực đơn...</Text>
          </View>
        )}
      </ScrollView>

      {/* Quick Mood Chips */}
      <View style={styles.quickMoodContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          nestedScrollEnabled
          keyboardShouldPersistTaps="handled"
          style={[styles.quickMoodScroll, responsive.pageContainerStyle]}
          contentContainerStyle={styles.moodScroll}
          {...(Platform.OS === 'web'
            ? {
                onWheel: (e: any) => {
                  if (e.deltaY !== 0 && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
                    e.currentTarget.scrollLeft += e.deltaY;
                  }
                },
              }
            : {})}
        >
          {QUICK_MOODS.map((mood, idx) => (
            <Pressable
              key={idx}
              onPress={() => handleSendPrompt(mood.label)}
              disabled={loadingAI}
              accessibilityRole="button"
              accessibilityState={{ disabled: loadingAI }}
              accessibilityLabel={`Gợi ý theo tâm trạng: ${mood.label}`}
              style={({ pressed }) => [
                styles.moodChip,
                loadingAI && styles.moodChipDisabled,
                pressed && !loadingAI && styles.moodChipPressed,
              ]}
            >
              <Ionicons name={mood.icon} size={15} color={colors.primaryDark} />
              <Text numberOfLines={1} style={styles.moodChipText}>
                {mood.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Input Box */}
      <View style={styles.inputAreaOuter}>
        <View
          style={[
            styles.inputArea,
            { paddingHorizontal: responsive.horizontalPadding },
            responsive.pageContainerStyle,
          ]}
        >
          <TextInput
            style={styles.input}
            value={inputText}
            onChangeText={setInputText}
            placeholder="Nhập tâm trạng hoặc món bạn muốn..."
            placeholderTextColor={colors.textMuted}
            onSubmitEditing={() => handleSendPrompt(inputText)}
            accessibilityLabel="Nhập tâm trạng hoặc loại đồ uống bạn muốn"
          />
          <AnimatedScaleButton
            onPress={() => handleSendPrompt(inputText)}
            style={styles.sendBtn}
            disabled={loadingAI || !inputText.trim()}
            accessibilityLabel="Gửi yêu cầu tư vấn tới Pam AI"
          >
            <Ionicons name="send" size={18} color={colors.textInverse} />
          </AnimatedScaleButton>
        </View>
      </View>

      {/* Bước 1: Thanh cố định dưới đáy hiện số món, tạm tính và nút Đặt bàn */}
      <View style={styles.stickyCartOuter}>
        <View
          style={[
            styles.stickyCartInner,
            {
              paddingHorizontal: responsive.horizontalPadding,
              paddingBottom: Math.max(insets.bottom, spacing.sm),
            },
            responsive.pageContainerStyle,
          ]}
        >
          <AnimatedScaleButton
            onPress={() => setCartModalVisible(true)}
            style={styles.stickyCartInfoBtn}
            accessibilityLabel={`Xem và chỉnh sửa ${totalItemsCount} món đã chọn, tạm tính ${drinkSubtotal.toLocaleString('vi-VN')} đồng`}
          >
            <View style={styles.cartBadgeCircle}>
              <Ionicons name="cafe" size={16} color={colors.textInverse} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.stickyCartCount}>
                {totalItemsCount} món đã chọn {totalItemsCount > 0 ? '• Chỉnh sửa' : ''}
              </Text>
              <Text style={styles.stickyCartSubtotal}>
                Tạm tính: {drinkSubtotal.toLocaleString('vi-VN')} đ
              </Text>
            </View>
          </AnimatedScaleButton>

          <AnimatedScaleButton
            onPress={openBookingFlow}
            style={[
              styles.stickyBookBtn,
              cart.length === 0 && styles.stickyBookBtnMuted,
            ]}
            accessibilityLabel="Đặt bàn với các món đã chọn"
          >
            <Text style={styles.stickyBookBtnText}>Đặt bàn</Text>
            <Ionicons name="arrow-forward" size={16} color={colors.textInverse} />
          </AnimatedScaleButton>
        </View>
      </View>

      {/* Modal quản lý món trong giỏ */}
      <Modal
        visible={cartModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setCartModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>Món Đặt Trước ({totalItemsCount})</Text>
              <AnimatedScaleButton
                onPress={() => setCartModalVisible(false)}
                accessibilityLabel="Đóng giỏ món"
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={colors.textPrimary} />
              </AnimatedScaleButton>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
              {cart.length === 0 ? (
                <Text style={styles.emptyHelperText}>
                  Chưa có món nào. Bạn có thể chọn món từ gợi ý AI hoặc chọn nhanh từ thực đơn bên dưới.
                </Text>
              ) : (
                cart.map((item) => (
                  <View key={item.menuItemId} style={styles.cartDrawerRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.cartDrawerName}>{item.name}</Text>
                      <Text style={styles.cartDrawerPrice}>
                        {item.price.toLocaleString('vi-VN')} đ / ly
                      </Text>
                    </View>
                    <View style={styles.qtyStepperControls}>
                      <AnimatedScaleButton
                        onPress={() => handleChangeCartQty(item.menuItemId, item.quantity - 1)}
                        style={styles.qtyStepBtn}
                        accessibilityLabel={`Bớt ${item.name}`}
                      >
                        <Ionicons
                          name={item.quantity === 1 ? 'trash-outline' : 'remove'}
                          size={16}
                          color={colors.primaryDark}
                        />
                      </AnimatedScaleButton>
                      <Text style={styles.qtyStepValue}>{item.quantity}</Text>
                      <AnimatedScaleButton
                        onPress={() => handleChangeCartQty(item.menuItemId, item.quantity + 1)}
                        style={styles.qtyStepBtn}
                        accessibilityLabel={`Thêm ${item.name}`}
                      >
                        <Ionicons name="add" size={16} color={colors.primaryDark} />
                      </AnimatedScaleButton>
                    </View>
                  </View>
                ))
              )}

              {menuList.filter((m) => m.isAvailable).length > 0 && (
                <View style={{ marginTop: spacing.lg }}>
                  <Text style={styles.subSectionLabel}>Thêm món khác từ thực đơn quán:</Text>
                  {menuList
                    .filter((m) => m.isAvailable)
                    .map((m) => (
                      <View key={m.id} style={styles.quickMenuRow}>
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={styles.quickMenuName}>{m.name}</Text>
                          <Text style={styles.quickMenuPrice}>{m.price.toLocaleString('vi-VN')} đ</Text>
                        </View>
                        <AnimatedScaleButton
                          onPress={() => handleAddDrinkToCart({ id: m.id, name: m.name, price: m.price })}
                          style={styles.quickAddChip}
                          accessibilityLabel={`Thêm ${m.name}`}
                        >
                          <Ionicons name="add" size={16} color={colors.primaryDark} />
                          <Text style={styles.quickAddChipText}>Thêm</Text>
                        </AnimatedScaleButton>
                      </View>
                    ))}
                </View>
              )}
            </ScrollView>

            <View style={styles.modalFooter}>
              <View style={styles.rowBetween}>
                <Text style={styles.summaryLabel}>Tạm tính:</Text>
                <Text style={styles.summaryValue}>{drinkSubtotal.toLocaleString('vi-VN')} đ</Text>
              </View>
              <AnimatedScaleButton
                onPress={() => {
                  if (cart.length === 0) {
                    Alert.alert('Chưa chọn món', 'Vui lòng chọn ít nhất 1 món trước khi tiếp tục đặt bàn.');
                    return;
                  }
                  setCartModalVisible(false);
                  if (
                    selectedTable &&
                    committedSlot &&
                    committedSlot.date === reservationDate &&
                    committedSlot.time === reservationTime &&
                    committedSlot.guests === guestCount
                  ) {
                    setBookingModalVisible(true);
                    handleContinueToAccountStep();
                  } else {
                    openBookingFlow();
                  }
                }}
                style={[styles.primaryModalBtn, cart.length === 0 && { opacity: 0.6 }]}
                accessibilityLabel="Tiếp tục đặt bàn"
              >
                <Text style={styles.primaryModalBtnText}>Tiếp tục Đặt bàn</Text>
              </AnimatedScaleButton>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal 7 bước Đặt bàn từ AI */}
      <Modal
        visible={bookingModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => {
          if (!submitting) setBookingModalVisible(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}
        >
          <View style={[styles.modalSheet, { paddingBottom: Math.max(insets.bottom, spacing.md) }]}>
            <View style={styles.modalHandle} />
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTitle}>
                {step === 'time' && '1. Thời gian & Số khách'}
                {step === 'suggest_prompt' && '2. Gợi ý bàn trống'}
                {step === 'pick_table' && '3. Chọn bàn phù hợp'}
                {step === 'account_promo' && '4. Tài khoản & Ưu đãi'}
                {step === 'confirm' && '5. Xác nhận đặt bàn'}
                {step === 'result' && 'Kết quả đặt bàn'}
              </Text>
              {!submitting && (
                <AnimatedScaleButton
                  onPress={() => setBookingModalVisible(false)}
                  accessibilityLabel="Đóng quy trình đặt bàn"
                  style={styles.modalCloseBtn}
                >
                  <Ionicons name="close" size={22} color={colors.textPrimary} />
                </AnimatedScaleButton>
              )}
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: spacing.md }}
            >
              {/* STEP 2: Ngày, Giờ, Số người, Ghi chú */}
              {step === 'time' && (
                <View style={styles.stepSection}>
                  <Text style={styles.fieldLabel}>Chọn ngày đến *</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    nestedScrollEnabled
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={styles.chipScrollRow}
                  >
                    {upcomingDays.map((d) => {
                      const active = reservationDate === d.dateStr;
                      return (
                        <AnimatedScaleButton
                          key={d.dateStr}
                          onPress={() => {
                            setReservationDate(d.dateStr);
                            setTimeValidationError('');
                          }}
                          style={[styles.selectChip, active && styles.selectChipActive]}
                          accessibilityLabel={`Chọn ngày ${d.label}, ${d.ddmmyyyy}`}
                        >
                          <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                            {d.label} ({d.ddmmyyyy})
                          </Text>
                        </AnimatedScaleButton>
                      );
                    })}
                  </ScrollView>

                  <TextInput
                    style={styles.modalInput}
                    value={reservationDate}
                    onChangeText={(v) => {
                      setReservationDate(v);
                      setTimeValidationError('');
                    }}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={colors.textMuted}
                    maxLength={10}
                    accessibilityLabel="Nhập ngày đặt bàn YYYY-MM-DD"
                  />

                  <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>
                    Chọn giờ đến (Mở cửa 07:00 - 22:00) *
                  </Text>
                  <View style={styles.wrapChipsRow}>
                    {QUICK_BOOKING_TIMES.map((t) => {
                      const active = reservationTime.trim() === t;
                      return (
                        <AnimatedScaleButton
                          key={t}
                          onPress={() => {
                            setReservationTime(t);
                            setTimeValidationError('');
                          }}
                          style={[styles.timeChip, active && styles.selectChipActive]}
                          accessibilityLabel={`Chọn giờ ${t}`}
                        >
                          <Text style={[styles.selectChipText, active && styles.selectChipTextActive]}>
                            {t}
                          </Text>
                        </AnimatedScaleButton>
                      );
                    })}
                  </View>

                  <TextInput
                    style={styles.modalInput}
                    value={reservationTime}
                    onChangeText={(v) => {
                      setReservationTime(v);
                      setTimeValidationError('');
                    }}
                    placeholder="Hoặc nhập giờ:phút (VD: 15:30)"
                    placeholderTextColor={colors.textMuted}
                    maxLength={5}
                    accessibilityLabel="Nhập giờ đặt bàn HH:MM"
                  />

                  <View style={[styles.rowBetween, { marginTop: spacing.md }]}>
                    <Text style={styles.fieldLabel}>Số người *</Text>
                    <View style={styles.qtyStepperControls}>
                      <AnimatedScaleButton
                        onPress={() => setGuestCount((g) => Math.max(1, g - 1))}
                        style={styles.qtyStepBtn}
                        accessibilityLabel="Giảm số người"
                      >
                        <Ionicons name="remove" size={16} color={colors.primaryDark} />
                      </AnimatedScaleButton>
                      <Text style={styles.qtyStepValue}>{guestCount} người</Text>
                      <AnimatedScaleButton
                        onPress={() => setGuestCount((g) => Math.min(30, g + 1))}
                        style={styles.qtyStepBtn}
                        accessibilityLabel="Tăng số người"
                      >
                        <Ionicons name="add" size={16} color={colors.primaryDark} />
                      </AnimatedScaleButton>
                    </View>
                  </View>

                  <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>
                    Ghi chú (không bắt buộc)
                  </Text>
                  <TextInput
                    style={[styles.modalInput, { minHeight: 74, textAlignVertical: 'top', paddingTop: spacing.sm }]}
                    value={note}
                    onChangeText={setNote}
                    multiline
                    placeholder="Ví dụ: cần ổ cắm điện, bàn yên tĩnh..."
                    placeholderTextColor={colors.textMuted}
                    accessibilityLabel="Ghi chú đặt bàn không bắt buộc"
                  />

                  <View style={styles.policyBox}>
                    <Ionicons name="time-outline" size={18} color={colors.warning} />
                    <Text style={styles.policyBoxText}>{HOLD_POLICY_NOTE}</Text>
                  </View>

                  {timeValidationError ? (
                    <View style={styles.errorBanner}>
                      <Ionicons name="alert-circle" size={18} color={colors.danger} />
                      <Text style={styles.errorBannerText}>{timeValidationError}</Text>
                    </View>
                  ) : null}

                  <View style={styles.modalActionsCol}>
                    <AnimatedScaleButton
                      onPress={handleContinueFromTimeStep}
                      disabled={loadingTables}
                      style={styles.primaryModalBtn}
                      accessibilityLabel="Tiếp tục bước gợi ý bàn"
                    >
                      {loadingTables ? (
                        <ActivityIndicator color={colors.textInverse} />
                      ) : (
                        <Text style={styles.primaryModalBtnText}>Tiếp tục</Text>
                      )}
                    </AnimatedScaleButton>
                  </View>
                </View>
              )}

              {/* STEP 3: Hỏi "Bạn có muốn gợi ý bàn không?" */}
              {step === 'suggest_prompt' && (
                <View style={styles.stepSection}>
                  <View style={styles.questionCard}>
                    <Ionicons name="grid-outline" size={28} color={colors.primaryDark} />
                    <Text style={styles.questionTitle}>Bạn có muốn gợi ý bàn không?</Text>
                    <Text style={styles.questionSub}>
                      Hệ thống chỉ lọc các bàn thật còn trống lúc {reservationTime} ngày{' '}
                      {formatDateDDMMYYYY(reservationDate)} và đủ cho {guestCount} người. Bạn luôn tự
                      chọn bàn mình muốn.
                    </Text>
                  </View>

                  <AnimatedScaleButton
                    onPress={() => handleChooseSuggestionMode(true)}
                    style={styles.primaryModalBtn}
                    accessibilityLabel="Có, xem bàn AI gợi ý phù hợp"
                  >
                    <Ionicons name="sparkles-outline" size={18} color={colors.textInverse} />
                    <Text style={styles.primaryModalBtnText}>Có, gợi ý bàn phù hợp</Text>
                  </AnimatedScaleButton>

                  <AnimatedScaleButton
                    onPress={() => handleChooseSuggestionMode(false)}
                    style={styles.secondaryModalBtn}
                    accessibilityLabel="Xem tất cả bàn phù hợp"
                  >
                    <Text style={styles.secondaryModalBtnText}>Xem tất cả bàn phù hợp</Text>
                  </AnimatedScaleButton>

                  <AnimatedScaleButton
                    onPress={() => setStep('time')}
                    style={styles.ghostModalBtn}
                    accessibilityLabel="Quay lại sửa ngày giờ"
                  >
                    <Text style={styles.ghostModalBtnText}>Quay lại sửa ngày / giờ / số người</Text>
                  </AnimatedScaleButton>
                </View>
              )}

              {/* STEP 4: Khách tự chọn bàn */}
              {step === 'pick_table' && (
                <View style={styles.stepSection}>
                  <View style={styles.slotBadgeRow}>
                    <Text style={styles.slotBadgeText}>
                      Khung giờ: {reservationTime} ngày {formatDateDDMMYYYY(reservationDate)} • {guestCount} khách
                    </Text>
                    <AnimatedScaleButton
                      onPress={() => setStep('time')}
                      style={styles.inlineLinkBtn}
                      accessibilityLabel="Đổi khung giờ hoặc số khách"
                    >
                      <Text style={styles.inlineLinkText}>Đổi giờ/khách</Text>
                    </AnimatedScaleButton>
                  </View>

                  {wantsSuggestion && allSuitableTables.length > suggestedTables.length && (
                    <View style={styles.toggleViewRow}>
                      <AnimatedScaleButton
                        onPress={() => setShowAllSuitable(false)}
                        style={[styles.toggleTabBtn, !showAllSuitable && styles.toggleTabBtnActive]}
                      >
                        <Text style={[styles.toggleTabText, !showAllSuitable && styles.toggleTabTextActive]}>
                          Gợi ý ({suggestedTables.length})
                        </Text>
                      </AnimatedScaleButton>
                      <AnimatedScaleButton
                        onPress={() => setShowAllSuitable(true)}
                        style={[styles.toggleTabBtn, showAllSuitable && styles.toggleTabBtnActive]}
                      >
                        <Text style={[styles.toggleTabText, showAllSuitable && styles.toggleTabTextActive]}>
                          Tất cả bàn phù hợp ({allSuitableTables.length})
                        </Text>
                      </AnimatedScaleButton>
                    </View>
                  )}

                  {tablesError ? (
                    <View style={styles.errorBanner}>
                      <Ionicons name="alert-circle" size={18} color={colors.danger} />
                      <Text style={styles.errorBannerText}>{tablesError}</Text>
                    </View>
                  ) : null}

                  {loadingTables ? (
                    <ActivityIndicator style={{ marginVertical: 28 }} size="large" color={colors.primary} />
                  ) : tablesDisplayed.length === 0 ? (
                    <View style={styles.emptyTableWrap}>
                      <Text style={styles.emptyHelperText}>
                        Không có bàn trống phù hợp cho khung giờ này. Hãy thử đổi giờ hoặc giảm số người.
                      </Text>
                      <AnimatedScaleButton
                        onPress={() => setStep('time')}
                        style={styles.secondaryModalBtn}
                      >
                        <Text style={styles.secondaryModalBtnText}>Đổi ngày, giờ hoặc số người</Text>
                      </AnimatedScaleButton>
                    </View>
                  ) : (
                    tablesDisplayed.map((t) => {
                      const active = selectedTable?.id === t.id;
                      const areaLabel = t.areaLabel || AREA_LABELS[t.area] || 'Trong nhà';
                      const isBlocked = t.status !== 'AVAILABLE' || t.capacity < guestCount;
                      return (
                        <AnimatedScaleButton
                          key={t.id}
                          disabled={isBlocked}
                          onPress={() => {
                            if (isBlocked) {
                              setTablesError('Chỉ có thể chọn bàn đang ở trạng thái Trống và đủ chỗ.');
                              return;
                            }
                            setSelectedTable(t);
                            setTablesError('');
                          }}
                          style={[
                            styles.tableSelectCard,
                            active && styles.tableSelectCardActive,
                            isBlocked && { opacity: 0.5 },
                          ]}
                          accessibilityLabel={`Chọn ${t.name || t.tableNumber}, ${areaLabel}, ${t.capacity} chỗ`}
                        >
                          <View style={styles.rowBetween}>
                            <Text style={styles.tableSelectTitle}>
                              {t.name || t.tableNumber} ({t.tableNumber})
                            </Text>
                            <View style={styles.tableSeatPill}>
                              <Text style={styles.tableSeatPillText}>{t.capacity} chỗ</Text>
                            </View>
                          </View>
                          <Text style={styles.tableSelectMeta}>
                            Khu vực: {areaLabel}
                            {t.hasPowerOutlet ? ' • Có ổ cắm điện' : ''}
                            {t.isWindowView ? ' • View cửa sổ' : ''}
                          </Text>
                          {t.suggestReason ? (
                            <Text style={styles.tableReasonText}>Lý do gợi ý: {t.suggestReason}</Text>
                          ) : null}
                        </AnimatedScaleButton>
                      );
                    })
                  )}

                  <View style={styles.modalActionsCol}>
                    <AnimatedScaleButton
                      onPress={handleContinueToAccountStep}
                      disabled={!selectedTable || loadingTables}
                      style={[
                        styles.primaryModalBtn,
                        (!selectedTable || loadingTables) && { opacity: 0.55 },
                      ]}
                      accessibilityLabel="Tiếp tục kiểm tra tài khoản"
                    >
                      <Text style={styles.primaryModalBtnText}>
                        {selectedTable ? `Tiếp tục với ${selectedTable.tableNumber}` : 'Hãy chọn 1 bàn ở trên'}
                      </Text>
                    </AnimatedScaleButton>
                    <AnimatedScaleButton
                      onPress={() => setStep('suggest_prompt')}
                      style={styles.ghostModalBtn}
                    >
                      <Text style={styles.ghostModalBtnText}>Quay lại</Text>
                    </AnimatedScaleButton>
                  </View>
                </View>
              )}

              {/* STEP 5: Tài khoản đang đăng nhập + Bổ sung SĐT + Khuyến mãi */}
              {step === 'account_promo' && (
                <View style={styles.stepSection}>
                  {loadingSession ? (
                    <ActivityIndicator style={{ marginVertical: 20 }} color={colors.primary} />
                  ) : needsLoginPrompt || !sessionUser ? (
                    <View style={styles.loginGateBox}>
                      <Ionicons name="lock-closed-outline" size={28} color={colors.primaryDark} />
                      <Text style={styles.questionTitle}>Yêu cầu đăng nhập</Text>
                      <Text style={styles.questionSub}>
                        Bạn chưa đăng nhập. Hãy đăng nhập tài khoản để gắn đơn đặt bàn — toàn bộ {totalItemsCount} món và bàn đã chọn vẫn được giữ nguyên!
                      </Text>
                      <AnimatedScaleButton
                        onPress={handleGoToLoginPreservingCart}
                        style={styles.primaryModalBtn}
                        accessibilityLabel="Đăng nhập ngay và giữ nguyên món đã chọn"
                      >
                        <Text style={styles.primaryModalBtnText}>Đăng nhập ngay</Text>
                      </AnimatedScaleButton>
                    </View>
                  ) : (
                    <>
                      <View style={styles.accountInfoCard}>
                        <Text style={styles.subSectionLabel}>Thông tin tài khoản đang đăng nhập</Text>
                        <Text style={styles.accountLine}>Mã tài khoản: #{sessionUser.id}</Text>
                        <Text style={styles.accountLine}>Họ và tên: {sessionUser.fullName}</Text>
                        {VN_PHONE_REGEX.test((sessionUser.phone || '').trim()) ? (
                          <Text style={styles.accountLine}>Số điện thoại: {sessionUser.phone}</Text>
                        ) : (
                          <View style={{ marginTop: spacing.sm }}>
                            <Text style={styles.fieldLabel}>
                              Tài khoản chưa có số điện thoại — vui lòng bổ sung *
                            </Text>
                            <TextInput
                              style={styles.modalInput}
                              value={supplementPhone}
                              onChangeText={(txt) => {
                                setSupplementPhone(txt.replace(/[^0-9]/g, '').slice(0, 10));
                                setPhoneError('');
                              }}
                              keyboardType="phone-pad"
                              maxLength={10}
                              placeholder="Ví dụ: 0901234567"
                              placeholderTextColor={colors.textMuted}
                              accessibilityLabel="Bổ sung số điện thoại"
                            />
                            {phoneError ? <Text style={styles.inlineErrorText}>{phoneError}</Text> : null}
                          </View>
                        )}
                      </View>

                      <Text style={[styles.fieldLabel, { marginTop: spacing.md }]}>Mã khuyến mãi (tùy chọn)</Text>
                      {appliedPromo ? (
                        <View style={styles.promoAppliedBox}>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.promoAppliedCode}>
                              {appliedPromo.code} (-{appliedPromo.discountAmount.toLocaleString('vi-VN')} đ)
                            </Text>
                            <Text style={styles.promoAppliedSub}>{appliedPromo.title}</Text>
                          </View>
                          <AnimatedScaleButton
                            onPress={() => {
                              setAppliedPromo(null);
                              setPromoCodeInput('');
                              setPromoError('');
                            }}
                            style={styles.promoRemoveBtn}
                          >
                            <Text style={styles.promoRemoveText}>Gỡ</Text>
                          </AnimatedScaleButton>
                        </View>
                      ) : (
                        <>
                          <View style={styles.promoInputRow}>
                            <TextInput
                              style={[styles.modalInput, { flex: 1 }]}
                              value={promoCodeInput}
                              onChangeText={(t) => {
                                setPromoCodeInput(t.toUpperCase());
                                setPromoError('');
                              }}
                              placeholder="Nhập mã khuyến mãi..."
                              placeholderTextColor={colors.textMuted}
                              autoCapitalize="characters"
                            />
                            <AnimatedScaleButton
                              onPress={() => handleApplyPromo(promoCodeInput)}
                              disabled={applyingPromo}
                              style={styles.promoApplyBtn}
                            >
                              {applyingPromo ? (
                                <ActivityIndicator size="small" color={colors.textInverse} />
                              ) : (
                                <Text style={styles.promoApplyBtnText}>Áp dụng</Text>
                              )}
                            </AnimatedScaleButton>
                          </View>
                          {promoError ? <Text style={styles.inlineErrorText}>{promoError}</Text> : null}
                          {activePromos.length > 0 && (
                            <View style={styles.wrapChipsRow}>
                              {activePromos.map((p) => {
                                const enough = drinkSubtotal >= (p.minOrderValue || 0);
                                return (
                                  <AnimatedScaleButton
                                    key={p.id}
                                    onPress={() => handleApplyPromo(p.code)}
                                    style={[styles.promoSuggestChip, !enough && { opacity: 0.6 }]}
                                  >
                                    <Text style={styles.promoSuggestChipText}>
                                      {p.code} (-{p.discountPercent}%)
                                    </Text>
                                  </AnimatedScaleButton>
                                );
                              })}
                            </View>
                          )}
                        </>
                      )}

                      <View style={styles.modalActionsCol}>
                        <AnimatedScaleButton
                          onPress={handleContinueToSummary}
                          style={styles.primaryModalBtn}
                          accessibilityLabel="Xem tóm tắt và xác nhận"
                        >
                          <Text style={styles.primaryModalBtnText}>Xem tóm tắt đặt bàn</Text>
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          onPress={() => setStep('pick_table')}
                          style={styles.ghostModalBtn}
                        >
                          <Text style={styles.ghostModalBtnText}>Quay lại chọn bàn</Text>
                        </AnimatedScaleButton>
                      </View>
                    </>
                  )}
                </View>
              )}

              {/* STEP 6: Thẻ tóm tắt & Hỏi "Bạn xác nhận đặt bàn này chứ?" */}
              {step === 'confirm' && selectedTable && sessionUser && (
                <View style={styles.stepSection}>
                  <View style={styles.summaryCard}>
                    <Text style={styles.summaryCardHeading}>Tóm tắt thông tin đặt bàn</Text>

                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Người đặt: </Text>
                      {sessionUser.fullName} (Mã TK #{sessionUser.id})
                    </Text>
                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Số điện thoại: </Text>
                      {sessionUser.phone || supplementPhone}
                    </Text>
                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Ngày giờ: </Text>
                      {reservationTime} ngày {formatDateDDMMYYYY(reservationDate)}
                    </Text>
                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Số người: </Text>
                      {guestCount} người
                    </Text>
                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Bàn: </Text>
                      {selectedTable.name || selectedTable.tableNumber} ({AREA_LABELS[selectedTable.area] || 'Trong nhà'},{' '}
                      {selectedTable.capacity} chỗ)
                    </Text>
                    {note.trim() ? (
                      <Text style={styles.summaryItemLine}>
                        <Text style={styles.summaryKey}>Ghi chú: </Text>
                        {note.trim()}
                      </Text>
                    ) : null}

                    <View style={styles.summaryDivider} />
                    <Text style={styles.summaryKey}>Món đặt trước ({totalItemsCount} món):</Text>
                    {cart.map((item) => (
                      <View key={item.menuItemId} style={styles.rowBetween}>
                        <Text style={styles.summaryDrinkText}>
                          {item.quantity}x {item.name}
                        </Text>
                        <Text style={styles.summaryDrinkText}>
                          {(item.price * item.quantity).toLocaleString('vi-VN')} đ
                        </Text>
                      </View>
                    ))}

                    <View style={styles.summaryDivider} />
                    <Text style={styles.summaryItemLine}>
                      <Text style={styles.summaryKey}>Mã khuyến mãi: </Text>
                      {appliedPromo
                        ? `${appliedPromo.code} (-${discountAmount.toLocaleString('vi-VN')} đ)`
                        : 'Không áp dụng'}
                    </Text>
                    <View style={styles.rowBetween}>
                      <Text style={styles.summaryTotalKey}>Tạm tính tại quầy:</Text>
                      <Text style={styles.summaryTotalVal}>
                        {estimatedPayable.toLocaleString('vi-VN')} đ
                      </Text>
                    </View>
                    <Text style={styles.payNote}>
                      Thanh toán trực tiếp tại quầy khi đến quán (chưa thu tiền online).
                    </Text>
                  </View>

                  <View style={styles.policyBox}>
                    <Ionicons name="time-outline" size={18} color={colors.warning} />
                    <Text style={styles.policyBoxText}>{HOLD_POLICY_NOTE}</Text>
                  </View>

                  {submitError ? (
                    <View style={styles.errorBanner}>
                      <Ionicons name="alert-circle" size={18} color={colors.danger} />
                      <Text style={styles.errorBannerText}>{submitError}</Text>
                    </View>
                  ) : null}

                  <Text style={styles.confirmQuestionText}>Bạn xác nhận đặt bàn này chứ?</Text>

                  <AnimatedScaleButton
                    onPress={handleConfirmCreateOrder}
                    disabled={submitting}
                    style={[styles.primaryModalBtn, submitting && { opacity: 0.7 }]}
                    accessibilityLabel="Xác nhận đặt bàn"
                  >
                    {submitting ? (
                      <ActivityIndicator color={colors.textInverse} />
                    ) : (
                      <Text style={styles.primaryModalBtnText}>
                        {submitError ? 'Thử lại — Xác nhận đặt bàn' : 'Xác nhận đặt bàn'}
                      </Text>
                    )}
                  </AnimatedScaleButton>

                  <View style={styles.twoBtnRow}>
                    <AnimatedScaleButton
                      onPress={() => setShowEditMenuInConfirm((v) => !v)}
                      disabled={submitting}
                      style={[styles.secondaryModalBtn, { flex: 1 }]}
                      accessibilityLabel="Chỉnh sửa thông tin đặt bàn"
                    >
                      <Text style={styles.secondaryModalBtnText}>Chỉnh sửa</Text>
                    </AnimatedScaleButton>
                    <AnimatedScaleButton
                      onPress={() => {
                        setBookingModalVisible(false);
                        setShowEditMenuInConfirm(false);
                      }}
                      disabled={submitting}
                      style={[styles.cancelOutlineBtn, { flex: 1 }]}
                      accessibilityLabel="Hủy quá trình đặt bàn"
                    >
                      <Text style={styles.cancelOutlineBtnText}>Hủy</Text>
                    </AnimatedScaleButton>
                  </View>

                  {showEditMenuInConfirm && (
                    <View style={styles.editChoiceBox}>
                      <Text style={styles.subSectionLabel}>Bạn muốn chỉnh sửa phần nào?</Text>
                      <View style={styles.wrapChipsRow}>
                        <AnimatedScaleButton
                          onPress={() => {
                            setShowEditMenuInConfirm(false);
                            setStep('time');
                          }}
                          style={styles.editChoiceChip}
                        >
                          <Text style={styles.editChoiceText}>Ngày, giờ, số người</Text>
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          onPress={() => {
                            setShowEditMenuInConfirm(false);
                            handleChooseSuggestionMode(Boolean(wantsSuggestion));
                          }}
                          style={styles.editChoiceChip}
                        >
                          <Text style={styles.editChoiceText}>Đổi bàn</Text>
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          onPress={() => {
                            setShowEditMenuInConfirm(false);
                            setBookingModalVisible(false);
                            setCartModalVisible(true);
                          }}
                          style={styles.editChoiceChip}
                        >
                          <Text style={styles.editChoiceText}>Chỉnh sửa món</Text>
                        </AnimatedScaleButton>
                        <AnimatedScaleButton
                          onPress={() => {
                            setShowEditMenuInConfirm(false);
                            setStep('account_promo');
                          }}
                          style={styles.editChoiceChip}
                        >
                          <Text style={styles.editChoiceText}>Khuyến mãi / SĐT</Text>
                        </AnimatedScaleButton>
                      </View>
                    </View>
                  )}
                </View>
              )}

              {/* STEP 7: Kết quả thật từ server */}
              {step === 'result' && createdOrder && (
                <View style={styles.stepSection}>
                  <View style={styles.resultSuccessBox}>
                    <Ionicons name="checkmark-circle" size={44} color={colors.success} />
                    <Text style={styles.resultTitle}>Đặt bàn thành công</Text>
                    <Text style={styles.resultOrderCode}>Mã đơn: #{createdOrder.id}</Text>
                    <View style={{ marginVertical: spacing.xs }}>
                      <QrCodeMatrix
                        value={createdOrder.qrCode || `PAM-RES-${createdOrder.id}`}
                        size={156}
                        color={colors.espressoDark}
                      />
                    </View>
                    {createdOrder.qrCode ? (
                      <Text style={styles.resultQrCode}>Mã check-in: {createdOrder.qrCode}</Text>
                    ) : null}
                    <View style={styles.resultStatusPill}>
                      <Text style={styles.resultStatusText}>
                        {getReservationStatusText(createdOrder.status)}
                      </Text>
                    </View>
                    <Text style={styles.resultMetaText}>
                      Bàn {createdOrder.tableNumber} • {createdOrder.reservationTime} ngày{' '}
                      {formatDateDDMMYYYY(createdOrder.reservationDate)} • {createdOrder.guestCount} người
                    </Text>
                    <Text style={styles.resultTotalText}>
                      Tạm tính thanh toán tại quầy: {(createdOrder.totalAmount ?? 0).toLocaleString('vi-VN')} đ
                    </Text>
                  </View>

                  <View style={styles.policyBox}>
                    <Ionicons name="time-outline" size={18} color={colors.warning} />
                    <Text style={styles.policyBoxText}>{HOLD_POLICY_NOTE}</Text>
                  </View>

                  <AnimatedScaleButton
                    onPress={() => {
                      const booking = createdOrder;
                      setBookingModalVisible(false);
                      navigation.navigate('BookingDetail', { booking });
                    }}
                    style={styles.primaryModalBtn}
                    accessibilityLabel="Xem phiếu đặt bàn chi tiết"
                  >
                    <Text style={styles.primaryModalBtnText}>Xem phiếu đặt bàn</Text>
                  </AnimatedScaleButton>

                  <AnimatedScaleButton
                    onPress={() => setBookingModalVisible(false)}
                    style={styles.secondaryModalBtn}
                  >
                    <Text style={styles.secondaryModalBtnText}>Đóng</Text>
                  </AnimatedScaleButton>
                </View>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  headerOuter: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.xs,
    paddingBottom: spacing.sm,
    gap: spacing.sm,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  sparkleWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { ...typography.h3, fontWeight: '800' },
  headerSub: { ...typography.caption, color: colors.textSecondary },
  messagesScroll: { paddingVertical: spacing.lg, paddingBottom: spacing.xxl },
  msgWrapper: { marginBottom: spacing.md },
  msgAI: { alignItems: 'flex-start' },
  msgUser: { alignItems: 'flex-end' },
  aiBubbleContainer: { flexDirection: 'row', gap: spacing.xs, maxWidth: '94%' },
  aiAvatar: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  aiBubble: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    ...shadows.soft,
  },
  aiBubbleText: { ...typography.body, lineHeight: 21, color: colors.textPrimary },
  userBubble: {
    backgroundColor: colors.espresso,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '82%',
  },
  userBubbleText: { ...typography.body, color: colors.textInverse },
  recContainer: {
    marginTop: spacing.md,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
  },
  recHeading: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.primaryDark,
    marginBottom: spacing.xs,
  },
  recDrinkCard: { marginVertical: spacing.xs, borderRadius: radius.md },
  recDrinkHeader: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  recDrinkName: { ...typography.bodyLarge, fontWeight: '800', color: colors.espresso, flex: 1, minWidth: 120 },
  recDrinkPrice: { ...typography.bodyLarge, fontWeight: '800', color: colors.primaryDark },
  recDrinkReason: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 4, lineHeight: 20 },
  flavorRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginVertical: spacing.xs },
  flavorBadge: { backgroundColor: colors.surfaceSubtle, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm },
  flavorText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  sweetnessBadge: { backgroundColor: colors.primarySubtle, paddingHorizontal: spacing.sm, paddingVertical: 3, borderRadius: radius.sm },
  sweetnessText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  pickDrinkBtn: {
    backgroundColor: colors.primaryDark,
    minHeight: 44,
    borderRadius: radius.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
  },
  pickDrinkBtnText: { ...typography.bodySmall, color: colors.textInverse, fontWeight: '700' },
  qtyStepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.xs,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  qtyPickedLabel: { ...typography.bodySmall, color: colors.success, fontWeight: '700' },
  qtyStepperControls: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  qtyStepBtn: {
    minWidth: 44,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMedium,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qtyStepValue: { ...typography.bodyLarge, fontWeight: '700', minWidth: 28, textAlign: 'center' },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.primarySubtle,
    padding: spacing.sm,
    borderRadius: radius.sm,
    marginTop: spacing.sm,
  },
  tipText: { ...typography.caption, color: colors.espresso, flex: 1, lineHeight: 18 },
  loadingBubble: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm },
  loadingText: { ...typography.caption, color: colors.textMuted, fontStyle: 'italic' },
  quickMoodContainer: {
    paddingVertical: spacing.xs,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  quickMoodScroll: {
    width: '100%',
  },
  moodScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 8,
    paddingRight: 24,
  },
  moodChip: {
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: 14,
    minHeight: 44,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
  },
  moodChipPressed: { opacity: 0.78 },
  moodChipDisabled: { opacity: 0.5 },
  moodChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  inputAreaOuter: { backgroundColor: colors.surface, borderTopWidth: 1, borderTopColor: colors.border },
  inputArea: { flexDirection: 'row', alignItems: 'center', paddingVertical: spacing.sm, gap: spacing.sm },
  input: {
    flex: 1,
    minHeight: 44,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.full,
    paddingHorizontal: spacing.lg,
    ...typography.body,
    color: colors.textPrimary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyCartOuter: {
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.borderMedium,
    ...shadows.medium,
  },
  stickyCartInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  stickyCartInfoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    minHeight: 44,
  },
  cartBadgeCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.espresso,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stickyCartCount: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  stickyCartSubtotal: { ...typography.bodyLarge, color: colors.primaryDark, fontWeight: '700' },
  stickyBookBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primaryDark,
  },
  stickyBookBtnMuted: { backgroundColor: colors.espressoLight, opacity: 0.75 },
  stickyBookBtnText: { ...typography.bodySmall, color: colors.textInverse, fontWeight: '700' },
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    maxHeight: '92%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    backgroundColor: colors.borderMedium,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.sm,
  },
  modalHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  modalTitle: { ...typography.h2, fontWeight: '700', flex: 1 },
  modalCloseBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  modalFooter: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    gap: spacing.sm,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  stepSection: { gap: spacing.sm },
  fieldLabel: { ...typography.bodySmall, fontWeight: '700', color: colors.textPrimary },
  subSectionLabel: { ...typography.caption, fontWeight: '700', color: colors.primaryDark, marginBottom: 4 },
  chipScrollRow: { gap: spacing.xs, paddingVertical: 4 },
  wrapChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  selectChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timeChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectChipActive: { backgroundColor: colors.primaryDark, borderColor: colors.primaryDark },
  selectChipText: { ...typography.caption, color: colors.textPrimary, fontWeight: '600' },
  selectChipTextActive: { color: colors.textInverse, fontWeight: '700' },
  modalInput: {
    minHeight: 46,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: spacing.md,
    ...typography.body,
    color: colors.textPrimary,
  },
  policyBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.warningSubtle,
    padding: spacing.sm,
    borderRadius: radius.md,
  },
  policyBoxText: { ...typography.caption, color: colors.warning, flex: 1, lineHeight: 18 },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.xs,
    backgroundColor: colors.dangerSubtle,
    borderWidth: 1,
    borderColor: colors.danger,
    borderRadius: radius.md,
    padding: spacing.sm,
  },
  errorBannerText: { ...typography.caption, color: colors.danger, fontWeight: '700', flex: 1, lineHeight: 18 },
  inlineErrorText: { ...typography.caption, color: colors.danger, fontWeight: '700', marginTop: 4 },
  modalActionsCol: { gap: spacing.xs, marginTop: spacing.sm },
  primaryModalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 48,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.md,
    backgroundColor: colors.primaryDark,
  },
  primaryModalBtnText: { ...typography.bodyLarge, color: colors.textInverse, fontWeight: '700' },
  secondaryModalBtn: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryModalBtnText: { ...typography.bodySmall, color: colors.primaryDark, fontWeight: '700' },
  cancelOutlineBtn: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: colors.dangerSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelOutlineBtnText: { ...typography.bodySmall, color: colors.danger, fontWeight: '700' },
  ghostModalBtn: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  ghostModalBtnText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  questionCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.xs,
  },
  questionTitle: { ...typography.h3, textAlign: 'center', fontWeight: '700' },
  questionSub: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center', lineHeight: 20 },
  slotBadgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    padding: spacing.sm,
    borderRadius: radius.md,
    gap: spacing.xs,
  },
  slotBadgeText: { ...typography.caption, color: colors.textPrimary, fontWeight: '600', flex: 1 },
  inlineLinkBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  inlineLinkText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  toggleViewRow: { flexDirection: 'row', gap: spacing.xs },
  toggleTabBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
  },
  toggleTabBtnActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  toggleTabText: { ...typography.caption, color: colors.textSecondary, fontWeight: '700' },
  toggleTabTextActive: { color: colors.textInverse },
  tableSelectCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 4,
  },
  tableSelectCardActive: {
    borderColor: colors.primaryDark,
    borderWidth: 2,
    backgroundColor: colors.primarySubtle,
  },
  tableSelectTitle: { ...typography.bodyLarge, fontWeight: '700', color: colors.textPrimary, flex: 1 },
  tableSeatPill: {
    backgroundColor: colors.surfaceSubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.full,
  },
  tableSeatPillText: { ...typography.caption, fontWeight: '700', color: colors.primaryDark },
  tableSelectMeta: { ...typography.bodySmall, color: colors.textSecondary },
  tableReasonText: { ...typography.caption, color: colors.primaryDark, fontWeight: '600', marginTop: 2 },
  emptyTableWrap: { paddingVertical: spacing.md, gap: spacing.sm },
  emptyHelperText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center' },
  loginGateBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: spacing.sm,
  },
  accountInfoCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: 4,
  },
  accountLine: { ...typography.bodySmall, color: colors.textPrimary },
  promoInputRow: { flexDirection: 'row', gap: spacing.xs, alignItems: 'center' },
  promoApplyBtn: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.espresso,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoApplyBtnText: { ...typography.bodySmall, color: colors.textInverse, fontWeight: '700' },
  promoAppliedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.successSubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  promoAppliedCode: { ...typography.bodySmall, color: colors.success, fontWeight: '700' },
  promoAppliedSub: { ...typography.caption, color: colors.textSecondary },
  promoRemoveBtn: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  promoRemoveText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  promoSuggestChip: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    backgroundColor: colors.primarySubtle,
    justifyContent: 'center',
  },
  promoSuggestChipText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  summaryCard: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.md,
    gap: 6,
  },
  summaryCardHeading: { ...typography.bodyLarge, fontWeight: '700', color: colors.espresso, marginBottom: 4 },
  summaryItemLine: { ...typography.bodySmall, color: colors.textPrimary, lineHeight: 20 },
  summaryKey: { fontWeight: '700', color: colors.textPrimary },
  summaryDrinkText: { ...typography.bodySmall, color: colors.textSecondary },
  summaryDivider: { height: 1, backgroundColor: colors.border, marginVertical: 4 },
  summaryTotalKey: { ...typography.bodyLarge, fontWeight: '700', color: colors.textPrimary },
  summaryTotalVal: { ...typography.h3, fontWeight: '700', color: colors.primaryDark },
  payNote: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  confirmQuestionText: { ...typography.h3, textAlign: 'center', color: colors.espresso, fontWeight: '700' },
  twoBtnRow: { flexDirection: 'row', gap: spacing.sm },
  editChoiceBox: {
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  editChoiceChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderMedium,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  editChoiceText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  resultSuccessBox: {
    backgroundColor: colors.successSubtle,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: 'center',
    gap: 6,
  },
  resultTitle: { ...typography.h2, color: colors.success, fontWeight: '700' },
  resultOrderCode: { ...typography.bodyLarge, fontWeight: '700', color: colors.textPrimary },
  resultQrCode: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  resultStatusPill: {
    backgroundColor: colors.warningSubtle,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.full,
    marginVertical: 4,
  },
  resultStatusText: { ...typography.bodySmall, color: colors.warning, fontWeight: '700' },
  resultMetaText: { ...typography.bodySmall, color: colors.textSecondary, textAlign: 'center' },
  resultTotalText: { ...typography.bodyLarge, color: colors.primaryDark, fontWeight: '700', marginTop: 4 },
  cartDrawerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  cartDrawerName: { ...typography.bodySmall, fontWeight: '700', color: colors.textPrimary },
  cartDrawerPrice: { ...typography.caption, color: colors.textSecondary },
  quickMenuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  quickMenuName: { ...typography.bodySmall, color: colors.textPrimary },
  quickMenuPrice: { ...typography.caption, color: colors.textSecondary },
  quickAddChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.primaryDark,
    backgroundColor: colors.surface,
  },
  quickAddChipText: { ...typography.caption, color: colors.primaryDark, fontWeight: '700' },
  summaryLabel: { ...typography.bodySmall, color: colors.textSecondary },
  summaryValue: { ...typography.h3, color: colors.primaryDark, fontWeight: '700' },
});

export default AICoffeeAssistantView;
