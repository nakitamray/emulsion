import type { SpineSlot } from '../render/Spine';
import { ME, type Owner, type Volume, dayKey } from './library';

const rand = (seed: number, k: number) => {
  const x = Math.sin(seed * 9301 + k * 49297) * 233280;
  return x - Math.floor(x);
};

/**
 * Lays the month out along the shelf: a divider card for each day, that day's
 * volumes in the order they were shot, and for today a wooden dummy for
 * everyone whose copy hasn't come back yet.
 */
export function layoutShelf(volumes: Volume[], press: Owner[], maxH: number, now = Date.now()) {
  const today = dayKey(now);
  const days = new Map<string, Volume[]>();
  for (const v of volumes) days.set(v.date, [...(days.get(v.date) ?? []), v]);
  if (!days.has(today)) days.set(today, []);

  const slots: SpineSlot[] = [];
  let x = 56;
  for (const date of [...days.keys()].sort()) {
    const vols = days.get(date)!.sort((a, b) => a.takenAt - b.takenAt);
    x += 8;
    slots.push({ kind: 'divider', key: `div-${date}`, x, w: 24, h: maxH * 0.9, date });
    x += 24 + 6;
    for (const v of vols) {
      const w = Math.round(32 + rand(v.seed, 1) * 16);
      const h = Math.round(maxH * (0.84 + rand(v.seed, 2) * 0.16));
      slots.push({ kind: 'volume', key: v.id, x, w, h, volume: v, date });
      x += w + 1.5;
    }
    if (date === today) {
      const bound = new Set(vols.map((v) => v.owner.monogram));
      for (const o of press) {
        if (bound.has(o.monogram)) continue;
        slots.push({ kind: 'dummy', key: `dummy-${o.monogram}`, x, w: 26, h: Math.round(maxH * 0.74), owner: o, date });
        x += 26 + 1.5;
      }
    }
    x += 6;
  }
  return { slots, contentW: x + 64, today };
}

export const isMine = (s: SpineSlot) => s.kind === 'dummy' && s.owner?.monogram === ME.monogram;
