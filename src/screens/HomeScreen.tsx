import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePinchGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RingButton } from '../components/RingButton';
import { dayKey, monthName, shortDayLabel, type Day } from '../lib/library';
import { Band } from '../render/smear';
import { Rings } from '../render/Rings';
import { Year } from '../render/Year';
import { color, motion, type } from '../theme/tokens';

export type HomeMode = 'rings' | 'strata' | 'year';

const MODES: HomeMode[] = ['rings', 'strata', 'year'];

interface Props {
  days: Day[];
  mode: HomeMode;
  onMode: (m: HomeMode) => void;
  arriving?: string | null;
  onDay: (date: string) => void;
  onShoot: () => void;
}

const tick = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
};

/**
 * Home. The same days three ways:
 *   rings  — this month, one ring per day, growing outward
 *   strata — every day as a layer, newest on top
 *   year   — the whole year as hairlines
 * Pinch apart to go from rings to strata, pinch together to step back out
 * toward the year.
 */
export function HomeScreen({ days, mode, onMode, arriving, onDay, onShoot }: Props) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const now = new Date();
  const today = dayKey(now.getTime());
  const shotToday = days.some((d) => d.date === today && d.entries.some((e) => e.owner.self));

  const pinchScale = useSharedValue(1);
  const pinch = usePinchGesture({
    runOnJS: true,
    onUpdate: (e) => {
      pinchScale.value = Math.max(0.7, Math.min(1.4, e.scale));
    },
    onDeactivate: (e) => {
      const i = MODES.indexOf(mode);
      // Apart = closer in (year → rings → strata); together = further out.
      const order: HomeMode[] = ['year', 'rings', 'strata'];
      const j = order.indexOf(mode);
      let next = mode;
      if (e.scale > 1.18 && j < order.length - 1) next = order[j + 1];
      if (e.scale < 0.85 && j > 0) next = order[j - 1];
      if (next !== mode && i >= 0) {
        tick();
        onMode(next);
      }
    },
    onFinalize: () => {
      pinchScale.value = withSpring(1, motion.snappy);
    },
  });
  const stage = useAnimatedStyle(() => ({ transform: [{ scale: pinchScale.value }], opacity: 1 - Math.abs(1 - pinchScale.value) * 0.8 }));

  const headerH = insets.top + 56;
  const footerH = insets.bottom + 110;
  const stageH = height - headerH - footerH;
  const title = mode === 'year' ? String(now.getFullYear()) : mode === 'rings' ? monthName(now.getMonth()) : 'every day';

  return (
    <View style={styles.root}>
      <View style={[styles.header, { paddingTop: insets.top + 18 }]}>
        <Text style={type.body}>{title}</Text>
        <View style={styles.modes}>
          {MODES.map((m) => (
            <Pressable key={m} onPress={() => m !== mode && (tick(), onMode(m))} hitSlop={10}>
              <Text style={[type.small, { opacity: m === mode ? 1 : 0.32 }]}>{m}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <GestureDetector gesture={pinch}>
        <Animated.View style={[{ height: stageH }, stage]}>
          <Animated.View key={mode} entering={FadeIn.duration(420)} exiting={FadeOut.duration(180)} style={StyleSheet.absoluteFill}>
            {mode === 'rings' && (
              <>
                <Rings days={days} year={now.getFullYear()} month={now.getMonth()} width={width} height={stageH} arriving={arriving} onDay={onDay} />
                {days.length === 0 && <Text style={[styles.empty, { top: stageH / 2 + 80 }]}>your first ring is today&apos;s photo</Text>}
              </>
            )}
            {mode === 'strata' && <Strata days={days} width={width} today={today} shotToday={shotToday} onDay={onDay} />}
            {mode === 'year' && <Year days={days} year={now.getFullYear()} width={width} height={stageH - 12} onDay={onDay} />}
          </Animated.View>
        </Animated.View>
      </GestureDetector>

      <View style={[styles.footer, { height: footerH, paddingBottom: insets.bottom + 18 }]}>
        <RingButton size={58} onPress={onShoot} pulse={!shotToday} />
        <Text style={[type.micro, { opacity: 0.32, marginTop: 10 }]}>{shotToday ? 'shoot again' : 'today'}</Text>
      </View>
    </View>
  );
}

function Strata({ days, width, today, shotToday, onDay }: { days: Day[]; width: number; today: string; shotToday: boolean; onDay: (date: string) => void }) {
  let lastMonth = '';
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 24 }} showsVerticalScrollIndicator={false}>
      {!shotToday && (
        <View style={[styles.emptyBand, { width }]}>
          <Text style={[type.micro, { opacity: 0.32 }]}>{shortDayLabel(today)} · not shot yet</Text>
        </View>
      )}
      {days.map((d) => {
        const month = d.date.slice(0, 7);
        const header = month !== lastMonth && month !== today.slice(0, 7) ? monthName(Number(month.slice(5)) - 1) : null;
        lastMonth = month;
        const h = d.date === today ? 150 : 58;
        return (
          <View key={d.date}>
            {header && <Text style={styles.monthHeader}>{header}</Text>}
            <Pressable onPress={() => onDay(d.date)} style={{ marginBottom: 3 }}>
              <Band smears={d.entries.map((e) => e.smear)} width={width} height={h} />
              <Text style={styles.bandLabel}>{shortDayLabel(d.date)}</Text>
            </Pressable>
          </View>
        );
      })}
      {days.length === 0 && <Text style={[type.micro, { opacity: 0.26, textAlign: 'center', marginTop: 40 }]}>the first layer goes down with today&apos;s photo</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.black },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 24, height: undefined, paddingBottom: 14 },
  modes: { flexDirection: 'row', gap: 16 },
  footer: { alignItems: 'center', justifyContent: 'flex-end' },
  empty: { ...type.micro, position: 'absolute', left: 0, right: 0, textAlign: 'center', opacity: 0.32 },
  emptyBand: { height: 58, marginBottom: 3, borderWidth: StyleSheet.hairlineWidth, borderColor: color.hair, borderStyle: 'dashed', justifyContent: 'flex-end', padding: 8 },
  bandLabel: { ...type.micro, position: 'absolute', left: 10, bottom: 7, textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 6 },
  monthHeader: { ...type.small, opacity: 0.42, paddingHorizontal: 24, paddingTop: 22, paddingBottom: 10 },
});
