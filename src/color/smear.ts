import { rgbToHex } from './lab';

/**
 * The smear: a photo dragged sideways like a long exposure.
 *
 * Each photo is reduced to a small grid of colours (columns × rows). Every
 * cell is a weighted average of the pixels under it, and the weights favour
 * saturated mid-tones, so a cell over a red plate on a white table comes out
 * red rather than pink. Nothing is invented: every colour is a mix of the
 * photo's own pixels, in the place they were.
 *
 * The grid paints a day's strata band; its column profile (each column
 * averaged top to bottom) wraps around that day's ring and fills the year.
 */

export interface Smear {
  cols: number;
  rows: number;
  /** rows × cols hex colours, row by row from the top. */
  grid: string[];
  /** One colour per column, top to bottom averaged with the same weighting. */
  profile: string[];
}

/** How much a pixel counts toward the colour of its cell. */
export function smearWeight(r: number, g: number, b: number): number {
  const mx = Math.max(r, g, b);
  const mn = Math.min(r, g, b);
  const light = (mx + mn) / 510;
  const sat = (mx - mn) / 255;
  return (sat * sat + 0.02) * Math.max(0.05, 1 - Math.abs(light - 0.5) * 1.6);
}

/**
 * @param rgba   unpremultiplied RGBA pixels, `width × height`
 * @param cols   columns in the grid
 * @param rows   rows in the grid
 */
export function smear(rgba: ArrayLike<number>, width: number, height: number, cols = 32, rows = 8): Smear {
  const sum = new Float64Array(cols * rows * 4); // r, g, b, weight
  const colSum = new Float64Array(cols * 4);
  for (let y = 0; y < height; y++) {
    const row = Math.min(rows - 1, Math.floor((y / height) * rows));
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (rgba[i + 3] < 24) continue;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const w = smearWeight(r, g, b);
      const col = Math.min(cols - 1, Math.floor((x / width) * cols));
      const c = (row * cols + col) * 4;
      sum[c] += r * w;
      sum[c + 1] += g * w;
      sum[c + 2] += b * w;
      sum[c + 3] += w;
      const k = col * 4;
      colSum[k] += r * w;
      colSum[k + 1] += g * w;
      colSum[k + 2] += b * w;
      colSum[k + 3] += w;
    }
  }
  const hex = (s: Float64Array, i: number) =>
    s[i + 3] > 0
      ? rgbToHex([0, 1, 2].map((j) => Math.max(0, Math.min(255, Math.round(s[i + j] / s[i + 3])))) as [number, number, number])
      : '#000000';
  const grid: string[] = [];
  for (let c = 0; c < cols * rows; c++) grid.push(hex(sum, c * 4));
  const profile: string[] = [];
  for (let c = 0; c < cols; c++) profile.push(hex(colSum, c * 4));
  return { cols, rows, grid, profile };
}

/** Evenly pick `n` colours from a longer profile (for gradients with few stops). */
export function resample(colors: readonly string[], n: number): string[] {
  if (colors.length === 0) return [];
  if (colors.length <= n) return [...colors];
  return Array.from({ length: n }, (_, i) => colors[Math.round((i / (n - 1)) * (colors.length - 1))]);
}
