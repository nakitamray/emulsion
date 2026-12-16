import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

import type { Optics } from '../../modules/emulsion-optics';
import type { FilmStockId, Finish, Smear } from '../color';
import type { DevelopedFrame } from './develop';

export interface Owner {
  /** Short lowercase name shown on photos, e.g. "you", "mo". */
  name: string;
  self: boolean;
}

/** One person's photo for one day. */
export interface Entry {
  id: string;
  owner: Owner;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  takenAt: number;
  frame: string;
  cutout: string | null;
  box: DevelopedFrame['box'];
  swatches: string[];
  smear: Smear;
  stockId: FilmStockId;
  finish: Finish;
  optics: Optics;
  place: string | null;
}

/** Everyone's photos for one calendar day. */
export interface Day {
  date: string;
  entries: Entry[];
}

const KEY = 'emulsion.entries.v2';

export const ME: Owner = { name: 'you', self: true };

export function dayKey(t: number): string {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function parseDay(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

async function keep(uri: string | null, id: string, tag: string): Promise<string | null> {
  if (!uri || Platform.OS === 'web') return uri;
  const dir = new Directory(Paths.document, 'entries');
  dir.create({ idempotent: true, intermediates: true });
  const ext = uri.split('.').pop()?.split('?')[0] ?? 'jpg';
  const dest = new File(dir, `${id}-${tag}.${ext}`);
  if (dest.exists) dest.delete();
  await new File(uri).copy(dest);
  return dest.uri;
}

export async function loadEntries(): Promise<Entry[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Entry[]) : [];
  } catch {
    return [];
  }
}

/**
 * Files a developed photo under the day it was taken. One photo a day:
 * filing another for the same day replaces it.
 */
export async function saveEntry(dev: DevelopedFrame, stockId: FilmStockId, finish: Finish): Promise<Entry> {
  const date = dayKey(dev.takenAt);
  const id = `${date}-${Date.now().toString(36)}`;
  const entry: Entry = {
    id,
    owner: ME,
    date,
    takenAt: dev.takenAt,
    frame: (await keep(dev.frameUri, id, 'frame')) ?? dev.frameUri,
    cutout: await keep(dev.cutoutUri, id, 'cut'),
    box: dev.box,
    swatches: dev.swatches,
    smear: dev.smear,
    stockId,
    finish,
    optics: dev.optics,
    place: dev.place,
  };
  const all = await loadEntries();
  const replaced = all.filter((e) => e.date === date && e.owner.self);
  for (const old of replaced) removeFiles(old);
  const kept = all.filter((e) => !(e.date === date && e.owner.self));
  kept.push(entry);
  await AsyncStorage.setItem(KEY, JSON.stringify(kept));
  return entry;
}

export async function deleteEntry(id: string): Promise<void> {
  const all = await loadEntries();
  const gone = all.find((e) => e.id === id);
  if (gone) removeFiles(gone);
  await AsyncStorage.setItem(KEY, JSON.stringify(all.filter((e) => e.id !== id)));
}

function removeFiles(e: Entry) {
  if (Platform.OS === 'web') return;
  for (const uri of [e.frame, e.cutout]) {
    try {
      if (uri) {
        const f = new File(uri);
        if (f.exists) f.delete();
      }
    } catch {
      // A missing file is already gone.
    }
  }
}

/** Groups entries into days, newest day first. */
export function groupDays(entries: Entry[]): Day[] {
  const by = new Map<string, Entry[]>();
  for (const e of entries) {
    const list = by.get(e.date) ?? [];
    list.push(e);
    by.set(e.date, list);
  }
  return [...by.entries()]
    .map(([date, list]) => ({ date, entries: list.sort((a, b) => Number(b.owner.self) - Number(a.owner.self) || a.takenAt - b.takenAt) }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];

export function monthName(m: number): string {
  return MONTHS[m];
}

/** "tuesday 16" */
export function dayLabel(date: string): string {
  const d = parseDay(date);
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()}`;
}

/** "tue 16" */
export function shortDayLabel(date: string): string {
  const d = parseDay(date);
  return `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()}`;
}

/** "21:40" */
export function clock(t: number): string {
  const d = new Date(t);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
