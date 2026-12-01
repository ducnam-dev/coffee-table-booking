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
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing, typography, shadows } from '../../theme/designTokens';
import { useResponsive } from '../../theme/responsive';
import { AnimatedScaleButton } from '../../components/AnimatedScaleButton';
import { FadeInView } from '../../components/FadeInView';
import { AuthPresenter, AuthViewInterface } from '../../presenters/AuthPresenter';
import { useAppDispatch } from '../../store';
import { setUser } from '../../store/slices/authSlice';
import { User } from '../../types';

interface RegisterViewProps {
  navigation: any;
}

export const RegisterView: React.FC<RegisterViewProps> = ({ navigation }) => {
  const dispatch = useAppDispatch();
  const responsive = useResponsive();

  const fullNameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const usernameRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const phoneRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const confirmRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');

  const viewCallbacks: AuthViewInterface = {
    showLoading: (l) => setLoading(l),
    showError: (msg) => {
      setErrorMessage(msg);
      if (!fullName.trim()) fullNameRef.current?.focus();
      else if (!username.trim()) usernameRef.current?.focus();
      else if (!email.trim()) emailRef.current?.focus();
      else if (!password.trim()) passwordRef.current?.focus();
      else confirmRef.current?.focus();
    },
    onLoginSuccess: () => {},
    onRegisterSuccess: (user: User) => {
      setErrorMessage('');
      dispatch(setUser(user));
      Alert.alert('Đăng ký thành công', 'Chào mừng bạn đến với Pam Coffee & Tea!');
    },
  };

  const presenter = new AuthPresenter(viewCallbacks);

  const handleSubmit = () => {
    setErrorMessage('');
    presenter.handleRegister({
      fullName,
      username,
      email,
      phone,
      password,
      confirmPassword,
    });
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
            <Text accessibilityRole="header" style={styles.mainTitle}>
              Tạo tài khoản mới
            </Text>
            <Text style={styles.subTitle}>
              Gia nhập cộng đồng thành viên Pam Coffee để đặt bàn nhanh và tích điểm ưu đãi
            </Text>
          </FadeInView>

          <View style={styles.formCard}>
            <Text style={styles.inputLabel}>Họ và tên *</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="person-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={fullNameRef}
                accessibilityLabel="Họ và tên"
                style={styles.textInput}
                value={fullName}
                onChangeText={(v) => {
                  setFullName(v);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Ví dụ: Nguyễn Văn An"
                placeholderTextColor={colors.textMuted}
                autoComplete="name"
                returnKeyType="next"
                onSubmitEditing={() => usernameRef.current?.focus()}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>Tên đăng nhập *</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="at-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={usernameRef}
                accessibilityLabel="Tên đăng nhập"
                style={styles.textInput}
                value={username}
                onChangeText={(v) => {
                  setUsername(v);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Ví dụ: nguyenvanan"
                placeholderTextColor={colors.textMuted}
                autoCapitalize="none"
                autoComplete="username-new"
                returnKeyType="next"
                onSubmitEditing={() => emailRef.current?.focus()}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>Email *</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="mail-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={emailRef}
                accessibilityLabel="Địa chỉ email"
                style={styles.textInput}
                value={email}
                onChangeText={(v) => {
                  setEmail(v);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Ví dụ: an.nguyen@gmail.com"
                placeholderTextColor={colors.textMuted}
                keyboardType="email-address"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                returnKeyType="next"
                onSubmitEditing={() => phoneRef.current?.focus()}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>Số điện thoại</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="call-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={phoneRef}
                accessibilityLabel="Số điện thoại liên hệ"
                style={styles.textInput}
                value={phone}
                onChangeText={(v) => setPhone(v.replace(/[^0-9]/g, '').slice(0, 10))}
                placeholder="Ví dụ: 0901234567"
                placeholderTextColor={colors.textMuted}
                keyboardType="phone-pad"
                inputMode="tel"
                autoComplete="tel"
                maxLength={10}
                returnKeyType="next"
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
            </View>

            <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>Mật khẩu *</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="lock-closed-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={passwordRef}
                accessibilityLabel="Mật khẩu"
                style={styles.textInput}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Tối thiểu 6 ký tự"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                returnKeyType="next"
                onSubmitEditing={() => confirmRef.current?.focus()}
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

            <Text style={[styles.inputLabel, { marginTop: spacing.md }]}>Xác nhận mật khẩu *</Text>
            <View style={styles.inputWrapper}>
              <Ionicons name="shield-checkmark-outline" size={20} color={colors.textMuted} style={styles.inputIcon} />
              <TextInput
                ref={confirmRef}
                accessibilityLabel="Xác nhận lại mật khẩu"
                style={styles.textInput}
                value={confirmPassword}
                onChangeText={(v) => {
                  setConfirmPassword(v);
                  if (errorMessage) setErrorMessage('');
                }}
                placeholder="Nhập lại mật khẩu phía trên"
                placeholderTextColor={colors.textMuted}
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
            </View>

            {errorMessage ? (
              <View accessibilityLiveRegion="polite" style={styles.errorBanner}>
                <Ionicons name="alert-circle-outline" size={18} color={colors.danger} />
                <Text style={styles.errorBannerText}>{errorMessage}</Text>
              </View>
            ) : null}

            <AnimatedScaleButton
              onPress={handleSubmit}
              accessibilityLabel="Hoàn tất đăng ký tài khoản"
              style={styles.submitBtn}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color={colors.textInverse} />
              ) : (
                <Text style={styles.submitBtnText}>Tạo Tài Khoản</Text>
              )}
            </AnimatedScaleButton>
          </View>

          <View style={styles.loginFooter}>
            <Text style={styles.footerText}>Đã có tài khoản?</Text>
            <AnimatedScaleButton
              onPress={() => navigation.navigate('Login')}
              accessibilityLabel="Quay lại trang đăng nhập"
              style={styles.loginLink}
            >
              <Text style={styles.loginLinkText}>Đăng nhập</Text>
            </AnimatedScaleButton>
          </View>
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
    paddingVertical: spacing.xxl,
  },
  formShell: {
    width: '100%',
    alignSelf: 'center',
  },
  headerBlock: {
    alignItems: 'center',
    marginBottom: spacing.xl,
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
  loginFooter: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: spacing.xl,
    gap: spacing.xs,
  },
  footerText: {
    ...typography.body,
  },
  loginLink: {
    paddingHorizontal: spacing.sm,
  },
  loginLinkText: {
    ...typography.bodyLarge,
    color: colors.primaryDark,
    fontWeight: '700',
  },
});

export default RegisterView;

