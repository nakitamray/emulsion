import { channels, ColorMatrix, compose, contrast, IDENTITY, saturation } from './grade';

/**
 * The film library.
 *
 * Every stock is a look recipe, not a scientific emulation: a colour matrix
 * for its palette plus default finishing (grain, fade, vignette, warmth) that
 * the person can push around with the tuning gesture on the develop screen.
 */

export type FilmStockId =
  | 'PORTRA_400'
  | 'GOLD_200'
  | 'EKTAR_100'
  | 'ULTRAMAX_400'
  | 'KODACHROME_64'
  | 'PRO_400H'
  | 'SUPERIA_400'
  | 'VELVIA_50'
  | 'CINESTILL_800T'
  | 'CINESTILL_50D'
  | 'LOMO_PURPLE'
  | 'HP5_PLUS'
  | 'TRI_X_400';

export type FilmKind = 'colour negative' | 'slide' | 'cine' | 'black & white' | 'experimental';

export interface Finish {
  /** How much of the stock's colour matrix is applied, 0..1. */
  strength: number;
  /** Film grain, 0..1. */
  grain: number;
  /** Lifted blacks / matte fade, 0..1. */
  fade: number;
  /** Edge darkening, 0..1. */
  vignette: number;
  /** Colour temperature shift, -1 (cool) .. 1 (warm). */
  warmth: number;
}

export interface FilmStock {
  id: FilmStockId;
  label: string; // printed on the ticket band and the spine
  maker: string;
  iso: number;
  kind: FilmKind;
  /** Canister livery for the picker: body colour and label band colour. */
  can: { body: string; band: string; ink: string };
  matrix: ColorMatrix;
  finish: Omit<Finish, 'strength'>;
}

const LR = 0.2126;
const LG = 0.7152;
const LB = 0.0722;

