import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  Alert,
  ActivityIndicator,
  RefreshControl,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { useFocusEffect } from '@react-navigation/native';
import { User } from '../../types';
import { UserModel } from '../../models/UserModel';
import { getApiErrorMessage, isOfflineError } from '../../config/axiosClient';

export const AdminUsersView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const responsive = useResponsive();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const loadUsers = async (refresh = false) => {
    refresh ? setRefreshing(true) : setLoading(true);
    try {
      const data = await UserModel.getAllUsers();
      setUsers(data);
      setError(null);
    } catch (err) {
      setError(
        isOfflineError(err)
          ? 'Không kết nối được máy chủ. Kéo xuống để thử lại.'
          : getApiErrorMessage(err, 'Không tải được danh sách tài khoản.')
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { loadUsers(); }, []));

  const toggleUserStatus = (u: User) => {
    const willLock = u.isActive;
    Alert.alert(
      willLock ? 'Khóa tài khoản' : 'Mở khóa tài khoản',
      `${willLock ? 'Khóa' : 'Mở khóa'} tài khoản @${u.username}?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: willLock ? 'Khóa' : 'Mở khóa',
          style: willLock ? 'destructive' : 'default',
          onPress: async () => {
            setUpdatingId(u.id);
            try {
              await UserModel.setLocked(u.id, willLock);
              setUsers(prev => prev.map(x => (x.id === u.id ? { ...x, isActive: !willLock } : x)));
            } catch (err) {
              Alert.alert('Lỗi', getApiErrorMessage(err, 'Không thể cập nhật tài khoản.'));
            } finally {
              setUpdatingId(null);
            }
          },
        },
      ]
    );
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
          <Text style={styles.headerTitle} accessibilityRole="header">Quản Lý Khách Hàng</Text>
          <AnimatedScaleButton
            onPress={() => loadUsers(true)}
            style={styles.backBtn}
            accessibilityLabel="Làm mới danh sách tài khoản"
          >
            <Ionicons name="refresh" size={20} color={colors.textPrimary} />
          </AnimatedScaleButton>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          { paddingHorizontal: responsive.horizontalPadding },
          responsive.pageContainerStyle,
        ]}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadUsers(true)} colors={[colors.primary]} />}
      >
        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} size="large" />
        ) : error ? (
          <View style={styles.emptyBox}>
            <Ionicons name="cloud-offline-outline" size={44} color={colors.textMuted} />
            <Text style={styles.emptyText}>{error}</Text>
          </View>
        ) : users.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="people-outline" size={44} color={colors.textMuted} />
            <Text style={styles.emptyText}>Chưa có tài khoản nào</Text>
          </View>
        ) : users.map((u) => (
          <View key={u.id} style={styles.cardWrap}>
            <BentoCard variant="elevated" padding="md">
              <View style={styles.rowBetween}>
                <View style={styles.userRow}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{(u.fullName || u.username || '?').charAt(0).toUpperCase()}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{u.fullName}</Text>
                    <Text style={styles.username}>@{u.username}{u.phone ? ` • ${u.phone}` : ''}</Text>
                  </View>
                </View>

                <Badge
                  label={u.role === 'ROLE_MANAGER' || u.role === 'ROLE_ADMIN' ? 'MANAGER' : 'CUSTOMER'}
                  variant={u.role === 'ROLE_MANAGER' || u.role === 'ROLE_ADMIN' ? 'espresso' : 'amber'}
                />
              </View>

              <View style={styles.actions}>
                <Badge
                  label={u.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                  variant={u.isActive ? 'success' : 'danger'}
                />

                {u.role !== 'ROLE_MANAGER' && u.role !== 'ROLE_ADMIN' && (updatingId === u.id ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <AnimatedScaleButton
                    onPress={() => toggleUserStatus(u)}
                    accessibilityLabel={`${u.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản'} ${u.username}`}
                    style={[
                      styles.actionBtn,
                      { backgroundColor: u.isActive ? colors.dangerSubtle : colors.successSubtle },
                    ]}
                  >
                    <Text
                      style={[
                        styles.actionText,
                        { color: u.isActive ? colors.danger : colors.success },
                      ]}
                    >
                      {u.isActive ? 'Khóa Tài Khoản' : 'Mở Khóa'}
                    </Text>
                  </AnimatedScaleButton>
                ))}
              </View>
            </BentoCard>
          </View>
        ))}
      </ScrollView>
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
  scroll: { paddingVertical: spacing.lg, paddingBottom: 60 },
  cardWrap: { marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, flex: 1, marginRight: spacing.sm },
  emptyBox: { alignItems: 'center', paddingTop: 60, gap: spacing.md },
  emptyText: { ...typography.body, color: colors.textMuted, textAlign: 'center' },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primarySubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { ...typography.h3, color: colors.primaryDark, fontWeight: '800' },
  name: { ...typography.bodyLarge, fontWeight: '700' },
  username: { ...typography.caption, color: colors.textMuted },
  actions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.md,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    gap: spacing.sm,
    flexWrap: 'wrap',
  },
  actionBtn: {
    minHeight: 44,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { ...typography.bodySmall, fontWeight: '700' },
});

export default AdminUsersView;

