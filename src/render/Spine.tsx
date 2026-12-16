import {
  Group,
  LinearGradient,
  Rect,
  RoundedRect,
  Shader,
  Text,
  type SkFont,
} from '@shopify/react-native-skia';
import { useMemo } from 'react';
import { useDerivedValue, type SharedValue } from 'react-native-reanimated';

import { FILMS, bookCloth } from '../color';
import type { Owner, Volume } from '../lib/library';
import { bindery, foil, roman } from '../theme/bindery';
import { CLOTH, WOOD, vec4 } from './shaders';

export interface SpineFonts {
  monogram: SkFont;
  title: SkFont;
  label: SkFont;
}

export interface SpineSlot {
  kind: 'volume' | 'dummy' | 'divider';
  key: string;
  x: number;
  w: number;
  h: number;
  volume?: Volume;
  owner?: Owner;
  date?: string;
}

interface Props {
  slot: SpineSlot;
  fonts: SpineFonts;
  /** Top of the shelf board, where books stand. */
  floor: number;
  scrollX: SharedValue<number>;
  /** Finger position on screen, or -1 when nobody is touching the shelf. */
  fingerX: SharedValue<number>;
  /** 0..1, where the foil glint sits. */
  glint: SharedValue<number>;
  /** Key of the volume being pulled out, if any, and how far (0..1). */
  pulled: SharedValue<string>;
  pull: SharedValue<number>;
}

const GOLD = foil.gold;

/** Seeded variety so no two books are cut quite the same. */
const rand = (seed: number, k: number) => {
  const x = Math.sin(seed * 9301 + k * 49297) * 233280;
  return x - Math.floor(x);
};

export function Spine({ slot, fonts, floor, scrollX, fingerX, glint, pulled, pull }: Props) {
  const { w, h, x, key } = slot;

  const transform = useDerivedValue(() => {
    const sx = x - scrollX.value;
    // A finger running along the shelf tips each book up by its headcap as it passes.
    const f = fingerX.value;
    const near = f < 0 ? 0 : Math.max(0, 1 - Math.abs(f - (sx + w / 2)) / 46);
    const lift = near * near * 12 + (pulled.value === key ? pull.value * h * 0.7 : 0);
    return [{ translateX: sx }, { translateY: floor - h - lift }];
  });

  const gradient = useDerivedValue(() => {
    const g = glint.value;
    return { start: { x: -w * 1.5 + g * w * 3, y: -40 }, end: { x: -w * 0.5 + g * w * 3, y: h * 0.25 } };
  });
  const gStart = useDerivedValue(() => gradient.value.start);
  const gEnd = useDerivedValue(() => gradient.value.end);

  if (slot.kind === 'divider') return <Divider slot={slot} fonts={fonts} transform={transform} />;
  if (slot.kind === 'dummy') return <Dummy slot={slot} fonts={fonts} transform={transform} />;
  return <Book slot={slot} fonts={fonts} transform={transform} gStart={gStart} gEnd={gEnd} />;
}

function Foil({ gStart, gEnd }: { gStart: SharedValue<{ x: number; y: number }>; gEnd: SharedValue<{ x: number; y: number }> }) {
  return <LinearGradient start={gStart} end={gEnd} colors={[...GOLD]} mode="mirror" />;
}

function Book({
  slot,
  fonts,
  transform,
  gStart,
  gEnd,
}: {
  slot: SpineSlot;
  fonts: SpineFonts;
  transform: SharedValue<any>;
  gStart: SharedValue<{ x: number; y: number }>;
  gEnd: SharedValue<{ x: number; y: number }>;
}) {
  const v = slot.volume!;
  const { w, h } = slot;
  const cloth = useMemo(() => bookCloth(v.swatches), [v.swatches]);
  const uniforms = useMemo(() => ({ size: [w, h], base: vec4(cloth), lamp: 1, seed: v.seed * 10 }), [w, h, cloth, v.seed]);
  const date = new Date(v.takenAt);

  const bands = [0.085, 0.165, 0.79].map((t) => Math.round(h * t));
  const title = FILMS[v.stockId].label;
  const titleSize = fonts.title.getSize();
  const titleW = fonts.title.measureText(title).width;
  const room = h * 0.3;
  const titleScale = Math.min(1, room / titleW);

  const inlayTop = h * 0.52;
  const inlayH = h * 0.24;
  const stripeH = inlayH / 4;
  const mono = v.owner.monogram;
  const monoW = fonts.monogram.measureText(mono).width;

  const labelTop = h * 0.83;
  const labelH = h * 0.115;
  const callNo = ['770.9', `${date.getDate()}·${roman(date.getMonth())}`, `’${String(date.getFullYear()).slice(2)}`];

  return (
    <Group transform={transform}>
      {/* cast shadow on the wall, lamp up and to the left */}
      <Rect x={w - 1} y={4} width={10} height={h - 4}>
        <LinearGradient start={{ x: w, y: 0 }} end={{ x: w + 10, y: 0 }} colors={['rgba(0,0,0,0.55)', 'rgba(0,0,0,0)']} />
      </Rect>
      <RoundedRect x={0} y={0} width={w} height={h} r={2.5}>
        <Shader source={CLOTH} uniforms={uniforms} />
      </RoundedRect>

      {/* raised bands with gold fillets either side */}
      {bands.map((y, i) => (
        <Group key={i}>
          <Rect x={1} y={y - 3} width={w - 2} height={0.8}>
            <Foil gStart={gStart} gEnd={gEnd} />
          </Rect>
          <Rect x={0} y={y} width={w} height={1.6} color="rgba(255,236,200,0.28)" />
          <Rect x={0} y={y + 1.6} width={w} height={2.6} color="rgba(0,0,0,0.38)" />
          <Rect x={1} y={y + 6} width={w - 2} height={0.8}>
            <Foil gStart={gStart} gEnd={gEnd} />
          </Rect>
        </Group>
      ))}

      {/* owner's monogram, hot-foiled between the first two bands */}
      <Text x={(w - monoW) / 2} y={(bands[0] + bands[1]) / 2 + fonts.monogram.getSize() * 0.36} text={mono} font={fonts.monogram}>
        <Foil gStart={gStart} gEnd={gEnd} />
      </Text>

      {/* film stock, running up the spine */}
      <Group transform={[{ translateX: w / 2 + titleSize * 0.34 }, { translateY: inlayTop - h * 0.03 }, { rotate: -Math.PI / 2 }, { scale: titleScale }]}>
        <Text x={0} y={0} text={title} font={fonts.title}>
          <Foil gStart={gStart} gEnd={gEnd} />
        </Text>
      </Group>

      {/* leather onlays, one per swatch, framed in gold */}
      {v.swatches.map((c, i) => (
        <Rect key={c + i} x={5} y={inlayTop + i * stripeH} width={w - 10} height={stripeH - 0.6} color={c} />
      ))}
      <Rect x={5} y={inlayTop} width={w - 10} height={inlayH} color="rgba(0,0,0,0.12)" />
      <Rect x={4.5} y={inlayTop - 0.5} width={w - 9} height={inlayH + 1} style="stroke" strokeWidth={0.8}>
        <Foil gStart={gStart} gEnd={gEnd} />
      </Rect>

      {/* library call-number label: 770 is photography */}
      <RoundedRect x={3.5} y={labelTop} width={w - 7} height={labelH} r={1.5} color="#EDE3CC" />
      <Rect x={3.5} y={labelTop} width={w - 7} height={labelH * 0.18} color="rgba(120,90,50,0.10)" />
      {callNo.map((line, i) => {
        const lw = fonts.label.measureText(line).width;
        return (
          <Text
            key={i}
            x={(w - lw) / 2}
            y={labelTop + labelH * (0.32 + i * 0.27)}
            text={line}
            font={fonts.label}
            color={bindery.ink}
            opacity={0.86}
          />
        );
      })}
    </Group>
  );
}

