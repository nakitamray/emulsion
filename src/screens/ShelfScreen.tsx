import {
  Canvas,
  Circle,
  Fill,
  Group,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  RoundedRect,
  Shader,
  Text as SkText,
  useFont,
  vec,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { GestureDetector, usePanGesture, useSimultaneousGestures, useTapGesture } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  SensorType,
  useAnimatedReaction,
  useAnimatedSensor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDecay,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { FILMS } from '../color';
import { formatOptics } from '../lib/develop';
import { PRESS, type Volume } from '../lib/library';
import { isMine, layoutShelf } from '../lib/shelfLayout';
import { Spine, type SpineSlot } from '../render/Spine';
import { WOOD, vec4 } from '../render/shaders';
import { bindFont, bindFontFiles, bindery, monthName, roman } from '../theme/bindery';

interface Props {
  volumes: Volume[];
  /** A volume that has just been bound and should drop into its slot. */
  arriving?: string | null;
  onOpen: (volume: Volume) => void;
  onCamera: () => void;
}

const tick = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};
const thud = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
};
const clunk = () => {
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
};

/** The phone's roll moves the foil glint; in the browser the scroll does. */
const useTilt =
  Platform.OS === 'web'
    ? () => null
    : () => useAnimatedSensor(SensorType.ROTATION, { interval: 32 });

