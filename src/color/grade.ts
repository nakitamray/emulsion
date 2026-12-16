/**
 * Colour-matrix toolkit: 4x5 matrices (row-major, the layout Skia's
 * ColorMatrix filter expects; offsets are normalised 0..1).
 *
 * Grades are non-destructive: the original pixels are always stored and the
 * matrix is applied at render time, so a viewer can flip "develop in stock"
 * on and off without re-uploading anything.
 */

export type ColorMatrix = number[]; // length 20

export const IDENTITY: ColorMatrix = [
  1, 0, 0, 0, 0,
  0, 1, 0, 0, 0,
  0, 0, 1, 0, 0,
  0, 0, 0, 1, 0,
];

/** a ∘ b — apply b first, then a. */
export function multiply(a: ColorMatrix, b: ColorMatrix): ColorMatrix {
  const out = new Array<number>(20).fill(0);
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 5; col++) {
      let v = col === 4 ? a[row * 5 + 4] : 0;
      for (let k = 0; k < 4; k++) v += a[row * 5 + k] * b[k * 5 + col];
      out[row * 5 + col] = v;
    }
  }
  return out;
}

export function compose(...ms: ColorMatrix[]): ColorMatrix {
  // compose(a, b, c) applies a first, then b, then c — reads like a pipeline.
  return ms.reduce((acc, m) => multiply(m, acc), IDENTITY);
}

const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

export function saturation(s: number): ColorMatrix {
  const ir = (1 - s) * LR;
  const ig = (1 - s) * LG;
  const ib = (1 - s) * LB;
  return [
    ir + s, ig, ib, 0, 0,
    ir, ig + s, ib, 0, 0,
    ir, ig, ib + s, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

export function contrast(c: number, pivot = 0.5): ColorMatrix {
  const t = pivot * (1 - c);
  return [
    c, 0, 0, 0, t,
    0, c, 0, 0, t,
    0, 0, c, 0, t,
    0, 0, 0, 1, 0,
  ];
}

/** Per-channel gain and lift: out = in * gain + lift. */
export function channels(gain: [number, number, number], lift: [number, number, number] = [0, 0, 0]): ColorMatrix {
  return [
    gain[0], 0, 0, 0, lift[0],
    0, gain[1], 0, 0, lift[1],
    0, 0, gain[2], 0, lift[2],
    0, 0, 0, 1, 0,
  ];
}

/**
 * A C-41 colour negative: inverted, with the orange base mask. Used for the
 * "developing" animation where the photo emerges from the negative.
 */
export const NEGATIVE: ColorMatrix = compose(
  [
    -1, 0, 0, 0, 1,
    0, -1, 0, 0, 1,
    0, 0, -1, 0, 1,
    0, 0, 0, 1, 0,
  ],
  channels([0.95, 0.62, 0.38], [0.04, 0.02, 0.0]),
);

export function lerpMatrix(a: ColorMatrix, b: ColorMatrix, t: number): ColorMatrix {
  'worklet';
  const out = new Array<number>(20);
  for (let i = 0; i < 20; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
}

/** Apply a matrix to an 8-bit RGB colour (used to grade swatch chips to match the photo). */
export function applyMatrix(m: ColorMatrix, rgb: readonly [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb.map((v) => v / 255);
  const ch = (row: number) => {
    const v = m[row * 5] * r + m[row * 5 + 1] * g + m[row * 5 + 2] * b + m[row * 5 + 3] * 1 + m[row * 5 + 4];
    return Math.round(Math.min(1, Math.max(0, v)) * 255);
  };
  return [ch(0), ch(1), ch(2)];
}
