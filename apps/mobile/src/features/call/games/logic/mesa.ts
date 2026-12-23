/**
 * "Juegos de mesa" in a call: hosts any arcade turn-based game (TURN_BASED_GAMES) over the call
 * game protocol. Pure (no React): the host keeps the full turn-based state in `data.state`, kids
 * act with `{ type: 'move', m }`, CPU seats and timed auto steps run in `tick`.
 *
 * Seats: kids present when the game starts (up to the game's max), then CPU bots ("Pandi Bot") up
 * to the chosen count / the game's minimum. A kid who leaves is replaced by a bot until they come
 * back; a kid watching can take a bot's seat with "Unirme".
 */
import type { Outcome, TurnBasedGame } from '@/features/arcade/engine/turn';
import { game as ahorcado } from '@/features/arcade/games/ahorcado/logic';
import { game as batalla } from '@/features/arcade/games/batalla/logic';
import { game as bloques } from '@/features/arcade/games/bloques/logic';
import { game as cuatro } from '@/features/arcade/games/cuatro/logic';
import { game as damas } from '@/features/arcade/games/damas/logic';
import { game as gato } from '@/features/arcade/games/gato/logic';
import { game as guerra } from '@/features/arcade/games/guerra/logic';
import { game as laultima } from '@/features/arcade/games/laultima/logic';
import { game as memorice, type MemoState } from '@/features/arcade/games/memorice/logic';
import { game as naval } from '@/features/arcade/games/naval/logic';
import { game as ocholocos } from '@/features/arcade/games/ocholocos/logic';
import { game as rompehielos } from '@/features/arcade/games/rompehielos/logic';
import { game as spider } from '@/features/arcade/games/spider/logic';
import { game as timbiriche } from '@/features/arcade/games/timbiriche/logic';
import { game as tuercas } from '@/features/arcade/games/tuercas/logic';
import { CPU_NAMES, PLAYER_COLORS, PLAYER_EMOJIS } from '@/features/arcade/players';
import type { Difficulty, PlayerProfile } from '@/features/arcade/types';
import { palette } from '@/theme/tokens';
import type { GameDef, GameSession } from '../types';
import { isObserverId } from '../util';

/* eslint-disable @typescript-eslint/no-explicit-any */
type AnyGame = TurnBasedGame<any, any>;

/** Same ids as `TURN_BASED_GAMES` (logic only, so this file stays free of React Native). */
export const TABLETOP: Record<string, AnyGame> = { rompehielos, laultima, tuercas, bloques, spider, naval, batalla, gato, cuatro, timbiriche, damas, memorice, ocholocos, guerra, ahorcado };
export const TABLETOP_IDS = Object.keys(TABLETOP);

/** Extra redaction for games whose own `viewFor` doesn't hide what a call needs hidden. */
const EXTRA_VIEW: Record<string, (state: any, seat: number) => any> = {
  // Memorice keeps every card face in the state: hide the ones that aren't face up.
  memorice: (s: MemoState) => ({ ...s, cards: s.cards.map((c, i) => (s.peek || s.owner[i] >= 0 || s.flipped.includes(i) || s.hint?.includes(i) ? c : -1)) }),
};

/** Seat index used to compute the public view (no seat sees its secrets). */
export const OBSERVER_SEAT = 999;

export interface MesaSeat {
  /** Kid identity; null for a bot seat. */
  id: string | null;
  /** Played by the computer now (bot seat, or a kid who left). */
  cpu: boolean;
  /** Name for bots (kids' names come from the call). */
  name: string;
}

export interface MesaData {
  tb: string;
  difficulty: Difficulty;
  variant?: string;
  seats: MesaSeat[];
  /** Turn-based state: full on the host, redacted per viewer elsewhere. */
  state: unknown;
  seed: number;
  moves: number;
  /** Host clock when the pending CPU move / auto step should run. */
  dueAt: number | null;
  /** Key of the pending auto step: while it doesn't change, the deadline stays (e.g. a 30 s turn). */
  autoKey?: string | null;
  result: Outcome | null;
  /** Seat that made the last move (for a little UI nudge). */
  lastBy: number | null;
}

export interface MesaOpts {
  tb: string;
  /** Extra bot seats on top of the kids (clamped to the game's limits). */
  bots?: number;
  difficulty?: Difficulty;
  variant?: string;
  /** Display names by identity, so name-dependent texts ("Palabra de Sofi") read well. */
  names?: Record<string, string>;
  /** Kids to seat, in seat order (default: everyone present, the host first). */
  seat?: string[];
}

