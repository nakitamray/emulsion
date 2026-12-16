import { Blur, Canvas, Group, LinearGradient, Rect, vec } from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { resample } from '../color';
import type { Day } from '../lib/library';
import { type } from '../theme/tokens';
import { vivid } from './smear';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const GUTTER = 44;

/**
 * The year as one core sample: a hairline for every day, top to bottom,
 * each one the colours of that day's photos. Days nobody shot stay black.
 */
export function Year({ days, year, width, height, onDay }: { days: Day[]; year: number; width: number; height: number; onDay: (date: string) => void }) {
  const start = new Date(year, 0, 1).getTime();
  const total = Math.round((new Date(year + 1, 0, 1).getTime() - start) / 86_400_000);
  const lineH = height / total;
  const bandW = width - GUTTER - 24;

  const lines = useMemo(
    () =>
      days
        .filter((d) => d.date.startsWith(`${year}-`))
        .map((d) => {
          const [, m, dd] = d.date.split('-').map(Number);
          const index = Math.round((new Date(year, m - 1, dd).getTime() - start) / 86_400_000);
          const colors = d.entries.flatMap((e) => resample(e.smear.profile, 12)).map(vivid);
          return { date: d.date, y: index * lineH, colors };
        }),
    [days, year, height],
  );

  const now = new Date();
  const todayIndex = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - start) / 86_400_000);

  function tap(y: number) {
    const i = Math.floor(y / lineH);
    // Fingers are wider than a day: take the nearest day that has a photo, within a few lines.
    let best: { date: string; dist: number } | null = null;
    for (const l of lines) {
      const dist = Math.abs(l.y / lineH - i);
      if (dist <= 4 && (!best || dist < best.dist)) best = { date: l.date, dist };
    }
    if (best) onDay(best.date);
  }

  const h = Math.max(1, lineH * 0.82);
  return (
    <View style={{ width, height }}>
      {MONTHS.map((m, i) => {
        const idx = Math.round((new Date(year, i, 1).getTime() - start) / 86_400_000);
        return (
          <Text key={m} style={[styles.month, { top: idx * lineH - 2 }]}>
            {m}
          </Text>
        );
      })}
      <Pressable onPress={(e) => tap(e.nativeEvent.locationY)} style={{ position: 'absolute', left: GUTTER, top: 0, width: bandW, height }}>
        <Canvas style={{ width: bandW, height }}>
          <Group opacity={0.55}>
            <Blur blur={6} />
            {lines.map((l) => (
              <Rect key={`g${l.date}`} x={0} y={l.y - 1} width={bandW} height={h + 2}>
                <LinearGradient start={vec(0, 0)} end={vec(bandW, 0)} colors={l.colors} />
              </Rect>
            ))}
          </Group>
          {lines.map((l) => (
            <Rect key={l.date} x={0} y={l.y} width={bandW} height={h}>
              <LinearGradient start={vec(0, 0)} end={vec(bandW, 0)} colors={l.colors} />
            </Rect>
          ))}
          {todayIndex >= 0 && todayIndex < total && <Rect x={0} y={todayIndex * lineH + h / 2 - 0.5} width={6} height={1} color="#EFE9DF" opacity={0.6} />}
        </Canvas>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  month: { ...type.micro, position: 'absolute', left: 4, opacity: 0.26 },
});