function mono(tone: [number, number, number], mix: [number, number, number] = [LR, LG, LB]): ColorMatrix {
  return [
    mix[0] * tone[0], mix[1] * tone[0], mix[2] * tone[0], 0, 0,
    mix[0] * tone[1], mix[1] * tone[1], mix[2] * tone[1], 0, 0,
    mix[0] * tone[2], mix[1] * tone[2], mix[2] * tone[2], 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** Rotate colours toward magenta/purple like an infrared-ish false-colour stock. */
const PURPLE_SHIFT: ColorMatrix = [
  0.9, 0.0, 0.25, 0, 0.02,
  0.1, 0.55, 0.15, 0, 0.0,
  0.0, 0.45, 0.85, 0, 0.03,
  0, 0, 0, 1, 0,
];

export const FILMS: Record<FilmStockId, FilmStock> = {
  PORTRA_400: {
    id: 'PORTRA_400', label: 'PORTRA 400', maker: 'KODAK', iso: 400, kind: 'colour negative',
    can: { body: '#E9E2D0', band: '#C8A15A', ink: '#1F1A14' },
    matrix: compose(saturation(0.88), contrast(0.92), channels([1.04, 1.0, 0.93], [0.025, 0.018, 0.01])),
    finish: { grain: 0.22, fade: 0.12, vignette: 0.1, warmth: 0.15 },
  },
  GOLD_200: {
    id: 'GOLD_200', label: 'GOLD 200', maker: 'KODAK', iso: 200, kind: 'colour negative',
    can: { body: '#F2C230', band: '#C5301E', ink: '#1A1206' },
    matrix: compose(saturation(1.08), contrast(1.0), channels([1.07, 1.02, 0.86], [0.03, 0.02, 0.0])),
    finish: { grain: 0.3, fade: 0.08, vignette: 0.18, warmth: 0.35 },
  },
  EKTAR_100: {
    id: 'EKTAR_100', label: 'EKTAR 100', maker: 'KODAK', iso: 100, kind: 'colour negative',
    can: { body: '#D9361F', band: '#F3C230', ink: '#FFF6E8' },
    matrix: compose(saturation(1.28), contrast(1.1), channels([1.05, 1.0, 0.96])),
    finish: { grain: 0.08, fade: 0.0, vignette: 0.08, warmth: 0.1 },
  },
  ULTRAMAX_400: {
    id: 'ULTRAMAX_400', label: 'ULTRAMAX 400', maker: 'KODAK', iso: 400, kind: 'colour negative',
    can: { body: '#2F55A4', band: '#F2C230', ink: '#FFF6E8' },
    matrix: compose(saturation(1.15), contrast(1.06), channels([1.04, 1.0, 0.95], [0.01, 0.0, 0.0])),
    finish: { grain: 0.35, fade: 0.05, vignette: 0.2, warmth: 0.2 },
  },
  KODACHROME_64: {
    id: 'KODACHROME_64', label: 'KODACHROME 64', maker: 'KODAK', iso: 64, kind: 'slide',
    can: { body: '#F2C230', band: '#1A1A1A', ink: '#1A1206' },
    matrix: compose(saturation(1.18), contrast(1.14), channels([1.06, 0.99, 0.92], [-0.01, -0.01, 0])),
    finish: { grain: 0.12, fade: 0.0, vignette: 0.22, warmth: 0.12 },
  },
  PRO_400H: {
    id: 'PRO_400H', label: 'PRO 400H', maker: 'FUJIFILM', iso: 400, kind: 'colour negative',
    can: { body: '#E6EDE6', band: '#3C8E6A', ink: '#14201A' },
    matrix: compose(saturation(0.82), contrast(0.9), channels([0.97, 1.03, 1.03], [0.03, 0.035, 0.035])),
    finish: { grain: 0.18, fade: 0.2, vignette: 0.05, warmth: -0.15 },
  },
  SUPERIA_400: {
    id: 'SUPERIA_400', label: 'SUPERIA 400', maker: 'FUJIFILM', iso: 400, kind: 'colour negative',
    can: { body: '#2E8A57', band: '#E7EDE4', ink: '#F4FFF6' },
    matrix: compose(saturation(1.06), contrast(1.04), channels([0.97, 1.04, 0.99], [0.0, 0.02, 0.01])),
    finish: { grain: 0.32, fade: 0.08, vignette: 0.15, warmth: -0.05 },
  },
  VELVIA_50: {
    id: 'VELVIA_50', label: 'VELVIA 50', maker: 'FUJIFILM', iso: 50, kind: 'slide',
    can: { body: '#1E7D4F', band: '#9B2B6B', ink: '#F4FFF6' },
    matrix: compose(saturation(1.35), contrast(1.1), channels([0.98, 1.03, 1.04])),
    finish: { grain: 0.06, fade: 0.0, vignette: 0.15, warmth: 0.0 },
  },
  CINESTILL_800T: {
    id: 'CINESTILL_800T', label: 'CINESTILL 800T', maker: 'CINESTILL', iso: 800, kind: 'cine',
    can: { body: '#1C2433', band: '#D2463A', ink: '#F1ECE2' },
    matrix: compose(saturation(1.05), contrast(1.05), channels([0.98, 1.0, 1.1], [0.02, 0.03, 0.05])),
    finish: { grain: 0.4, fade: 0.1, vignette: 0.25, warmth: -0.35 },
  },
  CINESTILL_50D: {
    id: 'CINESTILL_50D', label: 'CINESTILL 50D', maker: 'CINESTILL', iso: 50, kind: 'cine',
    can: { body: '#EDE7D8', band: '#E2A43A', ink: '#1F1A14' },
    matrix: compose(saturation(1.04), contrast(1.02), channels([1.01, 1.0, 1.0], [0.01, 0.01, 0.015])),
    finish: { grain: 0.06, fade: 0.06, vignette: 0.06, warmth: 0.05 },
  },
  LOMO_PURPLE: {
    id: 'LOMO_PURPLE', label: 'LOMOCHROME PURPLE', maker: 'LOMOGRAPHY', iso: 400, kind: 'experimental',
    can: { body: '#5B2A83', band: '#E9B3E0', ink: '#FCEFFF' },
    matrix: compose(PURPLE_SHIFT, saturation(1.1), contrast(1.05)),
    finish: { grain: 0.35, fade: 0.1, vignette: 0.25, warmth: 0.0 },
  },
  HP5_PLUS: {
    id: 'HP5_PLUS', label: 'HP5 PLUS', maker: 'ILFORD', iso: 400, kind: 'black & white',
    can: { body: '#F1EEE6', band: '#111111', ink: '#111111' },
    matrix: compose(mono([1.02, 1.0, 0.96]), contrast(1.12)),
    finish: { grain: 0.45, fade: 0.08, vignette: 0.15, warmth: 0.0 },
  },
  TRI_X_400: {
    id: 'TRI_X_400', label: 'TRI-X 400', maker: 'KODAK', iso: 400, kind: 'black & white',
    can: { body: '#F2C230', band: '#1A1A1A', ink: '#1A1206' },
    // Red-leaning channel mix darkens skies, like shooting B&W with a yellow filter.
    matrix: compose(mono([1.0, 1.0, 1.0], [0.36, 0.56, 0.08]), contrast(1.28)),
    finish: { grain: 0.55, fade: 0.0, vignette: 0.28, warmth: 0.0 },
  },
};

export const FILM_ORDER: FilmStockId[] = [
  'PORTRA_400', 'GOLD_200', 'EKTAR_100', 'ULTRAMAX_400', 'KODACHROME_64', 'PRO_400H', 'SUPERIA_400',
  'VELVIA_50', 'CINESTILL_800T', 'CINESTILL_50D', 'LOMO_PURPLE', 'HP5_PLUS', 'TRI_X_400',
];

export function defaultFinish(stock: FilmStock, autoDevelop: boolean): Finish {
  return { strength: autoDevelop ? 1 : 0, ...stock.finish };
}

/** Warmth as a colour matrix: positive pushes red/yellow, negative pushes blue. */
export function warmthMatrix(w: number): ColorMatrix {
  'worklet';
  return [
    1 + 0.08 * w, 0, 0, 0, 0,
    0, 1 + 0.015 * w, 0, 0, 0,
    0, 0, 1 - 0.1 * w, 0, 0,
    0, 0, 0, 1, 0,
  ];
}

/** Fade lifts the blacks and flattens the top end slightly, for a matte print. */
export function fadeMatrix(f: number): ColorMatrix {
  'worklet';
  const k = 1 - 0.16 * f;
  const lift = 0.11 * f;
  return [
    k, 0, 0, 0, lift,
    0, k, 0, 0, lift,
    0, 0, k, 0, lift,
    0, 0, 0, 1, 0,
  ];
}

/**
 * The full colour pipeline for a finished print (grain and vignette are drawn
 * separately as overlays). Written to also run as a Reanimated worklet.
 */
export function finishMatrix(stockMatrix: ColorMatrix, strength: number, fade: number, warmth: number): ColorMatrix {
  'worklet';
  const mul = (a: ColorMatrix, b: ColorMatrix): ColorMatrix => {
    const out = new Array<number>(20);
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        let v = col === 4 ? a[row * 5 + 4] : 0;
        for (let k = 0; k < 4; k++) v += a[row * 5 + k] * b[k * 5 + col];
        out[row * 5 + col] = v;
      }
    }
    return out;
  };
  const graded = new Array<number>(20);
  for (let i = 0; i < 20; i++) graded[i] = IDENTITY[i] + (stockMatrix[i] - IDENTITY[i]) * strength;
  return mul(warmthMatrix(warmth), mul(fadeMatrix(fade), graded));
}
