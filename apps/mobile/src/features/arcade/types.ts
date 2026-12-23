/**
 * Arcade: offline mini-games. Shared types.
 *
 * Every game is a `GameDef` in `registry.ts`. The player screen (`/app/arcade/[game]`)
 * shows the setup sheet, mounts `def.component` with a `GameProps` and handles pause,
 * results, best scores and saved games. Turn-based games are built with
 * `engine/turn.tsx` (pure reducer + board UI) and real-time arena games with
 * `engine/arena.tsx` (fixed-step simulation + renderer), so both can later be synced
 * over a call data channel.
 */
import type { ComponentType } from 'react';

import type { SfxName } from './fx/recipes';

export type Category = 'puzzle' | 'cartas' | 'tablero' | 'arcade' | 'fiesta';
/** solo: one kid · vs-cpu: one kid vs Pandi bots · turnos: several kids sharing the device · local-multi: several kids at once (split controls). */
export type GameMode = 'solo' | 'turnos' | 'vs-cpu' | 'local-multi';
export type Difficulty = 'facil' | 'normal' | 'dificil';

export interface PlayerProfile {
  name: string;
  emoji: string;
  color: string;
  /** Controlled by the computer. */
  cpu?: boolean;
}

export interface GameSetup {
  mode: GameMode;
  players: PlayerProfile[];
  difficulty: Difficulty;
  /** Game-specific option chosen in the setup sheet (board size, word theme…). */
  variant?: string;
  /** Extra setup choices by option id (see `GameDef.options`), e.g. { size: '3', mix: 'juntos' }. */
  extra?: Record<string, string>;
  seed: number;
}

export interface GameResult {
  /** Higher is better unless the game's `scoring` is 'time'. */
  score?: number;
  /** Seconds (for `scoring: 'time'`). */
  time?: number;
  /** 0–3 stars. */
  stars?: number;
  /** The local kid won (solo / vs-cpu). */
  won?: boolean;
  /** Player indices ordered from 1st place; ties allowed via `tied`. */
  ranking?: number[];
  draw?: boolean;
  /** Short line under the result title ("¡Resolviste el sudoku en 04:12!"). */
  summary?: string;
}

export type HapticKind = 'select' | 'light' | 'medium' | 'heavy' | 'success' | 'warning';

export interface Fx {
  tap(): void;
  good(): void;
  bad(): void;
  win(): void;
  bump(): void;
  /** Any synthesized sound ('flip', 'whoosh', 'match', 'coin', 'jump', 'n0'…'n11'…). `pitch` > 1 = higher. */
  play(name: SfxName, opts?: { pitch?: number; volume?: number }): void;
  haptic(kind: HapticKind): void;
}

export interface GameProps {
  setup: GameSetup;
  /** Saved in-progress state when the kid taps "Continuar". */
  resume?: unknown;
  /** Persist in-progress state (null clears it). Only for `savable` games. */
  onSave: (state: unknown | null) => void;
  onFinish: (result: GameResult) => void;
  paused: boolean;
  fx: Fx;
  reducedMotion: boolean;
}

export interface Option<T extends string = string> {
  value: T;
  label: string;
}

export interface GameDef {
  id: string;
  title: string;
  /** One-liner for the hub card. */
  tagline: string;
  emoji: string;
  /** Candy color (from `palette`) used as the card block. */
  color: string;
  category: Category;
  modes: GameMode[];
  minPlayers: number;
  maxPlayers: number;
  rules: string[];
  component: ComponentType<GameProps>;
  /** Show the difficulty picker (default: when the game has a CPU mode). 'bots': only when playing against them. */
  difficulty?: boolean | 'bots';
  variants?: { label: string; options: Option[]; default: string };
  /** More setup choices besides `variants` (team size, how teams are made…). Chosen values land in `GameSetup.extra[id]`. */
  options?: { id: string; label: string; options: Option[]; default: string; hint?: string }[];
  /** How the hub shows the best result. */
  scoring?: 'score' | 'time' | 'wins';
  savable?: boolean;
  /** Arena games: prefers landscape and a dark stage. */
  arena?: boolean;
  /** Turn-based/realtime logic id that can be synced in calls (see turn-based.ts / realtime.ts). */
  networkable?: 'turn' | 'realtime';
  /** 'auto' (default): fx.good/bad/win also spawn sparkles, combo and shakes at the touch point. 'manual': real-time games call `juice` themselves. */
  juice?: 'auto' | 'manual';
  /** Shows a "Nuevo" badge in the hub. */
  isNew?: boolean;
  /** Has its own animated characters (hub filter + animated thumbnail). */
  thumb?: ComponentType<{ size: number; reducedMotion: boolean }>;
}
