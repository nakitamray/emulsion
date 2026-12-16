import { Blur, Canvas, Circle, DashPathEffect, Group, Path, Skia, SweepGradient, vec } from '@shopify/react-native-skia';
import { useEffect, useMemo } from 'react';
import { Pressable } from 'react-native';
import { Easing, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { resample } from '../color';
import { dayKey, type Day } from '../lib/library';
import { color } from '../theme/tokens';
import { vivid } from './smear';

export interface RingsGeometry {
  cx: number;
  cy: number;
  r0: number;
  step: number;
  days: number;
}

/**
 * Rings are spread over the days from the month's first photo to today (at
 * least ten days), so a few days already fill the frame and the rings tighten
 * as the month goes on.
 */
export function ringsGeometry(width: number, height: number, span: number): RingsGeometry {
  const maxR = Math.min(width, height) / 2 - 14;
  const r0 = maxR * 0.16;
  return { cx: width / 2, cy: height / 2, r0, step: (maxR - r0) / span, days: span };
}

/** Everyone's colours for the day, run end to end around the ring and closed into a loop. */
function ringColors(day: Day): string[] {
  const colors = day.entries.flatMap((e) => resample(e.smear.profile, 16)).map(vivid);
  return [...colors, colors[0]];
}

/**
 * The month as a star-trail exposure. Each ring is a day, laid down outward
 * from the 1st; its colours are that day's photos smeared all the way round.
 * A missed day leaves a dark gap. Today, until someone shoots, is a dotted
 * outline.
 */
export function Rings({
  days,
  year,
  month,
  width,
  height,
  arriving,
  onDay,
}: {
  days: Day[];
  year: number;
  month: number;
  width: number;
  height: number;
  arriving?: string | null;
  onDay: (date: string) => void;
}) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d])), [days]);
  const today = dayKey(Date.now());
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}-`;
  const shotDays = days.filter((d) => d.date.startsWith(monthPrefix)).map((d) => Number(d.date.slice(8)));
  const todayNum = today.startsWith(monthPrefix) ? Number(today.slice(8)) : daysInMonth;
  const first = shotDays.length ? Math.min(...shotDays, todayNum) : todayNum;
  const span = Math.max(6, todayNum - first + 1);
  const g = ringsGeometry(width, height, span);
  const ringW = Math.min(10, Math.max(2, g.step * 0.42));

  const draw = useSharedValue(arriving ? 0 : 1);
  useEffect(() => {
    if (arriving) {
      draw.value = 0;
      draw.value = withDelay(250, withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.cubic) }));
    }
  }, [arriving]);

  const rings = useMemo(() => {
    const out: { date: string; r: number; colors: string[] | null }[] = [];
    for (let d = first; d <= todayNum; d++) {
      const date = dayKey(new Date(year, month, d).getTime());
      const day = byDate.get(date);
      out.push({ date, r: g.r0 + (d - first + 0.5) * g.step, colors: day ? ringColors(day) : null });
    }
    return out;
  }, [byDate, year, month, width, height, first, todayNum]);

  const circlePath = (r: number) => {
    // Start at 12 o'clock and go clockwise, so a new ring draws itself like a trail.
    return Skia.PathBuilder.Make()
      .addArc({ x: g.cx - r, y: g.cy - r, width: r * 2, height: r * 2 }, -90, 359.9)
      .build();
  };

  function tap(x: number, y: number) {
    const r = Math.hypot(x - g.cx, y - g.cy);
    const d = Math.floor((r - g.r0) / g.step) + first;
    if (d < first || d > todayNum) return;
    const date = dayKey(new Date(year, month, d).getTime());
    if (byDate.has(date)) onDay(date);
  }

  const center = vec(g.cx, g.cy);

  return (
    <Pressable onPress={(e) => tap(e.nativeEvent.locationX, e.nativeEvent.locationY)} style={{ width, height }}>
      <Canvas style={{ width, height }}>
        {/* glow pass */}
        <Group opacity={0.7}>
          <Blur blur={ringW * 1.2 + 6} />
          {rings.map((ring) =>
            ring.colors ? (
              <Path key={ring.date} path={circlePath(ring.r)} style="stroke" strokeWidth={ringW * 1.1} end={ring.date === arriving ? draw : 1}>
                <SweepGradient c={center} colors={ring.colors} transform={[{ rotate: -Math.PI / 2 }]} origin={center} />
              </Path>
            ) : null,
          )}
        </Group>
        {/* the rings */}
        {rings.map((ring) =>
          ring.colors ? (
            <Path key={ring.date} path={circlePath(ring.r)} style="stroke" strokeWidth={ringW} end={ring.date === arriving ? draw : 1}>
              <SweepGradient c={center} colors={ring.colors} transform={[{ rotate: -Math.PI / 2 }]} origin={center} />
            </Path>
          ) : ring.date === today ? (
            <Circle key={ring.date} c={center} r={ring.r} style="stroke" strokeWidth={1} color={color.ink} opacity={0.35}>
              <DashPathEffect intervals={[1.5, 5]} />
            </Circle>
          ) : null,
        )}
        <Circle c={center} r={2.2} color={color.ink} opacity={0.5} />
      </Canvas>
    </Pressable>
  );
}