export function isMesaOpts(o: unknown): o is MesaOpts {
  return !!o && typeof o === 'object' && typeof (o as MesaOpts).tb === 'string' && (o as MesaOpts).tb in TABLETOP;
}

/** Profiles for `initialState` and the Board (kid names resolved by the caller). */
export function seatProfiles(seats: MesaSeat[], nameOf: (id: string) => string): PlayerProfile[] {
  return seats.map((s, i) => ({
    name: s.id ? nameOf(s.id) : s.name,
    emoji: s.id ? PLAYER_EMOJIS[i % PLAYER_EMOJIS.length] : '🤖',
    color: PLAYER_COLORS[i % PLAYER_COLORS.length],
    cpu: s.cpu,
  }));
}

export const seatOf = (d: MesaData, id: string | null | undefined) => (id ? d.seats.findIndex((s) => s.id === id) : -1);

/** Seat counts for a game and a number of kids: who plays and how many bots. */
export function planSeats(tb: string, kids: number, bots: number): { kids: number; bots: number } {
  const g = TABLETOP[tb];
  const k = Math.min(kids, g.maxPlayers);
  const b = Math.max(g.minPlayers - k, Math.min(bots, g.maxPlayers - k), 0);
  return { kids: k, bots: b };
}

/** Recomputes the pending timer after a state change. */
function schedule(d: MesaData, now: number): number | null {
  const g = TABLETOP[d.tb];
  if (g.outcome(d.state)) return null;
  const cp = g.currentPlayer(d.state);
  // a bot's turn: the bot plays (its turn timer would otherwise win and it never moves)
  if (cp >= 0 && d.seats[cp]?.cpu) {
    d.autoKey = null;
    return now + (g.cpuDelayMs ?? 650);
  }
  const auto = g.autoStep?.(d.state);
  if (!auto) {
    d.autoKey = null;
    return null;
  }
  if (auto.key && auto.key === d.autoKey && d.dueAt !== null) return d.dueAt;
  d.autoKey = auto.key ?? null;
  return now + auto.delayMs;
}

/** Every kid at the table is out while bots keep playing (they may end it now with a random bot winner). */
export function kidsOut(d: MesaData): boolean {
  const g = TABLETOP[d.tb];
  if (!g.isOut || d.result || g.outcome(d.state)) return false;
  const kids = d.seats.map((x, i) => (x.cpu ? -1 : i)).filter((i) => i >= 0);
  return kids.length > 0 && d.seats.some((x) => x.cpu) && kids.every((i) => g.isOut!(d.state, i));
}

function withState(s: GameSession<MesaData>, state: unknown, by: number | null, now: number, forced?: Outcome): GameSession<MesaData> {
  const g = TABLETOP[s.data.tb];
  const d: MesaData = { ...s.data, state, moves: s.data.moves + 1, lastBy: by };
  const out = forced ?? g.outcome(state);
  d.dueAt = forced ? null : schedule(d, now);
  if (!out) return { ...s, data: d };
  d.result = out;
  const scores = { ...s.scores };
  d.seats.forEach((seat, i) => {
    if (seat.id) scores[seat.id] = out.scores?.[i] ?? (out.winners.includes(i) ? 1 : 0);
  });
  const winners = out.winners.map((i) => d.seats[i]?.id).filter((x): x is string => !!x);
  return { ...s, data: d, scores, over: true, winners };
}

