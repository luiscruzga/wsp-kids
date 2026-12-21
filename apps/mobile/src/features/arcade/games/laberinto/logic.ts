/**
 * "Laberinto de Nubis": grid maze chase. Pandi collects stars while friendly cloud critters
 * (the Nubis) wander after him; a rainbow fruit makes them sleepy so Pandi can tickle them.
 * Pure, deterministic fixed-step simulation (seeded). Units are cells.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

/** '#' wall · '.' star · 'o' rainbow fruit · 'P' Pandi start · 'N' Nubi home · ' ' empty. */
export const MAZES: string[][] = [
  [
    '#############',
    '#.....#.....#',
    '#.##..#..##.#',
    '#o#.......#o#',
    '#.#.##.##.#.#',
    '#...........#',
    '###.#NNN#.###',
    '#...#   #...#',
    '#.#.#####.#.#',
    '#.#...P...#.#',
    '#.###.#.###.#',
    '#.....#.....#',
    '#.###...###.#',
    '#o....#....o#',
    '#############',
  ],
  [
    '#############',
    '#o....#....o#',
    '#.###.#.###.#',
    '#...........#',
    '#.#.#####.#.#',
    '#.#...#...#.#',
    '#.###.#.###.#',
    '#.....N.....#',
    '#.###NNN###.#',
    '#.#.......#.#',
    '#.#.##P##.#.#',
    '#...........#',
    '#.###.#.###.#',
    '#o....#....o#',
    '#############',
  ],
  [
    '#############',
    '#.....o.....#',
    '#.#.#####.#.#',
    '#.#...#...#.#',
    '#.###.#.###.#',
    '#...........#',
    '#.##.NNN.##.#',
    '#o#..###..#o#',
    '#.#.#...#.#.#',
    '#...#.P.#...#',
    '#.###.#.###.#',
    '#.....#.....#',
    '#.#.#####.#.#',
    '#...........#',
    '#############',
  ],
];

export const COLS = 13;
export const ROWS = 15;
export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;
const opposite = (d: Dir) => ((d + 2) % 4) as Dir;

export interface Mover {
  cx: number;
  cy: number;
  dir: Dir | -1;
  /** Progress from (cx,cy) toward the next cell, 0..1. */
  t: number;
}
export type NubiState = 'home' | 'chase' | 'sleepy';
export interface Nubi extends Mover {
  state: NubiState;
  /** Seconds until it leaves home. */
  wait: number;
  homeX: number;
  homeY: number;
}

export type MazeEventType = 'star' | 'fruit' | 'tickle' | 'caught' | 'clear' | 'over' | 'wake';
export interface MazeEvent {
  type: MazeEventType;
  x: number;
  y: number;
  value?: number;
}

export interface MazeState {
  seed: number;
  difficulty: Difficulty;
  level: number;
  maze: number;
  /** 0 empty, 1 star, 2 fruit (walls are read from MAZES). */
  items: number[];
  starsLeft: number;
  pandi: Mover;
  want: Dir | -1;
  nubis: Nubi[];
  sleepy: number;
  chain: number;
  lives: number;
  score: number;
  /** Seconds of "¡Listos!" freeze after start/catch. */
  ready: number;
  over: boolean;
  events: MazeEvent[];
  t: number;
}

export const DIFF = {
  facil: { pandi: 4.2, nubi: 2.3, nubis: 2, sleepy: 9, random: 0.5, release: 5 },
  normal: { pandi: 4.6, nubi: 3.3, nubis: 3, sleepy: 7, random: 0.25, release: 3.5 },
  dificil: { pandi: 5, nubi: 4, nubis: 4, sleepy: 5, random: 0.1, release: 2.5 },
} as const;

export const isWall = (maze: number, x: number, y: number) => {
  const row = MAZES[maze][y];
  return !row || row[x] === undefined || row[x] === '#';
};

function find(maze: number, ch: string): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  MAZES[maze].forEach((row, y) => [...row].forEach((c, x) => c === ch && out.push({ x, y })));
  return out;
}

