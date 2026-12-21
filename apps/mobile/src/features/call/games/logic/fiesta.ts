/**
 * "Fiesta en vivo": the arcade arena games (Equipos del bambú, Empujones, Monedas…) played live
 * in a call by up to 8 friends. Pure reducer for the LOBBY/ROUND bookkeeping only: seats, teams,
 * countdown, rounds won and the podium travel as a normal (reliable) call-game session.
 *
 * The 60 fps part does not go through this reducer: while `phase` is 'countdown' or 'play' the
 * host runs the sim (rt/host.ts) and streams frames on the unreliable `pandi-rt` topic; guests
 * send their joystick there too (see ui/FiestaStage.tsx). The host reports each round's result
 * with `rt:round`.
 *
 * Seats: kids present when the game starts (up to the game's max) and bots for the rest. A kid
 * who leaves is replaced by a bot until they come back; a kid watching can take a bot's seat.
 * If the host leaves, the next kid takes over and the round starts again (the sim left with the
 * host), keeping the rounds already won.
 */
import { CPU_NAMES } from '@/features/arcade/players';
import type { Difficulty } from '@/features/arcade/types';
import { palette } from '@/theme/tokens';
import { RT_GAMES, rtLayout } from '../rt/sims';
import type { GameDef, GameSession } from '../types';
import { isObserverId } from '../util';

export type FiestaPhase = 'lobby' | 'countdown' | 'play' | 'roundEnd';
export const COUNTDOWN_MS = 3600;
export const ROUND_END_MS = 2800;
/** A round that never reports back (host stuck in the background) is restarted after this. */
export const ROUND_TIMEOUT_MS = 200_000;
export const TEAM_SIZES = ['2', '3', '4', '3x2'] as const;

export interface FiestaSeat {
  /** Kid identity; null for a bot seat. */
  id: string | null;
  /** Played by the computer now (bot seat, or a kid who left). */
  cpu: boolean;
  /** Name for bots (kids' names come from the call). */
  name: string;
}

export interface FiestaData {
  rt: string;
  difficulty: Difficulty;
  rounds: number;
  /** Team size choice ('2' | '3' | '4' | '3x2') for team games. */
  size: string;
  seats: FiestaSeat[];
  /** Team of each seat (team games), else null. */
  teams: number[] | null;
  phase: FiestaPhase;
  seed: number;
  /** Host clock when play starts (countdown) / when the round started (play). */
  startAt: number | null;
  /** Host clock when the next round (or the podium) comes. */
  nextAt: number | null;
  /** Rounds won per seat (teammates win together). */
  tally: number[];
  roundWinner: number | null;
  /** HUD scores of the round that just ended, per seat. */
  lastScores: (number | string)[];
  /** Bumped every time a round (re)starts: identifies the sim run on the wire. */
  run: number;
  /** Identity running the sim. */
  runner: string;
  /** The round is being replayed because the previous host left. */
  replay: boolean;
}

export interface FiestaOpts {
  rt: string;
  rounds?: number;
  difficulty?: Difficulty;
  size?: string;
  /** Kids to seat, in seat order (default: everyone present). */
  seat?: string[];
}

export function isFiestaOpts(o: unknown): o is FiestaOpts {
  return !!o && typeof o === 'object' && typeof (o as FiestaOpts).rt === 'string' && (o as FiestaOpts).rt in RT_GAMES;
}

const botName = (i: number) => CPU_NAMES[i % CPU_NAMES.length];

/** Seats `kids` (in order) and fills with bots, following the game's layout. */
function seatKids(rt: string, kids: string[], size: string): { seats: FiestaSeat[]; teams: number[] | null } {
  const entry = RT_GAMES[rt];
  const seated = kids.slice(0, entry.maxKids);
  const layout = rtLayout(rt, seated.length, size);
  const seats: FiestaSeat[] = Array.from({ length: layout.seats }, (_, i) => (i < seated.length ? { id: seated[i], cpu: false, name: '' } : { id: null, cpu: true, name: botName(i - seated.length) }));
  return { seats, teams: layout.teams };
}

