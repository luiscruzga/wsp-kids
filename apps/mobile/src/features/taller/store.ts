/**
 * Local library of the kid's own games (works offline). Backed by `prefs`
 * (AsyncStorage / localStorage). Games are not stored on the server in this version.
 */
import { useEffect, useSyncExternalStore } from 'react';

import { prefs } from '@/lib/storage';
import { cleanText, LIMITS, normalizeSpec, type GameSpec } from './spec';

export type GameSource = 'manual' | 'plantilla' | 'ia';

export interface SavedGame {
  id: string;
  spec: GameSpec;
  source: GameSource;
  createdAt: string;
  updatedAt: string;
  plays: number;
  best: number;
  stars: number;
}

const KEY = 'taller/games';
export const MAX_GAMES = 40;

interface Data {
  loaded: boolean;
  games: SavedGame[];
}
let data: Data = { loaded: false, games: [] };
const listeners = new Set<() => void>();
const set = (games: SavedGame[], persist = true) => {
  data = { loaded: true, games };
  listeners.forEach((l) => l());
  if (persist) prefs.set(KEY, JSON.stringify(games)).catch(() => {});
};

const str = (v: unknown, def: string) => (typeof v === 'string' && v ? v : def);
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.round(v) : 0);

function revive(raw: unknown): SavedGame[] {
  if (!Array.isArray(raw)) return [];
  const out: SavedGame[] = [];
  for (const g of raw.slice(0, MAX_GAMES)) {
    if (!g || typeof g !== 'object') continue;
    const r = g as Record<string, unknown>;
    if (typeof r.id !== 'string' || !/^[\w-]{1,40}$/.test(r.id)) continue;
    const now = new Date().toISOString();
    out.push({
      id: r.id,
      spec: normalizeSpec(r.spec),
      source: r.source === 'ia' || r.source === 'plantilla' ? r.source : 'manual',
      createdAt: str(r.createdAt, now),
      updatedAt: str(r.updatedAt, now),
      plays: num(r.plays),
      best: num(r.best),
      stars: Math.min(3, num(r.stars)),
    });
  }
  return out;
}

let loading: Promise<void> | null = null;
export function loadTaller(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      let games: SavedGame[] = [];
      try {
        const raw = await prefs.get(KEY);
        games = raw ? revive(JSON.parse(raw)) : [];
      } catch {
        games = [];
      }
      set(games, false);
    })();
  }
  return loading;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTaller(): Data {
  const snap = useSyncExternalStore(subscribe, () => data, () => data);
  useEffect(() => {
    void loadTaller();
  }, []);
  return snap;
}

export const gameById = (id: string | undefined) => (id ? data.games.find((g) => g.id === id) : undefined);
export const isFull = () => data.games.length >= MAX_GAMES;

const newId = () => `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Creates (no id) or updates a game. Returns it, or null when the library is full. */
export function saveGame(spec: GameSpec, opts: { id?: string; source?: GameSource } = {}): SavedGame | null {
  const now = new Date().toISOString();
  const clean = normalizeSpec(spec);
  const existing = gameById(opts.id);
  if (existing) {
    const next: SavedGame = { ...existing, spec: clean, updatedAt: now };
    set([next, ...data.games.filter((g) => g.id !== existing.id)]);
    return next;
  }
  if (isFull()) return null;
  const game: SavedGame = { id: newId(), spec: clean, source: opts.source ?? 'manual', createdAt: now, updatedAt: now, plays: 0, best: 0, stars: 0 };
  set([game, ...data.games]);
  return game;
}

export function duplicateGame(id: string): SavedGame | null {
  const g = gameById(id);
  if (!g) return null;
  return saveGame({ ...g.spec, title: cleanText(`${g.spec.title} 2`, LIMITS.title, g.spec.title) }, { source: g.source });
}

export function deleteGame(id: string) {
  set(data.games.filter((g) => g.id !== id));
}

/** Records a finished run. Returns true when it is a new best score. */
export function recordRun(id: string, score: number, stars: number): boolean {
  const g = gameById(id);
  if (!g) return false;
  const record = score > g.best && g.plays > 0;
  set(data.games.map((x) => (x.id === id ? { ...x, plays: x.plays + 1, best: Math.max(x.best, score), stars: Math.max(x.stars, stars) } : x)));
  return record;
}

/**
 * The spec being played right now. Lets the editor "Probar" an unsaved draft and the hub try a
 * template without writing it to the library first.
 */
let draft: { spec: GameSpec; id?: string } | null = null;
export const setDraft = (spec: GameSpec, id?: string) => {
  draft = { spec: normalizeSpec(spec), id };
};
export const getDraft = () => draft;
