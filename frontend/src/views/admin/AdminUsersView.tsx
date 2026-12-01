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
import { useFocusEffect } from '@react-navigation/native';
import { colors, radius, spacing, typography } from '../../theme/designTokens';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { BentoCard } from '../../components/BentoCard';
import { Badge } from '../../components/Badge';
import { UserModel } from '../../models/UserModel';
import { User } from '../../types';

const INITIAL_USERS: User[] = [
  {
    id: 1,
    username: 'manager',
    email: 'manager@pamcoffee.vn',
    fullName: 'Quản Lý Pam Coffee',
    phone: '0901234567',
    role: 'ROLE_MANAGER',
    isActive: true,
  },
  {
    id: 2,
    username: 'customer',
    email: 'customer@pamcoffee.vn',
    fullName: 'Nguyễn Văn Khách',
    phone: '0987654321',
    role: 'ROLE_CUSTOMER',
    isActive: true,
  },
  {
    id: 3,
    username: 'hoangnam',
    email: 'nam@gmail.com',
    fullName: 'Trần Hoàng Nam',
    phone: '0912345678',
    role: 'ROLE_CUSTOMER',
    isActive: true,
  },
  {
    id: 4,
    username: 'thuhuong',
    email: 'huong@gmail.com',
    fullName: 'Lê Thu Hương',
    phone: '0933221100',
    role: 'ROLE_CUSTOMER',
    isActive: false,
  },
];

export const AdminUsersView: React.FC<{ navigation: any }> = ({ navigation }) => {
  const [users, setUsers] = useState<User[]>(INITIAL_USERS);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadUsers = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const data = await UserModel.getAllUsers();
      if (data.length > 0) {
        setUsers(data);
      }
    } catch {
      // Giữ danh sách mẫu nếu offline
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadUsers();
    }, [loadUsers])
  );

  const toggleUserStatus = async (targetUser: User) => {
    const nextLockState = targetUser.isActive; // Đang hoạt động -> khóa (lock = true), đang khóa -> mở (lock = false)
    try {
      const updated = await UserModel.setUserLockStatus(targetUser.id, nextLockState);
      setUsers((prev) => prev.map((u) => (u.id === targetUser.id ? updated : u)));
      Alert.alert(
        'Cập nhật tài khoản',
        `Tài khoản @${targetUser.username} đã được ${updated.isActive ? 'MỞ KHÓA' : 'KHÓA TẠM THỜI'}`
      );
    } catch {
      setUsers((prev) =>
        prev.map((u) => (u.id === targetUser.id ? { ...u, isActive: !u.isActive } : u))
      );
      Alert.alert(
        'Cập nhật tài khoản',
        `Tài khoản @${targetUser.username} đã được ${!targetUser.isActive ? 'MỞ KHÓA' : 'KHÓA TẠM THỜI'}`
      );
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']}>
      <View style={styles.header}>
        <AnimatedScaleButton onPress={() => navigation.goBack()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
        </AnimatedScaleButton>
        <Text style={styles.headerTitle}>Quản Lý Khách Hàng</Text>
        <AnimatedScaleButton onPress={() => loadUsers(true)} style={styles.backBtn}>
          <Ionicons name="refresh" size={20} color={colors.textPrimary} />
        </AnimatedScaleButton>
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
              onRefresh={() => loadUsers(true)}
              colors={[colors.primaryDark]}
              tintColor={colors.primaryDark}
            />
          }
        >
          {users.map((u, i) => (
            <FadeInView key={u.id} delay={i * 30} style={styles.cardWrap}>
              <BentoCard variant="elevated" padding="md">
                <View style={styles.rowBetween}>
                  <View style={styles.userRow}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{(u.fullName || u.username || 'U').charAt(0).toUpperCase()}</Text>
                    </View>
                    <View>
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

                  {u.role !== 'ROLE_MANAGER' && u.role !== 'ROLE_ADMIN' && (
                    <AnimatedScaleButton
                      onPress={() => toggleUserStatus(u)}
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
                  )}
                </View>
              </BentoCard>
            </FadeInView>
          ))}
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
  scroll: { padding: spacing.lg, paddingBottom: 60 },
  cardWrap: { marginBottom: spacing.md },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  userRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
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
  },
  actionBtn: {
    height: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionText: { ...typography.caption, fontWeight: '700' },
});

export default AdminUsersView;

