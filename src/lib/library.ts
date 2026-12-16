import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { Optics } from '../../modules/emulsion-optics';
import { FILMS, type FilmStockId, type Finish, defaultFinish } from '../color';
import type { DevelopedFrame } from './develop';

/** A local file uri, or a bundled asset module (sample press, previews). */
export type ImageRef = string | number;

export interface Owner {
  monogram: string;
  name: string;
  self: boolean;
}

/** One bound day: a photo, its colours and the way it was developed. */
export interface Volume {
  id: string;
  owner: Owner;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  takenAt: number;
  cutout: ImageRef | null;
  frame: ImageRef;
  box: DevelopedFrame['box'];
  swatches: string[];
  stockId: FilmStockId;
  finish: Finish;
  optics: Optics;
  place: string | null;
  /** Monograms of everyone who tore this volume's claim stub. */
  collectedBy: string[];
  /** Drives the volume's marbling, spine height and wear so each book is its own. */
  seed: number;
}

const KEY = 'emulsion.library.v1';
const SCRAP_KEY = 'emulsion.scrapbook.v1';

export const ME: Owner = { monogram: 'NK', name: 'You', self: true };

export function dayKey(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hashSeed(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967296;
}

async function keep(uri: string | null, id: string, tag: string): Promise<string | null> {
  if (!uri || Platform.OS === 'web') return uri;
  const dir = new Directory(Paths.document, 'volumes');
  dir.create({ idempotent: true, intermediates: true });
  const ext = uri.split('.').pop()?.split('?')[0] ?? 'webp';
  const dest = new File(dir, `${id}-${tag}.${ext}`);
  if (dest.exists) dest.delete();
  await new File(uri).copy(dest);
  return dest.uri;
}

async function readOwn(): Promise<Volume[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Volume[]) : [];
  } catch {
    return [];
  }
}

/** Your volumes plus everyone else's, oldest first. */
export async function loadShelf(): Promise<Volume[]> {
  const own = await readOwn();
  const collected = new Set(await loadScrapbook());
  const sample = samplePress().map((v) => (collected.has(v.id) ? { ...v, collectedBy: [...v.collectedBy, ME.monogram] } : v));
  return [...own, ...sample].sort((a, b) => a.takenAt - b.takenAt);
}

/** Binds today's photo. One a day: binding again replaces today's volume. */
export async function bindVolume(dev: DevelopedFrame, stockId: FilmStockId, finish: Finish): Promise<Volume> {
  const date = dayKey(dev.takenAt);
  const id = `${ME.monogram}-${date}-${Date.now().toString(36)}`;
  const vol: Volume = {
    id,
    owner: ME,
    date,
    takenAt: dev.takenAt,
    cutout: await keep(dev.cutoutUri, id, 'cut'),
    frame: (await keep(dev.frameUri, id, 'frame')) ?? dev.frameUri,
    box: dev.box,
    swatches: dev.swatches,
    stockId,
    finish,
    optics: dev.optics,
    place: dev.place,
    collectedBy: [],
    seed: hashSeed(id),
  };
  const own = (await readOwn()).filter((v) => v.date !== date);
  own.push(vol);
  await AsyncStorage.setItem(KEY, JSON.stringify(own));
  return vol;
}

export async function loadScrapbook(): Promise<string[]> {
  try {
    return JSON.parse((await AsyncStorage.getItem(SCRAP_KEY)) ?? '[]');
  } catch {
    return [];
  }
}

/** Tearing a claim stub files the volume in your scrapbook. */
export async function collect(volumeId: string): Promise<void> {
  const ids = new Set(await loadScrapbook());
  ids.add(volumeId);
  await AsyncStorage.setItem(SCRAP_KEY, JSON.stringify([...ids]));
}

/* ------------------------------------------------------------------ */
/* Sample press. Stands in for friends until shelves sync.             */
/* ------------------------------------------------------------------ */

const FRIENDS: Owner[] = [
  { monogram: 'MO', name: 'Maren', self: false },
  { monogram: 'JR', name: 'Jules', self: false },
  { monogram: 'AV', name: 'Ava', self: false },
  { monogram: 'EL', name: 'Eli', self: false },
];

