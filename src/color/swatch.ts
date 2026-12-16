import { chroma, Lab, labToRgb, rgbToHex, rgbToLab } from './lab';

/**
 * 4-stripe swatch extraction.
 *
 * Takes raw RGBA pixels (already downsampled to roughly 64x64), converts the
 * visible ones to Lab and runs a weighted k-means with k = 4.
 *
 * Weighting matters more than the clustering itself. Left alone, k-means on a
 * photo spends its clusters on big flat areas — white walls, dark shadows.
 * We nudge it toward the colours people actually remember: mid-tones with some
 * saturation. Transparent pixels (outside a cutout) are ignored entirely.
 */

export interface Swatch {
  hex: string;
  lab: Lab;
  /** Share of the weighted pixel mass in this cluster, 0..1. */
  weight: number;
}

export interface SwatchOptions {
  k?: number;
  iterations?: number;
  /** Seed for the deterministic k-means++ initialisation. */
  seed?: number;
  /** Previous centroids to warm-start from (keeps a live barometer from flickering). */
  warmStart?: readonly Lab[];
}

interface Sample {
  lab: Lab;
  w: number;
}

export function sampleWeight(lab: Lab, alpha: number): number {
  if (alpha < 24) return 0;
  const L = lab[0];
  const midtone = Math.max(0.15, 1 - Math.abs(L - 55) / 70);
  const sat = 0.35 + Math.min(1, chroma(lab) / 55);
  return (alpha / 255) * midtone * sat;
}

/** Convert an RGBA buffer into weighted Lab samples, skipping every `stride`th pixel. */
export function toSamples(rgba: ArrayLike<number>, stride = 1): Sample[] {
  const out: Sample[] = [];
  const step = 4 * Math.max(1, stride);
  for (let i = 0; i + 3 < rgba.length; i += step) {
    const lab = rgbToLab([rgba[i], rgba[i + 1], rgba[i + 2]]);
    const w = sampleWeight(lab, rgba[i + 3]);
    if (w > 0) out.push({ lab, w });
  }
  return out;
}

/** Small deterministic PRNG (mulberry32) so the same photo always yields the same swatch. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function d2(p: Lab, q: Lab): number {
  const dl = p[0] - q[0];
  const da = p[1] - q[1];
  const db = p[2] - q[2];
  return dl * dl + da * da + db * db;
}

function seedCentroids(samples: Sample[], k: number, seed: number): Lab[] {
  const rand = rng(seed);
  const total = samples.reduce((s, x) => s + x.w, 0);
  let pick = rand() * total;
  let first = samples[0].lab;
  for (const s of samples) {
    pick -= s.w;
    if (pick <= 0) {
      first = s.lab;
      break;
    }
  }
  const centroids: Lab[] = [first];
  const dist = samples.map((s) => d2(s.lab, first));

  while (centroids.length < k) {
    let sum = 0;
    for (let i = 0; i < samples.length; i++) sum += dist[i] * samples[i].w;
    if (sum === 0) {
      // Every sample sits on an existing centroid: the image has fewer than k colours.
      centroids.push(centroids[centroids.length - 1]);
      continue;
    }
    let r = rand() * sum;
    let chosen = samples[samples.length - 1].lab;
    for (let i = 0; i < samples.length; i++) {
      r -= dist[i] * samples[i].w;
      if (r <= 0) {
        chosen = samples[i].lab;
        break;
      }
    }
    centroids.push(chosen);
    for (let i = 0; i < samples.length; i++) {
      dist[i] = Math.min(dist[i], d2(samples[i].lab, chosen));
    }
  }
  return centroids;
}

export function kmeansLab(samples: Sample[], opts: SwatchOptions = {}): Swatch[] {
  const k = opts.k ?? 4;
  const iterations = opts.iterations ?? 12;
  if (samples.length === 0) return [];

  let centroids =
    opts.warmStart && opts.warmStart.length === k
      ? [...opts.warmStart]
      : seedCentroids(samples, k, opts.seed ?? 0x0e3510);

  const assign = new Int32Array(samples.length);
  let mass = new Float64Array(k);

  for (let iter = 0; iter < iterations; iter++) {
    let moved = false;
    for (let i = 0; i < samples.length; i++) {
      let best = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = d2(samples[i].lab, centroids[c]);
        if (dd < bestD) {
          bestD = dd;
          best = c;
        }
      }
      if (assign[i] !== best) moved = true;
      assign[i] = best;
    }

    const sums = Array.from({ length: k }, () => [0, 0, 0]);
    mass = new Float64Array(k);
    for (let i = 0; i < samples.length; i++) {
      const c = assign[i];
      const { lab, w } = samples[i];
      sums[c][0] += lab[0] * w;
      sums[c][1] += lab[1] * w;
      sums[c][2] += lab[2] * w;
      mass[c] += w;
    }
    centroids = centroids.map((old, c) =>
      mass[c] > 0 ? ([sums[c][0] / mass[c], sums[c][1] / mass[c], sums[c][2] / mass[c]] as Lab) : old,
    );
    if (!moved && iter > 0) break;
  }

  const total = mass.reduce((s, m) => s + m, 0) || 1;
  return centroids
    .map((lab, c) => ({ lab, hex: rgbToHex(labToRgb(lab)), weight: mass[c] / total }))
    .sort((p, q) => q.weight - p.weight);
}

/** One-call helper: RGBA pixels in, 4 swatches out (dominant first). */
export function extractSwatches(rgba: ArrayLike<number>, opts: SwatchOptions = {}): Swatch[] {
  const pixelCount = rgba.length / 4;
  // Cap the work at ~4096 samples regardless of input size.
  const stride = Math.max(1, Math.floor(pixelCount / 4096));
  const swatches = kmeansLab(toSamples(rgba, stride), opts);
  const k = opts.k ?? 4;
  // Pad if the image was nearly blank so callers can always rely on k stripes.
  while (swatches.length > 0 && swatches.length < k) swatches.push(swatches[swatches.length - 1]);
  return swatches;
}
