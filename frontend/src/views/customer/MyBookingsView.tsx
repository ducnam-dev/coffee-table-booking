import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge, BadgeVariant } from '../../components/Badge';
import { MyBookingsPresenter, MyBookingsViewInterface } from '../../presenters/MyBookingsPresenter';
import { useAppDispatch, useAppSelector } from '../../store';
import { setReservations, updateReservationStatusInStore } from '../../store/slices/bookingsSlice';
import { formatDateDDMMYYYY } from '../../utils/dateTime';
import { Reservation, ReservationStatus } from '../../types';

interface MyBookingsViewProps {
  navigation: any;
}

const TABS: { key: ReservationStatus | 'ALL'; label: string }[] = [
  { key: 'ALL', label: 'Tất cả' },
  { key: 'CONFIRMED', label: 'Đã xác nhận' },
  { key: 'PENDING', label: 'Đang chờ' },
  { key: 'CANCELLED', label: 'Đã hủy' },
];

export const MyBookingsView: React.FC<MyBookingsViewProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const insets = useSafeAreaInsets();
  const user = useAppSelector((state) => state.auth.user);
  const reservations = useAppSelector((state) => state.bookings.reservations);

  const [loading, setLoading] = useState(false);
  const [selectedStatus, setSelectedStatus] = useState<ReservationStatus | 'ALL'>('ALL');

  const viewCallbacks: MyBookingsViewInterface = useMemo(
    () => ({
      showLoading: (l) => setLoading(l),
      showError: (msg) => Alert.alert('Lỗi', msg),
      renderBookings: (data) => dispatch(setReservations(data)),
    }),
    [dispatch]
  );

  const presenterRef = useRef<MyBookingsPresenter | null>(null);
  if (!presenterRef.current) {
    presenterRef.current = new MyBookingsPresenter(viewCallbacks);
  } else {
    presenterRef.current.setView(viewCallbacks);
  }
  const presenter = presenterRef.current;

  useEffect(() => {
    presenter.loadMyBookings(user?.id);
  }, [user?.id]);

  const filtered = presenter.filterByStatus(selectedStatus, reservations);

  const getStatusBadge = (status: ReservationStatus): { label: string; variant: BadgeVariant } => {
    switch (status) {
      case 'CONFIRMED':
        return { label: 'Đã xác nhận', variant: 'success' };
      case 'PENDING':
        return { label: 'Chờ duyệt', variant: 'warning' };
      case 'REJECTED':
        return { label: 'Bị từ chối', variant: 'danger' };
      case 'CANCELLED':
        return { label: 'Đã hủy', variant: 'danger' };
      case 'NO_SHOW':
        return { label: 'Khách không đến', variant: 'danger' };
      case 'COMPLETED':
        return { label: 'Hoàn thành', variant: 'info' };
    }
  };

  const handleCancel = (booking: Reservation) => {
    Alert.alert(
      'Hủy Đặt Bàn',
      `Bạn có chắc chắn muốn hủy đặt bàn ${booking.tableNumber} ngày ${formatDateDDMMYYYY(booking.reservationDate) || 'Chưa rõ ngày'}?`,
      [
        { text: 'Không', style: 'cancel' },
        {
          text: 'Hủy Bàn',
          style: 'destructive',
          onPress: async () => {
            const success = await presenter.cancelBooking(booking.id, reservations);
            if (success) {
              dispatch(updateReservationStatusInStore({ id: booking.id, status: 'CANCELLED' }));
              Alert.alert('Thành Công', 'Đã hủy đặt bàn thành công.');
            }
          },
        },
      ]
    );
  };

  const handleGoBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('CustomerTabs');
    }
  };

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
      {/* Header Tabs */}
      <View style={styles.headerOuter}>
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <View style={styles.navRow}>
            <AnimatedScaleButton
              onPress={handleGoBack}
              style={styles.backBtn}
              accessibilityLabel="Quay lại"
            >
              <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
            </AnimatedScaleButton>
            <Text style={styles.title} numberOfLines={1} accessibilityRole="header">Lịch Sử Đặt Bàn</Text>
            <AnimatedScaleButton
              onPress={() => presenter.loadMyBookings(user?.id)}
              style={styles.backBtn}
              accessibilityLabel="Làm mới lịch sử đặt bàn"
            >
              <Ionicons name="refresh" size={20} color={colors.textPrimary} />
            </AnimatedScaleButton>
          </View>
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
            contentContainerStyle={styles.tabsRow}
          >
            {TABS.map((tab) => {
              const isActive = selectedStatus === tab.key;
              return (
                <AnimatedScaleButton
                  key={tab.key}
                  onPress={() => setSelectedStatus(tab.key)}
                  style={[styles.tabChip, isActive && styles.tabChipActive]}
                  accessibilityLabel={`Lọc ${tab.label}`}
                  accessibilityState={{ selected: isActive }}
                >
                  <Text style={[styles.tabChipText, isActive && styles.tabChipTextActive]}>
                    {tab.label}
                  </Text>
                </AnimatedScaleButton>
              );
            })}
          </ScrollView>
        </View>
      </View>

      {/* Bookings List */}
      {loading ? (
        <ActivityIndicator style={styles.loader} color={colors.primary} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.listContainer,
            { paddingHorizontal: responsive.horizontalPadding },
            responsive.pageContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={loading}
              onRefresh={() => {
                presenter.loadMyBookings(user?.id);
              }}
              colors={[colors.primary]}
              tintColor={colors.primary}
            />
          }
        >
          {filtered.map((booking) => {
            const badge = getStatusBadge(booking.status);
            return (
              <View key={booking.id} style={styles.bookingCardWrap}>
                <BentoCard variant="elevated" padding="md">
                  <View style={styles.cardHeader}>
                    <View style={styles.tableBadge}>
                      <Ionicons name="restaurant" size={16} color={colors.primaryDark} />
                      <Text style={styles.tableBadgeText}>Bàn {booking.tableNumber}</Text>
                    </View>
                    <Badge label={badge.label} variant={badge.variant} />
                  </View>

                  <View style={styles.detailsRow}>
                    <View style={styles.detailCol}>
                      <Text style={styles.detailLabel}>NGÀY & GIỜ</Text>
                      <Text style={styles.detailVal}>
                        {formatDateDDMMYYYY(booking.reservationDate) || 'Chưa rõ ngày'} lúc {booking.reservationTime}
                      </Text>
                    </View>
                    <View style={styles.detailCol}>
                      <Text style={styles.detailLabel}>SỐ KHÁCH</Text>
                      <Text style={styles.detailVal}>{booking.guestCount} người</Text>
                    </View>
                  </View>

                  {booking.orderItems && booking.orderItems.length > 0 && (
                    <View style={styles.itemsSummary}>
                      <Text style={styles.itemsSummaryText} numberOfLines={2}>
                        Đã đặt trước {booking.orderItems.length} món nước (
                        {booking.orderItems.map((i) => i.name).join(', ')})
                      </Text>
                    </View>
                  )}

                  <View style={styles.cardFooter}>
                    <View>
                      <Text style={styles.footerLabel}>Tạm tính tại quầy:</Text>
                      <Text style={styles.footerPrice}>
                        {(() => {
                          const itemsSum = (booking.orderItems || []).reduce(
                            (sum, i: any) => sum + Number(i.price ?? i.menuItem?.price ?? 0) * Number(i.quantity ?? 1),
                            0
                          );
                          const total =
                            typeof booking.totalAmount === 'number' && booking.totalAmount > 0
                              ? booking.totalAmount
                              : Math.max(0, itemsSum - (booking.discountAmount || 0));
                          return `${total.toLocaleString('vi-VN')} đ`;
                        })()}
                      </Text>
                    </View>

                    <View style={styles.actionBtns}>
                      {booking.status === 'PENDING' && (
                        <AnimatedScaleButton
                          onPress={() => handleCancel(booking)}
                          style={styles.cancelBtn}
                          accessibilityLabel={`Hủy đặt bàn ${booking.tableNumber} ngày ${booking.reservationDate}`}
                        >
                          <Text style={styles.cancelBtnText}>Hủy Bàn</Text>
                        </AnimatedScaleButton>
                      )}

                      <AnimatedScaleButton
                        onPress={() => navigation.navigate('BookingDetail', { booking })}
                        style={styles.ticketBtn}
                        accessibilityLabel={`Xem vé đặt bàn ${booking.tableNumber}`}
                      >
                        <Ionicons name="qr-code-outline" size={16} color={colors.textInverse} />
                        <Text style={styles.ticketBtnText}>Xem Vé</Text>
                      </AnimatedScaleButton>
                    </View>
                  </View>
                </BentoCard>
              </View>
            );
          })}

          {filtered.length === 0 && (
            <View style={styles.emptyWrap}>
              <Ionicons name="calendar-outline" size={48} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có lịch đặt bàn nào</Text>
              <Text style={styles.emptyDesc}>Các lượt đặt bàn của bạn sẽ hiển thị tại đây.</Text>
              <AnimatedScaleButton
                onPress={() => navigation.navigate('CustomerTabs', { screen: 'Booking' })}
                style={styles.reserveNowBtn}
                accessibilityLabel="Đặt bàn ngay"
              >
                <Text style={styles.reserveNowBtnText}>Đặt Bàn Ngay</Text>
              </AnimatedScaleButton>
            </View>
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
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.sm,
  },
  backBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    ...typography.h2,
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center',
  },
  tabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
    paddingRight: spacing.xl,
  },
  tabChip: {
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.full,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabChipActive: {
    backgroundColor: colors.espresso,
    borderColor: colors.espresso,
  },
  tabChipText: {
    ...typography.bodySmall,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  tabChipTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  loader: {
    marginTop: spacing.xxxl,
  },
  listContainer: {
    paddingVertical: spacing.lg,
    paddingBottom: 40,
  },
  bookingCardWrap: {
    marginBottom: spacing.md,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.sm,
  },
  tableBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
  },
  tableBadgeText: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  detailsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginVertical: spacing.xs,
  },
  detailCol: {
    flex: 1,
    minWidth: 120,
  },
  detailLabel: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  detailVal: {
    ...typography.bodyLarge,
    fontWeight: '600',
    marginTop: 2,
  },
  itemsSummary: {
    backgroundColor: colors.surfaceSubtle,
    padding: spacing.xs,
    borderRadius: radius.sm,
    marginTop: spacing.xs,
  },
  itemsSummaryText: {
    ...typography.caption,
    color: colors.textSecondary,
  },
  cardFooter: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    marginTop: spacing.sm,
  },
  footerLabel: {
    ...typography.caption,
    color: colors.textMuted,
  },
  footerPrice: {
    ...typography.h3,
    color: colors.primaryDark,
    fontWeight: '800',
  },
  actionBtns: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  cancelBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    ...typography.bodySmall,
    color: colors.danger,
    fontWeight: '700',
  },
  ticketBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.espresso,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  ticketBtnText: {
    ...typography.bodySmall,
    color: colors.textInverse,
    fontWeight: '700',
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.huge,
  },
  emptyTitle: {
    ...typography.h3,
    marginTop: spacing.md,
  },
  emptyDesc: {
    ...typography.bodySmall,
    color: colors.textMuted,
    marginTop: 4,
  },
  reserveNowBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    height: 44,
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reserveNowBtnText: {
    ...typography.bodyLarge,
    color: colors.textInverse,
    fontWeight: '700',
  },
});

export default MyBookingsView;

