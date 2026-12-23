/** Frame pacing: even movement at any refresh rate. Run: npx tsx src/features/arcade/__checks__/pacing.check.ts */
import { mixFrames, newPacer, pushTrack, runFrame, type Track } from '../engine/pacing';

// Tiny assert (the app has no @types/node)
const assert = {
  ok: (v: unknown, m = 'expected truthy') => {
    if (!v) throw new Error(m);
  },
  equal: (a: unknown, b: unknown) => {
    if (a !== b) throw new Error(`${String(a)} !== ${String(b)}`);
  },
};

const noise = (i: number) => Math.sin(i * 12.9898) * 1.2;

/** Moves a sprite 1 unit per step and returns what the screen shows in each frame. */
function simulate(hz: number, timeScale: number, frames = 400) {
  const p = newPacer();
  const shown: number[] = [];
  let x = 0;
  let steps = 0;
  let last = 0;
  const tr: Track = { prev: [0, 0, 0, 0, 1, 0, 0], cur: [0, 0, 0, 0, 1, 0, 0], fresh: false, show: (b) => (last = b[2]) };
  for (let i = 1; i <= frames; i++) {
    runFrame(p, 1000 + (i * 1000) / hz + noise(i), timeScale, () => {
      steps++;
      x += 1;
      pushTrack(tr, [0, 0, x % 1e9, 0, 1, 0, 0]);
    });
    shown.push(last);
  }
  return { shown, steps };
}

for (const [hz, ts] of [[60, 1], [90, 1], [120, 1], [60, 0.85], [90, 0.85], [60, 0.3]] as const) {
  const { shown, steps } = simulate(hz, ts);
  const want = (60 / hz) * ts;
  const moves = shown.slice(40).map((v, i, a) => (i ? v - a[i - 1] : want)).slice(1);
  const worst = Math.max(...moves.map((m) => Math.abs(m - want)));
  assert.ok(worst < 0.25, `${hz} Hz ×${ts}: uneven movement (${worst.toFixed(2)} steps)`);
  assert.ok(Math.abs(steps - 400 * want) <= 3, `${hz} Hz ×${ts}: the game runs at the wrong speed (${steps})`);
  if (hz === 60 && ts === 1) assert.ok(worst < 1e-6, '60 Hz: exactly one step per frame');
}

// teleports and new sprites are not smeared across the screen
assert.equal(mixFrames([0, 0, 5, 5, 1, 0, 0], [0, 0, 90, 5, 1, 0, 0], 0.5)[2], 90);
assert.equal(mixFrames([0, 0, 5, 5, 0, 0, 0], [0, 0, 9, 5, 1, 0, 0], 0.5)[2], 9);
assert.equal(mixFrames([0, 0, 5, 5, 1, 0, 0], [0, 0, 7, 5, 1, 0, 0], 0.5)[2], 6);
// frozen time (hit stop) doesn't move anything
assert.equal(simulate(60, 0).steps, 0);
console.log('pacing ✅');
