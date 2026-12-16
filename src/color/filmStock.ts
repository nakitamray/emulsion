import { FILMS, type FilmStock } from './films';
import { chroma, hue, rgbToLab } from './lab';

/** The stocks the automatic meter can suggest; everything in FILMS can be picked by hand. */
export type MeteredStockId = 'PORTRA_400' | 'KODACHROME_64' | 'CINESTILL_800T' | 'VELVIA_50' | 'HP5_PLUS';

/**
 * Film stock matching.
 *
 * This doesn't pretend to identify a real film — it reads the *mood* of a
 * photo (warmth, saturation, contrast, darkness) and picks the classic stock
 * whose look it most resembles. The label is always shown; the matching
 * colour grade is opt-in (see films.ts).
 */

export interface ToneStats {
  meanL: number;
  stdL: number;
  meanChroma: number;
  meanA: number;
  meanB: number;
  /** Share of saturated pixels whose hue sits in the blue/teal range. */
  coolShare: number;
  /** Share of saturated pixels in the red/orange range. */
  warmShare: number;
  /** Share of pixels with L < 25. */
  shadowShare: number;
}

export function toneStats(rgba: ArrayLike<number>): ToneStats {
  let n = 0;
  let sumL = 0;
  let sumL2 = 0;
  let sumC = 0;
  let sumA = 0;
  let sumB = 0;
  let cool = 0;
  let warm = 0;
  let saturated = 0;
  let shadow = 0;

  const pixelCount = rgba.length / 4;
  const stride = Math.max(1, Math.floor(pixelCount / 4096)) * 4;

  for (let i = 0; i + 3 < rgba.length; i += stride) {
    if (rgba[i + 3] < 24) continue;
    const lab = rgbToLab([rgba[i], rgba[i + 1], rgba[i + 2]]);
    const c = chroma(lab);
    n++;
    sumL += lab[0];
    sumL2 += lab[0] * lab[0];
    sumC += c;
    sumA += lab[1];
    sumB += lab[2];
    if (lab[0] < 25) shadow++;
    if (c > 12) {
      saturated++;
      const h = hue(lab);
      if (h >= 180 && h <= 300) cool++;
      if (h <= 75 || h >= 345) warm++;
    }
  }

  if (n === 0) {
    return { meanL: 50, stdL: 0, meanChroma: 0, meanA: 0, meanB: 0, coolShare: 0, warmShare: 0, shadowShare: 0 };
  }
  const meanL = sumL / n;
  return {
    meanL,
    stdL: Math.sqrt(Math.max(0, sumL2 / n - meanL * meanL)),
    meanChroma: sumC / n,
    meanA: sumA / n,
    meanB: sumB / n,
    coolShare: saturated ? cool / saturated : 0,
    warmShare: saturated ? warm / saturated : 0,
    shadowShare: shadow / n,
  };
}

export interface StockMatch {
  stock: FilmStock;
  /** Score of each stock, highest wins. Handy for debugging the matcher. */
  scores: Record<MeteredStockId, number>;
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/**
 * Each stock gets a 0..1-ish score from a few hand-tuned features; the highest
 * wins. Portra gets a small head start so ambiguous daylight shots land on the
 * gentle, flattering default rather than something dramatic.
 */
export function scoreStocks(s: ToneStats): Record<MeteredStockId, number> {
  const mono = clamp01((10 - s.meanChroma) / 6);
  const dark = clamp01((45 - s.meanL) / 20) * 0.6 + clamp01((s.shadowShare - 0.25) / 0.35) * 0.4;
  const vivid = clamp01((s.meanChroma - 24) / 18);
  const contrast = clamp01((s.stdL - 18) / 12);

  return {
    HP5_PLUS: mono * 1.2,
    CINESTILL_800T: dark * (0.55 + 0.45 * clamp01(s.coolShare * 1.5 + (s.meanB < 4 ? 0.3 : 0))) * (1 - mono),
    VELVIA_50: vivid * (0.5 + 0.5 * clamp01(s.coolShare + (s.meanA < 0 ? 0.4 : 0))) * (1 - mono),
    KODACHROME_64: (0.6 * contrast + 0.4 * vivid) * (0.4 + 0.6 * clamp01(s.warmShare * 1.4)) * (1 - mono) * (1 - dark * 0.7),
    PORTRA_400: 0.32 + 0.25 * clamp01(s.meanB / 18) * (1 - vivid) * (1 - mono),
  };
}

export function matchFilmStock(rgba: ArrayLike<number>): StockMatch {
  const scores = scoreStocks(toneStats(rgba));
  let best: MeteredStockId = 'PORTRA_400';
  for (const id of Object.keys(scores) as MeteredStockId[]) {
    if (scores[id] > scores[best]) best = id;
  }
  return { stock: FILMS[best], scores };
}

/**
 * Rough live guess from just the four barometer stripes (weighted equally).
 * Good enough for the viewfinder's meter readout; the real match runs on the
 * captured frame.
 */
export function guessStockFromSwatches(hexes: string[]): FilmStock | null {
  if (hexes.length === 0) return null;
  const px = new Uint8Array(hexes.length * 4 * 16);
  hexes.forEach((hex, i) => {
    const n = parseInt(hex.slice(1), 16);
    for (let j = 0; j < 16; j++) {
      const o = (i * 16 + j) * 4;
      px[o] = (n >> 16) & 255;
      px[o + 1] = (n >> 8) & 255;
      px[o + 2] = n & 255;
      px[o + 3] = 255;
    }
  });
  return matchFilmStock(px).stock;
}
