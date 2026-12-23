/**
 * Frame pacing: turns screen frames into fixed 1/60 s simulation steps without judder. Pure logic (see
 * `__checks__/pacing.check.ts`).
 *
 * - On a 60 Hz screen a frame lasts 16.7 ms ± noise. Counting raw time makes some frames run 0 steps and the next
 *   one 2, which looks like tiny jumps. Frames that are almost a whole number of steps count as exactly that number.
 * - On 90/120 Hz screens, in slow motion or at "Fácil" speed (0.85) a frame is never a whole step. There the sprites
 *   are drawn between the last two steps (one step late: 16 ms) so they move the same distance in every frame.
 */
export const FIXED_STEP = 1 / 60;
const HEADER = 2;
const STRIDE = 5;
/** Longer moves in one step (world units) are teleports: don't slide across the screen. */
const JUMP = 12;
const MAX_STEPS = 6;

export interface Pacer {
  last: number;
  acc: number;
  /** Frames left drawing in between steps (keeps the mode stable). */
  between: number;
}
export const newPacer = (): Pacer => ({ last: 0, acc: 0, between: 0 });

/** Steps to run in the frame that starts at `t` ms, and how far to draw between the last two steps (1 = the last one). */
export function pace(p: Pacer, t: number, timeScale: number): { steps: number; mix: number } {
  const raw = p.last ? Math.min(0.1, (t - p.last) / 1000) / FIXED_STEP : 1;
  p.last = t;
  const near = Math.round(raw);
  const frames = near >= 1 && Math.abs(raw - near) < 0.15 ? near : raw;
  const add = frames * timeScale;
  if (Math.abs(add - Math.round(add)) > 0.01) p.between = 30;
  else if (p.between > 0 && add > 0) p.between--;
  p.acc += add;
  let steps = Math.floor(p.acc + 1e-6);
  if (steps >= MAX_STEPS) {
    steps = MAX_STEPS;
    p.acc = 0;
  } else p.acc = Math.max(0, p.acc - steps);
  return { steps, mix: p.between > 0 ? p.acc : 1 };
}

/** The sprite buffer between two steps. */
export function mixFrames(prev: readonly number[], cur: readonly number[], a: number): number[] {
  const out = cur.slice();
  if (a >= 1) return out;
  for (let k = HEADER; k + STRIDE <= cur.length; k += STRIDE) {
    // just appeared: nothing to come from
    if (prev[k + 2] <= 0 && cur[k + 2] > 0) continue;
    const dx = cur[k] - prev[k];
    const dy = cur[k + 1] - prev[k + 1];
    if (Math.abs(dx) > JUMP || Math.abs(dy) > JUMP) continue;
    out[k] = prev[k] + dx * a;
    out[k + 1] = prev[k + 1] + dy * a;
    if (cur[k + 2] > 0) out[k + 2] = prev[k + 2] + (cur[k + 2] - prev[k + 2]) * a;
    const dr = cur[k + 3] - prev[k + 3];
    if (Math.abs(dr) < 1) out[k + 3] = prev[k + 3] + dr * a;
  }
  return out;
}

/** A sprite buffer on its way to the screen. */
export interface Track {
  prev: number[];
  cur: number[];
  /** Pushed since the last step. */
  fresh: boolean;
  show: (buf: number[]) => void;
}
const moving = new Set<Track>();
let stepping = false;

/** Hands over a packed buffer: drawn at the end of the frame when it comes from a loop, right away otherwise. */
export function pushTrack(tr: Track, buf: readonly number[]) {
  if (!stepping) {
    tr.prev = tr.cur = buf.slice();
    tr.show(tr.cur.slice());
    return;
  }
  // several pushes in the same step replace each other
  if (!tr.fresh) tr.prev = tr.cur;
  tr.cur = buf.slice();
  tr.fresh = true;
  moving.add(tr);
}

/** Runs the steps of one frame and draws every buffer they pushed. */
export function runFrame(p: Pacer, t: number, timeScale: number, step: () => void) {
  const { steps, mix } = pace(p, t, timeScale);
  stepping = true;
  for (let i = 0; i < steps; i++) {
    for (const tr of moving) {
      // not pushed in the previous step: it is resting
      if (!tr.fresh) tr.prev = tr.cur;
      tr.fresh = false;
    }
    step();
  }
  stepping = false;
  for (const tr of moving) {
    if (steps === 0 && mix >= 1) continue;
    tr.show(mixFrames(tr.prev, tr.cur, mix));
    if (steps > 0 && !tr.fresh && tr.prev === tr.cur) moving.delete(tr);
  }
}
