import React, { useState, useCallback, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  DeviceEventEmitter,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { TableModel } from '../../models/TableModel';
import { ReservationModel, TABLE_STATUS_BY_RESERVATION } from '../../models/ReservationModel';
import { NEW_BOOKING_EVENT } from '../../components/AdminBookingNotifier';
import { getApiErrorMessage } from '../../config/axiosClient';
import { CoffeeTable, TableStatus, TableArea, Reservation, ReservationStatus } from '../../types';

const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: keyof typeof Ionicons.glyphMap }> = {
  AVAILABLE: { label: 'Trống', color: colors.success, bg: colors.successSubtle, icon: 'checkmark-circle' },
  OCCUPIED:  { label: 'Có khách', color: colors.danger, bg: colors.dangerSubtle, icon: 'people' },
  RESERVED:  { label: 'Đã đặt', color: colors.warning, bg: colors.warningSubtle, icon: 'calendar' },
};

const AREA_META: Record<TableArea, { label: string; icon: keyof typeof Ionicons.glyphMap }> = {
  INDOOR: { label: 'Trong nhà', icon: 'home-outline' },
  OUTDOOR: { label: 'Sân vườn', icon: 'leaf-outline' },
  BALCONY: { label: 'Gác lửng', icon: 'sunny-outline' },
  VIP: { label: 'Phòng VIP', icon: 'ribbon-outline' },
};

const RES_STATUS_CONFIG: Record<string, { label: string; color: string; bg: string }> = {
  PENDING:   { label: 'Chờ duyệt', color: colors.warning, bg: colors.warningSubtle },
  CONFIRMED: { label: 'Đã duyệt', color: colors.success, bg: colors.successSubtle },
  COMPLETED: { label: 'Khách đã đến', color: colors.info, bg: colors.infoSubtle },
  CANCELLED: { label: 'Đã hủy',   color: colors.danger, bg: colors.dangerSubtle },
};

type TabType = 'tables' | 'bookings';

