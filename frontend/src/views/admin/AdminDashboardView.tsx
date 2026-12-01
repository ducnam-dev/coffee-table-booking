import React, { useState, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
  DeviceEventEmitter,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { Badge } from '../../components/Badge';
import { FadeInView } from '../../components/FadeInView';
import {
  AdminDashboardPresenter,
  AdminDashboardViewInterface,
  AdminDashboardData,
} from '../../presenters/AdminDashboardPresenter';
import { useAppDispatch } from '../../store';
import { logout } from '../../store/slices/authSlice';
import { UserModel } from '../../models/UserModel';
import { NEW_BOOKING_EVENT } from '../../components/AdminBookingNotifier';
import { getApiErrorMessage } from '../../config/axiosClient';
import { formatDateDDMMYYYY } from '../../utils/dateTime';

const CARD_GAP = 12;

const NAV_ITEMS = [
  { key: 'AdminBookings',     icon: 'clipboard-outline', label: 'Quản Lý Đặt Bàn',    desc: 'Duyệt & hủy vé' },
  { key: 'AdminTables',       icon: 'grid-outline',      label: 'Quản Lý Bàn',        desc: 'Sơ đồ & thêm bàn' },
  { key: 'AdminMenu',         icon: 'cafe-outline',      label: 'Quản Lý Thực Đơn',   desc: 'Thêm món & giá' },
  { key: 'AdminPromotions',   icon: 'pricetag-outline',  label: 'Quản Lý Khuyến Mãi', desc: 'Mã giảm & ưu đãi' },
  { key: 'AdminUsers',        icon: 'people-outline',    label: 'Quản Lý Khách Hàng', desc: 'Tài khoản & khóa' },
  { key: 'AdminUserTracking', icon: 'analytics-outline', label: 'Thống Kê Hành Vi',   desc: 'Món xem & đặt nhiều', isHighlight: true },
];

export const AdminDashboardView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [processingId, setProcessingId] = useState<number | null>(null);

  const navCols = responsive.gridColumns;
  const navCardWidth =
    (responsive.contentWidth - responsive.horizontalPadding * 2 - CARD_GAP * (navCols - 1)) /
    navCols;

  const viewCallbacks: AdminDashboardViewInterface = {
    showLoading: (l) => { if (!refreshing) setLoading(l); },
    showError: (msg) => Alert.alert('Không thể tải dữ liệu', msg),
    renderDashboard: (d) => { setData(d); setLoading(false); setRefreshing(false); },
  };

  const presenter = new AdminDashboardPresenter(viewCallbacks);

  const refreshData = useCallback(() => {
    presenter.loadDashboardData();
  }, []);

  useFocusEffect(useCallback(() => { refreshData(); }, [refreshData]));

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(NEW_BOOKING_EVENT, () => refreshData());
    return () => sub.remove();
  }, [refreshData]);

  const handleLogout = () => {
    Alert.alert('Đăng Xuất Quản Trị', 'Bạn muốn đăng xuất khỏi tài khoản Quản lý?', [
      { text: 'Giữ đăng nhập', style: 'cancel' },
      {
        text: 'Đăng Xuất',
        style: 'destructive',
        onPress: async () => {
          await UserModel.logout();
          dispatch(logout());
        },
      },
    ]);
  };

  const onRefresh = () => {
    setRefreshing(true);
    refreshData();
  };

  const occupancyRate = data?.occupancyRate || 0;

  if (loading && !data) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <View style={styles.headerShell}>
          <View style={[styles.headerInner, responsive.pageContainerStyle, { paddingHorizontal: responsive.horizontalPadding }]}>
            <Text accessibilityRole="header" style={styles.headerTitle}>Pam Coffee & Tea</Text>
          </View>
        </View>
        <View style={styles.loadingBody}>
          <ActivityIndicator size="large" color={colors.primaryDark} />
          <Text style={styles.loadingText}>Đang tải dữ liệu quản lý...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      {/* ── Header ── */}
      <View style={styles.headerShell}>
        <View style={[styles.headerInner, responsive.pageContainerStyle, { paddingHorizontal: responsive.horizontalPadding }]}>
          <View style={styles.headerLeft}>
            <Text accessibilityRole="header" style={styles.headerTitle}>Pam Coffee & Tea</Text>
            <View style={styles.badgeRow}>
              <Ionicons name="shield-checkmark" size={14} color={colors.primaryDark} />
              <Text style={styles.roleSubtitle}>Trung tâm Quản lý</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <AnimatedScaleButton
              style={styles.bellBtn}
              accessibilityLabel={`Mở thông báo quản lý: ${data?.pendingCount || 0} đơn mới`}
              onPress={() => navigation.navigate('Notifications')}
            >
              <Ionicons
                name={(data?.pendingCount || 0) > 0 ? 'notifications' : 'notifications-outline'}
                size={20}
                color={colors.textPrimary}
              />
              {(data?.pendingCount || 0) > 0 && (
                <View style={styles.bellBadge}>
                  <Text style={styles.bellBadgeText}>
                    {data!.pendingCount > 99 ? '99+' : data!.pendingCount}
                  </Text>
                </View>
              )}
            </AnimatedScaleButton>
            <AnimatedScaleButton
              style={styles.logoutBtn}
              accessibilityLabel="Đăng xuất tài khoản quản lý"
              onPress={handleLogout}
            >
              <Ionicons name="log-out-outline" size={20} color={colors.danger} />
            </AnimatedScaleButton>
          </View>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          responsive.pageContainerStyle,
          { paddingHorizontal: responsive.horizontalPadding },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} colors={[colors.primaryDark]} tintColor={colors.primaryDark} />}
      >
        <FadeInView>
          {/* Doanh thu ước tính */}
          <AnimatedScaleButton
            style={styles.revenueCard}
            accessibilityLabel={`Doanh thu ước tính ${(data?.totalRevenue || 0).toLocaleString('vi-VN')} đồng. Bấm để xem danh sách đơn`}
            onPress={() => navigation.navigate('AdminBookings')}
          >
            <View style={styles.revenueLeft}>
              <View style={styles.revenueIconBox}>
                <Ionicons name="cash-outline" size={22} color={colors.primaryLight} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.revenueValue}>
                  {(data?.totalRevenue || 0).toLocaleString('vi-VN')} đ
                </Text>
                <Text style={styles.revenueSub}>Doanh thu ước tính • Xem chi tiết đơn</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textInverseMuted} />
          </AnimatedScaleButton>

          {/* 3 ô chỉ số nhanh */}
          <View style={styles.metricsRow}>
            <View style={{ flex: 1 }}>
              <AnimatedScaleButton
                style={[styles.metricCard, styles.metricCardAmber]}
                accessibilityLabel={`Đơn chờ duyệt: ${data?.pendingCount || 0} đơn`}
                onPress={() => navigation.navigate('AdminTables', { initialTab: 'bookings' })}
              >
                <View style={styles.metricCardHeader}>
                  <Ionicons name="time-outline" size={18} color={colors.primaryDark} />
                  <Ionicons name="chevron-forward" size={14} color={colors.espresso} />
                </View>
                <Text style={styles.metricValAmber}>{data?.pendingCount || 0} đơn</Text>
                <Text style={styles.metricLblAmber}>Chờ duyệt</Text>
              </AnimatedScaleButton>
            </View>

            <View style={{ flex: 1 }}>
              <AnimatedScaleButton
                style={styles.metricCard}
                accessibilityLabel={`Tỷ lệ lấp đầy bàn: ${occupancyRate} phần trăm`}
                onPress={() => navigation.navigate('AdminTables')}
              >
                <View style={styles.metricCardHeader}>
                  <Ionicons name="pie-chart-outline" size={18} color={colors.espresso} />
                  <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                </View>
                <Text style={styles.metricValNormal}>{occupancyRate}%</Text>
                <Text style={styles.metricLblNormal}>Tỷ lệ lấp đầy</Text>
              </AnimatedScaleButton>
            </View>

            <View style={{ flex: 1 }}>
              <AnimatedScaleButton
                style={styles.metricCard}
                accessibilityLabel={`Tổng lượt đặt bàn: ${data?.totalReservations || 0} lượt`}
                onPress={() => navigation.navigate('AdminBookings')}
              >
                <View style={styles.metricCardHeader}>
                  <Ionicons name="calendar-outline" size={18} color={colors.espresso} />
                  <Ionicons name="chevron-forward" size={14} color={colors.textMuted} />
                </View>
                <Text style={styles.metricValNormal}>{data?.totalReservations || 0} lượt</Text>
                <Text style={styles.metricLblNormal}>Tổng lượt đặt</Text>
              </AnimatedScaleButton>
            </View>
          </View>

          {/* Thanh trạng thái bàn trống */}
          <View style={styles.availBar}>
            <View style={styles.availBarLeft}>
              <Ionicons name="grid-outline" size={16} color={colors.textSecondary} />
              <Text style={styles.availBarText}>
                Bàn trống: <Text style={styles.availBarHighlight}>{data?.availableTables || 0}</Text>/{data?.totalTables || 0} bàn
              </Text>
            </View>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${Math.min(100, Math.max(0, 100 - occupancyRate))}%` as any },
                ]}
              />
            </View>
          </View>
        </FadeInView>

        {/* ── Phân Hệ Quản Lý ── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={styles.sectionTitle}>Phân Hệ Quản Lý</Text>
              <Text style={styles.sectionSub}>Chọn khu vực cần xử lý và cập nhật dữ liệu</Text>
            </View>
          </View>

          <View style={styles.navGrid}>
            {NAV_ITEMS.map((item) => (
              <View key={item.key} style={{ width: navCardWidth }}>
                <AnimatedScaleButton
                  style={[
                    styles.navCard,
                    item.isHighlight && styles.navCardHighlight,
                  ]}
                  accessibilityLabel={`${item.label}: ${item.desc}`}
                  onPress={() => navigation.navigate(item.key)}
                >
                  <View style={[styles.navIconBox, item.isHighlight && styles.navIconBoxHighlight]}>
                    <Ionicons
                      name={item.icon as any}
                      size={24}
                      color={item.isHighlight ? colors.primaryDark : colors.primary}
                    />
                  </View>
                  <Text style={styles.navLabel}>{item.label}</Text>
                  <Text style={styles.navDesc}>{item.desc}</Text>
                  <View style={styles.navArrow}>
                    <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
                  </View>
                </AnimatedScaleButton>
              </View>
            ))}
          </View>
        </View>

        {/* ── Đơn Đặt Bàn Mới Nhất ── */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text accessibilityRole="header" style={styles.sectionTitle}>Đơn Đặt Bàn Mới Nhất</Text>
            <AnimatedScaleButton
              accessibilityLabel="Xem tất cả đơn đặt bàn"
              onPress={() => navigation.navigate('AdminTables', { initialTab: 'bookings' })}
              style={styles.seeAllBtn}
            >
              <Text style={styles.seeAllText}>Xem tất cả</Text>
            </AnimatedScaleButton>
          </View>

          {!data?.recentReservations || data.recentReservations.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="calendar-outline" size={36} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có đơn đặt bàn nào</Text>
              <Text style={styles.emptyText}>Đơn mới của khách sẽ tự động xuất hiện tại đây.</Text>
            </View>
          ) : (
            data.recentReservations.map((res) => {
              const isConfirmed = res.status === 'CONFIRMED' || res.status === 'COMPLETED';
              const isPending = res.status === 'PENDING';
              const isBusy = processingId === res.id;

              return (
                <View key={res.id} style={styles.resCard}>
                  <View style={styles.resCardTop}>
                    <View style={styles.resAvatar}>
                      <Text style={styles.resAvatarText}>
                        {(res.customerName || 'K').charAt(0).toUpperCase()}
                      </Text>
                    </View>
                    <View style={styles.resInfo}>
                      <Text style={styles.resCustName}>{res.customerName || 'Khách hàng'}</Text>
                      <Text style={styles.resMeta}>
                        Bàn {res.tableNumber} • {formatDateDDMMYYYY(res.reservationDate) || 'Chưa rõ ngày'} lúc {res.reservationTime}
                      </Text>
                    </View>
                    <Badge
                      label={
                        res.status === 'COMPLETED'
                          ? 'Khách đã đến'
                          : isConfirmed
                            ? 'Đã duyệt'
                            : isPending
                              ? 'Chờ duyệt'
                              : res.status === 'REJECTED'
                                ? 'Đã từ chối'
                                : 'Đã hủy'
                      }
                      variant={isConfirmed ? 'success' : isPending ? 'warning' : 'danger'}
                    />
                  </View>

                  {isPending && (
                    <View style={styles.resActions}>
                      {isBusy ? (
                        <ActivityIndicator style={{ flex: 1, minHeight: 44 }} color={colors.primaryDark} />
                      ) : (
                        <>
                          <AnimatedScaleButton
                            style={styles.approveBtn}
                            accessibilityLabel={`Duyệt đơn đặt bàn của ${res.customerName}`}
                            onPress={async () => {
                              setProcessingId(res.id);
                              try {
                                await presenter.approveReservation(res.id);
                              } catch (err) {
                                Alert.alert('Không thể duyệt đơn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
                              } finally {
                                setProcessingId(null);
                              }
                            }}
                          >
                            <Ionicons name="checkmark-circle-outline" size={18} color={colors.textInverse} />
                            <Text style={styles.approveBtnText}>Phê Duyệt</Text>
                          </AnimatedScaleButton>
                          <AnimatedScaleButton
                            style={styles.rejectBtn}
                            accessibilityLabel={`Từ chối đơn đặt bàn của ${res.customerName}`}
                            onPress={() =>
                              Alert.alert('Từ chối đơn đặt bàn', `Từ chối đơn của ${res.customerName}?`, [
                                { text: 'Giữ lại', style: 'cancel' },
                                {
                                  text: 'Từ Chối Đơn',
                                  style: 'destructive',
                                  onPress: async () => {
                                    setProcessingId(res.id);
                                    try {
                                      await presenter.rejectReservation(res.id);
                                    } catch (err) {
                                      Alert.alert('Không thể từ chối', getApiErrorMessage(err, 'Vui lòng thử lại.'));
                                    } finally {
                                      setProcessingId(null);
                                    }
                                  },
                                },
                              ])
                            }
                          >
                            <Text style={styles.rejectBtnText}>Từ Chối</Text>
                          </AnimatedScaleButton>
                        </>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </View>

        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  headerShell: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    ...shadows.soft,
  },
  headerInner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  headerLeft: { flex: 1, gap: 2, marginRight: spacing.sm },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  roleSubtitle: {
    ...typography.caption,
    fontWeight: '700',
    color: colors.primaryDark,
  },
  headerTitle: {
    ...typography.h2,
    color: colors.textPrimary,
  },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceSubtle,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bellBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    backgroundColor: colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.surface,
  },
  bellBadgeText: { color: colors.textInverse, fontSize: 11, fontWeight: '800' },
  logoutBtn: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.dangerSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    paddingTop: spacing.lg,
    paddingBottom: 48,
  },
  loadingBody: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  loadingText: { ...typography.body, color: colors.textMuted },
  revenueCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.espresso,
    borderRadius: radius.xl,
    padding: spacing.lg,
    marginBottom: spacing.md,
    ...shadows.medium,
  },
  revenueLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1 },
  revenueIconBox: {
    width: 48,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceInverseTranslucent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  revenueValue: {
    ...typography.h1,
    fontSize: 24,
    color: colors.textInverse,
  },
  revenueSub: {
    ...typography.caption,
    color: colors.textInverseMuted,
    marginTop: 2,
    fontWeight: '600',
  },
  metricsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  metricCard: {
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    padding: spacing.md,
    minHeight: 96,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  metricCardAmber: {
    backgroundColor: colors.warningSubtle,
    borderColor: colors.borderStrong,
  },
  metricCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.xs,
  },
  metricValAmber: {
    ...typography.h3,
    fontWeight: '800',
    color: colors.espresso,
    marginTop: 2,
  },
  metricLblAmber: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
    marginTop: 2,
  },
  metricValNormal: {
    ...typography.h3,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  metricLblNormal: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  availBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.xxl,
    ...shadows.soft,
  },
  availBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  availBarText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  availBarHighlight: { color: colors.success, fontWeight: '800' },
  progressTrack: {
    flex: 1,
    height: 8,
    backgroundColor: colors.surfaceSubtle,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.primaryDark,
  },
  section: { marginBottom: spacing.xxl },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.md,
  },
  sectionTitle: { ...typography.h2, fontWeight: '800' },
  sectionSub: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  seeAllBtn: { paddingHorizontal: spacing.sm },
  seeAllText: { ...typography.caption, fontWeight: '700', color: colors.primaryDark },
  navGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CARD_GAP,
  },
  navCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    minHeight: 124,
    borderWidth: 1,
    borderColor: colors.border,
    position: 'relative',
    ...shadows.soft,
  },
  navCardHighlight: {
    backgroundColor: colors.warningSubtle,
    borderColor: colors.borderStrong,
  },
  navIconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  navIconBoxHighlight: {
    backgroundColor: colors.accentHighlight,
  },
  navLabel: {
    ...typography.bodyLarge,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  navDesc: {
    ...typography.caption,
    color: colors.textSecondary,
    marginTop: 2,
  },
  navArrow: {
    position: 'absolute',
    top: spacing.md,
    right: spacing.md,
  },
  resCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  resCardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  resAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.espresso,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resAvatarText: { color: colors.textInverse, fontWeight: '800', fontSize: 16 },
  resInfo: { flex: 1 },
  resCustName: { ...typography.bodyLarge, fontWeight: '700' },
  resMeta: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  resActions: {
    flexDirection: 'row',
    gap: spacing.sm,
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  approveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 44,
    borderRadius: radius.md,
    backgroundColor: colors.success,
  },
  approveBtnText: { ...typography.caption, color: colors.textInverse, fontWeight: '700' },
  rejectBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.dangerSubtle,
  },
  rejectBtnText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    gap: spacing.xs,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyTitle: { ...typography.bodyLarge, fontWeight: '700', marginTop: spacing.xs },
  emptyText: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },
});

export default AdminDashboardView;
