import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { dayLabel, type Day } from '../lib/library';
import { Band } from '../render/smear';
import { color, type } from '../theme/tokens';

/**
 * A layer split back into the photos that made it, side by side as tall
 * slices. Tap one to open it.
 */
export function DayScreen({ day, onOpen, onBack }: { day: Day; onOpen: (index: number) => void; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 18 }]}>
        <Pressable onPress={onBack} hitSlop={14}>
          <Text style={type.body}>{dayLabel(day.date)}</Text>
        </Pressable>
        <Text style={[type.small, { opacity: 0.42 }]}>{day.entries.length} photos</Text>
      </View>
      <View style={{ marginTop: 18 }}>
        <BandWide day={day} />
      </View>
      <View style={styles.slices}>
        {day.entries.map((e, i) => (
          <Animated.View key={e.id} entering={FadeIn.delay(i * 90).duration(500)} style={{ flex: 1 }}>
            <Pressable onPress={() => onOpen(i)} style={{ flex: 1 }}>
              <Image source={{ uri: e.frame }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <Text style={styles.name}>{e.owner.name}</Text>
            </Pressable>
          </Animated.View>
        ))}
      </View>
    </View>
  );
}

function BandWide({ day }: { day: Day }) {
  const { width } = useWindowDimensions();
  return <Band smears={day.entries.map((e) => e.smear)} width={width} height={28} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 24 },
  slices: { flex: 1, flexDirection: 'row', gap: 3, marginTop: 10, marginBottom: 40 },
  name: { ...type.micro, position: 'absolute', left: 8, bottom: 8, textShadowColor: 'rgba(0,0,0,0.7)', textShadowRadius: 6 },
});
