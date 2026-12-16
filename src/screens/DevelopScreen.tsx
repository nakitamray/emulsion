import {
  Canvas,
  ColorMatrix,
  Fill,
  Group,
  Image as SkImage,
  RadialGradient,
  Rect,
  RoundedRect,
  Shader,
  Shadow,
  Skia,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { CapturedFrame } from '../../modules/emulsion-optics';
import {
  applyMatrix,
  defaultFinish,
  FILMS,
  finishMatrix,
  hexToRgb,
  lerpMatrix,
  NEGATIVE,
  rgbToHex,
  type Finish,
  type FilmStockId,
} from '../color';
import { FilmPicker } from '../components/FilmPicker';
import { TuneHud, useTuneGesture, type TuneParams } from '../components/TuneGesture';
import { develop, formatOptics, type DevelopedFrame } from '../lib/develop';
import { getAutoDevelop, setAutoDevelop } from '../lib/prefs';
import { color, type } from '../theme/tokens';

export interface DevelopChoice {
  stockId: FilmStockId;
  finish: Finish;
}

interface Props {
  frame: CapturedFrame;
  onReshoot: () => void;
  onBind: (developed: DevelopedFrame, choice: DevelopChoice) => void;
}

const MIN_DEVELOP_MS = 1100;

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

function stamp(ts: number) {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)} · ${p(d.getHours())}:${p(d.getMinutes())}`;
}

type Box = { x: number; y: number; w: number; h: number };

function coverRect(imgW: number, imgH: number, box: Box): Box {
  const s = Math.max(box.w / imgW, box.h / imgH);
  const w = imgW * s;
  const h = imgH * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h };
}

function containRect(imgW: number, imgH: number, box: Box, fill: number): Box {
  const s = Math.min((box.w * fill) / imgW, (box.h * fill) / imgH);
  const w = imgW * s;
  const h = imgH * s;
  return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2 - box.h * 0.03, w, h };
}

/**
 * The darkroom. While the photo is processed the screen is lit only by a red
 * safelight and the print sits in the tray as an orange-masked negative. When
 * it's ready the image develops to positive, the lights come up to paper
 * white, and the subject lifts off the print onto a lightbox.
 *
 * Underneath, a row of film canisters lets you load a different stock, and
 * dragging on the print tunes its finish: drag up/down to pick a control,
 * left/right to change it.
 */
export function DevelopScreen({ frame, onReshoot, onBind }: Props) {
  const insets = useSafeAreaInsets();
  const { width: screenW, height: screenH } = useWindowDimensions();

  const [result, setResult] = useState<DevelopedFrame | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [stockId, setStockId] = useState<FilmStockId>('PORTRA_400');
  const [finish, setFinish] = useState<Finish>(defaultFinish(FILMS.PORTRA_400, false));

  const developT = useSharedValue(0); // 0 = negative, 1 = positive
  const lights = useSharedValue(0); // 0 = safelight, 1 = room lights on
  const lift = useSharedValue(0); // 0 = cutout sits in the print, 1 = floating on the lightbox

  // Finish controls live on the UI thread so the tuning drag is 60fps.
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

  function loadStock(id: FilmStockId, autoDevelop: boolean, animate = true) {
    fromMatrix.value = lerpMatrix(fromMatrix.value, toMatrix.value, stockT.value);
    toMatrix.value = FILMS[id].matrix;
    stockT.value = 0;
    stockT.value = animate ? withTiming(1, { duration: 450 }) : 1;
    setStockId(id);
    applyFinish(defaultFinish(FILMS[id], autoDevelop || finish.strength > 0), animate);
  }

  useEffect(() => {
    // The latent image starts to show in the tray while processing runs.
    developT.value = withTiming(0.12, { duration: MIN_DEVELOP_MS, easing: Easing.out(Easing.quad) });
    const started = Date.now();
    const tick = setInterval(() => setElapsed(Date.now() - started), 100);
    Promise.all([develop(frame), getAutoDevelop(), new Promise((r) => setTimeout(r, MIN_DEVELOP_MS))])
      .then(([dev, auto]) => {
        clearInterval(tick);
        setResult(dev);
        loadStock(dev.stock.id, auto, false);
        developT.value = withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.cubic) });
        lights.value = withDelay(1100, withTiming(1, { duration: 900, easing: Easing.out(Easing.quad) }));
        if (dev.cutoutUri) lift.value = withDelay(1700, withSpring(1, { damping: 16, stiffness: 90 }));
      })
      .catch((e: Error) => {
        clearInterval(tick);
        setError(e.message);
      });
    return () => clearInterval(tick);
  }, [frame]);

  const frameImg = useImage(result?.frameUri ?? frame.uri);
  const cutImg = useImage(result?.cutoutUri ?? null);

  // ── Layout ────────────────────────────────────────────────────────────────
  // The print takes the photo's own shape: portrait captures, landscape imports from the roll.
  const aspect = frameImg ? frameImg.height() / frameImg.width() : 4 / 3;
  const printW = Math.min(screenW - 48, (screenH * 0.5) / aspect, screenH * 0.5);
  const printH = printW * aspect;
  const border = 12;
  const windowBox: Box = { x: border, y: border, w: printW - border * 2, h: printH - border * 2 };
  // Once the subject lifts, the print grows into a (at least) square slide mount.
  const slideH = result?.cutoutUri ? Math.max(printH, printW) : printH;
  const slideBox: Box = { x: border, y: border, w: printW - border * 2, h: slideH - border * 2 };

  const frameRect = useMemo(
    () => (frameImg ? coverRect(frameImg.width(), frameImg.height(), windowBox) : windowBox),
    [frameImg, printW],
  );
  const cutStart = useMemo<Box | null>(() => {
    if (!result?.box) return null;
    const b = result.box;
    return { x: frameRect.x + b.x * frameRect.w, y: frameRect.y + b.y * frameRect.h, w: b.width * frameRect.w, h: b.height * frameRect.h };
  }, [result, frameRect]);
  const cutEnd = useMemo<Box | null>(
    () => (cutImg ? containRect(cutImg.width(), cutImg.height(), slideBox, 0.76) : null),
    [cutImg, printW, slideH],
  );

  // ── Animated values for Skia ──────────────────────────────────────────────
  const matrix = useDerivedValue(() => {
    const stock = lerpMatrix(fromMatrix.value, toMatrix.value, stockT.value);
    const finished = finishMatrix(stock, params.strength.value, params.fade.value, params.warmth.value);
    return lerpMatrix(NEGATIVE, finished, developT.value);
  });
  const grainUniforms = useDerivedValue(() => ({ amount: params.grain.value * 0.32 * developT.value }));
  const vignetteOpacity = useDerivedValue(() => params.vignette.value * (1 - lift.value * 0.85));
  const cx = useDerivedValue(() => (cutStart && cutEnd ? interpolate(lift.value, [0, 1], [cutStart.x, cutEnd.x]) : 0));
  const cy = useDerivedValue(() => (cutStart && cutEnd ? interpolate(lift.value, [0, 1], [cutStart.y, cutEnd.y]) : 0));
  const cw = useDerivedValue(() => (cutStart && cutEnd ? interpolate(lift.value, [0, 1], [cutStart.w, cutEnd.w]) : 0));
  const ch = useDerivedValue(() => (cutStart && cutEnd ? interpolate(lift.value, [0, 1], [cutStart.h, cutEnd.h]) : 0));
  const glowOpacity = useDerivedValue(() => lift.value);
  const mountH = useDerivedValue(() => interpolate(lift.value, [0, 1], [printH, slideH]));
  const innerH = useDerivedValue(() => mountH.value - border * 2);
  const clipRect = useDerivedValue(() => ({ x: border, y: border, width: printW - border * 2, height: innerH.value }));
  const vignetteCenter = useDerivedValue(() => vec(printW / 2, border + innerH.value / 2));
  const mountStyle = useAnimatedStyle(() => ({ height: mountH.value }));
  const shadowOpacity = useDerivedValue(() => lift.value * 0.9);
  const safelight = useDerivedValue(() => 1 - lights.value);

  const tune = useTuneGesture({
    params,
    width: printW,
    enabled: !!result,
    onCommit: (f) => setFinish(f),
  });

  // ── Animated chrome ───────────────────────────────────────────────────────
  const room = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(lights.value, [0, 1], ['#0E0807', color.paperStock]),
  }));
  const ink = useAnimatedStyle(() => ({ color: interpolateColor(lights.value, [0, 1], ['#D9826F', color.inkCarbon]) }));
  const subInk = useAnimatedStyle(() => ({ color: interpolateColor(lights.value, [0, 1], ['#8E4A3F', color.inkGraphite]) }));

  const stock = FILMS[stockId];
  const chipMatrix = finishMatrix(stock.matrix, finish.strength, finish.fade, finish.warmth);
  const swatches = result ? result.swatches.map((h) => rgbToHex(applyMatrix(chipMatrix, hexToRgb(h)))) : [];
  const developed = finish.strength > 0;

  return (
    <Animated.View style={[styles.room, room, { paddingTop: insets.top + 10, paddingBottom: insets.bottom + 16 }]}>
      <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
        <Group opacity={safelight}>
          <Rect x={0} y={0} width={screenW} height={screenH * 0.7}>
            <RadialGradient c={vec(screenW / 2, -40)} r={screenH * 0.6} colors={['rgba(179,38,30,0.55)', 'rgba(179,38,30,0)']} />
          </Rect>
        </Group>
      </Canvas>

      <View style={styles.header}>
        <Animated.Text style={[styles.label, subInk]}>{result ? `FIXED · ${stock.kind.toUpperCase()}` : 'IN THE TRAY'}</Animated.Text>
        <Animated.Text style={[styles.label, subInk]}>
          {result ? `${(result.timings.total / 1000).toFixed(2)}S` : `${(elapsed / 1000).toFixed(1)}S`}
        </Animated.Text>
      </View>

      <Animated.Text style={[styles.title, ink]}>{result ? 'Developed.' : 'Developing…'}</Animated.Text>

      <GestureDetector gesture={tune.gesture}>
        <Animated.View style={[{ width: printW + 40, marginHorizontal: -20 }, mountStyle]}>
          <Canvas style={{ width: printW + 40, height: slideH + 60, marginTop: -20 }}>
            <Group transform={[{ translateX: 20 }, { translateY: 20 }]}>
              <RoundedRect x={0} y={0} width={printW} height={mountH} r={4} color={color.cardboardMount}>
                <Shadow dx={0} dy={8} blur={18} color="rgba(0,0,0,0.35)" />
              </RoundedRect>
              <Rect x={windowBox.x} y={windowBox.y} width={windowBox.w} height={innerH} color="#1A1210" />
              <Group clip={clipRect}>
                {frameImg && (
                  <SkImage image={frameImg} x={frameRect.x} y={frameRect.y} width={frameRect.w} height={frameRect.h} fit="fill">
                    <ColorMatrix matrix={matrix} />
                  </SkImage>
                )}
                <Rect x={windowBox.x} y={windowBox.y} width={windowBox.w} height={innerH} color={color.lightboxGlow} opacity={glowOpacity} />
                {cutImg && cutStart && (
                  <>
                    <Group opacity={shadowOpacity}>
                      <SkImage image={cutImg} x={cx} y={cy} width={cw} height={ch} fit="fill">
                        <Shadow dx={7} dy={12} blur={9} color="rgba(70,45,25,0.45)" shadowOnly />
                      </SkImage>
                    </Group>
                    <SkImage image={cutImg} x={cx} y={cy} width={cw} height={ch} fit="fill">
                      <ColorMatrix matrix={matrix} />
                    </SkImage>
                  </>
                )}
                <Rect x={windowBox.x} y={windowBox.y} width={windowBox.w} height={innerH} opacity={vignetteOpacity}>
                  <RadialGradient c={vignetteCenter} r={Math.max(printW, slideH) * 0.62} colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0)', 'rgba(0,0,0,0.75)']} positions={[0, 0.5, 1]} />
                </Rect>
                <Fill blendMode="overlay">
                  <Shader source={GRAIN} uniforms={grainUniforms} />
                </Fill>
              </Group>
            </Group>
          </Canvas>
          <TuneHud state={tune.hud} />
        </Animated.View>
      </GestureDetector>

      {error && <Text style={[styles.label, { color: color.inkStamp, marginTop: 16 }]}>DEVELOPER FAILED · {error.toUpperCase()}</Text>}

      {result && (
        <>
          <View style={[styles.band, { width: printW }]}>
            {swatches.map((hex, i) => (
              <Animated.View
                key={i}
                entering={FadeInDown.delay(2000 + i * 90).springify().damping(14)}
                style={[styles.stripe, { backgroundColor: hex }]}
              />
            ))}
          </View>
          <Animated.Text entering={FadeIn.delay(2300)} style={[styles.meta, { width: printW }]} numberOfLines={1}>
            {stamp(result.takenAt)}
            {formatOptics(result.optics) ? ` · ${formatOptics(result.optics)}` : ''} · {result.place ?? 'UNLISTED'}
          </Animated.Text>
          {result.cutNote ? (
            <Text style={[styles.meta, { width: printW }]} numberOfLines={2}>
              FULL FRAME · {result.cutNote.toUpperCase()}
            </Text>
          ) : null}
          <Animated.View entering={FadeIn.delay(2400)} style={styles.pickerWrap}>
            <FilmPicker value={stockId} suggested={result.stock.id} onChange={(id) => loadStock(id, false)} />
            <Text style={styles.hint}>DRAG THE PRINT ↕ TO CHOOSE · ↔ TO ADJUST</Text>
          </Animated.View>
        </>
      )}

      <View style={styles.footer}>
        <Pressable onPress={onReshoot} hitSlop={12}>
          <Animated.Text style={[styles.label, subInk]}>← RESHOOT</Animated.Text>
        </Pressable>
        {result && (
          <Pressable
            onPress={() => {
              const on = !developed;
              applyFinish({ ...finish, strength: on ? 1 : 0 });
              setAutoDevelop(on);
            }}
            hitSlop={12}
            style={[styles.toggle, developed && styles.toggleOn]}
            accessibilityLabel={developed ? 'Developing in this stock. Tap for label only.' : 'Label only. Tap to develop in this stock.'}
          >
            <Text style={[styles.label, { color: developed ? color.paperStock : color.inkCarbon }]}>
              {developed ? '■ DEVELOPED' : '□ LABEL ONLY'}
            </Text>
          </Pressable>
        )}
        <Pressable onPress={() => result && onBind(result, { stockId, finish })} hitSlop={12} disabled={!result}>
          <Animated.Text style={[styles.label, styles.bind, ink, !result && { opacity: 0.3 }]}>BIND →</Animated.Text>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  room: { flex: 1, alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignSelf: 'stretch', paddingHorizontal: 22 },
  label: { ...type.micro },
  title: { ...type.display, alignSelf: 'flex-start', marginLeft: 22, marginTop: 10, marginBottom: 16 },
  band: { flexDirection: 'row', height: 14, marginTop: 18 },
  stripe: { flex: 1 },
  meta: { ...type.micro, color: color.inkGraphite, marginTop: 8 },
  pickerWrap: { alignSelf: 'stretch' },
  hint: { ...type.micro, fontSize: 7, color: '#9A958B', textAlign: 'center', marginTop: 4 },
  footer: {
    marginTop: 'auto',
    alignSelf: 'stretch',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
  },
  toggle: { borderWidth: 1, borderColor: color.inkCarbon, paddingHorizontal: 8, paddingVertical: 5 },
  toggleOn: { backgroundColor: color.inkCarbon },
  bind: { fontFamily: 'IBMPlexMono_500Medium', fontSize: 11 },
});
