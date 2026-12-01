import React, { useState, useEffect, useCallback } from 'react';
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
import { useFocusEffect } from '@react-navigation/native';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { ReservationModel } from '../../models/ReservationModel';
import { Reservation, ReservationStatus } from '../../types';

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Chờ duyệt',
  CONFIRMED: 'Đã duyệt',
  CANCELLED: 'Đã hủy',
  COMPLETED: 'Hoàn thành',
};

export const AdminBookingsView: React.FC<{ navigation: any; route?: any }> = ({
  navigation,
  route,
}) => {
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);
  const [filter, setFilter] = useState<ReservationStatus | 'ALL'>(
    route?.params?.initialFilter || 'ALL'
  );

  useEffect(() => {
    if (route?.params?.initialFilter) {
      setFilter(route.params.initialFilter);
    }
  }, [route?.params?.initialFilter]);

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await ReservationModel.getAllReservations();
      setReservations(data);
    } catch {
      Alert.alert('Lỗi', 'Không thể tải danh sách đơn đặt bàn.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleUpdateStatus = async (id: number, status: ReservationStatus) => {
    setUpdatingId(id);
    try {
      await ReservationModel.updateStatus(id, status);
      setReservations((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r))
      );
      Alert.alert(
        'Thành công',
        status === 'CONFIRMED'
          ? 'Đã phê duyệt đơn đặt bàn của khách!'
          : 'Đã từ chối / hủy đơn đặt bàn!'
      );
    } catch {
      Alert.alert('Lỗi', 'Không thể cập nhật trạng thái đơn đặt bàn. Vui lòng thử lại!');
    } finally {
      setUpdatingId(null);
    }
  };

  const pendingCount = reservations.filter((r) => r.status === 'PENDING').length;
  const filtered = reservations.filter((r) => filter === 'ALL' || r.status === filter);

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <AnimatedScaleButton onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </AnimatedScaleButton>
        <Text style={styles.headerTitle}>Quản Lý Đặt Bàn</Text>
        <AnimatedScaleButton onPress={() => loadData(true)} style={styles.backBtn}>
          <Ionicons name="refresh" size={20} color={colors.textPrimary} />
        </AnimatedScaleButton>
      </View>

      <View style={styles.filterBar}>
        {(['ALL', 'PENDING', 'CONFIRMED', 'CANCELLED'] as const).map((s) => (
          <AnimatedScaleButton
            key={s}
            onPress={() => setFilter(s)}
            style={[styles.filterChip, filter === s && styles.filterChipActive]}
          >
            <Text style={[styles.filterChipText, filter === s && styles.filterChipTextActive]}>
              {s === 'ALL'
                ? 'Tất cả'
                : s === 'PENDING'
                ? `Chờ duyệt${pendingCount > 0 ? ` (${pendingCount})` : ''}`
                : s === 'CONFIRMED'
                ? 'Đã duyệt'
                : 'Đã hủy'}
            </Text>
          </AnimatedScaleButton>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadData(true)}
              colors={[colors.primaryDark]}
              tintColor={colors.primaryDark}
            />
          }
        >
          {filtered.length === 0 ? (
            <View style={{ alignItems: 'center', marginTop: 48 }}>
              <Ionicons name="calendar-outline" size={44} color={colors.textMuted} />
              <Text style={{ ...typography.body, color: colors.textMuted, marginTop: 8 }}>
                Không có đơn đặt bàn nào trong mục này
              </Text>
            </View>
          ) : (
            filtered.map((r, i) => (
              <FadeInView key={r.id} delay={i * 30} style={styles.cardWrap}>
                <BentoCard variant="elevated" padding="md">
                  <View style={styles.rowBetween}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <Text style={styles.custName}>{r.customerName}</Text>
                      <Text style={styles.phone}>SĐT: {r.phone || '---'}</Text>
                    </View>
                    <Badge
                      label={STATUS_LABELS[r.status] || r.status}
                      variant={
                        r.status === 'CONFIRMED'
                          ? 'success'
                          : r.status === 'PENDING'
                          ? 'warning'
                          : 'danger'
                      }
                    />
                  </View>

                  <View style={styles.divider} />

                  <View style={styles.metaRow}>
                    <Text style={styles.metaText}>
                      Bàn <Text style={{ fontWeight: '700' }}>{r.tableNumber}</Text> • {r.guestCount} người
                    </Text>
                    <Text style={styles.metaText}>
                      {r.reservationDate} lúc {r.reservationTime}
                    </Text>
                  </View>

                  {r.orderItems && r.orderItems.length > 0 ? (
                    <Text style={styles.note}>
                      Món đặt trước:{' '}
                      {r.orderItems.map((it) => `${it.quantity}x ${it.name}`).join(', ')}
                    </Text>
                  ) : null}

                  {r.specialRequests ? (
                    <Text style={styles.note}>Ghi chú: {r.specialRequests}</Text>
                  ) : null}

                  <View style={styles.priceRow}>
                    <Text style={styles.priceLabel}>Tiền cọc:</Text>
                    <Text style={styles.priceVal}>
                      {(r.depositAmount || 50000).toLocaleString('vi-VN')} đ
                    </Text>
                  </View>

                  {r.status === 'PENDING' && (
                    <View style={styles.btnRow}>
                      {updatingId === r.id ? (
                        <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
                      ) : (
                        <>
                          <AnimatedScaleButton
                            onPress={() => handleUpdateStatus(r.id, 'CONFIRMED')}
                            style={styles.approveBtn}
                          >
                            <Text style={styles.approveText}>Phê Duyệt</Text>
                          </AnimatedScaleButton>
                          <AnimatedScaleButton
                            onPress={() =>
                              Alert.alert('Từ chối đơn', 'Bạn có chắc muốn từ chối đơn đặt bàn này?', [
                                { text: 'Hủy', style: 'cancel' },
                                {
                                  text: 'Từ Chối',
                                  style: 'destructive',
                                  onPress: () => handleUpdateStatus(r.id, 'CANCELLED'),
                                },
                              ])
                            }
                            style={styles.rejectBtn}
                          >
                            <Text style={styles.rejectText}>Từ Chối</Text>
                          </AnimatedScaleButton>
                        </>
                      )}
                    </View>
                  )}

                  {r.status === 'CONFIRMED' && (
                    <View style={styles.btnRow}>
                      {updatingId === r.id ? (
                        <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
                      ) : (
                        <AnimatedScaleButton
                          onPress={() =>
                            Alert.alert('Hủy đơn đã duyệt', 'Bạn muốn hủy đơn đặt bàn này và trả lại bàn trống?', [
                              { text: 'Không', style: 'cancel' },
                              {
                                text: 'Hủy Đơn',
                                style: 'destructive',
                                onPress: () => handleUpdateStatus(r.id, 'CANCELLED'),
                              },
                            ])
                          }
                          style={styles.rejectBtn}
                        >
                          <Text style={styles.rejectText}>Hủy Đơn Đã Duyệt</Text>
                        </AnimatedScaleButton>
                      )}
                    </View>
                  )}
                </BentoCard>
              </FadeInView>
            ))
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.sm,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h2 },
  filterBar: {
    flexDirection: 'row',
    padding: spacing.md,
    gap: spacing.xs,
    backgroundColor: colors.surfaceSubtle,
  },
  filterChip: {
    flex: 1,
    height: 36,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.border,
  },
  filterChipActive: { backgroundColor: colors.espresso, borderColor: colors.espresso },
  filterChipText: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  filterChipTextActive: { color: colors.textInverse, fontWeight: '700' },
  scroll: { padding: spacing.lg, paddingBottom: 60 },
  cardWrap: { marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  custName: { ...typography.bodyLarge, fontWeight: '700' },
  phone: { ...typography.caption, color: colors.textMuted },
  divider: { height: 1, backgroundColor: colors.border, marginVertical: spacing.sm },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between', marginVertical: 2 },
  metaText: { ...typography.bodySmall },
  note: { ...typography.caption, color: colors.primaryDark, marginTop: 4, fontStyle: 'italic' },
  priceRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.sm },
  priceLabel: { ...typography.caption, color: colors.textMuted },
  priceVal: { ...typography.bodyLarge, fontWeight: '700', color: colors.primaryDark },
  btnRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  approveBtn: {
    flex: 1,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  approveText: { ...typography.caption, color: colors.textInverse, fontWeight: '700' },
  rejectBtn: {
    flex: 1,
    height: 38,
    borderRadius: radius.sm,
    backgroundColor: colors.dangerSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rejectText: { ...typography.caption, color: colors.danger, fontWeight: '700' },
});

export default AdminBookingsView;

