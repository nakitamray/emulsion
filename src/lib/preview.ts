import { Platform } from 'react-native';

import { defaultFinish, FILMS, type FilmStockId } from '../color';
import { readColours } from './develop';
import type { Entry, Owner } from './library';

/** Browser previews only: `?scene=…` jumps to a screen, `?seed` fills the days from photos in public/sample/. */
export function previewParams(): URLSearchParams | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !('location' in window)) return null;
  return new URLSearchParams(window.location.search);
}

interface SampleSpec {
  file: string;
  owner: string;
  daysAgo: number;
  hour: number;
  place?: string;
  stock?: FilmStockId;
  graded?: boolean;
}

/** Builds entries from public/sample/manifest.json, if that folder exists locally. */
export async function previewEntries(): Promise<Entry[]> {
  const res = await fetch('/sample/manifest.json').catch(() => null);
  if (!res || !res.ok) return [];
  const specs = (await res.json()) as SampleSpec[];
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  return Promise.all(
    specs.map(async (s, i) => {
      const uri = `/sample/${s.file}`;
      const { swatches, stock, smear } = await readColours(uri);
      const t = midnight.getTime() - s.daysAgo * 86_400_000 + s.hour * 3_600_000;
      const d = new Date(t);
      const p = (n: number) => String(n).padStart(2, '0');
      const owner: Owner = { name: s.owner, self: s.owner === 'you' };
      const stockId = s.stock ?? stock.id;
      return {
        id: `preview-${i}`,
        owner,
        date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
        takenAt: t,
        frame: uri,
        cutout: null,
        box: null,
        swatches,
        smear,
        stockId,
        finish: defaultFinish(FILMS[stockId], s.graded ?? false),
        optics: { focalLength35mm: 26, aperture: 1.8, iso: 400 },
        place: s.place ?? null,
      } as Entry;
    }),
  );
}
