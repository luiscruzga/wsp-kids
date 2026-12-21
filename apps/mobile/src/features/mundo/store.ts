/**
 * Mundo Pandi: local persistence (works fully offline). The index of worlds, each world's
 * blocks and its cover picture live in `prefs` (AsyncStorage / localStorage).
 */
import { useEffect, useSyncExternalStore } from 'react';

import { prefs } from '@/lib/storage';

import { newWorld, serialize, START_SIZES, type WorldSize } from './logic';

export const MAX_WORLDS = 12;
export const MAX_NAME = 24;

export interface WorldMeta {
  id: string;
  name: string;
  updatedAt: number;
  blocks: number;
}

interface MundoData {
  loaded: boolean;
  worlds: WorldMeta[];
  /** id → PNG data URL of the cover. */
  thumbs: Record<string, string>;
  /** Highest level seen for this kid (keeps unlocks while offline). */
  level: number;
}

const KEY_INDEX = 'mundo/index';
const KEY_LEVEL = 'mundo/level';
const worldKey = (id: string) => `mundo/world/${id}`;
const thumbKey = (id: string) => `mundo/thumb/${id}`;

let data: MundoData = { loaded: false, worlds: [], thumbs: {}, level: 1 };
const listeners = new Set<() => void>();
const set = (patch: Partial<MundoData>) => {
  data = { ...data, ...patch };
  listeners.forEach((l) => l());
};
const write = (key: string, value: string) => prefs.set(key, value).catch(() => {});
const saveIndex = () => write(KEY_INDEX, JSON.stringify(data.worlds));

let loading: Promise<void> | null = null;
export function loadMundo(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      let worlds: WorldMeta[] = [];
      let level = 1;
      try {
        const raw = await prefs.get(KEY_INDEX);
        const v = raw ? (JSON.parse(raw) as WorldMeta[]) : [];
        if (Array.isArray(v)) worlds = v.filter((w) => w && typeof w.id === 'string' && typeof w.name === 'string');
        level = Math.max(1, Number(await prefs.get(KEY_LEVEL)) || 1);
      } catch {
        /* first time or storage unavailable */
      }
      const thumbs: Record<string, string> = {};
      await Promise.all(
        worlds.map(async (w) => {
          try {
            const t = await prefs.get(thumbKey(w.id));
            if (t) thumbs[w.id] = t;
          } catch {
            /* no cover */
          }
        }),
      );
      set({ loaded: true, worlds, thumbs, level });
    })();
  }
  return loading;
}

export function useMundo(): MundoData {
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => data,
    () => data,
  );
  useEffect(() => {
    void loadMundo();
  }, []);
  return snap;
}

export const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

/**
 * New local world. `size` = the meadow it starts with (it grows as the kid builds); `serialized`
 * = blocks to start with (a remix or a world made behind a portal).
 */
export function createWorld(name: string, opts: { size?: WorldSize; serialized?: string; blocks?: number } = {}): string | null {
  if (data.worlds.length >= MAX_WORLDS) return null;
  const id = `w${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  set({ worlds: [{ id, name: cleanName(name) || 'Mi mundo', updatedAt: Date.now(), blocks: opts.blocks ?? 0 }, ...data.worlds] });
  void saveIndex();
  void write(worldKey(id), opts.serialized ?? serialize(newWorld(START_SIZES[opts.size ?? 'grande'])));
  return id;
}

/** Current local worlds (outside React). */
export const worldsNow = () => data.worlds;

export function renameWorld(id: string, name: string) {
  const clean = cleanName(name);
  if (!clean) return;
  set({ worlds: data.worlds.map((w) => (w.id === id ? { ...w, name: clean } : w)) });
  void saveIndex();
}

export function deleteWorld(id: string) {
  const thumbs = { ...data.thumbs };
  delete thumbs[id];
  set({ worlds: data.worlds.filter((w) => w.id !== id), thumbs });
  void saveIndex();
  prefs.del(worldKey(id)).catch(() => {});
  prefs.del(thumbKey(id)).catch(() => {});
}

export async function readWorld(id: string): Promise<string | null> {
  try {
    return await prefs.get(worldKey(id));
  } catch {
    return null;
  }
}

/** Saves the blocks (and the cover when given) and moves the world to the top of the list. */
export function saveWorld(id: string, serialized: string, blocks: number, thumb?: string) {
  const meta = data.worlds.find((w) => w.id === id);
  if (!meta) return;
  const patch: Partial<MundoData> = { worlds: [{ ...meta, blocks, updatedAt: Date.now() }, ...data.worlds.filter((w) => w.id !== id)] };
  if (thumb) patch.thumbs = { ...data.thumbs, [id]: thumb };
  set(patch);
  void saveIndex();
  void write(worldKey(id), serialized);
  if (thumb) void write(thumbKey(id), thumb);
}

export function rememberLevel(level: number) {
  if (level <= data.level) return;
  set({ level });
  void write(KEY_LEVEL, String(level));
}
