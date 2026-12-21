/**
 * Arena ("fiesta") games that can be played live in a call. Pure: only the deterministic sims,
 * no React Native, so the host runner and the checks can run in Node. The Scenes come from
 * `features/arcade/realtime.ts` (same ids).
 */
import type { ArenaEvent, ArenaHud, PlayerInput, RealtimeOptions } from '@/features/arcade/engine/arena';
import * as empujones from '@/features/arcade/games/empujones/sim';
import * as equipos from '@/features/arcade/games/equipos/sim';
import { TEAMS } from '@/features/arcade/games/equipos/teams';
import * as monedas from '@/features/arcade/games/monedas/sim';
import * as pelota from '@/features/arcade/games/pelota/sim';
import * as pintapiso from '@/features/arcade/games/pintapiso/sim';
import type { Difficulty, PlayerProfile } from '@/features/arcade/types';
import { palette } from '@/theme/tokens';

export interface RtSim<S = unknown> {
  init(players: PlayerProfile[], seed: number, opts: RealtimeOptions): S;
  step(s: S, inputs: PlayerInput[], dt: number): S;
  bot(s: S, i: number, d: Difficulty): PlayerInput;
  isOver(s: S): boolean;
  ranking(s: S): number[];
  hud(s: S): ArenaHud;
  drainEvents(s: S): ArenaEvent[];
  pack(s: S, out: number[]): void;
}

export interface RtEntry {
  id: string;
  title: string;
  emoji: string;
  color: string;
  blurb: string;
  rules: string[];
  action: { label: string; emoji: string };
  /** Sprite slots of the packed buffer (≤ 255: the wire format uses one byte per slot). */
  slots: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sim: RtSim<any>;
  /** Kids that can play at once (the rest watch and can take a bot's seat). */
  maxKids: number;
  teams?: { name: string; emoji: string; color: string }[];
  /** Seats and teams for `kids` seated kids. Default: 4 seats, everyone for themselves. */
  arrange?(kids: number, size?: string): { seats: number; teams?: number[] };
}

export const RT_GAMES: Record<string, RtEntry> = {
  equipos: {
    id: 'equipos',
    title: 'Equipos del bambú',
    emoji: '🎋',
    color: palette.lime,
    blurb: 'Hasta 8 amigos por equipos: lleven el bambú a su base.',
    rules: ['Recoge bambú 🎋 (hasta 3) y llévalo a la base de tu equipo.', 'Embiste 💨 a un rival para que suelte lo que lleva.', 'El brote dorado 🌟 da 2 puntos al tiro.'],
    action: { label: 'Embestir', emoji: '💨' },
    slots: equipos.SLOTS,
    sim: equipos,
    maxKids: equipos.MAX_PLAYERS,
    teams: TEAMS,
    arrange: (kids, size) => equipos.arrange(kids, size === '3' || size === '4' || size === '3x2' ? size : '2', 'mezclados'),
  },
  empujones: {
    id: 'empujones',
    title: 'Empujones en la isla',
    emoji: '🏝️',
    color: palette.sky,
    blurb: 'Empuja a los demás fuera de la isla. ¡El último gana!',
    rules: ['Muévete con el control y empuja con 💨.', 'Si te caes al agua, quedas fuera de la ronda.'],
    action: { label: 'Empujar', emoji: '💨' },
    slots: empujones.SLOTS,
    sim: empujones,
    maxKids: 4,
  },
  monedas: {
    id: 'monedas',
    title: 'Lluvia de monedas',
    emoji: '🪙',
    color: palette.sunshine,
    blurb: 'Junta monedas y esquiva las piedras.',
    rules: ['Recoge monedas 🪙 y diamantes 💎.', 'Mira las sombras: las piedras 🪨 te marean.', 'Embiste ⚡ para quitar monedas.'],
    action: { label: 'Embestir', emoji: '⚡' },
    slots: monedas.SLOTS,
    sim: monedas,
    maxKids: 4,
  },
  pelota: {
    id: 'pelota',
    title: 'Pelota loca',
    emoji: '🏓',
    color: palette.grape,
    blurb: 'Cada uno cuida un lado de la cancha.',
    rules: ['Mueve tu paleta para que la pelota no entre por tu lado.', 'Toca 💥 justo antes de pegarle para un golpe fuerte.'],
    action: { label: 'Golpe fuerte', emoji: '💥' },
    slots: pelota.SLOTS,
    sim: pelota,
    maxKids: 4,
  },
  pintapiso: {
    id: 'pintapiso',
    title: 'Pinta el piso',
    emoji: '🎨',
    color: palette.bubblegum,
    blurb: 'Pinta más baldosas que nadie.',
    rules: ['Camina para pintar el piso de tu color.', 'Toca 🎨 para salpicar alrededor.'],
    action: { label: 'Salpicar', emoji: '🎨' },
    slots: pintapiso.SLOTS,
    sim: pintapiso,
    maxKids: 4,
  },
};
export const RT_IDS = Object.keys(RT_GAMES);

export function rtLayout(rt: string, kids: number, size?: string): { seats: number; teams: number[] | null } {
  const e = RT_GAMES[rt];
  const a = e?.arrange?.(Math.max(1, kids), size);
  return { seats: a?.seats ?? 4, teams: a?.teams ?? null };
}