export const fiestaSeatOf = (d: FiestaData, id: string | null | undefined) => (id ? d.seats.findIndex((s) => s.id === id) : -1);
const kidIds = (seats: FiestaSeat[]) => seats.filter((s) => s.id && !s.cpu).map((s) => s.id!) ;
const sameTeam = (d: FiestaData, a: number, b: number) => (d.teams ? d.teams[a] === d.teams[b] : a === b);

function startRound(s: GameSession<FiestaData>, now: number, patch: Partial<FiestaData> = {}): GameSession<FiestaData> {
  return { ...s, data: { ...s.data, phase: 'countdown', startAt: now + COUNTDOWN_MS, nextAt: null, roundWinner: null, run: s.data.run + 1, replay: false, ...patch } };
}

function podium(s: GameSession<FiestaData>): GameSession<FiestaData> {
  const d = s.data;
  const top = Math.max(0, ...d.tally);
  const winners = top > 0 ? d.seats.filter((seat, i) => seat.id && d.tally[i] === top).map((seat) => seat.id!) : [];
  return { ...s, over: true, winners, data: { ...d, startAt: null, nextAt: null } };
}

const scoresOf = (d: FiestaData, players: string[]) => Object.fromEntries(players.map((p) => [p, d.tally[fiestaSeatOf(d, p)] ?? 0]));