export const AdminTablesView: React.FC<{ navigation: any; route?: any }> = ({ navigation, route }) => {
  const responsive = useResponsive();
  const initialTab: TabType | undefined = route?.params?.initialTab;
  const [activeTab, setActiveTab] = useState<TabType>(initialTab || 'tables');
  const nameInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab, route?.params]);

  const [tables, setTables] = useState<CoffeeTable[]>([]);
  const [loadingTables, setLoadingTables] = useState(true);
  const [refreshingTables, setRefreshingTables] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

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

  useEffect(() => {
    if (!modalVisible || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalVisible]);

  const loadTables = async (refresh = false) => {
    if (refresh) setRefreshingTables(true);
    else setLoadingTables(true);
    const data = await TableModel.getAllTables();
    setTables(data);
    if (refresh) setRefreshingTables(false);
    else setLoadingTables(false);
  };

  const loadReservations = async (refresh = false) => {
    if (refresh) setRefreshingRes(true);
    else setLoadingRes(true);
    const data = await ReservationModel.getAllReservations();
    setReservations(data);
    if (refresh) setRefreshingRes(false);
    else setLoadingRes(false);
  };

  useFocusEffect(
    useCallback(() => {
      loadTables();
      loadReservations();
    }, [])
  );

  useEffect(() => {
    const sub = DeviceEventEmitter.addListener(NEW_BOOKING_EVENT, () => {
      loadReservations(true);
      loadTables(true);
    });
    return () => sub.remove();
  }, []);

  const handleChangeStatus = async (table: CoffeeTable, nextStatus: TableStatus) => {
    if (table.status === nextStatus) return;
    setUpdatingId(table.id);
    try {
      await TableModel.updateTableStatus(table.id, nextStatus);
      setTables(prev => prev.map(t => t.id === table.id ? { ...t, status: nextStatus } : t));
    } catch (err) {
      Alert.alert('Không thể cập nhật bàn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleUpdateResStatus = async (reservation: Reservation, status: ReservationStatus) => {
    setApprovingId(reservation.id);
    try {
      await ReservationModel.updateStatus(reservation.id, status);
      setReservations(prev => prev.map(r => (r.id === reservation.id ? { ...r, status } : r)));

      const nextTableStatus = TABLE_STATUS_BY_RESERVATION[status];
      if (reservation.tableId && nextTableStatus) {
        setTables(prev =>
          prev.map(t => (t.id === reservation.tableId ? { ...t, status: nextTableStatus } : t))
        );
      }
      await loadTables(true);

      const messages: Partial<Record<ReservationStatus, string>> = {
        CONFIRMED: `Đã duyệt đơn. Bàn ${reservation.tableNumber} chuyển sang "Đã đặt".`,
        COMPLETED: `Khách đã nhận bàn. Bàn ${reservation.tableNumber} chuyển sang "Có khách".`,
        CANCELLED: `Đã hủy đơn. Bàn ${reservation.tableNumber} chuyển về "Trống".`,
      };
      if (messages[status]) Alert.alert('Cập nhật thành công', messages[status]);
    } catch (err) {
      Alert.alert('Không thể cập nhật đơn', getApiErrorMessage(err, 'Vui lòng thử lại.'));
    } finally {
      setApprovingId(null);
    }
  };

  const handleCreateTable = async () => {
    if (!tableNumber.trim()) {
      setTableError('Vui lòng nhập tên hoặc mã số bàn (ví dụ: Bàn 07, VIP 01).');
      nameInputRef.current?.focus();
      return;
    }
    setTableError('');
    setSaving(true);
    try {
      await TableModel.createTable({
        tableNumber: tableNumber.trim(),
        capacity: parseInt(capacity, 10) || 4,
        area,
        status: 'AVAILABLE',
        hasPowerOutlet: hasSocket,
        isWindowView: isWindow,
      });
      setModalVisible(false);
      setTableNumber('');
      setCapacity('4');
      await loadTables();
      Alert.alert('Thêm bàn thành công', 'Bàn mới đã sẵn sàng phục vụ khách.');
    } catch (err) {
      setTableError(getApiErrorMessage(err, 'Không thể thêm bàn lúc này.'));
    } finally {
      setSaving(false);
    }
  };

  const filteredRes = reservations.filter(r => resFilter === 'ALL' || r.status === resFilter);
  const pendingCount = reservations.filter(r => r.status === 'PENDING').length;

  const renderTablesTab = () => (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        responsive.pageContainerStyle,
        { paddingHorizontal: responsive.horizontalPadding },
      ]}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshingTables} onRefresh={() => loadTables(true)} colors={[colors.primary]} />}
    >
      <View style={styles.summaryRow}>
        {(['AVAILABLE', 'OCCUPIED', 'RESERVED'] as TableStatus[]).map(s => {
          const cfg = STATUS_CONFIG[s];
          const count = tables.filter(t => t.status === s).length;
          return (
            <View key={s} style={[styles.summaryCard, { backgroundColor: cfg.bg }]}>
              <Ionicons name={cfg.icon} size={18} color={cfg.color} />
              <Text style={[styles.summaryCount, { color: cfg.color }]}>{count}</Text>
              <Text style={[styles.summaryLabel, { color: cfg.color }]}>{cfg.label}</Text>
            </View>
          );
        })}
      </View>

      {loadingTables ? (
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />
      ) : tables.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="grid-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Chưa có bàn nào trong hệ thống</Text>
          <Text style={styles.emptyText}>Nhấn nút dấu cộng ở góc phải trên để tạo bàn đầu tiên.</Text>
        </View>
      ) : (
        tables.map((t, i) => {
          const cfg = STATUS_CONFIG[t.status] || STATUS_CONFIG.AVAILABLE;
          const areaInfo = AREA_META[t.area] || AREA_META.INDOOR;
          const isUpdating = updatingId === t.id;
          return (
            <FadeInView key={t.id} delay={i * 20}>
              <View style={styles.tableCard}>
                <View style={styles.tableCardHeader}>
                  <View style={[styles.tableIconBox, { backgroundColor: cfg.bg }]}>
                    <Ionicons name={cfg.icon} size={22} color={cfg.color} />
                  </View>
                  <View style={styles.tableCardInfo}>
                    <Text style={styles.tableCardName}>{t.tableNumber}</Text>
                    <View style={styles.tableMetaRow}>
                      <Ionicons name={areaInfo.icon} size={14} color={colors.textSecondary} />
                      <Text style={styles.tableCardMeta}>
                        {areaInfo.label} • {t.capacity} chỗ
                      </Text>
                      {t.hasPowerOutlet ? (
                        <View style={styles.perkChip}>
                          <Ionicons name="flash-outline" size={12} color={colors.primaryDark} />
                          <Text style={styles.perkChipText}>Ổ cắm</Text>
                        </View>
                      ) : null}
                      {t.isWindowView ? (
                        <View style={styles.perkChip}>
                          <Ionicons name="sunny-outline" size={12} color={colors.primaryDark} />
                          <Text style={styles.perkChipText}>Cửa sổ</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                  <View style={[styles.statusPill, { backgroundColor: cfg.bg }]}>
                    <Text style={[styles.statusPillText, { color: cfg.color }]}>{cfg.label}</Text>
                  </View>
                </View>

                <View style={styles.statusRow}>
                  <Text style={styles.statusRowLabel}>Chuyển trạng thái bàn:</Text>
                  {isUpdating ? (
                    <ActivityIndicator size="small" color={colors.primary} style={{ minHeight: 44 }} />
                  ) : (
                    <View style={styles.statusBtnGroup}>
                      {(['AVAILABLE', 'OCCUPIED', 'RESERVED'] as TableStatus[]).map(s => {
                        const sc = STATUS_CONFIG[s];
                        const isActive = t.status === s;
                        return (
                          <View key={s} style={{ flex: 1 }}>
                            <AnimatedScaleButton
                              onPress={() => handleChangeStatus(t, s)}
                              selected={isActive}
                              accessibilityLabel={`Đặt trạng thái ${t.tableNumber} thành ${sc.label}`}
                              style={[
                                styles.statusBtn,
                                isActive
                                  ? { backgroundColor: sc.color, borderColor: sc.color }
                                  : { backgroundColor: sc.bg, borderColor: colors.borderMedium },
                              ]}
                            >
                              <Text style={[styles.statusBtnText, { color: isActive ? colors.textInverse : sc.color }]}>
                                {sc.label}
                              </Text>
                            </AnimatedScaleButton>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </View>
            </FadeInView>
          );
        })
      )}
    </ScrollView>
  );

  const renderBookingsTab = () => (
    <ScrollView
      contentContainerStyle={[
        styles.scroll,
        responsive.pageContainerStyle,
        { paddingHorizontal: responsive.horizontalPadding },
      ]}
      showsVerticalScrollIndicator={false}
      refreshControl={<RefreshControl refreshing={refreshingRes} onRefresh={() => loadReservations(true)} colors={[colors.primary]} />}
    >
      <View style={styles.filterRow}>
        {(['ALL', 'PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED'] as const).map(s => {
          const isSelected = resFilter === s;
          const label =
            s === 'ALL'
              ? 'Tất cả'
              : s === 'PENDING'
              ? `Chờ duyệt${pendingCount > 0 ? ` (${pendingCount})` : ''}`
              : s === 'CONFIRMED'
              ? 'Đã duyệt'
              : s === 'COMPLETED'
              ? 'Khách đã đến'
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
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />
      ) : filteredRes.length === 0 ? (
        <View style={styles.emptyBox}>
          <Ionicons name="calendar-outline" size={48} color={colors.textMuted} />
          <Text style={styles.emptyTitle}>Không có đơn đặt bàn nào</Text>
          <Text style={styles.emptyText}>Hãy chọn bộ lọc khác hoặc kéo xuống để làm mới.</Text>
        </View>
      ) : (
        filteredRes.map((r, i) => {
          const rcfg = RES_STATUS_CONFIG[r.status] || RES_STATUS_CONFIG.PENDING;
          const isApproving = approvingId === r.id;
          return (
            <FadeInView key={r.id} delay={i * 20}>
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
                    <Text style={styles.resMetaText}>{r.reservationDate}</Text>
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
                  <Text style={styles.resDepositLabel}>Tiền cọc giữ bàn</Text>
                  <Text style={styles.resDepositVal}>
                    {(r.depositAmount || 50000).toLocaleString('vi-VN')} đ
                  </Text>
                </View>

                {r.status === 'PENDING' && (
                  <View style={styles.resActions}>
                    {isApproving ? (
                      <ActivityIndicator style={{ flex: 1, minHeight: 44 }} color={colors.primary} />
                    ) : (
                      <>
                        <View style={{ flex: 1 }}>
                          <AnimatedScaleButton
                            style={styles.approveBtn}
                            accessibilityLabel={`Phê duyệt đơn của ${r.customerName}`}
                            onPress={() => handleUpdateResStatus(r, 'CONFIRMED')}
                          >
                            <Ionicons name="checkmark-circle-outline" size={18} color={colors.textInverse} />
                            <Text style={styles.approveBtnText}>Phê Duyệt</Text>
                          </AnimatedScaleButton>
                        </View>
                        <View style={{ flex: 1 }}>
                          <AnimatedScaleButton
                            style={styles.rejectBtn}
                            accessibilityLabel={`Từ chối đơn của ${r.customerName}`}
                            onPress={() =>
                              Alert.alert('Từ chối đơn đặt bàn', `Từ chối đơn của ${r.customerName}?`, [
                                { text: 'Giữ lại', style: 'cancel' },
                                { text: 'Từ Chối Đơn', style: 'destructive', onPress: () => handleUpdateResStatus(r, 'CANCELLED') },
                              ])
                            }
                          >
                            <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                            <Text style={styles.rejectBtnText}>Từ Chối</Text>
                          </AnimatedScaleButton>
                        </View>
                      </>
                    )}
                  </View>
                )}
                {r.status === 'CONFIRMED' && (
                  <View style={styles.resActions}>
                    {isApproving ? (
                      <ActivityIndicator style={{ flex: 1, minHeight: 44 }} color={colors.primary} />
                    ) : (
                      <>
                        <View style={{ flex: 1 }}>
                          <AnimatedScaleButton
                            style={styles.checkinBtn}
                            accessibilityLabel={`Xác nhận khách ${r.customerName} đã đến nhận bàn`}
                            onPress={() => handleUpdateResStatus(r, 'COMPLETED')}
                          >
                            <Ionicons name="enter-outline" size={18} color={colors.textInverse} />
                            <Text style={styles.approveBtnText}>Khách Đã Đến</Text>
                          </AnimatedScaleButton>
                        </View>
                        <View style={{ flex: 1 }}>
                          <AnimatedScaleButton
                            style={styles.rejectBtn}
                            accessibilityLabel={`Hủy đơn đã duyệt của ${r.customerName}`}
                            onPress={() =>
                              Alert.alert('Hủy đơn đã duyệt', 'Hủy đơn này và chuyển bàn về trạng thái Trống?', [
                                { text: 'Giữ đơn', style: 'cancel' },
                                { text: 'Hủy Đơn', style: 'destructive', onPress: () => handleUpdateResStatus(r, 'CANCELLED') },
                              ])
                            }
                          >
                            <Ionicons name="close-circle-outline" size={18} color={colors.danger} />
                            <Text style={styles.rejectBtnText}>Hủy Đơn</Text>
                          </AnimatedScaleButton>
                        </View>
                      </>
                    )}
                  </View>
                )}
              </View>
            </FadeInView>
          );
        })
      )}
    </ScrollView>
  );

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
                setTableNumber(`Bàn ${tables.length + 1 < 10 ? '0' : ''}${tables.length + 1}`);
                setModalVisible(true);
              }}
              style={styles.addBtn}
            >
              <Ionicons name="add" size={22} color={colors.textInverse} />
            </AnimatedScaleButton>
          ) : (
            <AnimatedScaleButton
              accessibilityLabel="Làm mới danh sách đơn đặt bàn"
              onPress={() => loadReservations(true)}
              style={styles.refreshBtn}
            >
              <Ionicons name="refresh" size={20} color={colors.textPrimary} />
            </AnimatedScaleButton>
          )}
        </View>
      </View>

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

      <Modal visible={modalVisible} animationType="slide" transparent onRequestClose={() => setModalVisible(false)}>
        <View style={styles.modalOverlay}>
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

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Tên hoặc mã số bàn *</Text>
              <TextInput
                ref={nameInputRef}
                accessibilityLabel="Tên hoặc mã số bàn"
                style={[styles.input, tableError ? styles.inputError : null]}
                placeholder="Ví dụ: Bàn 07, VIP 01..."
                placeholderTextColor={colors.textMuted}
                value={tableNumber}
                onChangeText={(val) => {
                  setTableNumber(val);
                  if (tableError) setTableError('');
                }}
                autoFocus
              />
              {tableError ? <Text style={styles.fieldErrorText}>{tableError}</Text> : null}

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
            </ScrollView>
          </View>
        </View>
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
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  refreshBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceSubtle },
  addBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.primaryDark, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { ...typography.h2 },
  tabBarShell: {
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  tabBar: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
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
  summaryRow: { flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md },
  summaryCard: { flex: 1, borderRadius: radius.lg, padding: spacing.md, alignItems: 'center', gap: 2 },
  summaryCount: { fontSize: 22, fontWeight: '800' },
  summaryLabel: { ...typography.caption, fontWeight: '700' },
  tableCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.md,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    ...shadows.soft,
  },
  tableCardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tableIconBox: { width: 48, height: 48, borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center' },
  tableCardInfo: { flex: 1 },
  tableCardName: { ...typography.bodyLarge, fontWeight: '800' },
  tableMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  tableCardMeta: { ...typography.caption, color: colors.textSecondary },
  perkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.primarySubtle,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  perkChipText: { fontSize: 11, fontWeight: '600', color: colors.primaryDark },
  statusPill: { paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.full },
  statusPillText: { ...typography.caption, fontWeight: '800' },
  statusRow: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
  },
  statusRowLabel: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  statusBtnGroup: { flexDirection: 'row', gap: spacing.sm },
  statusBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.sm,
    borderRadius: radius.full,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusBtnText: { ...typography.caption, fontWeight: '700' },
  emptyBox: { alignItems: 'center', paddingTop: 60, paddingHorizontal: spacing.lg, gap: spacing.xs },
  emptyTitle: { ...typography.bodyLarge, fontWeight: '700', marginTop: spacing.xs },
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
  resActions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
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
  modalOverlay: { flex: 1, backgroundColor: colors.overlay, justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: '90%',
  },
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
    backgroundColor: colors.primaryDark, marginTop: spacing.xl, marginBottom: spacing.lg,
  },
  submitBtnText: { ...typography.bodyLarge, color: colors.textInverse, fontWeight: '800' },
});

export default AdminTablesView;
