/** Shared harness for the fiesta sim checks (pure logic, Node via tsx). */
import type { PlayerInput } from '../../engine/arena';
import type { Difficulty, PlayerProfile } from '../../types';

export interface Sim<S> {
  init(players: PlayerProfile[], seed: number, opts: { difficulty: Difficulty }): S;
  step(s: S, inputs: PlayerInput[], dt: number): S;
  bot(s: S, i: number, d: Difficulty): PlayerInput;
  isOver(s: S): boolean;
  ranking(s: S): number[];
  hud(s: S): { scores: unknown[]; timeLeft: number };
  drainEvents(s: S): unknown[];
  pack(s: S, out: number[]): void;
}

const players: PlayerProfile[] = [0, 1, 2, 3].map((i) => ({ name: `P${i}`, emoji: '🐼', color: '#000', cpu: true }));

export function check<S>(name: string, sim: Sim<S>, slots: number, maxSeconds: number) {
  let failures = 0;
  const assert = (ok: boolean, msg: string) => {
    if (!ok) {
      failures++;
      console.error(`✗ ${name}: ${msg}`);
    }
  };
  // Determinism: scripted inputs
  const scripted = (t: number): PlayerInput[] => [0, 1, 2, 3].map((i) => ({ x: Math.sin(t * 0.05 + i), y: Math.cos(t * 0.031 + i * 2), action: (t + i * 7) % 40 < 5 }));
  const run = () => {
    const s = sim.init(players, 1234, { difficulty: 'normal' });
    for (let t = 0; t < 1200; t++) {
      sim.step(s, scripted(t), 1 / 60);
      sim.drainEvents(s);
    }
    return JSON.stringify(s);
  };
  assert(run() === run(), 'not deterministic with scripted inputs');

  // Bots-only rounds terminate with a valid ranking, for every difficulty
  for (const d of ['facil', 'normal', 'dificil'] as Difficulty[]) {
    for (const seed of [1, 42, 999]) {
      const a = sim.init(players, seed, { difficulty: d });
      const b = sim.init(players, seed, { difficulty: d });
      let steps = 0;
      const out = new Array(2 + slots * 5).fill(0);
      while (!sim.isOver(a) && steps < (maxSeconds + 5) * 60) {
        sim.step(a, [0, 1, 2, 3].map((i) => sim.bot(a, i, d)), 1 / 60);
        sim.step(b, [0, 1, 2, 3].map((i) => sim.bot(b, i, d)), 1 / 60);
        sim.drainEvents(a);
        sim.drainEvents(b);
        steps++;
      }
      sim.pack(a, out);
      assert(sim.isOver(a), `${d}/${seed}: round did not end in ${maxSeconds}s`);
      assert(JSON.stringify(a) === JSON.stringify(b), `${d}/${seed}: bot rounds diverged`);
      const r = sim.ranking(a);
      assert(r.length === 4 && new Set(r).size === 4 && r.every((x) => x >= 0 && x < 4), `${d}/${seed}: bad ranking ${r}`);
      assert(out.every((v) => Number.isFinite(v)), `${d}/${seed}: render buffer has NaN`);
      assert(out.length === 2 + slots * 5, `${d}/${seed}: pack wrote past buffer (${out.length})`);
      console.log(`  ${name} ${d}/${seed}: ${(steps / 60).toFixed(1)}s ranking=${r.join(',')} hud=${JSON.stringify(sim.hud(a).scores)}`);
    }
  }
  console.log(failures ? `✗ ${name}: ${failures} failure(s)` : `✓ ${name} ok`);
  if (failures) process.exitCode = 1;
}