/** A shelf dummy: a wooden block standing in for a book that's still out. */
function Dummy({ slot, fonts, transform }: { slot: SpineSlot; fonts: SpineFonts; transform: SharedValue<any> }) {
  const { w, h } = slot;
  const uniforms = useMemo(
    () => ({ size: [w, h], dark: vec4('#4A3622'), mid: vec4('#7A5B3C'), light: vec4('#B08A5E'), seed: w }),
    [w, h],
  );
  const mono = slot.owner?.monogram ?? '··';
  const label = slot.owner?.self ? 'YOUR COPY IS OUT' : 'ON LOAN';
  const lw = fonts.label.measureText(label).width;
  const mw = fonts.monogram.measureText(mono).width;
  return (
    <Group transform={transform}>
      <Rect x={w - 1} y={4} width={8} height={h - 4}>
        <LinearGradient start={{ x: w, y: 0 }} end={{ x: w + 8, y: 0 }} colors={['rgba(0,0,0,0.5)', 'rgba(0,0,0,0)']} />
      </Rect>
      <Group transform={[{ translateX: w }, { rotate: Math.PI / 2 }]}>
        <Rect x={0} y={0} width={h} height={w}>
          <Shader source={WOOD} uniforms={{ ...uniforms, size: [h, w] }} />
        </Rect>
      </Group>
      <Rect x={0} y={0} width={w} height={h} color="rgba(0,0,0,0.28)" />
      <Rect x={0} y={0} width={1.2} height={h} color="rgba(255,230,190,0.25)" />
      {/* a slip of card tucked into the block, typed up the side */}
      <RoundedRect x={5} y={h * 0.12} width={w - 10} height={lw + 18} r={1} color={slot.owner?.self ? '#F3E7C9' : '#E2D6BC'} />
      <Group transform={[{ translateX: w / 2 + 3 }, { translateY: h * 0.12 + lw + 9 }, { rotate: -Math.PI / 2 }]}>
        <Text x={0} y={0} text={label} font={fonts.label} color={bindery.ink} />
      </Group>
      <Text x={(w - mw) / 2} y={h - 14} text={mono} font={fonts.monogram} color={slot.owner?.self ? bindery.rubber : 'rgba(235,215,180,0.7)'} />
    </Group>
  );
}

/** A day divider: a stiff card standing proud of the books with the date typed on its tab. */
function Divider({ slot, fonts, transform }: { slot: SpineSlot; fonts: SpineFonts; transform: SharedValue<any> }) {
  const { w, h } = slot;
  const d = new Date(`${slot.date}T12:00:00`);
  const tab = `${d.getDate()}`;
  const tw = fonts.monogram.measureText(tab).width;
  return (
    <Group transform={transform}>
      <Rect x={w * 0.2} y={20} width={w * 0.6} height={h - 20}>
        <LinearGradient start={{ x: 0, y: 20 }} end={{ x: 0, y: h }} colors={['#D3C29E', '#7E6E52']} />
      </Rect>
      <Rect x={w * 0.8} y={22} width={1.2} height={h - 22} color="rgba(0,0,0,0.4)" />
      <RoundedRect x={0} y={0} width={w} height={26} r={3} color="#DDCDA8" />
      <Rect x={0} y={24} width={w} height={2} color="rgba(0,0,0,0.25)" />
      <Text x={(w - tw) / 2} y={18} text={tab} font={fonts.monogram} color={bindery.ink} />
    </Group>
  );
}
