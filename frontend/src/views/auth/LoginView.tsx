import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { AuthPresenter, AuthViewInterface } from '../../presenters/AuthPresenter';
import { useAppDispatch, useAppSelector } from '../../store';
import { enterGuestBrowse, setUser } from '../../store/slices/authSlice';
import { User } from '../../types';

interface LoginViewProps {
  navigation: any;
}

export const LoginView: React.FC<LoginViewProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const pendingReturnScreen = useAppSelector((state) => state.auth.pendingReturnScreen);
  const responsive = useResponsive();
  const usernameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [username, setUsername] = useState('customer');
  const [password, setPassword] = useState('customer');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const viewCallbacks: AuthViewInterface = {
    showLoading: (l) => setLoading(l),
    showError: (msg) => {
      setErrorMessage(msg);
      if (!username.trim()) {
        usernameRef.current?.focus();
      } else {
        passwordRef.current?.focus();
      }
    },
    onLoginSuccess: (user: User) => {
      setErrorMessage('');
      dispatch(setUser(user));
    },
    onRegisterSuccess: () => {},
  };

  const presenter = new AuthPresenter(viewCallbacks);

  const handleSubmit = () => {
    setErrorMessage('');
    presenter.handleLogin(username, password);
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.keyboardContainer}
    >
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: responsive.horizontalPadding },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.formShell, { maxWidth: responsive.formMaxWidth }]}>
          <FadeInView style={styles.headerBlock}>
            <View style={styles.logoCircle}>
              <Ionicons name="cafe" size={28} color={colors.primaryDark} />
            </View>
            <Text accessibilityRole="header" style={styles.mainTitle}>
              Chào mừng trở lại
            </Text>
            <Text style={styles.subTitle}>
              Pam Coffee & Tea — Không gian thưởng thức cà phê đặc sản và trà hảo hạng
            </Text>
          </FadeInView>

          <View style={styles.formCard}>
            {pendingReturnScreen === 'AICoffeeAssistant' && (
              <View style={styles.resumeNoticeBanner}>
                <Ionicons name="information-circle-outline" size={18} color={colors.primaryDark} />
                <Text style={styles.resumeNoticeText}>
                  Đăng nhập để hoàn tất đặt bàn. Món bạn chọn vẫn được giữ nguyên.
                </Text>
              </View>
            )}
            <Text nativeID="login-username-label" style={styles.inputLabel}>
              Tên đăng nhập hoặc số điện thoại
            </Text>
            <View style={[styles.inputWrapper, errorMessage && !username.trim() ? styles.inputWrapperError : null]}>
              <Ionicons name="person-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={usernameRef}
                accessibilityLabel="Tên đăng nhập hoặc số điện thoại"
                style={styles.textInput}
                value={username}
                onChangeText={(val) => {
                  setUsername(val);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Ví dụ: customer hoặc manager"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoComplete="username"
                inputMode="text"
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
            </View>

            <Text nativeID="login-password-label" style={[styles.inputLabel, { marginTop: spacing.lg }]}>
              Mật khẩu
            </Text>
            <View style={[styles.inputWrapper, errorMessage && username.trim() ? styles.inputWrapperError : null]}>
              <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={passwordRef}
                accessibilityLabel="Mật khẩu"
                style={styles.textInput}
                value={password}
                onChangeText={(val) => {
                  setPassword(val);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Nhập mật khẩu của bạn"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                autoComplete="current-password"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
              <AnimatedScaleButton
                onPress={() => setShowPassword(!showPassword)}
                accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                style={styles.eyeBtn}
              >
                <Ionicons
                  name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                  size={20}
                  color={colors.textSecondary}
                />
              </AnimatedScaleButton>
            </View>

            {errorMessage ? (
              <View accessibilityLiveRegion="polite" style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            ) : null}

            <AnimatedScaleButton
              onPress={handleSubmit}
              accessibilityLabel="Đăng nhập vào tài khoản"
              style={styles.submitBtn}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitBtnText}>Đăng Nhập</Text>
              )}
            </AnimatedScaleButton>

            <View style={styles.dividerRow}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>Tài khoản dùng thử</Text>
              <View style={styles.dividerLine} />
            </View>

            <View style={styles.quickLoginRow}>
              <AnimatedScaleButton
                onPress={() => {
                  setErrorMessage('');
                  presenter.quickDemoLogin('customer');
                }}
                accessibilityLabel="Đăng nhập nhanh vai trò Khách hàng"
                style={[styles.quickBtn, styles.quickCustomerBtn]}
                disabled={loading}
              >
                <Ionicons name="person-outline" size={16} color={colors.primaryDark} />
                <Text style={styles.quickBtnCustomerText}>Khách Demo</Text>
              </AnimatedScaleButton>

              <AnimatedScaleButton
                onPress={() => {
                  setErrorMessage('');
                  presenter.quickDemoLogin('manager');
                }}
                accessibilityLabel="Đăng nhập nhanh vai trò Quản lý"
                style={[styles.quickBtn, styles.quickAdminBtn]}
                disabled={loading}
              >
                <Ionicons name="shield-checkmark-outline" size={16} color={colors.textInverse} />
                <Text style={styles.quickBtnAdminText}>Quản Lý Demo</Text>
              </AnimatedScaleButton>
            </View>
          </View>

          <View style={styles.registerFooter}>
            <Text style={styles.footerText}>Chưa có tài khoản?</Text>
            <AnimatedScaleButton
              onPress={() => navigation.navigate('Register')}
              accessibilityLabel="Chuyển đến trang đăng ký tài khoản mới"
              style={styles.registerLink}
            >
              <Text style={styles.registerLinkText}>Đăng ký tài khoản</Text>
            </AnimatedScaleButton>
          </View>

          <AnimatedScaleButton
            onPress={() => dispatch(enterGuestBrowse())}
            accessibilityLabel="Xem thực đơn và Pam AI trước khi đăng nhập"
            style={styles.guestBrowseBtn}
          >
            <Ionicons name="sparkles-outline" size={16} color={colors.primaryDark} />
            <Text style={styles.guestBrowseText}>Xem thực đơn & Pam AI trước</Text>
          </AnimatedScaleButton>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: colors.background,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: spacing.xxxl,
  },
  formShell: {
    width: '100%',
    alignSelf: 'center',
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: spacing.xxl,
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.md,
  },
  mainTitle: {
    ...typography.display,
    textAlign: 'center',
  },
  subTitle: {
    ...typography.body,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 340,
  },
  formCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xl,
    ...shadows.medium,
  },
  inputLabel: {
    ...typography.bodySmall,
    color: colors.textPrimary,
    fontWeight: '700',
    marginBottom: spacing.xs,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSubtle,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 48,
  },
  inputWrapperError: {
    borderColor: colors.danger,
    borderWidth: 1.5,
  },
  inputIcon: {
    marginRight: spacing.sm,
  },
  textInput: {
    flex: 1,
    ...typography.body,
    color: colors.textPrimary,
    minHeight: 48,
  },
  eyeBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.dangerSubtle,
    padding: spacing.md,
    borderRadius: radius.md,
    marginTop: spacing.md,
  },
  errorBannerText: {
    ...typography.bodySmall,
    color: colors.danger,
    fontWeight: '600',
    flex: 1,
  },
  submitBtn: {
    backgroundColor: colors.primary,
    minHeight: 50,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: spacing.xl,
    ...shadows.soft,
  },
  submitBtnText: {
    ...typography.bodyLarge,
    color: colors.textInverse,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: spacing.lg,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    ...typography.caption,
    color: colors.textMuted,
    marginHorizontal: spacing.sm,
    fontWeight: '600',
  },
  quickLoginRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  quickBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
  },
  quickCustomerBtn: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.borderStrong,
  },
  quickAdminBtn: {
    backgroundColor: colors.espresso,
  },
  quickBtnCustomerText: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  quickBtnAdminText: {
    ...typography.caption,
    color: colors.textInverse,
    fontWeight: '700',
  },
  registerFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.xxl,
    gap: spacing.xs,
  },
  footerText: {
    ...typography.body,
  },
  registerLink: {
    paddingHorizontal: spacing.sm,
  },
  registerLinkText: {
    ...typography.bodyLarge,
    color: colors.primaryDark,
    fontWeight: '700',
  },
  resumeNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.primarySubtle,
    borderRadius: radius.md,
    padding: spacing.sm,
    marginBottom: spacing.md,
  },
  resumeNoticeText: {
    ...typography.caption,
    color: colors.primaryDark,
    fontWeight: '700',
    flex: 1,
  },
  guestBrowseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    minHeight: 44,
    marginTop: spacing.md,
    paddingHorizontal: spacing.md,
  },
  guestBrowseText: {
    ...typography.bodySmall,
    color: colors.primaryDark,
    fontWeight: '700',
  },
});

export default LoginView;

