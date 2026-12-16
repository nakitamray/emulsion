import {
  Blur,
  Canvas,
  Circle,
  ColorMatrix,
  Fill,
  Group,
  Image as SkImage,
  Mask,
  RadialGradient,
  Rect,
  Shader,
  Skia,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import * as Haptics from 'expo-haptics';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, FadeIn, useDerivedValue, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CapturedFrame } from '../../modules/emulsion-optics';
import {
  applyMatrix,
  defaultFinish,
  FILM_ORDER,
  FILMS,
  finishMatrix,
  hexToRgb,
  lerpMatrix,
  rgbToHex,
  type FilmStockId,
  type Finish,
} from '../color';
import { TuneHud, useTuneGesture, type TuneParams } from '../components/TuneGesture';
import { develop, formatOptics, type DevelopedFrame } from '../lib/develop';
import { clock, dayKey, dayLabel } from '../lib/library';
import { getAutoDevelop, setAutoDevelop } from '../lib/prefs';
import { Lines } from '../render/smear';
import { color, type } from '../theme/tokens';

export interface DevelopChoice {
  stockId: FilmStockId;
  finish: Finish;
}

interface Props {
  frame: CapturedFrame;
  onAgain: () => void;
  onKeep: (developed: DevelopedFrame, choice: DevelopChoice) => void;
}

const MIN_DEVELOP_MS = 1200;

/** Per-pixel film grain, blended over the print with `overlay`. */
const GRAIN = Skia.RuntimeEffect.Make(`
uniform float amount;
half4 main(float2 p) {
  float2 cell = floor(p / 1.4);
  float n = fract(sin(dot(cell, float2(12.9898, 78.233))) * 43758.5453);
  float m = fract(sin(dot(cell + 17.0, float2(39.3468, 11.1353))) * 24634.6345);
  float g = ((n + m) * 0.5 - 0.5) * amount;
  return half4(half3(0.5 + g), 1.0);
}`)!;

function coverRect(imgW: number, imgH: number, w: number, h: number) {
  const s = Math.max(w / imgW, h / imgH);
  return { x: (w - imgW * s) / 2, y: (h - imgH * s) / 2, w: imgW * s, h: imgH * s };
}

const haptic = () => {
  if (Platform.OS !== 'web') Haptics.selectionAsync();
};

/**
 * Developing, then choosing film.
 *
 * The photo arrives as a sideways smear of its own colours and settles into
 * focus from the middle out, while its four colours are found one by one
 * underneath. Then the room fills with a soft glow made of those colours and
 * the film names slide in below. Dragging on the photo tunes its finish:
 * up/down picks a control, left/right changes it.
 */
