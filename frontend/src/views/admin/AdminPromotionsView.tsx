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
import { PromotionModel } from '../../models/PromotionModel';
import { getApiErrorMessage } from '../../config/axiosClient';
import { Promotion } from '../../types';

export const AdminPromotionsView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const responsive = useResponsive();
  const codeInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const titleInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [discountPercent, setDiscountPercent] = useState('20');
  const [maxDiscount, setMaxDiscount] = useState('50000');
  const [minOrderValue, setMinOrderValue] = useState('50000');
  const [validUntil, setValidUntil] = useState('2026-12-31');
  const [formErrors, setFormErrors] = useState<{ code?: string; title?: string }>({});
  const [saving, setSaving] = useState(false);

  const loadData = async (isRefresh = false) => {
    isRefresh ? setRefreshing(true) : setLoading(true);
    try {
      const data = await PromotionModel.getAllPromotions();
      setPromotions(data);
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

  const handleToggle = async (promo: Promotion) => {
    setUpdatingId(promo.id);
    try {
      await PromotionModel.togglePromotion(promo.id);
      await loadData();
    } catch (err) {
      Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể cập nhật khuyến mãi.'));
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = (promo: Promotion) => {
    Alert.alert('Xóa khuyến mãi', `Bạn có chắc muốn xóa mã ${promo.code}?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa mã',
        style: 'destructive',
        onPress: async () => {
          setUpdatingId(promo.id);
          try {
            await PromotionModel.deletePromotion(promo.id);
            await loadData();
          } catch (err) {
            Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể xóa khuyến mãi.'));
          } finally {
            setUpdatingId(null);
          }
        },
      },
    ]);
  };

  const handleCreate = async () => {
    const errors: { code?: string; title?: string } = {};
    if (!code.trim()) errors.code = 'Vui lòng nhập mã khuyến mãi.';
    if (!title.trim()) errors.title = 'Vui lòng nhập tiêu đề chương trình.';
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      if (errors.code) codeInputRef.current?.focus();
      else titleInputRef.current?.focus();
      return;
    }
    setFormErrors({});
    const percent = parseInt(discountPercent, 10) || 10;
    const maxVal = parseInt(maxDiscount.replace(/[^0-9]/g, ''), 10) || 50000;
    const minVal = parseInt(minOrderValue.replace(/[^0-9]/g, ''), 10) || 0;

    setSaving(true);
    try {
      await PromotionModel.createPromotion({
        code: code.trim().toUpperCase(),
        title: title.trim(),
        description: description.trim() || 'Ưu đãi dành cho quý khách',
        discountPercent: percent,
        maxDiscount: maxVal,
        minOrderValue: minVal,
        validUntil: validUntil || '2026-12-31',
        isActive: true,
      });
      setModalVisible(false);
      setCode('');
      setTitle('');
      setDescription('');
      await loadData();
      Alert.alert('Thành công', 'Đã tạo mã khuyến mãi mới!');
    } catch (err) {
      Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể tạo mã khuyến mãi lúc này.'));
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
          <Text style={styles.headerTitle} accessibilityRole="header">Quản Lý Khuyến Mãi</Text>
          <AnimatedScaleButton
            onPress={() => {
              setFormErrors({});
              setModalVisible(true);
            }}
            style={styles.addIconBtn}
            accessibilityLabel="Tạo mã khuyến mãi mới"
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
          {promotions.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="pricetag-outline" size={44} color={colors.textMuted} />
              <Text style={styles.emptyText}>Chưa có mã khuyến mãi nào.</Text>
            </View>
          ) : promotions.map((p) => (
            <View key={p.id} style={styles.cardWrap}>
              <BentoCard variant="elevated" padding="md">
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, marginRight: spacing.sm }}>
                    <View style={styles.codeBadge}>
                      <Ionicons name="pricetag" size={14} color={colors.primaryDark} />
                      <Text style={styles.codeText}>{p.code}</Text>
                    </View>
                    <Text style={styles.title}>{p.title}</Text>
                    <Text style={styles.desc}>{p.description}</Text>
                    <Text style={styles.meta}>
                      Giảm <Text style={{ fontWeight: '800', color: colors.danger }}>{p.discountPercent}%</Text> • Tối đa {(p.maxDiscount || 0).toLocaleString('vi-VN')} đ
                    </Text>
                    <Text style={styles.expiry}>Hạn dùng: {p.validUntil}</Text>
                  </View>

                  <Badge
                    label={p.isActive ? 'Đang áp dụng' : 'Tạm dừng'}
                    variant={p.isActive ? 'success' : 'neutral'}
                  />
                </View>

                <View style={styles.actions}>
                  <AnimatedScaleButton
                    disabled={updatingId === p.id}
                    onPress={() => handleToggle(p)}
                    accessibilityLabel={`${p.isActive ? 'Tạm dừng' : 'Kích hoạt'} mã ${p.code}`}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: p.isActive ? colors.dangerSubtle : colors.successSubtle },
                      updatingId === p.id && { opacity: 0.6 },
                    ]}
                  >
                    <Text style={[styles.actionBtnText, { color: p.isActive ? colors.danger : colors.success }]}>
                      {p.isActive ? 'Tạm Dừng' : 'Kích Hoạt'}
                    </Text>
                  </AnimatedScaleButton>

                  <AnimatedScaleButton
                    disabled={updatingId === p.id}
                    onPress={() => handleDelete(p)}
                    accessibilityLabel={`Xóa mã khuyến mãi ${p.code}`}
                    style={[styles.actionBtn, { backgroundColor: colors.dangerSubtle }, updatingId === p.id && { opacity: 0.6 }]}
                  >
                    <Ionicons name="trash-outline" size={16} color={colors.danger} />
                    <Text style={[styles.actionBtnText, { color: colors.danger }]}>Xóa mã</Text>
                  </AnimatedScaleButton>
                </View>
              </BentoCard>
            </View>
          ))}
        </ScrollView>
      )}

      {/* Modal Thêm Khuyến Mãi Mới */}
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
              <Text style={styles.modalTitle} accessibilityRole="header">Thêm Mã Khuyến Mãi</Text>
              <AnimatedScaleButton
                onPress={() => setModalVisible(false)}
                style={styles.modalCloseBtn}
                accessibilityLabel="Đóng hộp thoại tạo mã khuyến mãi"
              >
                <Ionicons name="close" size={24} color={colors.textSecondary} />
              </AnimatedScaleButton>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text nativeID="promo-code-label" style={styles.inputLabel}>Mã code khuyến mãi (*)</Text>
              <TextInput
                ref={codeInputRef}
                style={[styles.input, { fontWeight: '700' }, formErrors.code ? styles.inputError : null]}
                placeholder="VD: GIAM20, PAMCOFFEE..."
                placeholderTextColor={colors.textMuted}
                autoCapitalize="characters"
                value={code}
                onChangeText={(t) => {
                  setCode(t);
                  if (formErrors.code) setFormErrors((prev) => ({ ...prev, code: undefined }));
                }}
                accessibilityLabelledBy="promo-code-label"
              />
              {formErrors.code ? <Text style={styles.errorText}>{formErrors.code}</Text> : null}

              <Text nativeID="promo-title-label" style={styles.inputLabel}>Tiêu đề chương trình (*)</Text>
              <TextInput
                ref={titleInputRef}
                style={[styles.input, formErrors.title ? styles.inputError : null]}
                placeholder="VD: Tri ân khách hàng tháng 11"
                placeholderTextColor={colors.textMuted}
                value={title}
                onChangeText={(t) => {
                  setTitle(t);
                  if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                }}
                accessibilityLabelledBy="promo-title-label"
              />
              {formErrors.title ? <Text style={styles.errorText}>{formErrors.title}</Text> : null}

              <View style={{ flexDirection: 'row', gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text nativeID="promo-percent-label" style={styles.inputLabel}>Phần trăm giảm (%)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="20"
                    keyboardType="numeric"
                    inputMode="numeric"
                    placeholderTextColor={colors.textMuted}
                    value={discountPercent}
                    onChangeText={setDiscountPercent}
                    accessibilityLabelledBy="promo-percent-label"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text nativeID="promo-max-label" style={styles.inputLabel}>Giảm tối đa (đ)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="50000"
                    keyboardType="numeric"
                    inputMode="numeric"
                    placeholderTextColor={colors.textMuted}
                    value={maxDiscount}
                    onChangeText={setMaxDiscount}
                    accessibilityLabelledBy="promo-max-label"
                  />
                </View>
              </View>

              <Text nativeID="promo-desc-label" style={styles.inputLabel}>Mô tả chi tiết</Text>
              <TextInput
                style={[styles.input, { minHeight: 72, paddingTop: spacing.sm, textAlignVertical: 'top' }]}
                placeholder="Áp dụng cho tất cả đồ uống..."
                placeholderTextColor={colors.textMuted}
                multiline
                value={description}
                onChangeText={setDescription}
                accessibilityLabelledBy="promo-desc-label"
              />

              <AnimatedScaleButton
                onPress={handleCreate}
                style={[styles.submitBtn, saving && { opacity: 0.7 }]}
                disabled={saving}
                accessibilityLabel="Tạo và phát hành mã khuyến mãi"
              >
                {saving ? (
                  <ActivityIndicator color={colors.textInverse} />
                ) : (
                  <Text style={styles.submitBtnText}>Tạo & Phát Hành Mã</Text>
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
  codeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.primarySubtle,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    marginBottom: 4,
  },
  codeText: { ...typography.caption, fontWeight: '800', color: colors.primaryDark },
  title: { ...typography.bodyLarge, fontWeight: '700' },
  desc: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  meta: { ...typography.bodySmall, marginTop: 4 },
  expiry: { ...typography.caption, color: colors.textMuted, marginTop: 2 },
  actions: {
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radius.sm,
  },
  actionBtnText: { ...typography.bodySmall, fontWeight: '700' },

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

export default AdminPromotionsView;