function setupLevel(s: MazeState, keepScore: boolean) {
  const m = MAZES[s.maze];
  s.items = [];
  s.starsLeft = 0;
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const c = m[y][x];
      const v = c === '.' ? 1 : c === 'o' ? 2 : 0;
      s.items.push(v);
      if (v) s.starsLeft++;
    }
  resetPositions(s);
  if (!keepScore) s.score = 0;
}

function resetPositions(s: MazeState) {
  const p = find(s.maze, 'P')[0];
  s.pandi = { cx: p.x, cy: p.y, dir: -1, t: 0 };
  s.want = -1;
  const homes = find(s.maze, 'N');
  const d = DIFF[s.difficulty];
  const n = Math.min(4, d.nubis + Math.floor((s.level - 1) / 2));
  s.nubis = Array.from({ length: n }, (_, i) => {
    const h = homes[i % homes.length];
    return { cx: h.x, cy: h.y, dir: -1 as const, t: 0, state: 'home' as NubiState, wait: 1 + i * d.release, homeX: h.x, homeY: h.y };
  });
  s.sleepy = 0;
  s.chain = 0;
  s.ready = 1.4;
}

export function initMaze(seed: number, difficulty: Difficulty): MazeState {
  const rng = new Rng(seed);
  const s: MazeState = {
    seed: rng.seed,
    difficulty,
    level: 1,
    maze: rng.int(MAZES.length),
    items: [],
    starsLeft: 0,
    pandi: { cx: 0, cy: 0, dir: -1, t: 0 },
    want: -1,
    nubis: [],
    sleepy: 0,
    chain: 0,
    lives: 3,
    score: 0,
    ready: 1.4,
    over: false,
    events: [],
    t: 0,
  };
  s.seed = rng.seed;
  setupLevel(s, false);
  return s;
}

/** Steer Pandi (buffered until the next junction). */
export function setWant(s: MazeState, d: Dir): MazeState {
  s.want = d;
  const p = s.pandi;
  // instant reverse mid-corridor feels responsive
  if (p.dir !== -1 && d === opposite(p.dir) && p.t > 0) {
    p.cx += DX[p.dir];
    p.cy += DY[p.dir];
    p.t = 1 - p.t;
    p.dir = d;
  }
  return s;
}

export const posOf = (m: Mover) => (m.dir === -1 ? { x: m.cx, y: m.cy } : { x: m.cx + DX[m.dir] * m.t, y: m.cy + DY[m.dir] * m.t });

const canGo = (s: MazeState, x: number, y: number, d: Dir, nubi = false) => {
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (isWall(s.maze, nx, ny)) return false;
  // Pandi can't enter the Nubi home
  if (!nubi && MAZES[s.maze][ny][nx] === 'N') return false;
  return true;
};

/** Moves `m` by `dist` cells, calling `decide` at every cell center. */
function move(m: Mover, dist: number, decide: () => Dir | -1, arrive: () => void) {
  let left = dist;
  let guard = 0;
  while (left > 1e-6 && guard++ < 8) {
    if (m.t === 0) {
      const d = decide();
      m.dir = d;
      if (d === -1) return;
    }
    const remaining = 1 - m.t;
    if (left >= remaining) {
      m.cx += DX[m.dir as Dir];
      m.cy += DY[m.dir as Dir];
      m.t = 0;
      left -= remaining;
      arrive();
    } else {
      m.t += left;
      left = 0;
    }
  }
}

function nubiDecide(s: MazeState, n: Nubi, idx: number, rng: Rng): Dir | -1 {
  const options = ([0, 1, 2, 3] as Dir[]).filter((d) => canGo(s, n.cx, n.cy, d, true));
  if (!options.length) return -1;
  const fwd = n.dir === -1 ? options : options.filter((d) => d !== opposite(n.dir as Dir));
  const pool = fwd.length ? fwd : options;
  const d = DIFF[s.difficulty];
  const p = posOf(s.pandi);
  const pd = s.pandi.dir === -1 ? 0 : s.pandi.dir;
  const tx = idx === 1 ? p.x + DX[pd] * 3 : p.x;
  const ty = idx === 1 ? p.y + DY[pd] * 3 : p.y;
  if (n.state === 'sleepy' || rng.next() < d.random || (idx >= 2 && rng.next() < 0.35)) {
    if (n.state === 'sleepy') {
      // drift away from Pandi
      const away = pool.slice().sort((a, b) => dist2(n.cx + DX[b], n.cy + DY[b], p.x, p.y) - dist2(n.cx + DX[a], n.cy + DY[a], p.x, p.y));
      return rng.next() < 0.6 ? away[0] : rng.pick(pool);
    }
    return rng.pick(pool);
  }
  return pool.slice().sort((a, b) => dist2(n.cx + DX[a], n.cy + DY[a], tx, ty) - dist2(n.cx + DX[b], n.cy + DY[b], tx, ty))[0];
}

