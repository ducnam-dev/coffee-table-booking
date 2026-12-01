import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { ReservationModel } from '../../models/ReservationModel';
import { getApiErrorMessage } from '../../config/axiosClient';
import { formatDateDDMMYYYY } from '../../utils/dateTime';
import { Reservation, ReservationStatus } from '../../types';

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  CONFIRMED: 'Đã duyệt',
  COMPLETED: 'Khách đã đến',
  REJECTED: 'Đã từ chối',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Khách không đến',
};

export const AdminBookingsView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const responsive = useResponsive();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<ReservationStatus | 'ALL'>('ALL');

  const loadData = async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const data = await ReservationModel.getAllReservations();
      setReservations(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleUpdateStatus = async (id: number, status: ReservationStatus) => {
    setUpdatingId(id);
    try {
      await ReservationModel.updateStatus(id, status);
      await loadData();
      Alert.alert('Thành công', `Đơn đã chuyển sang "${STATUS_LABEL[status]}"`);
    } catch (err) {
      Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể cập nhật đơn đặt bàn.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const filtered = reservations.filter((r) => {
    if (filter === 'ALL') return true;
    if (filter === 'CANCELLED') return r.status === 'CANCELLED' || r.status === 'REJECTED';
    return r.status === filter;
  });

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.headerOuter}>
        <View style={[styles.header, responsive.pageContainerStyle]}>
          <AnimatedScaleButton
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            accessibilityLabel="Quay lại"
          >
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </AnimatedScaleButton>
          <Text style={styles.headerTitle} accessibilityRole="header">Quản Lý Đặt Bàn</Text>
          <AnimatedScaleButton
            onPress={() => loadData(true)}
            style={styles.backBtn}
            accessibilityLabel="Làm mới danh sách đặt bàn"
          >
            <Ionicons name="refresh" size={20} color={colors.textPrimary} />
          </AnimatedScaleButton>
        </View>
      </View>

      <View style={styles.filterBarOuter}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={[styles.filterBar, responsive.pageContainerStyle]}
        >
          {(['ALL', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const).map((s) => (
            <AnimatedScaleButton
              key={s}
              onPress={() => setFilter(s)}
              style={[styles.filterChip, filter === s && styles.filterChipActive]}
              accessibilityLabel={`Lọc theo ${s === 'ALL' ? 'tất cả đơn' : STATUS_LABEL[s]}`}
              accessibilityState={{ selected: filter === s }}
            >
              <Text style={[styles.filterChipText, filter === s && styles.filterChipTextActive]}>
                {s === 'ALL' ? 'Tất cả' : STATUS_LABEL[s]}
              </Text>
            </AnimatedScaleButton>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingHorizontal: responsive.horizontalPadding },
            responsive.pageContainerStyle,
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => loadData(true)} colors={[colors.primary]} />
          }
        >
          {filtered.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="calendar-outline" size={44} color={colors.textMuted} />
              <Text style={styles.emptyTitle}>Chưa có đơn đặt bàn nào</Text>
              <Text style={styles.emptySub}>
                {filter === 'ALL' ? 'Khi khách đặt bàn, đơn sẽ hiển thị tại đây.' : `Không có đơn ở trạng thái "${STATUS_LABEL[filter]}".`}
              </Text>
            </View>
          ) : (
            filtered.map((r) => (
              <View key={r.id} style={styles.cardWrap}>
                <BentoCard variant="elevated" padding="md">
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, marginRight: spacing.sm }}>
                      <Text style={styles.custName}>{r.customerName}</Text>
                      <Text style={styles.phone}>SĐT: {r.phone}</Text>
                    </View>
                    <Badge
                      label={STATUS_LABEL[r.status] || r.status}
                      variant={r.status === 'CONFIRMED' || r.status === 'COMPLETED' ? 'success' : r.status === 'PENDING' ? 'warning' : 'danger'}
                    />
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>
                      Bàn <Text style={{ fontWeight: '700' }}>{r.tableNumber}</Text> • {r.guestCount} người
                    </Text>
                    <Text style={styles.metaText}>
                      {formatDateDDMMYYYY(r.reservationDate) || 'Chưa rõ ngày'} lúc {r.reservationTime}
                    </Text>
                  </View>

                  {r.specialRequests ? (
                    <Text style={styles.note}>Ghi chú: {r.specialRequests}</Text>
                  ) : null}

                  <View style={styles.priceRow}>
                    <Text style={styles.priceLabel}>Tạm tính tại quầy:</Text>
                    <Text style={styles.priceVal}>
                      {(r.totalAmount || 0).toLocaleString('vi-VN')} đ
                    </Text>
                  </View>

                  {r.status === 'PENDING' && (
                    <View style={styles.btnRow}>
                      <AnimatedScaleButton
                        disabled={updatingId === r.id}
                        onPress={() => handleUpdateStatus(r.id, 'CONFIRMED')}
                        style={[styles.approveBtn, updatingId === r.id && styles.btnDisabled]}
                        accessibilityLabel={`Phê duyệt đơn của ${r.customerName}`}
                      >
                        <Text style={styles.approveText}>
                          {updatingId === r.id ? 'Đang xử lý...' : 'Phê Duyệt'}
                        </Text>
                      </AnimatedScaleButton>
                      <AnimatedScaleButton
                        disabled={updatingId === r.id}
                        onPress={() =>
                          Alert.alert('Xác nhận từ chối', `Từ chối đơn đặt bàn của ${r.customerName}?`, [
                            { text: 'Hủy', style: 'cancel' },
                            { text: 'Từ chối đơn', style: 'destructive', onPress: () => handleUpdateStatus(r.id, 'REJECTED') },
                          ])
                        }
                        style={[styles.rejectBtn, updatingId === r.id && styles.btnDisabled]}
                        accessibilityLabel={`Từ chối đơn của ${r.customerName}`}
                      >
                        <Text style={styles.rejectText}>Từ Chối</Text>
                      </AnimatedScaleButton>
                    </View>
                  )}
                </BentoCard>
              </View>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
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
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h2 },
  filterBarOuter: {
    backgroundColor: colors.surfaceSubtle,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  filterBar: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  filterChip: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  filterChipText: { ...typography.bodySmall, color: colors.textSecondary, fontWeight: '600' },
  filterChipTextActive: { color: colors.textInverse, fontWeight: '700' },
  scroll: { paddingVertical: spacing.lg, paddingBottom: 60 },
  emptyBox: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing.lg, gap: spacing.xs },
  emptyTitle: { ...typography.h3, color: colors.textPrimary, marginTop: spacing.sm },
  emptySub: { ...typography.bodySmall, color: colors.textMuted, textAlign: 'center' },
  cardWrap: { marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  custName: { ...typography.bodyLarge, fontWeight: '700' },
  phone: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.xs, marginVertical: 2 },
  metaText: { ...typography.bodySmall },
  note: { ...typography.bodySmall, color: colors.primaryDark, marginTop: spacing.xs, fontStyle: 'italic' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  priceLabel: { ...typography.bodySmall, color: colors.textMuted },
  priceVal: { ...typography.bodyLarge, fontWeight: '700', color: colors.primaryDark },
  btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  approveBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  approveText: { ...typography.bodySmall, color: colors.textInverse, fontWeight: '700' },
  rejectBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
  },
  rejectText: { ...typography.bodySmall, color: colors.danger, fontWeight: '700' },
  btnDisabled: { opacity: 0.6 },
});

export default AdminBookingsView;