export const fiesta: GameDef<FiestaData> = {
  id: 'fiesta',
  title: 'Fiesta en vivo',
  emoji: '🎉',
  color: palette.lime,
  minPlayers: 1,
  maxPlayers: 8,
  blurb: 'Juegos de acción todos a la vez, cada uno desde su teléfono.',
  rules: ['Cada uno mueve su personaje con el control.', 'Si faltan jugadores, Pandi pone bots.', 'Gana quien gane más rondas.'],
  voiceOk: true,
  stage: true,
  init: (present, ctx, opts) => {
    if (!isFiestaOpts(opts)) throw new Error('fiesta: bad options');
    const entry = RT_GAMES[opts.rt];
    const order = (opts.seat?.length ? opts.seat.filter((id) => present.includes(id)) : present).filter((id) => !isObserverId(id));
    const kids = [...order, ...present.filter((id) => !order.includes(id) && !isObserverId(id))];
    if (!kids.length) throw new Error('fiesta: nobody to seat');
    const size = TEAM_SIZES.includes(opts.size as (typeof TEAM_SIZES)[number]) ? opts.size! : '2';
    const { seats, teams } = seatKids(opts.rt, kids, size);
    const lobby = !!entry.teams;
    const data: FiestaData = {
      rt: opts.rt,
      difficulty: opts.difficulty ?? 'normal',
      rounds: opts.rounds === 1 || opts.rounds === 5 ? opts.rounds : 3,
      size,
      seats,
      teams,
      phase: lobby ? 'lobby' : 'countdown',
      seed: Math.floor(ctx.rand() * 2 ** 30) + 1,
      startAt: lobby ? null : ctx.now + COUNTDOWN_MS,
      nextAt: null,
      tally: seats.map(() => 0),
      roundWinner: null,
      lastScores: [],
      run: 1,
      runner: '',
      replay: false,
    };
    return { data, players: kidIds(seats) };
  },
  reduce: (s, a, ctx) => {
    const d = s.data;
    if (s.over) return s;
    switch (a.type) {
      case 'sys:join': {
        if (isObserverId(a.from)) return s;
        const mine = fiestaSeatOf(d, a.from);
        if (mine >= 0) {
          if (!d.seats[mine].cpu) return s;
          const seats = d.seats.map((x, i) => (i === mine ? { ...x, cpu: false } : x));
          return { ...s, players: kidIds(seats), data: { ...d, seats } };
        }
        const free = d.seats.findIndex((x) => x.id === null);
        if (free < 0) return s;
        const seats = d.seats.map((x, i) => (i === free ? { id: a.from, cpu: false, name: '' } : x));
        return { ...s, players: kidIds(seats), scores: { ...s.scores, [a.from]: d.tally[free] ?? 0 }, data: { ...d, seats } };
      }
      case 'sys:left': {
        const i = fiestaSeatOf(d, a.from);
        const seats = i >= 0 ? d.seats.map((x, k) => (k === i ? { ...x, cpu: true } : x)) : d.seats;
        let next: GameSession<FiestaData> = { ...s, players: kidIds(seats), data: { ...d, seats, runner: s.host } };
        if (!next.players.length) return podium(next);
        // the sim left with the old host: play this round again
        const hostChanged = d.runner !== s.host && (d.runner === '' || a.from === d.runner);
        if (hostChanged && (d.phase === 'countdown' || d.phase === 'play')) next = startRound(next, ctx.now, { replay: true });
        return next;
      }
      case 'team': {
        // lobby: move to another team by swapping places with one of its bots
        if (d.phase !== 'lobby' || !d.teams) return s;
        const i = fiestaSeatOf(d, a.from);
        const team = Number(a.team);
        if (i < 0 || !Number.isInteger(team) || d.teams[i] === team) return s;
        const j = d.seats.findIndex((x, k) => d.teams![k] === team && x.id === null);
        if (j < 0) return s;
        const seats = d.seats.map((x, k) => (k === i ? d.seats[j] : k === j ? d.seats[i] : x));
        return { ...s, data: { ...d, seats } };
      }
      case 'size': {
        if (d.phase !== 'lobby' || a.from !== s.host || !TEAM_SIZES.includes(a.size as (typeof TEAM_SIZES)[number])) return s;
        const kids = d.seats.filter((x) => x.id).map((x) => x.id!);
        const { seats, teams } = seatKids(d.rt, kids, a.size as string);
        const away = new Set(d.seats.filter((x) => x.id && x.cpu).map((x) => x.id));
        const fixed = seats.map((x) => (x.id && away.has(x.id) ? { ...x, cpu: true } : x));
        return { ...s, players: kidIds(fixed), data: { ...d, size: a.size as string, seats: fixed, teams, tally: fixed.map(() => 0) } };
      }
      case 'go': {
        if (d.phase !== 'lobby' || a.from !== s.host) return s;
        return startRound({ ...s, data: { ...d, runner: s.host } }, ctx.now);
      }
      case 'rt:round': {
        // only the host's own runner reports results
        if (a.from !== s.host || d.phase !== 'play' || a.run !== d.run || !Array.isArray(a.ranking)) return s;
        const winner = Number(a.ranking[0]);
        if (!Number.isInteger(winner) || winner < 0 || winner >= d.seats.length) return s;
        const tally = d.tally.map((v, i) => (sameTeam(d, i, winner) ? v + 1 : v));
        const data: FiestaData = { ...d, phase: 'roundEnd', tally, roundWinner: winner, nextAt: ctx.now + ROUND_END_MS, startAt: null, lastScores: Array.isArray(a.scores) ? (a.scores as (number | string)[]).slice(0, d.seats.length) : [] };
        return { ...s, scores: scoresOf(data, s.players), data };
      }
      default:
        return s;
    }
  },
  tick: (s, ctx) => {
    const d = s.data;
    if (s.over) return s;
    if (!d.runner) return { ...s, data: { ...d, runner: s.host } };
    if (d.phase === 'countdown' && d.startAt !== null && ctx.now >= d.startAt) return { ...s, data: { ...d, phase: 'play', startAt: ctx.now, runner: s.host } };
    if (d.phase === 'play' && d.startAt !== null && ctx.now - d.startAt > ROUND_TIMEOUT_MS) return startRound(s, ctx.now, { replay: true });
    if (d.phase === 'roundEnd' && d.nextAt !== null && ctx.now >= d.nextAt) {
      if (s.round >= d.rounds) return podium(s);
      return startRound({ ...s, round: s.round + 1 }, ctx.now, { seed: d.seed + 101 });
    }
    return s;
  },
  restartOpts: (s) => ({ rt: s.data.rt, rounds: s.data.rounds, difficulty: s.data.difficulty, size: s.data.size, seat: s.data.seats.filter((x) => x.id).map((x) => x.id!) }) satisfies FiestaOpts,
};
