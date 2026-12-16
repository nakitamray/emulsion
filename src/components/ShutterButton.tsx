import * as Haptics from 'expo-haptics';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { color, motion } from '../theme/tokens';

const haptic = (style: Haptics.ImpactFeedbackStyle) => {
  if (Platform.OS !== 'web') Haptics.impactAsync(style);
};

/** Half-press to "meter" (light tick), full release fires. Like a real shutter. */
export function ShutterButton({ onFire, disabled }: { onFire: () => void; disabled?: boolean }) {
  const press = useSharedValue(0);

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
      scheduleOnRN(haptic, Haptics.ImpactFeedbackStyle.Heavy);
      scheduleOnRN(onFire);
    },
    onFinalize: () => {
      'worklet';
      press.value = withSpring(0, motion.object);
    },
  });

  const disc = useAnimatedStyle(() => ({
    transform: [{ scale: 1 - press.value * 0.08 }],
  }));
  const ring = useAnimatedStyle(() => ({
    transform: [{ scale: 1 + press.value * 0.04 }],
    opacity: disabled ? 0.4 : 1,
  }));

  return (
    <GestureDetector gesture={tap}>
      <Animated.View style={[styles.ring, ring]} accessibilityRole="button" accessibilityLabel="Shutter">
        <Animated.View style={[styles.disc, disc]}>
          <View style={styles.dimple} />
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  ring: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 1.5,
    borderColor: color.bodyInk,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: color.bodyInk,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  dimple: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.12)',
  },
});