export const mesa: GameDef<MesaData> = {
  id: 'mesa',
  title: 'Juegos de mesa',
  emoji: '🎲',
  color: palette.sky,
  minPlayers: 1,
  blurb: 'Gato, 4 en línea, cartas y más, por turnos en la llamada.',
  rules: ['Cada uno juega desde su teléfono cuando le toca.', 'Si faltan jugadores, Pandi Bot completa la mesa.', 'Tus cartas solo las ves tú. 🤫'],
  voiceOk: true,
  stage: true,
  init(present, ctx, raw) {
    const o: MesaOpts = isMesaOpts(raw) ? raw : { tb: 'gato' };
    const g = TABLETOP[o.tb];
    const order = (o.seat ?? present).filter((id) => present.includes(id) && !isObserverId(id));
    const plan = planSeats(o.tb, order.length, o.bots ?? 0);
    const kids = order.slice(0, plan.kids);
    const seats: MesaSeat[] = [
      ...kids.map((id) => ({ id, cpu: false, name: '' })),
      ...Array.from({ length: plan.bots }, (_, i) => ({ id: null, cpu: true, name: CPU_NAMES[i % CPU_NAMES.length] })),
    ];
    const seed = Math.floor(ctx.rand() * 2 ** 31);
    const difficulty = o.difficulty ?? 'normal';
    const state = g.initialState(seatProfiles(seats, (id) => o.names?.[id] ?? 'Amigo'), seed, { difficulty, variant: o.variant });
    const d: MesaData = { tb: o.tb, difficulty, variant: o.variant, seats, state, seed, moves: 0, dueAt: null, result: null, lastBy: null };
    d.dueAt = schedule(d, ctx.now);
    return { data: d, players: kids };
  },
  reduce(s, a, ctx) {
    const d = s.data;
    const g = TABLETOP[d.tb];
    if (a.type === 'sys:left') {
      const i = seatOf(d, a.from);
      if (i < 0 || d.seats[i].cpu || s.over) return s;
      const seats = d.seats.map((x, j) => (j === i ? { ...x, cpu: true } : x));
      const nd = { ...d, seats, state: g.setCpu?.(d.state, i, true) ?? d.state };
      return { ...s, data: { ...nd, dueAt: schedule(nd, ctx.now) } };
    }
    if (a.type === 'sys:join') {
      if (s.over || isObserverId(a.from)) return s;
      let i = seatOf(d, a.from);
      if (i >= 0 && !d.seats[i].cpu) return s;
      if (i < 0) i = d.seats.findIndex((x) => x.id === null); // take a bot's seat
      if (i < 0) return s;
      const seats = d.seats.map((x, j) => (j === i ? { id: a.from, cpu: false, name: '' } : x));
      const nd = { ...d, seats, state: g.setCpu?.(d.state, i, false) ?? d.state };
      return {
        ...s,
        players: s.players.includes(a.from) ? s.players : [...s.players, a.from],
        scores: { ...s.scores, [a.from]: s.scores[a.from] ?? 0 },
        data: { ...nd, dueAt: schedule(nd, ctx.now) },
      };
    }
    if (a.type === 'finish') {
      const seat = seatOf(d, a.from);
      if (s.over || seat < 0 || d.seats[seat].cpu || !kidsOut(d)) return s;
      const g2 = TABLETOP[d.tb];
      const bots = d.seats.map((x, i) => (x.cpu && !g2.isOut!(d.state, i) ? i : -1)).filter((i) => i >= 0);
      const winner = bots[Math.floor(ctx.rand() * bots.length)] ?? 0;
      const ranking = [winner, ...d.seats.map((_, i) => i).filter((i) => i !== winner)];
      return withState(s, d.state, null, ctx.now, { winners: [winner], ranking, summary: `${d.seats[winner].name} ganó por sorteo 🎲` });
    }
    if (a.type !== 'move' || s.over) return s;
    const seat = seatOf(d, a.from);
    if (seat < 0 || d.seats[seat].cpu || a.m === undefined) return s;
    const next = g.reduce(d.state, a.m, seat);
    if (next === d.state) return s;
    return withState(s, next, seat, ctx.now);
  },
  tick(s, ctx) {
    const d = s.data;
    if (s.over || d.dueAt === null || ctx.now < d.dueAt) return s;
    const g = TABLETOP[d.tb];
    const cp = g.currentPlayer(d.state);
    const auto = cp >= 0 && d.seats[cp]?.cpu ? null : g.autoStep?.(d.state);
    if (auto) {
      const next = g.reduce(d.state, auto.action, -1);
      return next === d.state ? { ...s, data: { ...d, dueAt: null } } : withState(s, next, null, ctx.now);
    }
    if (cp < 0 || !d.seats[cp]?.cpu) return { ...s, data: { ...d, dueAt: null } };
    const move = g.cpuMove(d.state, d.difficulty, d.seed + d.moves * 7919);
    const next = move === null ? d.state : g.reduce(d.state, move, cp);
    return next === d.state ? { ...s, data: { ...d, dueAt: null } } : withState(s, next, cp, ctx.now);
  },
  viewFor(s, viewer) {
    const d = s.data;
    const g = TABLETOP[d.tb];
    const seat = seatOf(d, viewer);
    const at = seat >= 0 ? seat : OBSERVER_SEAT;
    let state = g.viewFor ? g.viewFor(d.state, at) : d.state;
    if (EXTRA_VIEW[d.tb]) state = EXTRA_VIEW[d.tb](state, at);
    return { ...s, data: { ...d, state } };
  },
  restartOpts(s) {
    const d = s.data;
    return { tb: d.tb, difficulty: d.difficulty, variant: d.variant, bots: d.seats.filter((x) => x.id === null).length, seat: d.seats.flatMap((x) => (x.id ? [x.id] : [])) } satisfies MesaOpts;
  },
};
