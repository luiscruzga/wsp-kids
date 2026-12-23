/** Bloques: place pieces on an 8×8 board, full rows and columns disappear. Endless alone; 150 s race with friends. Pure. */
import { raceGame } from '../../engine/race';
import { rand } from '../../rng';

export const N = 8;
/** Cells [row, col] of each piece. */
export const PIECES: [number, number][][] = [
  '#', '##', '#/#', '###', '#/#/#', '####', '#/#/#/#', '#####', '#/#/#/#/#', '##/##', '###/###', '##/##/##', '###/###/###',
  '#./##', '.#/##', '##/#.', '##/.#', '#../###', '..#/###', '###/#..', '###/..#', '#./#./##', '.#/.#/##', '##/#./#.', '##/.#/.#',
  '###/.#.', '.#./###', '#./##/#.', '.#/##/.#', '##./.##', '.##/##.', '#../#../###', '###/#../#..', '..#/..#/###', '###/..#/..#',
].map((s) => s.split('/').flatMap((row, r) => [...row].flatMap((ch, c) => (ch === '#' ? [[r, c] as [number, number]] : []))));
export const sizeOf = (p: number) => ({ h: Math.max(...PIECES[p].map((x) => x[0])) + 1, w: Math.max(...PIECES[p].map((x) => x[1])) + 1 });
export const COLOR_COUNT = 6;
export const colorOf = (p: number) => (p % COLOR_COUNT) + 1;

export interface BloquesBoard {
  /** 0 = empty, 1..6 = color. */
  cells: number[];
  /** Piece index per slot, -1 = used. */
  tray: number[];
  seed: number;
  score: number;
  /** Clears in a row (a whole tray without clearing ends it). */
  combo: number;
  dry: number;
  lines: number;
  out: boolean;
  last: { k: number; cleared: number[]; gained: number; lines: number; r: number; c: number } | null;
}
export type BloquesAction = { t: 'put'; slot: number; r: number; c: number };

export function fitsAt(cells: readonly number[], p: number, r: number, c: number): boolean {
  return PIECES[p].every(([dr, dc]) => r + dr >= 0 && r + dr < N && c + dc >= 0 && c + dc < N && !cells[(r + dr) * N + c + dc]);
}
export function fitsAnywhere(cells: readonly number[], p: number): boolean {
  for (let i = 0; i < N * N; i++) if (fitsAt(cells, p, Math.floor(i / N), i % N)) return true;
  return false;
}

/** Three pieces, at least one of them playable whenever that's possible. */
function draw(cells: readonly number[], seed: number): { tray: number[]; seed: number } {
  let tray: number[] = [];
  for (let tries = 0; tries < 12; tries++) {
    tray = [];
    for (let i = 0; i < 3; i++) {
      let f: number;
      [f, seed] = rand(seed);
      tray.push(Math.floor(f * PIECES.length));
    }
    if (tray.some((p) => fitsAnywhere(cells, p))) break;
  }
  return { tray, seed };
}

/** Places a piece and returns the board after clearing lines. */
export function drop(cells: readonly number[], p: number, r: number, c: number) {
  const next = cells.slice();
  for (const [dr, dc] of PIECES[p]) next[(r + dr) * N + c + dc] = colorOf(p);
  const gone = new Set<number>();
  let lines = 0;
  for (let i = 0; i < N; i++) {
    const row = Array.from({ length: N }, (_, k) => i * N + k);
    const col = Array.from({ length: N }, (_, k) => k * N + i);
    for (const l of [row, col])
      if (l.every((x) => next[x])) {
        lines++;
        l.forEach((x) => gone.add(x));
      }
  }
  gone.forEach((x) => (next[x] = 0));
  return { cells: next, lines, cleared: [...gone] };
}

function act(b: BloquesBoard, a: BloquesAction): BloquesBoard {
  const p = b.tray[a.slot] ?? -1;
  if (a.t !== 'put' || p < 0 || !Number.isInteger(a.r) || !Number.isInteger(a.c) || !fitsAt(b.cells, p, a.r, a.c)) return b;
  const d = drop(b.cells, p, a.r, a.c);
  const combo = d.lines ? b.combo + 1 : b.dry >= 2 ? 0 : b.combo;
  const gained = PIECES[p].length + d.lines * d.lines * 10 * Math.max(1, combo);
  let tray = b.tray.map((x, i) => (i === a.slot ? -1 : x));
  let seed = b.seed;
  if (tray.every((x) => x < 0)) ({ tray, seed } = draw(d.cells, seed));
  return {
    cells: d.cells,
    tray,
    seed,
    score: b.score + gained,
    combo,
    dry: d.lines ? 0 : b.dry + 1,
    lines: b.lines + d.lines,
    out: !tray.some((x) => x >= 0 && fitsAnywhere(d.cells, x)),
    last: { k: (b.last?.k ?? 0) + 1, cleared: d.cleared, gained, lines: d.lines, r: a.r, c: a.c },
  };
}

/** Greedy: clear lines, keep neighbours together. */
function bot(b: BloquesBoard, r: number, easy: boolean): BloquesBoard {
  let best: BloquesAction | null = null;
  let top = -Infinity;
  b.tray.forEach((p, slot) => {
    if (p < 0) return;
    for (let i = 0; i < N * N; i++) {
      const row = Math.floor(i / N);
      const col = i % N;
      if (!fitsAt(b.cells, p, row, col)) continue;
      let touch = 0;
      for (const [dr, dc] of PIECES[p])
        for (const [y, x] of [[row + dr - 1, col + dc], [row + dr + 1, col + dc], [row + dr, col + dc - 1], [row + dr, col + dc + 1]]) if (y < 0 || x < 0 || y >= N || x >= N || b.cells[y * N + x]) touch++;
      const noise = easy ? ((i * 7919 + slot * 31 + Math.floor(r * 1e6)) % 97) / 8 : 0;
      const v = drop(b.cells, p, row, col).lines * 30 + touch + PIECES[p].length + noise;
      if (v > top) {
        top = v;
        best = { t: 'put', slot, r: row, c: col };
      }
    }
  });
  return best ? act(b, best) : b;
}

export const TICK_MS = 2500;
export const LIMIT = 60;

export const game = raceGame<BloquesBoard, BloquesAction>({
  id: 'bloques',
  init(seed) {
    const cells = Array<number>(N * N).fill(0);
    return { cells, ...draw(cells, seed), score: 0, combo: 0, dry: 0, lines: 0, out: false, last: null };
  },
  act: (b, a) => act(b, a),
  status: (b) => (b.out ? 'out' : 'play'),
  progress: (b) => b.score,
  bot: (b, r, d) => (r < (d === 'facil' ? 0.4 : d === 'normal' ? 0.25 : 0) ? b : bot(b, r, d === 'facil')),
  tickMs: () => TICK_MS,
  limit: () => LIMIT,
  redact: (b) => ({ ...b, tray: [], seed: 0, last: null }),
  solo: (b) => ({ won: b.score >= 300, score: b.score, stars: b.score >= 2000 ? 3 : b.score >= 800 ? 2 : b.score >= 300 ? 1 : 0, summary: `Completaste ${b.lines} ${b.lines === 1 ? 'línea' : 'líneas'}` }),
  raceSummary: (b) => `Completó ${b.lines} ${b.lines === 1 ? 'línea' : 'líneas'} 🧱`,
});
export type BloquesState = ReturnType<typeof game.initialState>;
