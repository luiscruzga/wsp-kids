/**
 * Pure logic for the race-style games:
 *  - "Carrera de caracoles": kid vs CPU snail (or two kids taking turns).
 *  - "Tablero de dados": 2–4 local players, dice + a question per turn.
 *  - "Torres guardianas": slimes walk to the castle, right answers build towers.
 */
import { Rng } from '../rng';

// ---------- snails ----------

export interface SnailState {
  mode: 'cpu' | 'friend';
  goal: number;
  pos: [number, number];
  /** whose question it is (friend mode); always 0 in cpu mode */
  turn: 0 | 1;
  streak: [number, number];
  /** CPU rng seed advances deterministically */
  rngSeed: number;
  last: { who: 0 | 1; moved: number; turbo: boolean; cpuMoved: number } | null;
  winner: 0 | 1 | null;
}

export function snailInit(mode: 'cpu' | 'friend', seed: number, goal = 8): SnailState {
  return { mode, goal, pos: [0, 0], turn: 0, streak: [0, 0], rngSeed: seed >>> 0, last: null, winner: null };
}

/** Applies one answer. Right = 1 step (2 with a streak of 3+: "turbo"). In CPU mode the CPU then may move. */
export function snailAnswer(s: SnailState, right: boolean, cpuSkill: number): SnailState {
  if (s.winner !== null) return s;
  const who = s.turn;
  const streak: [number, number] = [...s.streak];
  streak[who] = right ? streak[who] + 1 : 0;
  const turbo = right && streak[who] >= 3;
  const moved = right ? (turbo ? 2 : 1) : 0;
  const pos: [number, number] = [...s.pos];
  pos[who] = Math.min(s.goal, pos[who] + moved);
  let winner: 0 | 1 | null = pos[who] >= s.goal ? who : null;
  let cpuMoved = 0;
  let rngSeed = s.rngSeed;
  if (s.mode === 'cpu' && winner === null) {
    const rng = new Rng(rngSeed);
    cpuMoved = rng.chance(cpuSkill) ? 1 : 0;
    rngSeed = (rngSeed + 0x9e3779b9) >>> 0;
    pos[1] = Math.min(s.goal, pos[1] + cpuMoved);
    if (pos[1] >= s.goal) winner = 1;
  }
  const turn: 0 | 1 = s.mode === 'friend' && winner === null ? (who === 0 ? 1 : 0) : 0;
  return { ...s, pos, streak, turn, rngSeed, last: { who, moved, turbo, cpuMoved }, winner };
}

// ---------- board ----------

export type SquareKind = 'start' | 'q' | 'rocket' | 'gift' | 'goal';

export function boardSquares(seed: number, n = 22): SquareKind[] {
  const rng = new Rng(seed ^ 0xb0a4d);
  const out: SquareKind[] = Array.from({ length: n }, (_, i) => (i === 0 ? 'start' : i === n - 1 ? 'goal' : 'q'));
  const free = rng.shuffle(Array.from({ length: n - 4 }, (_, i) => i + 2));
  free.slice(0, 3).forEach((i) => (out[i] = 'rocket'));
  free.slice(3, 6).forEach((i) => (out[i] = 'gift'));
  return out;
}

export interface BoardState {
  squares: SquareKind[];
  players: number;
  pos: number[];
  gifts: number[];
  turn: number;
  phase: 'roll' | 'question' | 'moved' | 'done';
  dice: number;
  rngSeed: number;
  last: { player: number; right: boolean; steps: number; rocket: boolean; gift: boolean } | null;
  winner: number | null;
  turns: number;
}

export function boardInit(players: number, seed: number): BoardState {
  const p = Math.max(2, Math.min(4, players));
  return { squares: boardSquares(seed), players: p, pos: Array(p).fill(0), gifts: Array(p).fill(0), turn: 0, phase: 'roll', dice: 1, rngSeed: seed >>> 0, last: null, winner: null, turns: 0 };
}

export function boardRoll(s: BoardState): BoardState {
  if (s.phase !== 'roll') return s;
  const rng = new Rng(s.rngSeed);
  return { ...s, dice: rng.int(1, 6), rngSeed: (s.rngSeed + 0x6d2b79f5) >>> 0, phase: 'question' };
}