export function DevelopScreen({ frame, onAgain, onKeep }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();

  const [result, setResult] = useState<DevelopedFrame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState(0);
  const [ready, setReady] = useState(false);
  const [stockId, setStockId] = useState<FilmStockId>('PORTRA_400');
  const [finish, setFinish] = useState<Finish>(defaultFinish(FILMS.PORTRA_400, false));

  const smearX = useSharedValue(70);
  const focus = useSharedValue(0);
  const glow = useSharedValue(0);

  const params: TuneParams = {
    strength: useSharedValue(0),
    grain: useSharedValue(0),
    fade: useSharedValue(0),
    vignette: useSharedValue(0),
    warmth: useSharedValue(0),
  };
  const fromMatrix = useSharedValue(FILMS.PORTRA_400.matrix);
  const toMatrix = useSharedValue(FILMS.PORTRA_400.matrix);
  const stockT = useSharedValue(1);

  function applyFinish(f: Finish, animate = true) {
    setFinish(f);
    for (const k of Object.keys(params) as (keyof Finish)[]) {
      params[k].value = animate ? withTiming(f[k], { duration: 450 }) : f[k];
    }
  }

  function loadStock(id: FilmStockId, graded: boolean, animate = true) {
    fromMatrix.value = lerpMatrix(fromMatrix.value, toMatrix.value, stockT.value);
    toMatrix.value = FILMS[id].matrix;
    stockT.value = 0;
    stockT.value = animate ? withTiming(1, { duration: 450 }) : 1;
    setStockId(id);
    applyFinish(defaultFinish(FILMS[id], graded), animate);
  }

  useEffect(() => {
    smearX.value = withTiming(46, { duration: MIN_DEVELOP_MS, easing: Easing.out(Easing.quad) });
    const timers: ReturnType<typeof setTimeout>[] = [];
    Promise.all([develop(frame), getAutoDevelop(), new Promise((r) => setTimeout(r, MIN_DEVELOP_MS))])
      .then(([dev, auto]) => {
        setResult(dev);
        loadStock(dev.stock.id, auto, false);
        smearX.value = withTiming(0, { duration: 1500, easing: Easing.inOut(Easing.cubic) });
        focus.value = withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.cubic) });
        [0, 1, 2, 3].forEach((i) => timers.push(setTimeout(() => (setFound(i + 1), haptic()), 500 + i * 230)));
        timers.push(
          setTimeout(() => {
            setReady(true);
            glow.value = withTiming(1, { duration: 1400 });
          }, 1700),
        );
      })
      .catch((e: Error) => setError(e.message));
    return () => timers.forEach(clearTimeout);
  }, [frame]);

  const img = useImage(result?.frameUri ?? frame.uri);

  // ── Layout ────────────────────────────────────────────────────────────────
  const aspect = img ? img.height() / img.width() : 4 / 3;
  const maxH = screenH * 0.5;
  const photoW = Math.min(screenW - 48, maxH / aspect);
  const photoH = photoW * aspect;
  const pad = 70; // room for the smear to spill past the edges
  const rect = useMemo(() => (img ? coverRect(img.width(), img.height(), photoW, photoH) : { x: 0, y: 0, w: photoW, h: photoH }), [img, photoW]);

  // ── Animated values for Skia ──────────────────────────────────────────────
  const matrix = useDerivedValue(() => {
    const stock = lerpMatrix(fromMatrix.value, toMatrix.value, stockT.value);
    return finishMatrix(stock, params.strength.value, params.fade.value, params.warmth.value);
  });
  const blur = useDerivedValue(() => ({ x: smearX.value, y: smearX.value * 0.04 }));
  const focusR = useDerivedValue(() => focus.value * Math.hypot(photoW, photoH) * 0.62);
  const grainUniforms = useDerivedValue(() => ({ amount: params.grain.value * 0.32 }));
  const vignette = useDerivedValue(() => params.vignette.value);
  const glowOpacity = useDerivedValue(() => glow.value * 0.8);

  const tune = useTuneGesture({ params, width: photoW, enabled: ready, onCommit: (f) => setFinish(f) });

  const stock = FILMS[stockId];
  const chipMatrix = finishMatrix(stock.matrix, finish.strength, finish.fade, finish.warmth);
  const swatches = result ? result.swatches.map((h) => rgbToHex(applyMatrix(chipMatrix, hexToRgb(h)))) : [];
  const graded = finish.strength > 0;
  const takenAt = result?.takenAt ?? frame.takenAt;

  const sharp = img ? (
    <SkImage image={img} x={rect.x} y={rect.y} width={rect.w} height={rect.h} fit="fill">
      <ColorMatrix matrix={matrix} />
    </SkImage>
  ) : null;

  return (
    <View style={styles.room}>
      {/* the room glows in the photo's own colours */}
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group opacity={glowOpacity}>
          <Blur blur={70} />
          {swatches.map((c, i) => (
            <Circle
              key={i}
              c={vec(screenW * [0.2, 0.85, 0.3, 0.75][i], screenH * [0.2, 0.32, 0.62, 0.78][i])}
              r={screenW * [0.55, 0.45, 0.42, 0.38][i]}
              color={c}
            />
          ))}
        </Group>
        <Rect x={0} y={0} width={screenW} height={screenH} color="rgba(0,0,0,0.22)" />
      </Canvas>

      <View style={[styles.header, { paddingTop: insets.top + 18 }]}>
        <Text style={type.body}>{dayLabel(dayKey(takenAt))}</Text>
        <Text style={[type.small, { opacity: 0.42 }]}>{result ? `${(result.timings.total / 1000).toFixed(2)}s` : ''}</Text>
      </View>

      <View style={[styles.stage, { paddingBottom: insets.bottom + 60 }]}>
      <GestureDetector gesture={tune.gesture}>
        <View style={{ width: photoW, height: photoH }}>
          <Canvas style={{ position: 'absolute', left: -pad, top: -pad, width: photoW + pad * 2, height: photoH + pad * 2 }}>
            <Group transform={[{ translateX: pad }, { translateY: pad }]}>
              {/* the smear */}
              <Group>
                <Blur blur={blur} mode="decal" />
                {sharp}
              </Group>
              {/* focus arrives from the middle out */}
              <Mask
                mask={
                  <Circle c={vec(photoW / 2, photoH / 2)} r={focusR}>
                    <RadialGradient c={vec(photoW / 2, photoH / 2)} r={focusR} colors={['white', 'white', 'transparent']} positions={[0, 0.7, 1]} />
                  </Circle>
                }
              >
                <Group clip={{ x: 0, y: 0, width: photoW, height: photoH }}>
                  {sharp}
                  <Rect x={0} y={0} width={photoW} height={photoH} opacity={vignette}>
                    <RadialGradient c={vec(photoW / 2, photoH / 2)} r={Math.max(photoW, photoH) * 0.62} colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} positions={[0, 0.5, 1]} />
                  </Rect>
                  <Fill blendMode="overlay">
                    <Shader source={GRAIN} uniforms={grainUniforms} />
                  </Fill>
                </Group>
              </Mask>
            </Group>
          </Canvas>
          <TuneHud state={tune.hud} />
        </View>
      </GestureDetector>

      <Lines width={photoW} style={{ marginTop: 22 }} colors={[0, 1, 2, 3].map((i) => (i < found ? swatches[i] : null))} />

      {error ? (
        <Text style={[type.small, { marginTop: 18, opacity: 0.7, width: photoW }]}>couldn&apos;t develop this one · {error.toLowerCase()}</Text>
      ) : !ready ? (
        <Text style={styles.developing}>developing</Text>
      ) : (
        <Animated.View entering={FadeIn.duration(600)} style={{ alignSelf: 'stretch', alignItems: 'center' }}>
          <Text style={[type.micro, { opacity: 0.42, marginTop: 12, width: photoW }]} numberOfLines={1}>
            {[clock(takenAt), result?.place, result && formatOptics(result.optics)].filter(Boolean).join(' · ')}
          </Text>
          <FilmNames value={stockId} suggested={result!.stock.id} onChange={(id) => (haptic(), loadStock(id, graded))} />
          <View style={styles.toggle}>
            <Pressable onPress={() => graded && (applyFinish({ ...finish, strength: 0 }), setAutoDevelop(false))} hitSlop={10}>
              <Text style={[type.small, { opacity: graded ? 0.32 : 1 }]}>label only</Text>
            </Pressable>
            <Text style={[type.small, { opacity: 0.26 }]}>·</Text>
            <Pressable onPress={() => !graded && (applyFinish({ ...finish, strength: 1 }), setAutoDevelop(true))} hitSlop={10}>
              <Text style={[type.small, { opacity: graded ? 1 : 0.32 }]}>graded</Text>
            </Pressable>
          </View>
          <Text style={[type.micro, { opacity: 0.26, marginTop: 8 }]}>drag the photo to fine-tune</Text>
        </Animated.View>
      )}
      </View>

      <View style={[styles.footer, { paddingBottom: insets.bottom + 22 }]}>
        <Pressable onPress={onAgain} hitSlop={14}>
          <Text style={[type.body, { opacity: 0.6 }]}>again</Text>
        </Pressable>
        <Pressable onPress={() => result && onKeep(result, { stockId, finish })} hitSlop={14} disabled={!ready}>
          <Text style={[type.body, { opacity: ready ? 1 : 0.2 }]}>keep →</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Film names as one quiet line of words. The meter's suggestion gets a dot. */