const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) * (ax - bx) + (ay - by) * (ay - by);

export function stepMaze(s: MazeState, dt: number): MazeState {
  if (s.over) return s;
  s.t += dt;
  if (s.ready > 0) {
    s.ready -= dt;
    return s;
  }
  const rng = new Rng(s.seed);
  const d = DIFF[s.difficulty];
  const levelBoost = 1 + Math.min(0.3, (s.level - 1) * 0.06);

  // Pandi
  const p = s.pandi;
  move(
    p,
    d.pandi * dt,
    () => {
      if (s.want !== -1 && canGo(s, p.cx, p.cy, s.want)) return s.want;
      if (p.dir !== -1 && canGo(s, p.cx, p.cy, p.dir)) return p.dir;
      return -1;
    },
    () => {
      const k = p.cy * COLS + p.cx;
      const it = s.items[k];
      if (!it) return;
      s.items[k] = 0;
      s.starsLeft--;
      if (it === 1) {
        s.score += 10;
        s.events.push({ type: 'star', x: p.cx, y: p.cy, value: 10 });
      } else {
        s.score += 50;
        s.sleepy = d.sleepy;
        s.chain = 0;
        for (const n of s.nubis) if (n.state === 'chase') n.state = 'sleepy';
        s.events.push({ type: 'fruit', x: p.cx, y: p.cy, value: 50 });
      }
    },
  );

  // sleepy timer
  if (s.sleepy > 0) {
    s.sleepy -= dt;
    if (s.sleepy <= 0) {
      for (const n of s.nubis) if (n.state === 'sleepy') n.state = 'chase';
      s.events.push({ type: 'wake', x: p.cx, y: p.cy });
    }
  }

  // Nubis
  s.nubis.forEach((n, i) => {
    if (n.state === 'home') {
      n.wait -= dt;
      if (n.wait <= 0) n.state = s.sleepy > 0 ? 'sleepy' : 'chase';
      return;
    }
    const sp = (n.state === 'sleepy' ? 1.9 : d.nubi * levelBoost) * dt;
    move(n, sp, () => nubiDecide(s, n, i, rng), () => {});
  });

  // collisions
  const pp = posOf(p);
  for (const n of s.nubis) {
    if (n.state === 'home') continue;
    const np = posOf(n);
    if (dist2(pp.x, pp.y, np.x, np.y) > 0.36) continue;
    if (n.state === 'sleepy') {
      s.chain++;
      const value = 100 * 2 ** Math.min(3, s.chain - 1);
      s.score += value;
      s.events.push({ type: 'tickle', x: np.x, y: np.y, value });
      n.cx = n.homeX;
      n.cy = n.homeY;
      n.t = 0;
      n.dir = -1;
      n.state = 'home';
      n.wait = 3;
    } else {
      s.lives--;
      s.events.push({ type: 'caught', x: pp.x, y: pp.y });
      if (s.lives <= 0) {
        s.over = true;
        s.events.push({ type: 'over', x: pp.x, y: pp.y });
      } else resetPositions(s);
      break;
    }
  }

  if (!s.over && s.starsLeft <= 0) {
    s.score += 200;
    s.level++;
    s.maze = (s.maze + 1) % MAZES.length;
    s.events.push({ type: 'clear', x: COLS / 2, y: ROWS / 2, value: s.level });
    setupLevel(s, true);
  }
  s.seed = rng.seed;
  return s;
}
