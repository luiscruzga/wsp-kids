/** Tuercas locas: sort nuts by color on their bolts. Levels are always solvable (a solver checks them). Pure. */
import { raceGame } from '../../engine/race';
import { Rng } from '../../rng';

/** Nuts per bolt. */
export const CAP = 4;
export type Bolts = number[][];
export interface TuercasBoard {
  /** Bottom to top. */
  bolts: Bolts;
  /** Colors in the level. */
  colors: number;
  start: Bolts;
  /** [from, to, nuts] of each move, to undo. */
  hist: [number, number, number][];
  moves: number;
  /** Solution, only used by the bots and hidden from the players. */
  sol: [number, number][];
  hint: [number, number] | null;
}
export type TuercasAction = { t: 'mv'; from: number; to: number } | { t: 'undo' } | { t: 'reset' } | { t: 'hint' };

/** Nuts of the same color on top. */
export const topRun = (b: number[]) => {
  let n = 0;
  while (n < b.length && b[b.length - 1 - n] === b[b.length - 1]) n++;
  return n;
};
export const complete = (b: number[]) => b.length === CAP && topRun(b) === CAP;
export const solved = (bolts: Bolts) => bolts.every((b) => !b.length || complete(b));

/** Nuts that would move (0 = illegal). */
export function canMove(bolts: Bolts, from: number, to: number): number {
  const a = bolts[from];
  const b = bolts[to];
  if (!a || !b || from === to || !a.length || b.length >= CAP || complete(a)) return 0;
  if (b.length && b[b.length - 1] !== a[a.length - 1]) return 0;
  return Math.min(topRun(a), CAP - b.length);
}
function apply(bolts: Bolts, from: number, to: number, k: number): Bolts {
  const c = bolts[from][bolts[from].length - 1];
  return bolts.map((b, i) => (i === from ? b.slice(0, b.length - k) : i === to ? [...b, ...Array(k).fill(c)] : b));
}

/** Depth-first search with memory. Null when it gives up. */
export function solve(start: Bolts, budget = 6000): [number, number][] | null {
  const seen = new Set<string>();
  const path: [number, number][] = [];
  const go = (bolts: Bolts): boolean => {
    if (solved(bolts)) return true;
    if (budget-- <= 0) return false;
    const key = bolts.map((b) => b.join('')).sort().join('|');
    if (seen.has(key)) return false;
    seen.add(key);
    const moves: { f: number; t: number; k: number; v: number }[] = [];
    const empty = bolts.findIndex((b) => !b.length);
    for (let f = 0; f < bolts.length; f++) {
      const run = topRun(bolts[f]);
      for (let t = 0; t < bolts.length; t++) {
        const k = canMove(bolts, f, t);
        if (!k) continue;
        // moving a whole bolt to an empty one, or using a second empty bolt, changes nothing
        if (!bolts[t].length && (run === bolts[f].length || t !== empty)) continue;
        moves.push({ f, t, k, v: (bolts[t].length ? 10 : 0) + (k === run ? 5 : 0) + (run === bolts[f].length ? 4 : 0) + k });
      }
    }
    moves.sort((a, b) => b.v - a.v);
    for (const m of moves) {
      path.push([m.f, m.t]);
      if (go(apply(bolts, m.f, m.t, m.k))) return true;
      path.pop();
    }
    return false;
  };
  return go(start) ? path : null;
}

function level(seed: number, colors: number) {
  const rng = new Rng(seed);
  for (;;) {
    const nuts = rng.shuffle(Array.from({ length: colors * CAP }, (_, i) => i % colors));
    const bolts: Bolts = Array.from({ length: colors + 2 }, (_, i) => nuts.slice(i * CAP, i * CAP + CAP));
    if (bolts.some(complete)) continue;
    const sol = solve(bolts);
    if (sol) return { bolts, sol };
  }
}

const doneCount = (b: TuercasBoard) => b.bolts.filter(complete).length;
const colorsFor = (variant?: string) => Math.max(3, Math.min(10, Number(variant) || 6));

function act(b: TuercasBoard, a: TuercasAction): TuercasBoard {
  switch (a.t) {
    case 'mv': {
      const k = canMove(b.bolts, a.from, a.to);
      return k ? { ...b, bolts: apply(b.bolts, a.from, a.to, k), hist: [...b.hist, [a.from, a.to, k]], moves: b.moves + 1, hint: null } : b;
    }
    case 'undo': {
      const h = b.hist[b.hist.length - 1];
      return h ? { ...b, bolts: apply(b.bolts, h[1], h[0], h[2]), hist: b.hist.slice(0, -1), hint: null } : b;
    }
    case 'reset':
      return b.hist.length ? { ...b, bolts: b.start, hist: [], hint: null } : b;
    case 'hint': {
      const next = solve(b.bolts)?.[0];
      // no way out from here: suggest undoing
      return { ...b, hint: next ?? [-1, -1], moves: b.moves + 3 };
    }
    default:
      return b;
  }
}

export const game = raceGame<TuercasBoard, TuercasAction>({
  id: 'tuercas',
  init(seed, _race, _d, variant) {
    const colors = colorsFor(variant);
    const l = level(seed, colors);
    return { bolts: l.bolts, start: l.bolts, colors, hist: [], moves: 0, sol: l.sol, hint: null };
  },
  // in a race everyone thinks for themselves
  act: (b, a, race) => (race && a.t === 'hint' ? b : act(b, a)),
  status: (b) => (b.bolts.length && solved(b.bolts) ? 'won' : 'play'),
  progress: doneCount,
  bot(b, r, d) {
    // sometimes it stops to think
    if (r < (d === 'facil' ? 0.45 : d === 'normal' ? 0.3 : 0.1)) return b;
    // a bot that takes over a kid's board has to find its own way
    const m = b.hist.length === b.moves && canMove(b.bolts, ...(b.sol[b.moves] ?? [-1, -1])) ? b.sol[b.moves] : solve(b.bolts)?.[0];
    return act(b, m ? { t: 'mv', from: m[0], to: m[1] } : { t: 'undo' });
  },
  tickMs: (d) => (d === 'facil' ? 4200 : d === 'normal' ? 3000 : 2200),
  redact: (b) => ({ ...b, start: [], hist: [], sol: [], hint: null }),
  solo: (b) => {
    const extra = Math.max(0, b.moves - b.sol.length);
    return { won: true, score: Math.max(100, b.colors * 200 - extra * 10), stars: extra <= 4 ? 3 : extra <= 14 ? 2 : 1, summary: `¡Ordenaste ${b.colors} colores en ${b.moves} movidas!` };
  },
  raceSummary: (b) => `¡Ordenó todo en ${b.moves} movidas! 🔩`,
});
export type TuercasState = ReturnType<typeof game.initialState>;
