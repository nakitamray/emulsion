import {
  AlphaType,
  Blur,
  Canvas,
  ColorType,
  FilterMode,
  Group,
  Image as SkImageView,
  MipmapMode,
  Paint,
  Rect,
  Skia,
  vec,
  type SkImage,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';

import { applyMatrix, hexToRgb, rgbToHex, saturation, type Smear } from '../color';
import { color } from '../theme/tokens';

const LIFT = saturation(1.3);
const vividCache = new Map<string, string>();

/** Display lift: the photo's own colour with saturation nudged up so it glows on black. */
export function vivid(hex: string): string {
  let v = vividCache.get(hex);
  if (!v) {
    v = rgbToHex(applyMatrix(LIFT, hexToRgb(hex)).map((c) => Math.round(Math.max(0, Math.min(255, c)))) as [number, number, number]);
    vividCache.set(hex, v);
  }
  return v;
}

export const LINEAR = { filter: FilterMode.Linear, mipmap: MipmapMode.None } as const;

const cache = new Map<string, SkImage>();

/** The smear grid as a tiny image. Drawn stretched with linear filtering it becomes the long-exposure band. */
export function smearImage(s: Smear): SkImage | null {
  const key = s.grid.join('');
  const hit = cache.get(key);
  if (hit) return hit;
  const bytes = new Uint8Array(s.cols * s.rows * 4);
  s.grid.forEach((hex, i) => {
    const [r, g, b] = hexToRgb(vivid(hex));
    bytes.set([r, g, b, 255], i * 4);
  });
  const img = Skia.Image.MakeImage(
    { width: s.cols, height: s.rows, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
    Skia.Data.fromBytes(bytes),
    s.cols * 4,
  );
  if (img) {
    if (cache.size > 400) cache.clear();
    cache.set(key, img);
  }
  return img;
}

/**
 * Several smears side by side, run together sideways so they read as one
 * layer. Draw inside a Canvas.
 */
export function SmearStrip({ smears, x, y, width, height, soften = 1 }: { smears: Smear[]; x: number; y: number; width: number; height: number; soften?: number }) {
  const images = useMemo(() => smears.map(smearImage), [smears]);
  const w = width / Math.max(1, smears.length);
  return (
    <Group clip={{ x, y, width, height }}>
      <Group layer={<Paint><Blur blur={vec(Math.max(6, w * 0.16) * soften, Math.max(1, height * 0.03) * soften)} mode="clamp" /></Paint>}>
        {images.map((img, i) =>
          img ? <SkImageView key={i} image={img} x={x + i * w - 1} y={y} width={w + 2} height={height} fit="fill" sampling={LINEAR} /> : null,
        )}
      </Group>
    </Group>
  );
}

/** Glowing colour lines, one per swatch, sized by `weights` when given. */
export function Lines({ colors, width, height = 2, gap = 3, weights, style }: { colors: (string | null)[]; width: number; height?: number; gap?: number; weights?: number[]; style?: ViewStyle }) {
  const total = (weights ?? colors.map(() => 1)).reduce((s, v) => s + v, 0) || 1;
  const usable = width - gap * (colors.length - 1);
  let cursor = 0;
  const rects = colors.map((c, i) => {
    const w = (usable * (weights?.[i] ?? 1)) / total;
    const r = { x: cursor, w, c };
    cursor += w + gap;
    return r;
  });
  const pad = 10;
  return (
    <View style={[{ width, height }, style]} pointerEvents="none">
      <Canvas style={{ position: 'absolute', left: -pad, top: -pad, width: width + pad * 2, height: height + pad * 2 }}>
        <Group transform={[{ translateX: pad }, { translateY: pad }]}>
          {rects.map((r, i) =>
            r.c ? (
              <Group key={i}>
                <Rect x={r.x} y={-1.5} width={r.w} height={height + 3} color={r.c} opacity={0.75}>
                  <Blur blur={4} />
                </Rect>
                <Rect x={r.x} y={0} width={r.w} height={height} color={r.c} />
              </Group>
            ) : (
              <Rect key={i} x={r.x} y={height / 2 - 0.5} width={r.w} height={1} color={color.hair} />
            ),
          )}
        </Group>
      </Canvas>
    </View>
  );
}

/** A full-width layer for one day, as its own little canvas. */
export function Band({ smears, width, height }: { smears: Smear[]; width: number; height: number }) {
  return (
    <Canvas style={{ width, height }}>
      <SmearStrip smears={smears} x={0} y={0} width={width} height={height} />
    </Canvas>
  );
}

export const fill = StyleSheet.absoluteFill;
