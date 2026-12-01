import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { useAppSelector } from '../../store';
import { ReservationModel } from '../../models/ReservationModel';
import { PromotionModel } from '../../models/PromotionModel';
import {
  compareCreatedAtDesc,
  formatBookingSlotText,
  formatCreatedAtDisplay,
  formatDateDDMMYYYY,
  formatTableDisplay,
} from '../../utils/dateTime';
import { Promotion, Reservation } from '../../types';

interface NotificationsViewProps {
  navigation: any;
}

interface NotificationItem {
  id: string;
  sortId: number;
  createdAt?: string;
  title: string;
  message: string;
  badgeLabel: string;
  badgeBg: string;
  badgeColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  iconColor: string;
  cardVariant: 'elevated' | 'amber';
  onPress?: () => void;
}

const buildManagerItems = (reservations: Reservation[], navigation: any): NotificationItem[] => {
  return reservations
    .filter(
      (r) =>
        r.status === 'PENDING' ||
        r.status === 'COMPLETED' ||
        r.status === 'CANCELLED' ||
        r.status === 'REJECTED' ||
        r.status === 'NO_SHOW'
    )
    .map((r) => {
      const tableInfo = formatTableDisplay(r.tableNumber, undefined, r.tableId);
      const slot = formatBookingSlotText(r.reservationTime, r.reservationDate);
      const slotSuffix = slot ? ` ${slot}` : '';
      const customer = r.customerName || 'Khách hàng';
      const onPress = () => navigation.navigate('AdminTables', { initialTab: 'bookings' });

      if (r.status === 'PENDING') {
        return {
          id: `mgr-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Đặt bàn ${tableInfo.code}`,
          message: `${customer} (${r.guestCount || 2} người) đặt ${tableInfo.withLabel}${slotSuffix}.`,
          badgeLabel: 'Có khách đặt bàn',
          badgeBg: colors.warningSubtle,
          badgeColor: colors.warning,
          icon: 'calendar-outline',
          iconColor: colors.warning,
          cardVariant: 'amber',
          onPress,
        };
      }
      if (r.status === 'COMPLETED') {
        return {
          id: `mgr-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Khách đến ${tableInfo.code}`,
          message: `${customer} (${r.guestCount || 2} người) đã đến nhận ${tableInfo.withLabel}${slotSuffix}.`,
          badgeLabel: 'Khách đã đến',
          badgeBg: colors.successSubtle,
          badgeColor: colors.success,
          icon: 'enter-outline',
          iconColor: colors.success,
          cardVariant: 'elevated',
          onPress,
        };
      }
      if (r.status === 'REJECTED') {
        return {
          id: `mgr-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Từ chối ${tableInfo.code}`,
          message: `Đã từ chối đơn ${tableInfo.withLabel} của ${customer}${slotSuffix}.`,
          badgeLabel: 'Đã từ chối',
          badgeBg: colors.dangerSubtle,
          badgeColor: colors.danger,
          icon: 'close-circle-outline',
          iconColor: colors.danger,
          cardVariant: 'elevated',
          onPress,
        };
      }
      if (r.status === 'NO_SHOW') {
        return {
          id: `mgr-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Không đến ${tableInfo.code}`,
          message: `Khách ${customer} không đến nhận ${tableInfo.withLabel}${slotSuffix}.`,
          badgeLabel: 'Khách không đến',
          badgeBg: colors.dangerSubtle,
          badgeColor: colors.danger,
          icon: 'person-remove-outline',
          iconColor: colors.danger,
          cardVariant: 'elevated',
          onPress,
        };
      }
      return {
        id: `mgr-${r.id}`,
        sortId: r.id,
        createdAt: r.createdAt,
        title: `Hủy bàn ${tableInfo.code}`,
        message: `Đơn ${tableInfo.withLabel} của ${customer}${slotSuffix} ở trạng thái đã hủy.`,
        badgeLabel: 'Đã hủy',
        badgeBg: colors.dangerSubtle,
        badgeColor: colors.danger,
        icon: 'close-circle-outline',
        iconColor: colors.danger,
        cardVariant: 'elevated',
        onPress,
      };
    });
};