export function ShelfScreen({ volumes, arriving, onOpen, onCamera }: Props) {
  const { width: W, height: H } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const floor = Math.round(H * 0.6);
  const maxH = Math.round(Math.min(H * 0.34, 290));
  const board = 30;

  const { slots, contentW } = useMemo(() => layoutShelf(volumes, PRESS, maxH), [volumes, maxH]);
  const maxScroll = Math.max(0, contentW - W);

  const fonts = {
    monogram: useFont(bindFontFiles.fellSC, 15),
    title: useFont(bindFontFiles.fellSC, 10.5),
    label: useFont(bindFontFiles.typewriter, 8),
  };
  const holderFont = useFont(bindFontFiles.fellItalic, 15);

  const scrollX = useSharedValue(maxScroll);
  const fingerX = useSharedValue(-1);
  const pulled = useSharedValue(arriving ?? '');
  const pull = useSharedValue(arriving ? 1.6 : 0);
  const start = useSharedValue(0);
  const tilt = useTilt();

  const glint = useDerivedValue(() => {
    const roll = tilt ? tilt.sensor.value.roll : 0;
    return 0.5 + Math.sin(scrollX.value * 0.006) * 0.35 + roll * 0.9;
  });

  // Drop a freshly bound volume into its slot.
  useEffect(() => {
    if (!arriving) return;
    pull.value = withDelay(250, withSpring(0, { damping: 11, stiffness: 140, mass: 1.1 }, (done) => done && scheduleOnRN(thud)));
  }, [arriving, pull]);

  // The catalog card follows the book under your finger, or the one under the lamp.
  const [focus, setFocus] = useState<number>(() => {
    const i = slots.findIndex((s) => s.key === arriving);
    return i >= 0 ? i : slots.length - 1;
  });
  const centers = useMemo(() => slots.map((s) => s.x + s.w / 2), [slots]);
  useAnimatedReaction(
    () => {
      const at = (fingerX.value >= 0 ? fingerX.value : W / 2) + scrollX.value;
      let best = 0;
      let bd = 1e9;
      for (let i = 0; i < centers.length; i++) {
        const d = Math.abs(centers[i] - at);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    },
    (i, prev) => {
      if (prev !== null && i !== prev) {
        scheduleOnRN(setFocus, i);
        if (fingerX.value >= 0) scheduleOnRN(tick);
      }
    },
  );

  const pan = usePanGesture({
    minDistance: 2,
    onBegin: (e) => {
      'worklet';
      start.value = scrollX.value;
      fingerX.value = e.x;
    },
    onUpdate: (e) => {
      'worklet';
      fingerX.value = e.x;
      scrollX.value = Math.min(maxScroll + 40, Math.max(-40, start.value - e.translationX));
    },
    onDeactivate: (e) => {
      'worklet';
      scrollX.value = withDecay({ velocity: -e.velocityX, clamp: [0, maxScroll], rubberBandEffect: true });
    },
    onFinalize: () => {
      'worklet';
      fingerX.value = -1;
    },
  });

  const openSlot = (i: number) => {
    const s = slots[i];
    if (!s) return;
    if (s.kind === 'volume' && s.volume) {
      clunk();
      pulled.value = s.key;
      pull.value = withTiming(1, { duration: 340, easing: Easing.in(Easing.quad) }, (done) => {
        if (done) scheduleOnRN(onOpen, s.volume!);
      });
    } else if (isMine(s)) {
      onCamera();
    }
  };

  const tap = useTapGesture({
    runOnJS: true,
    onActivate: (e) => {
      const x = e.x + scrollX.value;
      const y = e.y;
      const i = slots.findIndex((s) => x >= s.x - 1 && x <= s.x + s.w + 1 && y >= floor - s.h - 10 && y <= floor + 4);
      if (i >= 0) openSlot(i);
    },
  });

  const gesture = useSimultaneousGestures(pan, tap);

  // Lamp falloff over everything: the shelf reads like one lit corner of a dark room.
  const lampX = W / 2;

  const ready = fonts.monogram && fonts.title && fonts.label && holderFont;
  const now = new Date();
  const holderText = `${monthName(now.getMonth())} · Vol. ${roman(now.getMonth())}`;

  return (
    <View style={styles.root}>
      <GestureDetector gesture={gesture}>
        <View style={StyleSheet.absoluteFill}>
          <Canvas style={StyleSheet.absoluteFill}>
            {/* wall */}
            <Fill>
              <RadialGradient c={vec(lampX, floor - maxH * 0.6)} r={Math.max(W, H) * 0.75} colors={[bindery.wallLit, bindery.wall, '#0A0806']} positions={[0, 0.55, 1]} />
            </Fill>
            <WallTexture W={W} H={H} />

            {/* books */}
            {ready &&
              slots.map((s) => (
                <Spine
                  key={s.key}
                  slot={s}
                  fonts={fonts as any}
                  floor={floor}
                  scrollX={scrollX}
                  fingerX={fingerX}
                  glint={glint}
                  pulled={pulled}
                  pull={pull}
                />
              ))}

            {/* shelf board */}
            <Board W={W} y={floor} h={board} />
            {/* brass label holder, centred on the board front */}
            {holderFont && <LabelHolder x={W / 2} y={floor + 5} font={holderFont} text={holderText} />}

            {/* lamp light: warm on top, dark falling away to the corners */}
            <Fill blendMode="multiply">
              <RadialGradient c={vec(lampX, floor - maxH * 0.45)} r={Math.max(W, H) * 0.7} colors={['#FFFFFF', '#FFFFFF', '#5A4A3C', '#1A1410']} positions={[0, 0.3, 0.75, 1]} />
            </Fill>
            <Lamp cx={lampX} top={insets.top} floor={floor} W={W} />
          </Canvas>
        </View>
      </GestureDetector>

      <PullChain x={lampX + 52} top={insets.top + 64} onPulled={onCamera} />

      <CatalogCard slot={slots[focus]} top={floor + board + 30} width={W - 52} />
    </View>
  );
}

function WallTexture({ W, H }: { W: number; H: number }) {
  // Lime plaster: very slow mottling plus a fine tooth.
  return (
    <Rect x={0} y={0} width={W} height={H} opacity={0.5} blendMode="overlay">
      <Shader source={WOOD} uniforms={{ size: [W, H], dark: vec4('#3A3029'), mid: vec4('#5B4C40'), light: vec4('#8A7663'), seed: 4 }} />
    </Rect>
  );
}

function Board({ W, y, h }: { W: number; y: number; h: number }) {
  const uniforms = useMemo(
    () => ({ size: [W, h], dark: vec4(bindery.walnutDark), mid: vec4(bindery.walnut), light: vec4(bindery.walnutLight), seed: 2 }),
    [W, h],
  );
  return (
    <Group>
      {/* the top surface, seen at a slight angle */}
      <Rect x={0} y={y - 6} width={W} height={6}>
        <LinearGradient start={vec(0, y - 6)} end={vec(0, y)} colors={['#4A321E', '#6B4A2E']} />
      </Rect>
      <Rect x={0} y={y} width={W} height={h}>
        <Shader source={WOOD} uniforms={uniforms} />
      </Rect>
      <Rect x={0} y={y} width={W} height={1.5} color="rgba(255,220,170,0.35)" />
      <Rect x={0} y={y + h} width={W} height={46}>
        <LinearGradient start={vec(0, y + h)} end={vec(0, y + h + 46)} colors={['rgba(0,0,0,0.7)', 'rgba(0,0,0,0)']} />
      </Rect>
    </Group>
  );
}

function LabelHolder({ x, y, font, text }: { x: number; y: number; font: NonNullable<ReturnType<typeof useFont>>; text: string }) {
  const tw = font.measureText(text).width;
  const w = tw + 26;
  const h = 20;
  const left = x - w / 2;
  return (
    <Group>
      <RoundedRect x={left - 3} y={y - 1} width={w + 6} height={h + 2} r={2}>
        <LinearGradient start={vec(0, y)} end={vec(0, y + h)} colors={[bindery.brassLight, bindery.brass, bindery.brassDark]} />
      </RoundedRect>
      <Rect x={left + 2} y={y + 3} width={w - 4} height={h - 5} color="#EFE6D0" />
      <SkText x={x - tw / 2} y={y + 14.5} text={text} font={font} color={bindery.ink} />
      <Circle cx={left + 0.5} cy={y + h / 2} r={1.6} color={bindery.brassDark} />
      <Circle cx={left + w - 0.5} cy={y + h / 2} r={1.6} color={bindery.brassDark} />
    </Group>
  );
}

/** An enamel schoolhouse pendant, half out of frame. */
function Lamp({ cx, top, floor, W }: { cx: number; top: number; floor: number; W: number }) {
  const y = top + 54;
  const shade = `M ${cx - 62} ${y} C ${cx - 54} ${y - 46} ${cx + 54} ${y - 46} ${cx + 62} ${y} Z`;
  const cone = `M ${cx - 50} ${y} L ${cx + 50} ${y} L ${cx + W * 0.75} ${floor} L ${cx - W * 0.75} ${floor} Z`;
  return (
    <Group>
      <Path path={cone} blendMode="screen" opacity={0.5}>
        <LinearGradient start={vec(cx, y)} end={vec(cx, floor)} colors={['rgba(243,203,140,0.32)', 'rgba(243,203,140,0)']} />
      </Path>
      <Rect x={cx - 1} y={0} width={2} height={y - 30} color="#0D0B09" />
      <Path path={shade}>
        <LinearGradient start={vec(cx - 60, 0)} end={vec(cx + 60, 0)} colors={['#14261E', '#2F4A3B', '#16291F']} />
      </Path>
      <Rect x={cx - 63} y={y - 2} width={126} height={3} color="#C9A65E" />
      <Circle cx={cx} cy={y + 3} r={22}>
        <RadialGradient c={vec(cx, y + 3)} r={22} colors={['#FFF6DE', 'rgba(243,203,140,0.6)', 'rgba(243,203,140,0)']} />
      </Circle>
    </Group>
  );
}

/** The lamp's bead chain. Pulling it puts the lights out and the safelight on. */
function PullChain({ x, top, onPulled }: { x: number; top: number; onPulled: () => void }) {
  const length = 86;
  const y = useSharedValue(0);
  const red = useSharedValue(0);
  const fired = useSharedValue(false);

  const pan = usePanGesture({
    minDistance: 1,
    onUpdate: (e) => {
      'worklet';
      y.value = Math.max(0, Math.min(70, e.translationY * 0.8));
      if (y.value > 46 && !fired.value) {
        fired.value = true;
        scheduleOnRN(clunk);
      }
    },
    onDeactivate: () => {
      'worklet';
      const go = y.value > 46;
      y.value = withSpring(0, { damping: 7, stiffness: 260 });
      fired.value = false;
      if (go) {
        red.value = withSequence(
          withTiming(1, { duration: 260 }, (done) => {
            if (done) scheduleOnRN(onPulled);
          }),
          withDelay(400, withTiming(0, { duration: 1 })),
        );
      }
    },
  });

  const beads = useDerivedValue(() => {
    const n = 16;
    const out: string[] = [];
    const len = length + y.value;
    for (let i = 0; i < n; i++) out.push(`M ${x} ${top + (len * i) / n} m -1.6 0 a 1.6 1.6 0 1 0 3.2 0 a 1.6 1.6 0 1 0 -3.2 0`);
    return out.join(' ');
  });
  const ballY = useDerivedValue(() => top + length + y.value + 6);
  const redStyle = useAnimatedStyle(() => ({ opacity: red.value }));

  return (
    <>
      <View style={[StyleSheet.absoluteFill]} pointerEvents="none">
        <Canvas style={StyleSheet.absoluteFill}>
          <Path path={beads} color="#B8914B" />
          <Circle cx={x} cy={ballY} r={7}>
            <RadialGradient c={vec(x - 2, top + length)} r={10} colors={[bindery.brassLight, bindery.brass, bindery.brassDark]} />
          </Circle>
        </Canvas>
      </View>
      <GestureDetector gesture={pan}>
        <View style={{ position: 'absolute', left: x - 24, top: top + length - 30, width: 48, height: 72 }} />
      </GestureDetector>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: '#5A0E08' }, redStyle]} />
    </>
  );
}

const WEEKDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** A 3×5 library catalog card describing whatever is under your finger. */
function CatalogCard({ slot, top, width }: { slot: SpineSlot | undefined; top: number; width: number }) {
  if (!slot) return null;
  let head = '';
  let right = '';
  let lines: string[] = [];
  if (slot.kind === 'volume' && slot.volume) {
    const v = slot.volume;
    const d = new Date(v.takenAt);
    const hh = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    head = `770.9  ${v.owner.monogram}`;
    right = FILMS[v.stockId].label;
    lines = [
      `${v.owner.name}.  ${d.getDate()} ${monthName(d.getMonth())} ${d.getFullYear()}, ${hh}.`,
      `${v.place ? titleCase(v.place) : 'Place unlisted'}.`,
      `${formatOptics(v.optics) || 'Optics unrecorded'}.  ${v.swatches.join(' ').toUpperCase()}`,
      v.collectedBy.length ? `Collected by ${v.collectedBy.join(', ')}.` : 'Not yet collected.',
    ];
  } else if (slot.kind === 'dummy' && slot.owner) {
    head = `ON LOAN  ${slot.owner.monogram}`;
    lines = slot.owner.self
      ? ['Your copy is out.', 'Pull the lamp chain to expose today’s frame,', 'or tap your block.']
      : [`${slot.owner.name} hasn’t bound today’s volume yet.`];
  } else if (slot.date) {
    const d = new Date(`${slot.date}T12:00:00`);
    head = `${WEEKDAY[d.getDay()].toUpperCase()}`;
    right = `${d.getDate()} ${monthName(d.getMonth()).toUpperCase()}`;
    lines = ['Divider.'];
  }
  return (
    <View style={[styles.card, { top, width }]}>
      <View style={styles.cardRed} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={[styles.cardRule, { top: 46 + i * 17 }]} />
      ))}
      <View style={styles.cardHead}>
        <Text style={styles.cardType}>{head}</Text>
        <Text style={styles.cardType}>{right}</Text>
      </View>
      <View style={styles.cardBody}>
        {lines.map((l, i) => (
          <Text key={i} style={styles.cardType} numberOfLines={1}>
            {l}
          </Text>
        ))}
      </View>
      <View style={styles.cardHole} />
    </View>
  );
}

const titleCase = (s: string) => s.toLowerCase().replace(/(^|[\s·.'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: bindery.wall },
  card: {
    position: 'absolute',
    left: 26,
    height: 168,
    backgroundColor: '#F2EADA',
    borderRadius: 3,
    transform: [{ rotate: '-1.2deg' }],
    shadowColor: '#000',
    shadowOpacity: 0.5,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
    overflow: 'hidden',
  },
  cardRed: { position: 'absolute', left: 0, right: 0, top: 30, height: 1, backgroundColor: '#C9574A' },
  cardRule: { position: 'absolute', left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: '#8FA7C4' },
  cardHead: { position: 'absolute', left: 16, right: 16, top: 11, flexDirection: 'row', justifyContent: 'space-between' },
  cardBody: { position: 'absolute', left: 16, right: 16, top: 35 },
  cardType: { fontFamily: bindFont.typewriter, fontSize: 11.5, lineHeight: 17, color: '#26211B' },
  cardHole: { position: 'absolute', bottom: 7, alignSelf: 'center', left: '50%', marginLeft: -6, width: 12, height: 12, borderRadius: 6, backgroundColor: bindery.wall },
});
