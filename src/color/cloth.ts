import { chroma, hexToRgb, labToRgb, rgbToHex, rgbToLab } from './lab';

/**
 * Book cloth for a volume: the most colourful of its swatches, dyed down to a
 * depth where gold foil still reads on it. Greys stay grey (an HP5 roll binds
 * in charcoal buckram, not in a made-up colour).
 */
export function bookCloth(swatches: string[]): string {
  const labs = swatches.map((h) => rgbToLab(hexToRgb(h)));
  const best = labs.reduce((a, b) => (chroma(b) > chroma(a) ? b : a), labs[0]);
  const [L, a, b] = best;
  const depth = Math.min(Math.max(L * 0.62, 20), 40);
  const keep = chroma(best) < 8 ? 0.4 : 0.9;
  return rgbToHex(labToRgb([depth, a * keep, b * keep]));
}

/** A light swatch that sits well on paper, for ticket bands and endpaper ground. */
export function paperTint(swatches: string[]): string {
  const labs = swatches.map((h) => rgbToLab(hexToRgb(h)));
  const lightest = labs.reduce((p, q) => (q[0] > p[0] ? q : p), labs[0]);
  return rgbToHex(labToRgb([Math.max(lightest[0], 84), lightest[1] * 0.35, lightest[2] * 0.35]));
}