const buildCustomerItems = (
  reservations: Reservation[],
  promotions: Promotion[],
  navigation: any
): NotificationItem[] => {
  const bookingItems: NotificationItem[] = reservations
    .filter(
      (r) =>
        r.status === 'CONFIRMED' ||
        r.status === 'REJECTED' ||
        r.status === 'CANCELLED' ||
        r.status === 'NO_SHOW'
    )
    .map((r) => {
      const tableInfo = formatTableDisplay(r.tableNumber, undefined, r.tableId);
      const slot = formatBookingSlotText(r.reservationTime, r.reservationDate);
      const slotSuffix = slot ? ` ${slot}` : '';
      const onPress = () => navigation.navigate('MyBookings');

      if (r.status === 'CONFIRMED') {
        return {
          id: `cust-res-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Đã duyệt ${tableInfo.code}`,
          message: `Đơn đặt ${tableInfo.withLabel} (${r.guestCount || 2} người)${slotSuffix} của bạn đã được duyệt.`,
          badgeLabel: 'Đã duyệt bàn',
          badgeBg: colors.successSubtle,
          badgeColor: colors.success,
          icon: 'checkmark-circle-outline',
          iconColor: colors.success,
          cardVariant: 'elevated',
          onPress,
        };
      }
      if (r.status === 'REJECTED') {
        return {
          id: `cust-res-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Từ chối ${tableInfo.code}`,
          message: `Đơn đặt ${tableInfo.withLabel}${slotSuffix} của bạn đã bị quán từ chối.`,
          badgeLabel: 'Bị từ chối',
          badgeBg: colors.dangerSubtle,
          badgeColor: colors.danger,
          icon: 'close-circle-outline',
          iconColor: colors.danger,
          cardVariant: 'elevated',
          onPress,
        };
      }
      if (r.status === 'NO_SHOW') {
        return {
          id: `cust-res-${r.id}`,
          sortId: r.id,
          createdAt: r.createdAt,
          title: `Không đến ${tableInfo.code}`,
          message: `Đơn đặt ${tableInfo.withLabel}${slotSuffix} được ghi nhận khách không đến.`,
          badgeLabel: 'Khách không đến',
          badgeBg: colors.dangerSubtle,
          badgeColor: colors.danger,
          icon: 'person-remove-outline',
          iconColor: colors.danger,
          cardVariant: 'elevated',
          onPress,
        };
      }
      return {
        id: `cust-res-${r.id}`,
        sortId: r.id,
        createdAt: r.createdAt,
        title: `Hủy bàn ${tableInfo.code}`,
        message: `Đơn đặt ${tableInfo.withLabel}${slotSuffix} đang ở trạng thái đã hủy.`,
        badgeLabel: 'Đã hủy',
        badgeBg: colors.dangerSubtle,
        badgeColor: colors.danger,
        icon: 'close-circle-outline',
        iconColor: colors.danger,
        cardVariant: 'elevated',
        onPress,
      };
    });

  const promoItems: NotificationItem[] = promotions.map((p) => {
    const minText = p.minOrderValue
      ? `, áp dụng đơn từ ${p.minOrderValue.toLocaleString('vi-VN')} đ`
      : '';
    const validFormatted = formatDateDDMMYYYY(p.validUntil);
    const validText = validFormatted ? ` (hạn đến ${validFormatted})` : '';
    return {
      id: `cust-promo-${p.id}`,
      sortId: p.id,
      createdAt: p.createdAt,
      title: `Khuyến mãi ${p.code}`,
      message: `${p.description ? `${p.description}. ` : `${p.title}. `}Nhập mã ${p.code} để giảm ${p.discountPercent}%${minText}${validText}.`,
      badgeLabel: `Khuyến mãi -${p.discountPercent}%`,
      badgeBg: colors.primarySubtle,
      badgeColor: colors.primaryDark,
      icon: 'pricetag-outline',
      iconColor: colors.primaryDark,
      cardVariant: 'amber',
      onPress: () => navigation.navigate('CustomerTabs', { screen: 'Booking' }),
    };
  });

  return [...bookingItems, ...promoItems];
};