const SAMPLE: { who: number; daysAgo: number; hour: number; stock: FilmStockId; swatches: string[]; place: string; optics: Optics }[] = [
  { who: 0, daysAgo: 3, hour: 17.2, stock: 'GOLD_200', swatches: ['#B5653A', '#E8C48A', '#5A3A28', '#2E2621'], place: 'HARRY’S · LAFAYETTE', optics: { focalLength35mm: 28, aperture: 1.8, iso: 200 } },
  { who: 1, daysAgo: 3, hour: 9.4, stock: 'HP5_PLUS', swatches: ['#8E8E8A', '#D9D8D2', '#3B3B39', '#1A1A19'], place: 'SLAYTER HILL', optics: { focalLength35mm: 35, aperture: 2.8, iso: 400 } },
  { who: 2, daysAgo: 2, hour: 16.6, stock: 'CINESTILL_800T', swatches: ['#2C4A63', '#C2463A', '#E9B07A', '#101820'], place: 'CHAUNCEY HILL', optics: { focalLength35mm: 26, aperture: 1.6, iso: 800 } },
  { who: 0, daysAgo: 2, hour: 12.1, stock: 'EKTAR_100', swatches: ['#3F7A4B', '#D7C25B', '#9E3B2E', '#1F2B22'], place: 'HORTICULTURE PARK', optics: { focalLength35mm: 24, aperture: 4, iso: 100 } },
  { who: 3, daysAgo: 2, hour: 18.3, stock: 'PORTRA_400', swatches: ['#C98F72', '#EBD3B8', '#7C5B4B', '#3A2E2A'], place: 'WABASH LANDING', optics: { focalLength35mm: 50, aperture: 2, iso: 400 } },
  { who: 1, daysAgo: 1, hour: 15.8, stock: 'LOMO_PURPLE', swatches: ['#7A4E8C', '#D7A2B9', '#2F5E6E', '#1E1828'], place: 'CELERY BOG', optics: { focalLength35mm: 28, aperture: 2.8, iso: 400 } },
  { who: 2, daysAgo: 1, hour: 8.2, stock: 'KODACHROME_64', swatches: ['#B23A2A', '#E2C07A', '#2E5C8A', '#1B1A18'], place: 'GREYHOUSE · W. LAFAYETTE', optics: { focalLength35mm: 26, aperture: 1.8, iso: 64 } },
  { who: 3, daysAgo: 0, hour: 13.5, stock: 'VELVIA_50', swatches: ['#1F6E8C', '#E3A03A', '#B8342C', '#14232B'], place: 'STATE ST', optics: { focalLength35mm: 26, aperture: 1.8, iso: 50 } },
  { who: 0, daysAgo: 0, hour: 16.9, stock: 'SUPERIA_400', swatches: ['#4B7A5E', '#E0D2B0', '#A04D3A', '#22302A'], place: 'PROPHETSTOWN', optics: { focalLength35mm: 28, aperture: 2, iso: 400 } },
];

let sampleCache: Volume[] | null = null;

export function samplePress(now = Date.now()): Volume[] {
  if (sampleCache) return sampleCache;
  const scene = require('../../assets/preview/scene.jpg');
  const cut = require('../../assets/preview/cutout.webp');
  const midnight = new Date(now);
  midnight.setHours(0, 0, 0, 0);
  sampleCache = SAMPLE.map((s, i) => {
    const t = midnight.getTime() - s.daysAgo * 86_400_000 + s.hour * 3_600_000;
    const owner = FRIENDS[s.who];
    const id = `sample-${owner.monogram}-${i}`;
    return {
      id,
      owner,
      date: dayKey(t),
      takenAt: t,
      cutout: cut,
      frame: scene,
      box: { x: 372 / 1600, y: 48 / 900, width: 840 / 1600, height: 800 / 900 },
      swatches: s.swatches,
      stockId: s.stock,
      finish: defaultFinish(FILMS[s.stock], true),
      optics: s.optics,
      place: s.place,
      collectedBy: i % 3 === 0 ? ['JR', 'AV'] : i % 3 === 1 ? ['EL'] : [],
      seed: hashSeed(id),
    };
  });
  return sampleCache;
}

/** Everyone in the press, so empty slots can show who's still out. */
export const PRESS: Owner[] = [ME, ...FRIENDS];