/** Right: move the dice. Wrong: still one little step (nobody goes backwards). Rocket: +3. */
export function boardAnswer(s: BoardState, right: boolean): BoardState {
  if (s.phase !== 'question') return s;
  const last = s.squares.length - 1;
  const steps = right ? s.dice : 1;
  const pos = s.pos.slice();
  let p = Math.min(last, pos[s.turn]! + steps);
  const rocket = s.squares[p] === 'rocket';
  if (rocket) p = Math.min(last, p + 3);
  const gift = s.squares[p] === 'gift';
  pos[s.turn] = p;
  const gifts = s.gifts.slice();
  if (gift) gifts[s.turn]! += 1;
  const winner = p >= last ? s.turn : null;
  return { ...s, pos, gifts, phase: winner !== null ? 'done' : 'moved', last: { player: s.turn, right, steps, rocket, gift }, winner, turns: s.turns + 1 };
}

export function boardNext(s: BoardState): BoardState {
  if (s.phase !== 'moved') return s;
  return { ...s, turn: (s.turn + 1) % s.players, phase: 'roll' };
}

// ---------- towers ----------

export interface Slime {
  id: number;
  step: number;
  color: number;
}

export interface TowerState {
  pathLen: number;
  slimes: Slime[];
  towers: number;
  shields: number;
  friends: number;
  spawned: number;
  totalSlimes: number;
  last: { right: boolean; zapped: number | null; reached: number } | null;
}

export function towersInit(totalSlimes: number): TowerState {
  return { pathLen: 6, slimes: [{ id: 0, step: 0, color: 0 }], towers: 0, shields: 3, friends: 0, spawned: 1, totalSlimes, last: null };
}

/**
 * One question = one turn. Right: build a tower (max 5) and every tower befriends the slime
 * closest to the castle (one per tower, up to all of them). Then the slimes take a step and a new one appears.
 * Reaching the castle costs a shield (never below 0), the game goes on anyway.
 */
export function towersTurn(s: TowerState, right: boolean): TowerState {
  const towers = right ? Math.min(5, s.towers + 1) : s.towers;
  let slimes = s.slimes.slice().sort((a, b) => b.step - a.step);
  let zapped: number | null = null;
  let friends = s.friends;
  if (right && slimes.length) {
    const n = Math.min(slimes.length, Math.max(1, Math.ceil(towers / 2)));
    zapped = slimes[0]!.id;
    friends += n;
    slimes = slimes.slice(n);
  }
  slimes = slimes.map((m) => ({ ...m, step: m.step + 1 }));
  const reached = slimes.filter((m) => m.step >= s.pathLen).length;
  slimes = slimes.filter((m) => m.step < s.pathLen);
  let spawned = s.spawned;
  if (spawned < s.totalSlimes) {
    slimes.push({ id: spawned, step: 0, color: spawned % 4 });
    spawned++;
  }
  return { ...s, towers, slimes, friends, spawned, shields: Math.max(0, s.shields - reached), last: { right, zapped, reached } };
}

// ---------- cooking (order) ----------

export interface CookState {
  /** correct order */
  steps: string[];
  /** indices into `steps` already placed */
  done: number;
  mistakes: number;
  lastWrong: number | null;
}

export const cookInit = (steps: string[]): CookState => ({ steps, done: 0, mistakes: 0, lastWrong: null });

/** Tap a step (by its text). Only the next one in order is accepted; others bounce back. */
export function cookTap(s: CookState, text: string): CookState {
  if (s.done >= s.steps.length) return s;
  if (s.steps[s.done] === text) return { ...s, done: s.done + 1, lastWrong: null };
  return { ...s, mistakes: s.mistakes + 1, lastWrong: (s.lastWrong ?? 0) + 1 };
}

export const cookDone = (s: CookState) => s.done >= s.steps.length;

// ---------- pet ----------

export const PET_STAGES = [
  { xp: 0, label: 'Huevito' },
  { xp: 15, label: 'Bebé' },
  { xp: 50, label: 'Curiosa' },
  { xp: 120, label: 'Sabia' },
] as const;

export function petStage(xp: number): number {
  let st = 0;
  PET_STAGES.forEach((s, i) => {
    if (xp >= s.xp) st = i;
  });
  return st;
}

/** 0..1 progress towards the next stage (1 at the last stage). */
export function petProgress(xp: number): number {
  const st = petStage(xp);
  const next = PET_STAGES[st + 1];
  if (!next) return 1;
  const cur = PET_STAGES[st]!.xp;
  return (xp - cur) / (next.xp - cur);
}
