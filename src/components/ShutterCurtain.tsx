import { forwardRef, useImperativeHandle } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

export interface ShutterCurtainHandle {
  fire(): void;
}

/**
 * A focal-plane shutter: two dark blades sweep across the viewfinder and
 * part again, so taking the photo reads as a mechanical event.
 */
export const ShutterCurtain = forwardRef<ShutterCurtainHandle>((_, ref) => {
  const close = useSharedValue(0);

  useImperativeHandle(ref, () => ({
    fire() {
      close.value = withSequence(
        withTiming(1, { duration: 70, easing: Easing.in(Easing.quad) }),
        withTiming(1, { duration: 90 }),
        withTiming(0, { duration: 220, easing: Easing.out(Easing.cubic) }),
      );
    },
  }));

  const top = useAnimatedStyle(() => ({ transform: [{ translateY: `${(close.value - 1) * 100}%` }] }));
  const bottom = useAnimatedStyle(() => ({ transform: [{ translateY: `${(1 - close.value) * 100}%` }] }));

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[styles.blade, { top: 0 }, top]}>
        <View style={styles.slats} />
      </Animated.View>
      <Animated.View style={[styles.blade, { bottom: 0 }, bottom]}>
        <View style={styles.slats} />
      </Animated.View>
    </View>
  );
});
ShutterCurtain.displayName = 'ShutterCurtain';

const styles = StyleSheet.create({
  blade: { position: 'absolute', left: 0, right: 0, height: '50%', backgroundColor: '#0A0A09' },
  slats: {
    flex: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.06)',
  },
});
