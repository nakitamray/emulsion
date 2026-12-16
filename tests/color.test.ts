import { describe, expect, it } from 'vitest';
import {
  applyMatrix,
  compose,
  deltaE,
  extractSwatches,
  FILM_ORDER,
  FILMS,
  finishMatrix,
  hexToRgb,
  IDENTITY,
  labToRgb,
  matchFilmStock,
  NEGATIVE,
  rgbToHex,
  rgbToLab,
  saturation,
  type RGB,
} from '../src/color';

/** Build an RGBA buffer from [colour, pixelCount] pairs. */
function image(parts: Array<[RGB, number, number?]>): Uint8Array {
  const total = parts.reduce((s, [, n]) => s + n, 0);
  const buf = new Uint8Array(total * 4);
  let o = 0;
  for (const [[r, g, b], n, a = 255] of parts) {
    for (let i = 0; i < n; i++) {
      buf[o++] = r;
      buf[o++] = g;
      buf[o++] = b;
      buf[o++] = a;
    }
  }
  return buf;
}

/** Noisy version of a colour so clusters aren't trivially exact. */
function noisy(base: RGB, n: number, spread = 10, seed = 1): Array<[RGB, number]> {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * spread;
  return Array.from({ length: n }, () => [
    base.map((c) => Math.max(0, Math.min(255, Math.round(c + rand())))) as unknown as RGB,
    1,
  ]);
}

describe('lab', () => {
  it('round-trips sRGB through Lab', () => {
    for (const hex of ['#000000', '#FFFFFF', '#B5683A', '#3F5A6B', '#6F7D4E', '#C93B2B']) {
      expect(rgbToHex(labToRgb(rgbToLab(hexToRgb(hex))))).toBe(hex);
    }
  });

  it('matches reference values', () => {
    const [L, a, b] = rgbToLab([255, 0, 0]);
    expect(L).toBeCloseTo(53.24, 1);
    expect(a).toBeCloseTo(80.09, 1);
    expect(b).toBeCloseTo(67.2, 1);
    expect(rgbToLab([255, 255, 255])[0]).toBeCloseTo(100, 3);
  });
});

describe('swatch extraction', () => {
  it('finds the four colours of a four-colour image, dominant first', () => {
    const px = image([
      ...noisy([181, 104, 58], 1600, 8, 3), // burnt orange (dominant)
      ...noisy([63, 90, 107], 900, 8, 5), // slate blue
      ...noisy([111, 125, 78], 700, 8, 7), // olive
      ...noisy([201, 59, 43], 500, 8, 9), // stamp red
    ]);
    const swatches = extractSwatches(px);
    expect(swatches).toHaveLength(4);
    const targets: RGB[] = [
      [181, 104, 58],
      [63, 90, 107],
      [111, 125, 78],
      [201, 59, 43],
    ];
    for (const t of targets) {
      const nearest = Math.min(...swatches.map((s) => deltaE(s.lab, rgbToLab(t))));
      expect(nearest).toBeLessThan(6);
    }
    expect(deltaE(swatches[0].lab, rgbToLab(targets[0]))).toBeLessThan(6);
    expect(swatches.reduce((s, x) => s + x.weight, 0)).toBeCloseTo(1, 5);
  });

  it('ignores transparent pixels outside a cutout', () => {
    const px = image([
      [[0, 255, 0], 5000, 0], // fully transparent green background
      ...noisy([181, 104, 58], 400, 6, 11),
    ]);
    const swatches = extractSwatches(px);
    for (const s of swatches) {
      expect(deltaE(s.lab, rgbToLab([181, 104, 58]))).toBeLessThan(10);
    }
  });

  it('is deterministic', () => {
    const px = image([...noisy([120, 80, 200], 800, 30, 2), ...noisy([240, 220, 180], 800, 20, 4)]);
    expect(extractSwatches(px).map((s) => s.hex)).toEqual(extractSwatches(px).map((s) => s.hex));
  });

  it('always returns k stripes for a flat image', () => {
    const swatches = extractSwatches(image([[[128, 128, 128], 1000]]));
    expect(swatches).toHaveLength(4);
  });

  it('favours saturated midtones over large flat highlights', () => {
    const px = image([
      ...noisy([250, 250, 248], 3000, 2, 6), // big white wall
      ...noisy([181, 104, 58], 1200, 6, 8),
    ]);
    expect(deltaE(extractSwatches(px)[0].lab, rgbToLab([181, 104, 58]))).toBeLessThan(8);
  });
});

