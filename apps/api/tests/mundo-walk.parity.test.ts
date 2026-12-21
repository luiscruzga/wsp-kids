/**
 * The server places a world's stars with its own copy of the app's rules (services/mundo-walk.ts).
 * This test imports the app's file and checks both agree. It needs the whole repo (apps/mobile),
 * so it is excluded from the API typecheck that runs on Vercel.
 */
import { describe, expect, it } from 'vitest';
import * as app from '../../mobile/src/features/mundo/walk/physics';
import { deserialize as appDeserialize } from '../../mobile/src/features/mundo/logic';
import { deserialize, placeStars } from '../src/services/mundo-walk.js';

function randomWorld(seed: number): string {
  let a = seed;
  const rnd = () => ((a = (a * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  const runs: string[] = [];
  const keys = new Set<number>();
  // a few towers, walls and pools, blocks 1..20 (19 and 20 don't exist in the app and are skipped)
  for (let i = 0; i < 40 + Math.floor(rnd() * 80); i++) {
    const x = Math.floor(rnd() * 24);
    const z = Math.floor(rnd() * 24);
    const h = 1 + Math.floor(rnd() * 5);
    const b = 1 + Math.floor(rnd() * 20);
    for (let y = 0; y < h; y++) keys.add((x + z * 24 + y * 576) * 32 + b);
  }
  for (const v of keys) runs.push(`${Math.floor(v / 32).toString(36)}.${(v % 32 || 1).toString(36)}`);
  return `m1;${runs.join(',')}`;
}

describe('mundo walk: server and app place the same stars', () => {
  it('agrees on empty, tiny and random worlds', () => {
    const worlds = ['m1;', 'm1;0.1.5,o.2', 'm1;c0.8.c,cc.5.4', ...Array.from({ length: 25 }, (_, i) => randomWorld(i + 1))];
    for (const text of worlds) {
      const mine = placeStars(deserialize(text));
      const theirs = app.placeStars(appDeserialize(text, 18));
      expect(mine).toEqual(theirs);
    }
  });
});
