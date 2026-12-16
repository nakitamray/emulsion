import * as Haptics from 'expo-haptics';
import { useEffect } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { color, motion } from '../theme/tokens';

const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== 'web') Haptics.impactAsync(style);
};

/**
 * A thin ring. The shutter, and the way to the camera from home.
 * Pressing in gives a light tick, letting go fires.
 */
export function RingButton({ size = 76, onPress, disabled, pulse, label = 'Shutter' }: { size?: number; onPress: () => void; disabled?: boolean; pulse?: boolean; label?: string }) {
  const press = useSharedValue(0);
  const breathe = useSharedValue(0);

  useEffect(() => {
    breathe.value = pulse ? withRepeat(withSequence(withTiming(1, { duration: 1600 }), withTiming(0, { duration: 1600 })), -1) : withTiming(0);
  }, [pulse]);

  const tap = useTapGesture({
    enabled: !disabled,
    maxDuration: 5000,
    onBegin: () => {
      'worklet';
      press.value = withSpring(1, motion.snappy);
      scheduleOnRN(haptic, Haptics.ImpactFeedbackStyle.Light);
    },
    onActivate: () => {
      'worklet';
      scheduleOnRN(haptic, Haptics.ImpactFeedbackStyle.Medium);
      scheduleOnRN(onPress);
    },
    onFinalize: () => {
      'worklet';
      press.value = withSpring(0, motion.object);
    },
  });

  const ring = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - press.value * 0.1 }],
    opacity: disabled ? 0.3 : 0.7 + breathe.value * 0.3,
    borderWidth: 1.2 + press.value * 1.2,
  }));

  return (
    <GestureDetector gesture={tap}>
      <Animated.View
        hitSlop={14}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[styles.ring, { width: size, height: size, borderRadius: size / 2 }, ring]}
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  ring: { borderColor: color.ink },
});
