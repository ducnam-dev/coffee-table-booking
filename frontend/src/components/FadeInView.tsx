import React, { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';

interface FadeInViewProps {
  children: React.ReactNode;
  duration?: number;
  delay?: number;
  slideOffset?: number;
  style?: StyleProp<ViewStyle>;
}

const getInitialReducedMotion = (): boolean => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
};

export const FadeInView: React.FC<FadeInViewProps> = ({
  children,
  duration = 220,
  delay = 0,
  slideOffset = 8,
  style,
}) => {
  const [reduceMotion, setReduceMotion] = useState<boolean>(getInitialReducedMotion);
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(reduceMotion ? 0 : slideOffset)).current;

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((enabled) => {
        if (mounted && enabled) {
          setReduceMotion(true);
          opacity.setValue(1);
          translateY.setValue(0);
        }
      })
      .catch(() => {});

    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
      setReduceMotion(enabled);
      if (enabled) {
        opacity.setValue(1);
        translateY.setValue(0);
      }
    });

    return () => {
      mounted = false;
      sub?.remove?.();
    };
  }, [opacity, translateY]);

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }

    const cappedDuration = Math.min(Math.max(duration, 150), 300);
    const cappedDelay = Math.min(delay, 180);
    const useNative = Platform.OS !== 'web';

    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: cappedDuration,
        delay: cappedDelay,
        useNativeDriver: useNative,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: cappedDuration,
        delay: cappedDelay,
        useNativeDriver: useNative,
      }),
    ]).start();
  }, [duration, delay, reduceMotion, opacity, translateY]);

  if (reduceMotion) {
    return <View style={style}>{children}</View>;
  }

  return (
    <Animated.View style={[{ opacity, transform: [{ translateY }] }, style]}>
      {children}
    </Animated.View>
  );
};

export default FadeInView;