describe('film stock matching', () => {
  it('reads greyscale as HP5', () => {
    const greys: Array<[RGB, number]> = Array.from({ length: 200 }, (_, i) => {
      const v = 20 + ((i * 37) % 210);
      return [[v, v, v + 2], 4];
    });
    expect(matchFilmStock(image(greys)).stock.id).toBe('HP5_PLUS');
  });

  it('reads dark, cool night scenes as Cinestill 800T', () => {
    const px = image([...noisy([12, 18, 30], 1600, 8, 2), ...noisy([40, 80, 110], 600, 10, 3), ...noisy([220, 60, 50], 120, 10, 4)]);
    expect(matchFilmStock(px).stock.id).toBe('CINESTILL_800T');
  });

  it('reads vivid greens and blues as Velvia', () => {
    const px = image([...noisy([30, 150, 60], 1000, 15, 5), ...noisy([30, 110, 200], 800, 15, 6)]);
    expect(matchFilmStock(px).stock.id).toBe('VELVIA_50');
  });

  it('reads punchy, contrasty warm reds as Kodachrome', () => {
    const px = image([...noisy([200, 40, 30], 900, 12, 7), ...noisy([20, 15, 12], 500, 6, 8), ...noisy([235, 200, 120], 600, 10, 9)]);
    expect(matchFilmStock(px).stock.id).toBe('KODACHROME_64');
  });

  it('falls back to Portra for soft warm daylight', () => {
    const px = image([...noisy([214, 180, 150], 1200, 12, 10), ...noisy([160, 130, 110], 600, 12, 11)]);
    expect(matchFilmStock(px).stock.id).toBe('PORTRA_400');
  });
});

describe('grades', () => {
  it('identity leaves colours alone', () => {
    expect(applyMatrix(IDENTITY, [12, 200, 99])).toEqual([12, 200, 99]);
  });

  it('saturation 0 produces grey', () => {
    const [r, g, b] = applyMatrix(saturation(0), [200, 40, 30]);
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it('compose applies left to right', () => {
    const m = compose(saturation(0), IDENTITY);
    expect(applyMatrix(m, [255, 0, 0])).toEqual(applyMatrix(saturation(0), [255, 0, 0]));
  });

  it('black & white stocks are monochrome', () => {
    for (const id of ['HP5_PLUS', 'TRI_X_400'] as const) {
      const [r, g, b] = applyMatrix(FILMS[id].matrix, [30, 150, 60]);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(8);
    }
  });

  it('every stock in the picker is a valid 4x5 matrix', () => {
    expect(new Set(FILM_ORDER).size).toBe(Object.keys(FILMS).length);
    for (const id of FILM_ORDER) {
      expect(FILMS[id].matrix).toHaveLength(20);
      expect(FILMS[id].matrix.every(Number.isFinite)).toBe(true);
    }
  });

  it('finish at zero strength, fade and warmth is the identity', () => {
    const m = finishMatrix(FILMS.GOLD_200.matrix, 0, 0, 0);
    expect(applyMatrix(m, [12, 200, 99])).toEqual([12, 200, 99]);
  });

  it('fade lifts blacks and warmth warms', () => {
    const faded = applyMatrix(finishMatrix(IDENTITY, 0, 1, 0), [0, 0, 0]);
    expect(faded[0]).toBeGreaterThan(20);
    const [r, , b] = applyMatrix(finishMatrix(IDENTITY, 0, 0, 1), [128, 128, 128]);
    expect(r).toBeGreaterThan(b);
  });

  it('negative inverts with an orange cast', () => {
    const [r, g, b] = applyMatrix(NEGATIVE, [0, 0, 0]);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
    expect(applyMatrix(NEGATIVE, [255, 255, 255])[0]).toBeLessThan(30);
  });
});

import { resample, smear } from '../src/color/smear';

describe('smear', () => {
  // 4×2 image: left half red, right half blue; bottom-right pixel transparent.
  const px = [
    200, 30, 30, 255, 200, 30, 30, 255, 30, 30, 200, 255, 30, 30, 200, 255,
    200, 30, 30, 255, 200, 30, 30, 255, 30, 30, 200, 255, 0, 0, 0, 0,
  ];
  it('keeps colours where they were', () => {
    const s = smear(px, 4, 2, 2, 1);
    expect(s.grid).toEqual(['#C81E1E', '#1E1EC8']);
    expect(s.profile).toEqual(['#C81E1E', '#1E1EC8']);
  });
  it('lets a saturated pixel outweigh a grey one', () => {
    const s = smear([200, 40, 40, 255, 128, 128, 128, 255], 2, 1, 1, 1);
    const [r, g] = hexToRgb(s.grid[0]);
    expect(r - g).toBeGreaterThan(100);
  });
  it('resamples evenly and keeps the ends', () => {
    expect(resample(['a', 'b', 'c', 'd', 'e'], 3)).toEqual(['a', 'c', 'e']);
  });
});