export const NotificationsView: React.FC<NotificationsViewProps> = ({ navigation }) => {
  const insets = useSafeAreaInsets();
  const responsive = useResponsive();
  const user = useAppSelector((state) => state.auth.user);
  const isManager = user?.role === 'ROLE_MANAGER' || user?.role === 'ROLE_ADMIN';

  const [items, setItems] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadNotifications = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      if (isManager) {
        const list = await ReservationModel.getAllReservations();
        const combined = buildManagerItems(Array.isArray(list) ? list : [], navigation);
        combined.sort((a, b) => compareCreatedAtDesc(a.createdAt, a.sortId, b.createdAt, b.sortId));
        setItems(combined);
      } else {
        const [reservations, promotions] = await Promise.all([
          ReservationModel.getAllReservations(user?.id),
          PromotionModel.getActivePromotions().catch(() => [] as Promotion[]),
        ]);
        const combined = buildCustomerItems(
          Array.isArray(reservations) ? reservations : [],
          Array.isArray(promotions) ? promotions : [],
          navigation
        );
        combined.sort((a, b) => compareCreatedAtDesc(a.createdAt, a.sortId, b.createdAt, b.sortId));
        setItems(combined);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isManager, navigation, user?.id]);

  useFocusEffect(
    useCallback(() => {
      loadNotifications();
    }, [loadNotifications])
  );

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
      <View style={styles.headerOuter}>
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <Text style={styles.headerTitle} accessibilityRole="header">
            {isManager ? 'Thông Báo Quản Lý' : 'Thông Báo'}
          </Text>
          <AnimatedScaleButton
            onPress={() => loadNotifications(true)}
            style={styles.backBtn}
            accessibilityLabel="Làm mới thông báo"
          >
            <Ionicons name="refresh" size={20} color={colors.textPrimary} />
          </AnimatedScaleButton>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator style={styles.loader} size="large" color={colors.primary} />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            {
              paddingHorizontal: responsive.horizontalPadding,
              paddingBottom: Math.max(insets.bottom, 20) + 30,
            },
            responsive.pageContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadNotifications(true)} colors={[colors.primary]} />
          }
        >
          {items.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="notifications-off-outline" size={44} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có thông báo nào</Text>
              <Text style={styles.emptySub}>
                {isManager
                  ? 'Thông báo có khách đặt bàn, khách đến hoặc khách hủy sẽ hiển thị tại đây.'
                  : 'Thông báo duyệt bàn, từ chối/hủy đặt bàn hoặc khuyến mãi mới sẽ hiển thị tại đây.'}
              </Text>
            </View>
          ) : (
            items.map((item) => (
              <View key={item.id} style={styles.itemWrap}>
                <AnimatedScaleButton
                  onPress={item.onPress}
                  accessibilityLabel={item.title}
                  style={styles.cardBtn}
                >
                  <BentoCard variant={item.cardVariant} padding="lg" style={styles.card}>
                    {/* Dòng 1: Icon + nhãn trạng thái */}
                    <View style={styles.statusRow}>
                      <Ionicons name={item.icon} size={18} color={item.iconColor} />
                      <View style={[styles.statusBadge, { backgroundColor: item.badgeBg }]}>
                        <Text style={[styles.statusBadgeText, { color: item.badgeColor }]}>
                          {item.badgeLabel}
                        </Text>
                      </View>
                    </View>

                    {/* Dòng 2: Tiêu đề ngắn chiếm hết chiều ngang */}
                    <Text style={styles.itemTitle}>{item.title}</Text>

                    {/* Dòng 3: Nội dung */}
                    <Text style={styles.message}>{item.message}</Text>

                    {/* Dòng 4: Thời gian */}
                    <Text style={styles.time}>{formatCreatedAtDisplay(item.createdAt)}</Text>
                  </BentoCard>
                </AnimatedScaleButton>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerOuter: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    ...typography.h2,
  },
  scroll: {
    paddingVertical: spacing.lg,
  },
  itemWrap: {
    marginBottom: 12,
  },
  cardBtn: {
    borderRadius: radius.lg,
  },
  card: {
    borderRadius: radius.lg,
    padding: 16,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 8,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.full,
    maxWidth: '100%',
  },
  statusBadgeText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  itemTitle: {
    width: '100%',
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 6,
  },
  message: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: colors.textSecondary,
    marginBottom: 8,
  },
  time: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: colors.textMuted,
  },
  loader: {
    marginTop: spacing.xxxl,
  },
  emptyBox: {
    alignItems: 'center',
    paddingTop: 64,
    paddingHorizontal: spacing.lg,
    gap: spacing.xs,
  },
  emptyTitle: {
    ...typography.bodyLarge,
    fontWeight: '700',
    marginTop: spacing.xs,
  },
  emptySub: {
    ...typography.bodySmall,
    color: colors.textMuted,
    textAlign: 'center',
  },
});

export default NotificationsView;