function FilmNames({ value, suggested, onChange }: { value: FilmStockId; suggested: FilmStockId; onChange: (id: FilmStockId) => void }) {
  const scroller = useRef<ScrollViewInstance>(null);
  const offsets = useRef<Record<string, number>>({});
  const { width } = useWindowDimensions();

  useEffect(() => {
    const x = offsets.current[value];
    if (x !== undefined) scroller.current?.scrollTo({ x: Math.max(0, x - width / 2 + 40), animated: true });
  }, [value]);

  return (
    <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.names} style={{ alignSelf: 'stretch', marginTop: 18, flexGrow: 0 }}>
      {FILM_ORDER.map((id) => (
        <Pressable
          key={id}
          onPress={() => onChange(id)}
          onLayout={(e) => (offsets.current[id] = e.nativeEvent.layout.x)}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityState={{ selected: id === value }}
          style={{ alignItems: 'center' }}
        >
          <Text style={[type.body, { opacity: id === value ? 1 : 0.32 }]}>{FILMS[id].label.toLowerCase()}</Text>
          <View style={[styles.dot, { opacity: id === suggested ? 0.6 : 0 }]} />
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, backgroundColor: color.black, alignItems: 'center' },
  stage: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', alignSelf: 'stretch', paddingHorizontal: 24 },
  developing: { ...type.small, letterSpacing: 4, opacity: 0.42, marginTop: 26 },
  names: { paddingHorizontal: 24, gap: 22 },
  dot: { width: 3, height: 3, borderRadius: 1.5, backgroundColor: color.ink, marginTop: 5 },
  toggle: { flexDirection: 'row', gap: 10, marginTop: 14 },
  footer: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 26 },
});
