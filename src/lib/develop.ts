import * as Location from 'expo-location';

import { cutSubject, type CapturedFrame, type CutResult, type Optics } from '../../modules/emulsion-optics';
import { extractSwatches, matchFilmStock, type FilmStock } from '../color';
import { readDownsampled } from './pixels';

export interface DevelopedFrame {
  cutoutUri: string | null;
  frameUri: string;
  /** Where the cutout sat in the frame (fractions), so it can lift out of the photo in place. */
  box: CutResult['box'];
  /** Four hex stripes, dominant first. Taken from the cutout when there is one. */
  swatches: string[];
  stock: FilmStock;
  optics: Optics;
  takenAt: number;
  place: string | null;
  /** Why the subject wasn't cut out, when the cutter fell back to the full frame. */
  cutNote: string | null;
  /** How long each stage took, in ms. Kept around to watch the 1.5s budget. */
  timings: Record<string, number>;
}

/** "28MM · f/1.8 · ISO 400" — whatever parts we actually know. */
export function formatOptics(o: Optics): string {
  const parts: string[] = [];
  if (o.focalLength35mm) parts.push(`${o.focalLength35mm}MM`);
  if (o.aperture) parts.push(`f/${o.aperture.toFixed(1).replace(/\.0$/, '')}`);
  if (o.iso) parts.push(`ISO ${o.iso}`);
  return parts.join(' · ');
}

async function lookUpPlace(): Promise<string | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const pos = (await Location.getLastKnownPositionAsync()) ?? (await Location.getCurrentPositionAsync());
    if (!pos) return null;
    // Uses the phone's built-in geocoder: free, and the raw GPS never leaves the device.
    const [hit] = await Location.reverseGeocodeAsync(pos.coords);
    if (!hit) return null;
    const venue = hit.name && hit.name !== hit.streetNumber ? hit.name : hit.street;
    const area = hit.district ?? hit.city ?? hit.subregion;
    return [venue, area].filter(Boolean).join(' · ').toUpperCase() || null;
  } catch {
    return null;
  }
}

export async function develop(frame: CapturedFrame): Promise<DevelopedFrame> {
  const t0 = Date.now();
  const placePromise = lookUpPlace();

  const cut = await cutSubject(frame.uri);
  const t1 = Date.now();

  const [subjectPx, framePx] = await Promise.all([
    readDownsampled(cut.cutoutUri ?? cut.frameUri),
    cut.cutoutUri ? readDownsampled(cut.frameUri) : Promise.resolve(null),
  ]);
  const swatches = extractSwatches(subjectPx).map((s) => s.hex);
  // Mood comes from the whole frame: the light in the room matters more than the object.
  const { stock } = matchFilmStock(framePx ?? subjectPx);
  const t2 = Date.now();

  const place = await placePromise;

  return {
    cutoutUri: cut.cutoutUri,
    frameUri: cut.frameUri,
    box: cut.box,
    cutNote: cut.note ?? null,
    swatches,
    stock,
    optics: frame.optics,
    takenAt: frame.takenAt,
    place,
    timings: { segment: t1 - t0, colour: t2 - t1, total: Date.now() - t0 },
  };
}
