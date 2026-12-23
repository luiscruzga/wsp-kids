/** Batalla naval on an 8×8 sea. A hit shoots again. Fleets are secret (`viewFor`). Pure, JSON state. */
import type { TurnBasedGame } from '../../engine/turn';
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export const SEA = 8;
export const FLEET = [4, 3, 3, 2, 2];
export interface NavalState {
  seed: number;
  /** Cells of each ship, per player. In a rival's view only the sunk ones have cells. */
  fleets: number[][][];
  /** Shots received per player: 0 = none, 1 = water, 2 = hit. */
  shots: number[][];
  ready: boolean[];
  turn: number;
  phase: 'setup' | 'play' | 'over';
  winner: number | null;
  last: { k: number; by: number; cell: number; hit: boolean; sunk: number } | null;
}
export type NavalAction = { t: 'shuffle' } | { t: 'ready' } | { t: 'shoot'; cell: number };

function place(seed: number): [number[][], number] {
  const rng = new Rng(seed);
  for (;;) {
    const used = new Set<number>();
    const fleet: number[][] = [];
    for (const len of FLEET) {
      for (let tries = 0; tries < 60; tries++) {
        const across = rng.next() < 0.5;
        const r = rng.int(across ? SEA : SEA - len + 1);
        const c = rng.int(across ? SEA - len + 1 : SEA);
        const cells = Array.from({ length: len }, (_, i) => (across ? r * SEA + c + i : (r + i) * SEA + c));
        // ships never touch, so a hit always belongs to one ship
        const near = cells.some((x) => [-1, 0, 1].some((dr) => [-1, 0, 1].some((dc) => {
          const y = Math.floor(x / SEA) + dr;
          const z = (x % SEA) + dc;
          return y >= 0 && y < SEA && z >= 0 && z < SEA && used.has(y * SEA + z);
        })));
        if (near) continue;
        cells.forEach((x) => used.add(x));
        fleet.push(cells);
        break;
      }
    }
    if (fleet.length === FLEET.length) return [fleet, rng.seed];
  }
}

export const isSunk = (ship: readonly number[], shots: readonly number[]) => ship.length > 0 && ship.every((c) => shots[c] === 2);

/** Player `p`'s ships as `viewer` may see them: a rival's only once sunk, or when the game is over. */
export const fleetSeenBy = (s: NavalState, p: number, viewer: number) => (p === viewer || s.phase === 'over' ? s.fleets[p] : s.fleets[p].map((x) => (isSunk(x, s.shots[p]) ? x : [])));

function reduce(s: NavalState, a: NavalAction, by: number): NavalState {
  if (s.phase === 'over' || by !== s.turn) return s;
  if (s.phase === 'setup') {
    if (a.t === 'shuffle') {
      const [fleet, seed] = place(s.seed);
      return { ...s, seed, fleets: s.fleets.map((f, i) => (i === by ? fleet : f)) };
    }
    if (a.t !== 'ready') return s;
    const ready = s.ready.map((r, i) => r || i === by);
    const all = ready.every(Boolean);
    return { ...s, ready, phase: all ? 'play' : 'setup', turn: all ? 0 : 1 - by };
  }
  const foe = 1 - by;
  if (a.t !== 'shoot' || s.shots[foe][a.cell] !== 0) return s;
  const ship = s.fleets[foe].find((x) => x.includes(a.cell));
  const mine = s.shots[foe].map((v, i) => (i === a.cell ? (ship ? 2 : 1) : v));
  const sunk = ship && isSunk(ship, mine) ? ship.length : 0;
  const win = s.fleets[foe].every((x) => isSunk(x, mine));
  return {
    ...s,
    shots: s.shots.map((x, i) => (i === foe ? mine : x)),
    last: { k: (s.last?.k ?? 0) + 1, by, cell: a.cell, hit: !!ship, sunk },
    turn: ship ? by : foe,
    phase: win ? 'over' : 'play',
    winner: win ? by : null,
  };
}

/** Uses only what a player would see: shots and sunk ships. */
function cpuShot(s: NavalState, difficulty: Difficulty, seed: number): number {
  const foe = 1 - s.turn;
  const shots = s.shots[foe];
  const rng = new Rng(seed);
  const free = shots.map((v, i) => (v === 0 ? i : -1)).filter((i) => i >= 0);
  if (difficulty === 'facil' && rng.next() < 0.45) return rng.pick(free);
  const sunk = s.fleets[foe].filter((x) => isSunk(x, shots));
  const sunkCells = new Set(sunk.flat());
  const left = s.fleets[foe].filter((x) => !isSunk(x, shots)).map((x) => x.length);
  const open = (i: number) => shots[i] === 2 && !sunkCells.has(i);
  const hurt = shots.some((_, i) => open(i));
  const heat = Array<number>(SEA * SEA).fill(0);
  for (const len of left)
    for (let i = 0; i < SEA * SEA; i++)
      for (const step of [1, SEA]) {
        const cells = Array.from({ length: len }, (_, k) => i + k * step);
        if (cells[len - 1] >= SEA * SEA || (step === 1 && Math.floor(i / SEA) !== Math.floor(cells[len - 1] / SEA))) continue;
        if (cells.some((c) => shots[c] === 1 || sunkCells.has(c))) continue;
        const hits = cells.filter(open).length;
        if (hurt && !hits) continue;
        for (const c of cells) if (shots[c] === 0) heat[c] += hurt ? 10 ** hits : 1;
      }
  const max = Math.max(...heat);
  if (!hurt && difficulty !== 'dificil') return rng.pick(free);
  const best = free.filter((i) => heat[i] === max);
  return rng.pick(best.length ? best : free);
}

export const game: TurnBasedGame<NavalState, NavalAction> = {
  id: 'naval',
  minPlayers: 2,
  maxPlayers: 2,
  initialState(_p, seed) {
    const [a, s1] = place(seed);
    const [b, s2] = place(s1);
    const sea = Array<number>(SEA * SEA).fill(0);
    return { seed: s2, fleets: [a, b], shots: [sea, sea], ready: [false, false], turn: 0, phase: 'setup', winner: null, last: null };
  },
  reduce,
  currentPlayer: (s) => (s.phase === 'over' ? -1 : s.turn),
  legalMoves: (s) => (s.phase === 'over' ? [] : s.phase === 'setup' ? [{ t: 'ready' }, { t: 'shuffle' }] : s.shots[1 - s.turn].flatMap((v, cell) => (v === 0 ? [{ t: 'shoot' as const, cell }] : []))),
  outcome: (s) => (s.phase === 'over' && s.winner !== null ? { winners: [s.winner], ranking: [s.winner, 1 - s.winner], summary: '¡Hundió toda la flota! ⚓' } : null),
  cpuMove: (s, d, seed) => (s.phase === 'over' ? null : s.phase === 'setup' ? { t: 'ready' } : { t: 'shoot', cell: cpuShot(s, d, seed) }),
  hiddenInfo: true,
  viewFor: (s, p) => (s.phase === 'over' ? s : { ...s, seed: 0, fleets: s.fleets.map((_, i) => fleetSeenBy(s, i, p)) }),
  cpuDelayMs: 900,
};
