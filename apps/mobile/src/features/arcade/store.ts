/**
 * Local persistence for the Arcade (works fully offline): stats/best scores, settings,
 * player profiles and in-progress saves. Backed by `prefs` (AsyncStorage / localStorage).
 */
import { useEffect, useSyncExternalStore } from 'react';

import { prefs } from '@/lib/storage';
import { defaultPlayers } from './players';
import type { GameResult, PlayerProfile } from './types';

export interface GameStats {
  plays: number;
  wins: number;
  /** Best score (higher) or best time in seconds (lower) per "difficulty/variant" key. */
  best: Record<string, number>;
  stars: number;
  lastKey?: string;
}

export interface ArcadeSettings {
  sound: boolean;
  haptics: boolean;
}

interface ArcadeData {
  loaded: boolean;
  stats: Record<string, GameStats>;
  settings: ArcadeSettings;
  players: PlayerProfile[] | null;
  /** gameIds with an in-progress save. */
  saved: Record<string, boolean>;
}

const KEY_STATS = 'arcade/stats';
const KEY_SETTINGS = 'arcade/settings';
const KEY_PLAYERS = 'arcade/players';
const KEY_SAVED = 'arcade/saved';
const saveKey = (gameId: string) => `arcade/save/${gameId}`;

let data: ArcadeData = { loaded: false, stats: {}, settings: { sound: true, haptics: true }, players: null, saved: {} };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const set = (patch: Partial<ArcadeData>) => {
  data = { ...data, ...patch };
  emit();
};

async function readJSON<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await prefs.get(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
const writeJSON = (key: string, value: unknown) => prefs.set(key, JSON.stringify(value)).catch(() => {});

let loading: Promise<void> | null = null;
export function loadArcade(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      const [stats, settings, players, saved] = await Promise.all([
        readJSON<Record<string, GameStats>>(KEY_STATS, {}),
        readJSON<ArcadeSettings>(KEY_SETTINGS, data.settings),
        readJSON<PlayerProfile[] | null>(KEY_PLAYERS, null),
        readJSON<Record<string, boolean>>(KEY_SAVED, {}),
      ]);
      set({ loaded: true, stats, settings: { ...data.settings, ...settings }, players, saved });
    })();
  }
  return loading;
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useArcade(): ArcadeData {
  const snap = useSyncExternalStore(subscribe, () => data, () => data);
  useEffect(() => {
    loadArcade();
  }, []);
  return snap;
}

export function getSettings(): ArcadeSettings {
  return data.settings;
}

export function setSettings(patch: Partial<ArcadeSettings>) {
  const settings = { ...data.settings, ...patch };
  set({ settings });
  writeJSON(KEY_SETTINGS, settings);
}

export function savePlayers(players: PlayerProfile[]) {
  const humans = players.filter((p) => !p.cpu).slice(0, 4);
  const merged = [...humans, ...defaultPlayers().slice(humans.length)].map((p) => ({ name: p.name, emoji: p.emoji, color: p.color }));
  set({ players: merged });
  writeJSON(KEY_PLAYERS, merged);
}

export const statKey = (difficulty: string, variant?: string) => `${difficulty}${variant ? `/${variant}` : ''}`;

/** Records a finished game. Returns true when it is a new record. */
export function recordResult(gameId: string, key: string, r: GameResult, scoring: 'score' | 'time' | 'wins' = 'score'): boolean {
  const prev: GameStats = data.stats[gameId] ?? { plays: 0, wins: 0, best: {}, stars: 0 };
  const next: GameStats = { ...prev, best: { ...prev.best }, plays: prev.plays + 1, lastKey: key };
  if (r.won) next.wins += 1;
  if (r.stars !== undefined) next.stars = Math.max(prev.stars, r.stars);
  let record = false;
  const value = scoring === 'time' ? (r.won ? r.time : undefined) : r.score;
  if (value !== undefined && scoring !== 'wins') {
    const old = prev.best[key];
    const better = old === undefined || (scoring === 'time' ? value < old : value > old);
    if (better) {
      next.best[key] = value;
      record = old !== undefined || value > 0;
    }
  }
  const stats = { ...data.stats, [gameId]: next };
  set({ stats });
  writeJSON(KEY_STATS, stats);
  return record;
}

export async function loadSave<T = unknown>(gameId: string): Promise<T | null> {
  return readJSON<T | null>(saveKey(gameId), null);
}

export function writeSave(gameId: string, state: unknown | null) {
  const has = state !== null && state !== undefined;
  if (has) writeJSON(saveKey(gameId), state);
  else prefs.del(saveKey(gameId)).catch(() => {});
  if (!!data.saved[gameId] !== has) {
    const saved = { ...data.saved };
    if (has) saved[gameId] = true;
    else delete saved[gameId];
    set({ saved });
    writeJSON(KEY_SAVED, saved);
  }
}

/** Last setup choices per game (mode, difficulty, variant, player count). */
export interface LastSetup {
  mode: string;
  difficulty: string;
  variant?: string;
  count?: number;
  extra?: Record<string, string>;
}
export function loadLast(gameId: string): Promise<LastSetup | null> {
  return readJSON<LastSetup | null>(`arcade/last/${gameId}`, null);
}
export function saveLast(gameId: string, last: LastSetup) {
  writeJSON(`arcade/last/${gameId}`, last);
}
