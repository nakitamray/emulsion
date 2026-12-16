import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { color, type } from '../theme/tokens';

function Stripe({ hex }: { hex: string }) {
  const c = useSharedValue(hex);
  useEffect(() => {
    c.value = withTiming(hex, { duration: 260 });
  }, [hex]);
  const style = useAnimatedStyle(() => ({ backgroundColor: c.value }));
  return <Animated.View style={[styles.stripe, style]} />;
}

/**
 * The live 4-stripe colour barometer. Shows the swatch you're about to bind
 * before you press the shutter.
 */
export function Barometer({ colors, showHex = true }: { colors: string[]; showHex?: boolean }) {
  const four = colors.length >= 4 ? colors.slice(0, 4) : ['#2A2723', '#3A3530', '#4A443D', '#5A534A'];
  return (
    <View>
      <View style={styles.band}>
        {four.map((hex, i) => (
          <Stripe key={i} hex={hex} />
        ))}
      </View>
      {showHex && (
        <View style={styles.labels}>
          {four.map((hex, i) => (
            <Text key={i} style={styles.hex}>
              {hex}
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  band: {
    flexDirection: 'row',
    height: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.bodyHairline,
  },
  stripe: { flex: 1 },
  labels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  hex: { ...type.micro, color: color.bodyMuted },
});
