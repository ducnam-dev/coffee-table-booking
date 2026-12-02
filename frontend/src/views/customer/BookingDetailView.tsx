import React from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { Badge, BadgeVariant } from '../../components/Badge';
import { QrCodeMatrix } from '../../components/QrCodeMatrix';
import { HOLD_POLICY_NOTE } from '../../utils/bookingRules';
import { formatDateDDMMYYYY } from '../../utils/dateTime';
import { Reservation, ReservationStatus } from '../../types';

interface BookingDetailViewProps {
  route: { params: { booking: Reservation } };
  navigation: any;
}

export const BookingDetailView: React.FC<BookingDetailViewProps> = ({ route, navigation }) => {
  const { booking } = route.params;
  const insets = useSafeAreaInsets();
  const responsive = useResponsive();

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

  const statusBadge = getStatusBadge(booking.status);

  return (
    <View style={[styles.container, { paddingTop: Math.max(insets.top, 16) + spacing.xs }]}>
      {/* Header */}
      <View style={styles.headerOuter}>
        <View style={[styles.header, { paddingHorizontal: responsive.horizontalPadding }, responsive.pageContainerStyle]}>
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <Text style={styles.headerTitle} accessibilityRole="header">Chi Tiết Vé Đặt Bàn</Text>
          <View style={{ width: 44 }} />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: responsive.horizontalPadding, paddingBottom: Math.max(insets.bottom, 20) + 30 },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Physical Coffee Ticket Card */}
        <FadeInView style={styles.ticketCard}>
          <View style={styles.ticketHeader}>
            <View style={styles.ticketTitleCol}>
              <Text style={styles.ticketSub} accessibilityRole="header">Phiếu Giữ Chỗ</Text>
              <Text style={styles.brandName}>Pam Coffee & Tea</Text>
            </View>
            <View style={styles.statusBadgeWrap}>
              <Badge label={statusBadge.label} variant={statusBadge.variant} style={styles.statusBadge} />
            </View>
          </View>

          {/* Perforated Divider */}
          <View style={styles.perforatedLine}>
            <View style={styles.leftHole} />
            <View style={styles.dashedLine} />
            <View style={styles.rightHole} />
          </View>

          {/* Ticket Body */}
          <View style={styles.ticketBody}>
            {(() => {
              const checkInCode = booking.qrCode || `PAM-RES-${booking.id}`;
              return (
                <View style={styles.qrBox} accessibilityLabel={`Mã check-in ${checkInCode}`}>
                  <QrCodeMatrix value={checkInCode} size={184} color={colors.espressoDark} />
                  <Text style={styles.qrCodeText}>{checkInCode}</Text>
                  <Text style={styles.qrHint}>Đưa mã này cho thu ngân khi đến quán để check-in</Text>
                </View>
              );
            })()}

            <View style={styles.infoGrid}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>BÀN SỐ</Text>
                <Text style={styles.infoValueLarge}>{booking.tableNumber || (booking as any).coffeeTable?.name || 'B01'}</Text>
              </View>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>SỐ KHÁCH</Text>
                <Text style={styles.infoValueLarge}>{booking.guestCount || (booking as any).guestNumber || 2} người</Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>NGÀY HẸN</Text>
                <Text style={styles.infoValue}>
                  {formatDateDDMMYYYY(booking.reservationDate) || 'Chưa rõ ngày'}
                </Text>
              </View>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>GIỜ ĐẾN</Text>
                <Text style={styles.infoValue}>{booking.reservationTime || '09:00'}</Text>
              </View>
            </View>

            <View style={styles.infoGrid}>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>NGƯỜI ĐẶT</Text>
                <Text style={styles.infoValue}>{booking.customerName || 'Quý khách'}</Text>
              </View>
              <View style={styles.infoCol}>
                <Text style={styles.infoLabel}>SỐ ĐIỆN THOẠI</Text>
                <Text style={styles.infoValue}>{booking.phone || (booking as any).customerPhone || 'Chưa cập nhật'}</Text>
              </View>
            </View>

            {booking.specialRequests ? (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>GHI CHÚ:</Text>
                <Text style={styles.noteText}>{booking.specialRequests}</Text>
              </View>
            ) : null}

            {(booking.status === 'PENDING' || booking.status === 'CONFIRMED') && (
              <View style={styles.noteBox}>
                <Text style={styles.noteLabel}>LƯU Ý GIỮ BÀN:</Text>
                <Text style={styles.noteText}>{HOLD_POLICY_NOTE}</Text>
              </View>
            )}
            {booking.cancelReason ? (
              <View style={styles.noteBox}>
                <Text style={[styles.noteLabel, { color: colors.danger }]}>LÝ DO HỦY:</Text>
                <Text style={styles.noteText}>{booking.cancelReason}</Text>
              </View>
            ) : null}

            {/* Pre-ordered items summary */}
            {booking.orderItems && booking.orderItems.length > 0 && (
              <View style={styles.itemsBox}>
                <Text style={styles.itemsHeading}>MÓN ĐÃ ĐẶT TRƯỚC</Text>
                {booking.orderItems.map((item, i) => (
                  <View key={i} style={styles.itemRow}>
                    <Text style={styles.itemName}>
                      {item.quantity}x {item.name}
                    </Text>
                    <Text style={styles.itemPrice}>
                      {(item.price * item.quantity).toLocaleString('vi-VN')} đ
                    </Text>
                  </View>
                ))}
              </View>
            )}

            {(() => {
              const itemsSum = (booking.orderItems || []).reduce(
                (sum, i: any) => sum + Number(i.price ?? i.menuItem?.price ?? 0) * Number(i.quantity ?? 1),
                0
              );
              const payable =
                typeof booking.totalAmount === 'number' && booking.totalAmount > 0
                  ? booking.totalAmount
                  : Math.max(0, itemsSum - (booking.discountAmount || 0));
              return (
                <View style={styles.depositRow}>
                  <View style={{ flex: 1, marginRight: spacing.sm }}>
                    <Text style={styles.depositLabel}>Tạm tính thanh toán tại quầy:</Text>
                    <Text style={styles.payAtCounterHint}>Không thu cọc trước • Thanh toán khi đến quán</Text>
                  </View>
                  <Text style={styles.depositValue}>
                    {payable > 0 ? `${payable.toLocaleString('vi-VN')} đ` : '0 đ (Miễn phí đặt bàn)'}
                  </Text>
                </View>
              );
            })()}
          </View>
        </FadeInView>

        {/* Action Buttons */}
        <View style={styles.actionsRow}>
          <AnimatedScaleButton
            onPress={() => navigation.navigate('MyBookings')}
            style={styles.historyBtn}
            accessibilityLabel="Xem lịch sử đặt bàn"
          >
            <Ionicons name="time-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.historyBtnText}>Lịch Sử Đặt Bàn</Text>
          </AnimatedScaleButton>

          <AnimatedScaleButton
            onPress={() => navigation.navigate('CustomerTabs', { screen: 'Home' })}
            style={styles.homeBtn}
            accessibilityLabel="Quay về trang chủ"
          >
            <Ionicons name="home-outline" size={16} color={colors.textInverse} />
            <Text style={styles.homeBtnText}>Về Trang Chủ</Text>
          </AnimatedScaleButton>
        </View>

        <AnimatedScaleButton
          onPress={() => Alert.alert('Hotline Quán', 'Gọi 0901 234 567 để được hỗ trợ tức thì.')}
          style={styles.contactSecondaryBtn}
          accessibilityLabel="Cần hỗ trợ, gọi hotline quán 0901 234 567"
        >
          <Ionicons name="call-outline" size={16} color={colors.textMuted} />
          <Text style={styles.contactSecondaryBtnText}>Cần hỗ trợ? Gọi hotline quán 0901 234 567</Text>
        </AnimatedScaleButton>
      </ScrollView>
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
    paddingVertical: spacing.xl,
    paddingBottom: spacing.xxxl,
  },
  ticketCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.prominent,
    overflow: 'hidden',
  },
  ticketHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: colors.surfaceSubtle,
  },
  ticketTitleCol: {
    flex: 1,
    marginRight: spacing.sm,
  },
  ticketSub: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.espresso,
  },
  brandName: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '600',
    marginTop: 2,
  },
  statusBadgeWrap: {
    alignItems: 'flex-end',
    flexShrink: 0,
  },
  statusBadge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
  },
  perforatedLine: {
    position: 'relative',
    height: 24,
    justifyContent: 'center',
    backgroundColor: colors.surfaceSubtle,
  },
  dashedLine: {
    height: 1,
    borderStyle: 'dashed',
    borderWidth: 1,
    borderColor: colors.borderMedium,
    marginHorizontal: spacing.xl,
  },
  leftHole: {
    position: 'absolute',
    left: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  rightHole: {
    position: 'absolute',
    right: -12,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  ticketBody: {
    padding: spacing.xl,
  },
  qrBox: {
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    marginBottom: spacing.lg,
  },
  qrCodeText: {
    ...typography.bodyLarge,
    fontWeight: '800',
    color: colors.espresso,
    letterSpacing: 1.5,
    marginTop: spacing.xs,
  },
  qrHint: {
    ...typography.caption,
    color: colors.textMuted,
    marginTop: 4,
    textAlign: 'center',
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  infoCol: {
    flex: 1,
    minWidth: 120,
  },
  infoLabel: {
    ...typography.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  infoValue: {
    ...typography.bodyLarge,
    fontWeight: '600',
    marginTop: 2,
  },
  infoValueLarge: {
    ...typography.h2,
    color: colors.primaryDark,
    fontWeight: '800',
    marginTop: 2,
  },
  noteBox: {
    backgroundColor: colors.surfaceSubtle,
    padding: spacing.md,
    borderRadius: radius.md,
    marginBottom: spacing.md,
  },
  noteLabel: {
    ...typography.caption,
    fontWeight: '700',
  },
  noteText: {
    ...typography.bodySmall,
    marginTop: 2,
  },
  itemsBox: {
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
    marginBottom: spacing.md,
  },
  itemsHeading: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: spacing.xs,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginVertical: 3,
    gap: spacing.sm,
  },
  itemName: {
    ...typography.bodySmall,
    flex: 1,
    paddingRight: spacing.xs,
  },
  itemPrice: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  depositRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.primarySubtle,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.xs,
    flexWrap: 'wrap',
    gap: 6,
  },
  depositLabel: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.espresso,
  },
  payAtCounterHint: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  depositValue: {
    ...typography.h3,
    color: colors.primaryDark,
    fontWeight: '800',
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.xl,
  },
  historyBtn: {
    flex: 1,
    minWidth: 150,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1.5,
    borderColor: colors.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    gap: 6,
  },
  historyBtnText: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  homeBtn: {
    flex: 1,
    minWidth: 150,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: colors.espresso,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    gap: 6,
    ...shadows.soft,
  },
  homeBtnText: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textInverse,
  },
  contactSecondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    marginTop: spacing.md,
    minHeight: 44,
    paddingVertical: spacing.sm,
  },
  contactSecondaryBtnText: {
    ...typography.bodySmall,
    color: colors.textMuted,
  },
});

export default BookingDetailView;

