import * as Haptics from 'expo-haptics';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { usePanGesture } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import type { Finish } from '../color';
import { color, type } from '../theme/tokens';

export type TuneParams = { [K in keyof Finish]: SharedValue<number> };

const KEYS = ['strength', 'grain', 'fade', 'vignette', 'warmth'] as const;
const LABELS = ['STRENGTH', 'GRAIN', 'FADE', 'VIGNETTE', 'WARMTH'];
const ROW = 34;

export interface HudState {
  mode: 'idle' | 'menu' | 'adjust';
  index: number;
  values: number[];
}

const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

function format(index: number, v: number) {
  const n = Math.round(v * 100);
  if (KEYS[index] === 'warmth') return n > 0 ? `+${n}` : `${n}`;
  return `${n}`;
}

/**
 * Drag on the print to tune its finish:
 *   ↕ vertical drag opens the list of controls and moves the selection
 *   ↔ horizontal drag changes the selected control's value
 * The values live in shared values, so the print re-renders on the UI thread
 * while you drag; React only hears about it for the HUD and on release.
 */
export function useTuneGesture({
  params,
  width,
  enabled,
  onCommit,
}: {
  params: TuneParams;
  width: number;
  enabled: boolean;
  onCommit: (f: Finish) => void;
}) {
  const [hud, setHud] = useState<HudState>({ mode: 'idle', index: 0, values: [0, 0, 0, 0, 0] });
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const state = useRef({ mode: 0, index: 0, startIndex: 0, startValue: 0 });

  // Gesture callbacks run on the JS thread here (runOnJS: true): the work per
  // event is a few assignments, and the heavy part — re-rendering the print —
  // still happens on the UI thread because it reads the shared values directly.
  const show = (next: HudState) => {
    if (hideTimer.current) clearTimeout(hideTimer.current);
    setHud(next);
  };
  const snapshot = () => KEYS.map((k) => params[k].value);

  const gesture = usePanGesture({
    enabled,
    runOnJS: true,
    minDistance: 4,
    onBegin: () => {
      state.current.mode = 0;
    },
    onUpdate: (e) => {
      const s = state.current;
      const tx = e.translationX;
      const ty = e.translationY;
      if (s.mode === 0) {
        if (Math.abs(ty) > 10 && Math.abs(ty) > Math.abs(tx)) {
          s.mode = 1;
          s.startIndex = s.index;
        } else if (Math.abs(tx) > 10) {
          s.mode = 2;
          s.startValue = params[KEYS[s.index]].value;
        } else {
          return;
        }
      }
      if (s.mode === 1) {
        const i = Math.max(0, Math.min(KEYS.length - 1, Math.round(s.startIndex + ty / ROW)));
        if (i !== s.index) {
          s.index = i;
          tick();
        }
        show({ mode: 'menu', index: i, values: snapshot() });
      } else {
        const key = KEYS[s.index];
        const min = key === 'warmth' ? -1 : 0;
        const span = key === 'warmth' ? 2 : 1;
        const prev = params[key].value;
        const v = Math.max(min, Math.min(1, s.startValue + (tx / (width * 1.1)) * span));
        params[key].value = v;
        if ((prev < 0 && v >= 0) || (prev > 0 && v <= 0) || (v === 1 && prev !== 1) || (v === min && prev !== min)) tick();
        show({ mode: 'adjust', index: s.index, values: snapshot() });
      }
    },
    onFinalize: () => {
      const values = snapshot();
      if (state.current.mode !== 0) {
        onCommit(Object.fromEntries(KEYS.map((k, i) => [k, values[i]])) as unknown as Finish);
      }
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setHud((h) => ({ ...h, mode: 'idle' })), 650);
    },
  });

  return { gesture, hud };
}

/** Overlay drawn on top of the print while tuning. */
export function TuneHud({ state }: { state: HudState }) {
  if (state.mode === 'idle') return null;

  if (state.mode === 'adjust') {
    const v = state.values[state.index];
    const isWarmth = KEYS[state.index] === 'warmth';
    const fill = isWarmth ? Math.abs(v) / 2 : v;
    return (
      <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} pointerEvents="none" style={styles.adjustWrap}>
        <View style={styles.pill}>
          <Text style={styles.pillLabel}>{LABELS[state.index]}</Text>
          <Text style={styles.pillValue}>{format(state.index, v)}</Text>
        </View>
        <View style={styles.track}>
          <View
            style={[
              styles.trackFill,
              isWarmth
                ? { left: v >= 0 ? '50%' : `${50 - fill * 100}%`, width: `${fill * 100}%` }
                : { left: 0, width: `${fill * 100}%` },
            ]}
          />
          {isWarmth && <View style={styles.trackZero} />}
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(200)} pointerEvents="none" style={styles.menuWrap}>
      <View style={styles.menu}>
        {LABELS.map((label, i) => {
          const on = i === state.index;
          return (
            <View key={label} style={[styles.menuRow, on && styles.menuRowOn]}>
              <Text style={[styles.menuLabel, on && styles.menuTextOn]}>{label}</Text>
              <Text style={[styles.menuValue, on && styles.menuTextOn]}>{format(i, state.values[i])}</Text>
            </View>
          );
        })}
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  adjustWrap: { position: 'absolute', top: 26, left: 0, right: 0, alignItems: 'center' },
  pill: {
    flexDirection: 'row',
    gap: 14,
    backgroundColor: 'rgba(22,22,22,0.86)',
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  pillLabel: { ...type.label, color: color.paperStock },
  pillValue: { ...type.label, color: '#F3C27A', minWidth: 30, textAlign: 'right' },
  track: { width: 150, height: 2, backgroundColor: 'rgba(22,22,22,0.25)', marginTop: 6 },
  trackFill: { position: 'absolute', top: 0, bottom: 0, backgroundColor: color.inkCarbon },
  trackZero: { position: 'absolute', left: '50%', top: -3, width: 1, height: 8, backgroundColor: color.inkCarbon },
  menuWrap: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' },
  menu: { backgroundColor: 'rgba(22,22,22,0.86)', paddingVertical: 6, width: 190 },
  menuRow: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 14, height: ROW, alignItems: 'center' },
  menuRowOn: { backgroundColor: color.paperStock },
  menuLabel: { ...type.label, color: color.paperStock },
  menuValue: { ...type.label, color: color.bodyMuted },
  menuTextOn: { color: color.inkCarbon },
});
