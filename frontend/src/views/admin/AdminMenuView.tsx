import React, { useState, useEffect, useRef } from 'react';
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
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { getApiErrorMessage } from '../../config/axiosClient';
import { MenuModel } from '../../models/MenuModel';
import { MenuItem, MenuCategory } from '../../types';

export const AdminMenuView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const responsive = useResponsive();
  const nameInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [category, setCategory] = useState<MenuCategory>('COFFEE');
  const [price, setPrice] = useState('45000');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const loadData = async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const data = await MenuModel.getAllMenuItems();
      setItems(data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || !modalVisible || typeof window === 'undefined') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalVisible(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modalVisible]);

  const handleToggleAvailable = async (item: MenuItem) => {
    const next = !item.isAvailable;
    setUpdatingId(item.id);
    try {
      await MenuModel.setAvailability(item.id, next);
      setItems(prev => prev.map(m => (m.id === item.id ? { ...m, isAvailable: next } : m)));
      Alert.alert('Cập nhật món', `${item.name} hiện ${next ? 'CÒN HÀNG' : 'HẾT HÀNG'}`);
    } catch (err) {
      Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể cập nhật món.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleCreateMenuItem = async () => {
    if (!name.trim()) {
      setNameError('Vui lòng nhập tên món nước.');
      nameInputRef.current?.focus();
      return;
    }
    setNameError('');
    const numPrice = parseInt(price.replace(/[^0-9]/g, ''), 10) || 30000;
    setSaving(true);
    try {
      await MenuModel.createMenuItem({
        name: name.trim(),
        category,
        price: numPrice,
        description: description.trim() || 'Thức uống thơm ngon hảo hạng',
        isAvailable: true,
      });
      setModalVisible(false);
      setName('');
      setDescription('');
      setPrice('45000');
      await loadData();
      Alert.alert('Thành công', 'Đã thêm món mới vào thực đơn!');
    } catch (err) {
      Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể thêm món lúc này.'));
    } finally {
      setSaving(false);
    }
  };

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
          <Text style={styles.headerTitle} accessibilityRole="header">Quản Lý Thực Đơn</Text>
          <AnimatedScaleButton
            onPress={() => {
              setNameError('');
              setModalVisible(true);
            }}
            style={styles.addIconBtn}
            accessibilityLabel="Thêm món mới vào thực đơn"
          >
            <Ionicons name="add" size={24} color={colors.textInverse} />
          </AnimatedScaleButton>
        </View>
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
          {items.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="cafe-outline" size={44} color={colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có món nào trong thực đơn.</Text>
            </View>
          ) : items.map((item) => (
            <View key={item.id} style={styles.cardWrap}>
              <BentoCard variant="elevated" padding="md">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, marginRight: spacing.sm }}>
                    <Text style={styles.name}>{item.name}</Text>
                    <Text style={styles.cat}>Danh mục: {item.category}</Text>
                    <Text style={styles.price}>{(item.price || 0).toLocaleString('vi-VN')} đ</Text>
                    {item.description ? (
                      <Text style={styles.desc} numberOfLines={2}>{item.description}</Text>
                    ) : null}
                  </View>

                  <Badge
                    label={item.isAvailable ? 'Còn hàng' : 'Hết hàng'}
                    variant={item.isAvailable ? 'success' : 'danger'}
                  />
                </View>

                <View style={styles.actions}>
                  <AnimatedScaleButton
                    disabled={updatingId === item.id}
                    onPress={() => handleToggleAvailable(item)}
                    accessibilityLabel={`${item.isAvailable ? 'Đánh dấu hết hàng' : 'Mở bán lại'} ${item.name}`}
                    style={[
                      styles.toggleBtn,
                      { backgroundColor: item.isAvailable ? colors.dangerSubtle : colors.successSubtle },
                      updatingId === item.id && { opacity: 0.6 },
                    ]}
                  >
                    <Ionicons
                      name={item.isAvailable ? 'eye-off-outline' : 'checkmark-circle-outline'}
                      size={18}
                      color={item.isAvailable ? colors.danger : colors.success}
                    />
                    <Text
                      style={[
                        styles.toggleText,
                        { color: item.isAvailable ? colors.danger : colors.success },
                      ]}
                    >
                      {updatingId === item.id ? 'Đang cập nhật...' : item.isAvailable ? 'Đánh dấu Hết Hàng' : 'Mở bán lại'}
                    </Text>
                  </AnimatedScaleButton>
                </View>
              </BentoCard>
            </View>
          ))}
        </ScrollView>
      )}

      {/* Modal Thêm Món Mới */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        accessibilityViewIsModal={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle} accessibilityRole="header">Thêm Món Mới</Text>
              <AnimatedScaleButton
                onPress={() => setModalVisible(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel="Đóng hộp thoại thêm món"
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </AnimatedScaleButton>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text nativeID="menu-name-label" style={styles.inputLabel}>Tên món nước (*)</Text>
              <TextInput
                ref={nameInputRef}
                style={[styles.input, nameError ? styles.inputError : null]}
                placeholder="VD: Cà Phê Trứng Muối, Trà Lài Sữa..."
                placeholderTextColor={colors.textMuted}
                value={name}
                onChangeText={(t) => {
                  setName(t);
                  if (nameError) setNameError('');
                }}
                accessibilityLabelledBy="menu-name-label"
              />
              {nameError ? <Text style={styles.errorText}>{nameError}</Text> : null}

              <Text nativeID="menu-price-label" style={styles.inputLabel}>Giá bán (VNĐ)</Text>
              <TextInput
                style={styles.input}
                placeholder="45000"
                keyboardType="numeric"
                inputMode="numeric"
                placeholderTextColor={colors.textMuted}
                value={price}
                onChangeText={setPrice}
                accessibilityLabelledBy="menu-price-label"
              />

              <Text style={styles.inputLabel}>Danh mục</Text>
              <View style={styles.catRow}>
                {(['COFFEE', 'TEA', 'FREEZE', 'PASTRY'] as MenuCategory[]).map((c) => {
                  const catLabel = c === 'COFFEE' ? 'Cà phê' : c === 'TEA' ? 'Trà' : c === 'FREEZE' ? 'Đá xay' : 'Bánh';
                  return (
                    <AnimatedScaleButton
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.catBtn, category === c && styles.catBtnActive]}
                      accessibilityLabel={`Chọn danh mục ${catLabel}`}
                      accessibilityState={{ selected: category === c }}
                    >
                      <Text style={[styles.catBtnText, category === c && styles.catBtnTextActive]}>
                        {catLabel}
                      </Text>
                    </AnimatedScaleButton>
                  );
                })}
              </View>

              <Text nativeID="menu-desc-label" style={styles.inputLabel}>Mô tả món</Text>
              <TextInput
                style={[styles.input, { minHeight: 80, paddingTop: spacing.sm, textAlignVertical: 'top' }]}
                placeholder="Hương vị đậm đà, kem béo ngậy..."
                placeholderTextColor={colors.textMuted}
                multiline
                value={description}
                onChangeText={setDescription}
                accessibilityLabelledBy="menu-desc-label"
              />

              <AnimatedScaleButton
                onPress={handleCreateMenuItem}
                style={[styles.submitBtn, saving && { opacity: 0.7 }]}
                disabled={saving}
                accessibilityLabel="Lưu và thêm món vào thực đơn"
              >
                {saving ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <Text style={styles.submitBtnText}>Lưu & Thêm Vào Menu</Text>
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
  addIconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { ...typography.h2 },
  scroll: { paddingVertical: spacing.lg, paddingBottom: 60 },
  emptyBox: { alignItems: 'center', paddingTop: 60, gap: spacing.sm },
  emptyText: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  cardWrap: { marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { ...typography.bodyLarge, fontWeight: '700' },
  cat: { ...typography.caption, color: colors.textSecondary, marginTop: 2 },
  price: { ...typography.bodyLarge, color: colors.primaryDark, fontWeight: '800', marginTop: 4 },
  desc: { ...typography.caption, color: colors.textMuted, marginTop: 4 },
  actions: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  toggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.md,
  },
  toggleText: { ...typography.bodySmall, fontWeight: '700' },

  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    padding: spacing.xl,
    maxHeight: '85%',
    width: '100%',
    maxWidth: 520,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing.lg,
  },
  modalCloseBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { ...typography.h2 },
  inputLabel: {
    ...typography.bodySmall,
    fontWeight: '700',
    color: colors.textPrimary,
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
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
  inputError: {
    borderColor: colors.danger,
  },
  errorText: {
    ...typography.caption,
    color: colors.danger,
    marginTop: 4,
    fontWeight: '600',
  },
  catRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  catBtn: {
    flex: 1,
    minWidth: 72,
    minHeight: 44,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xs,
  },
  catBtnActive: {
    backgroundColor: colors.primaryDark,
    borderColor: colors.primaryDark,
  },
  catBtnText: {
    ...typography.bodySmall,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  catBtnTextActive: {
    color: colors.textInverse,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: colors.primary,
    minHeight: 48,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    marginBottom: spacing.lg,
  },
  submitBtnText: {
    ...typography.bodyLarge,
    color: colors.textInverse,
    fontWeight: '700',
  },
});

export default AdminMenuView;
