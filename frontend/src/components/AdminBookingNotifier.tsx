import React, { useEffect, useRef, useState } from 'react';
import {
  Animated,
  DeviceEventEmitter,
  StyleSheet,
  Text,
  TouchableOpacity,
  Vibration,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NavigationContainerRefWithCurrent } from '@react-navigation/native';
import { colors, radius, spacing, shadows } from '../theme/designTokens';
import { ReservationModel } from '../models/ReservationModel';
import { Reservation } from '../types';

/** Sự kiện phát ra khi có đơn đặt bàn mới — các màn hình quản lý lắng nghe để tự tải lại. */
export const NEW_BOOKING_EVENT = 'admin:new-booking';

const POLL_INTERVAL_MS = 10000;
const AUTO_HIDE_MS = 8000;

interface Props {
  navigationRef: NavigationContainerRefWithCurrent<any>;
}

/**
 * Theo dõi đơn đặt bàn mới cho Quản lý: định kỳ hỏi server, khi xuất hiện đơn
 * "Chờ duyệt" chưa từng thấy thì rung máy + hiện thông báo trượt xuống ở đầu màn hình.
 */
export const AdminBookingNotifier: React.FC<Props> = ({ navigationRef }) => {
  const insets = useSafeAreaInsets();
  const seenIds = useRef<Set<number> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const translateY = useRef(new Animated.Value(-200)).current;
  const [newBookings, setNewBookings] = useState<Reservation[]>([]);

  const hide = () => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    Animated.timing(translateY, { toValue: -200, duration: 250, useNativeDriver: true }).start(() =>
      setNewBookings([])
    );
  };

  const show = (items: Reservation[]) => {
    setNewBookings(items);
    Vibration.vibrate(400);
    Animated.spring(translateY, { toValue: 0, useNativeDriver: true, friction: 8 }).start();
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(hide, AUTO_HIDE_MS);
  };

  useEffect(() => {
    let cancelled = false;

    const check = async () => {
      const list = await ReservationModel.getAllReservations();
      if (cancelled || !Array.isArray(list)) return;

      // Lần đầu: chỉ ghi nhớ các đơn hiện có, không báo
      if (seenIds.current === null) {
        seenIds.current = new Set(list.map((r) => r.id));
        return;
      }

      const fresh = list.filter((r) => !seenIds.current!.has(r.id));
      fresh.forEach((r) => seenIds.current!.add(r.id));

      const pending = fresh.filter((r) => r.status === 'PENDING');
      if (pending.length > 0) {
        show(pending);
        DeviceEventEmitter.emit(NEW_BOOKING_EVENT, pending);
      }
    };

    check();
    const timer = setInterval(check, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, []);

  if (newBookings.length === 0) return null;

  const first = newBookings[0];
  const title =
    newBookings.length > 1 ? `Có ${newBookings.length} đơn đặt bàn mới` : 'Có đơn đặt bàn mới';
  const body =
    newBookings.length > 1
      ? `${first.customerName} và ${newBookings.length - 1} khách khác đang chờ duyệt`
      : `${first.customerName} • Bàn ${first.tableNumber} • ${first.guestCount} người • ${first.reservationTime}`;

  const openBookings = () => {
    hide();
    if (navigationRef.isReady()) {
      navigationRef.navigate('AdminTables', { initialTab: 'bookings' });
    }
  };

  return (
    <Animated.View
      accessibilityLiveRegion="polite"
      style={[styles.wrap, { top: insets.top + spacing.sm, transform: [{ translateY }] }]}
      pointerEvents="box-none"
    >
      <View style={styles.card}>
        <TouchableOpacity
          style={styles.mainAction}
          activeOpacity={0.9}
          accessibilityRole="button"
          accessibilityLabel={`${title}. ${body}. Chạm để xem và duyệt`}
          onPress={openBookings}
        >
          <View style={styles.iconBox}>
            <Ionicons name="notifications" size={22} color={colors.espresso} />
          </View>
          <View style={styles.textCol}>
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.body}>{body}</Text>
            <Text style={styles.action}>Chạm để xem & duyệt</Text>
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={hide}
          accessibilityRole="button"
          accessibilityLabel="Đóng thông báo đơn mới"
          style={styles.closeBtn}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="close" size={20} color={colors.textInverseMuted} />
        </TouchableOpacity>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    maxWidth: 560,
    alignSelf: 'center',
    zIndex: 1000,
    elevation: 20,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.espresso,
    borderRadius: radius.xl,
    padding: spacing.md,
    ...shadows.medium,
  },
  mainAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryLight,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1 },
  title: { color: colors.textInverse, fontWeight: '800', fontSize: 15, lineHeight: 22 },
  body: { color: colors.textInverseMuted, fontSize: 13, lineHeight: 19, marginTop: 2 },
  action: { color: colors.primaryLight, fontSize: 12, lineHeight: 18, fontWeight: '700', marginTop: 4 },
});

export default AdminBookingNotifier;
