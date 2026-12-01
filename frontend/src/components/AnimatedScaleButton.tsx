import React, { useRef, useState } from 'react';
import {
  AccessibilityRole,
  AccessibilityState,
  Animated,
  Pressable,
  StyleSheet,
  ViewStyle,
  StyleProp,
  GestureResponderEvent,
  Platform,
  Insets,
} from 'react-native';
import { colors, radius, touchTarget } from '../theme/designTokens';

interface AnimatedScaleButtonProps {
  onPress?: (event: GestureResponderEvent) => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  selected?: boolean;
  hitSlop?: Insets | number;
}

export const AnimatedScaleButton: React.FC<AnimatedScaleButtonProps> = ({
  onPress,
  children,
  style,
  scaleTo = 0.97,
  disabled = false,
  accessibilityLabel,
  accessibilityHint,
  accessibilityRole = 'button',
  accessibilityState,
  selected,
  hitSlop,
}) => {
  const scale = useRef(new Animated.Value(1)).current;
  const [focused, setFocused] = useState(false);

  const handlePressIn = () => {
    if (disabled) return;
    Animated.timing(scale, {
      toValue: scaleTo,
      duration: 90,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  const handlePressOut = () => {
    Animated.timing(scale, {
      toValue: 1,
      duration: 150,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  return (
    <Pressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      disabled={disabled}
      hitSlop={hitSlop ?? 4}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, selected, ...accessibilityState }}
      style={({ pressed }) => [
        styles.touchable,
        Platform.OS === 'web' &&
          ({
            cursor: disabled ? 'not-allowed' : 'pointer',
          } as any),
        focused && styles.focusedRing,
        { opacity: disabled ? 0.5 : pressed ? 0.92 : 1 },
      ]}
    >
      <Animated.View style={[styles.inner, { transform: [{ scale }] }, style]}>
        {children}
      </Animated.View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  touchable: {
    minHeight: touchTarget.minHeight,
    minWidth: touchTarget.minWidth,
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  inner: {
    minHeight: touchTarget.minHeight,
    justifyContent: 'center',
  },
  focusedRing: {
    borderWidth: 2,
    borderColor: colors.borderActive,
  },
});

export default AnimatedScaleButton;

