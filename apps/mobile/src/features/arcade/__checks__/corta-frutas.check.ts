import { CHAIN_WINDOW, endSwipe, FREEZE_SCALE, FRUIT_R, H, initCut, K, MAX_FRUITS, segDist, slice, stepCut, TIME_LIMIT, W, type CutState } from '../games/corta-frutas/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

const dt = 1 / 60;
/** Empty board with spawns turned off. */
const quiet = (s: CutState) => {
  s.spawnIn = 999;
  for (const f of s.fruits) f.active = false;
  return s;
};
const place = (s: CutState, i: number, kind: number, x: number, y: number, vy = 0) => {
  s.fruits[i] = { active: true, kind, x, y, vx: 0, vy, rot: 0, spin: 0, wait: 0, free: false };
};

// determinism with the same seed (including swipes)
{
  const a = initCut(42, 'normal');
  const b = initCut(42, 'normal');
  for (let i = 0; i < 2400; i++) {
    if (i % 20 === 0) {
      slice(a, 0, 60, W, 60);
      slice(b, 0, 60, W, 60);
    }
    stepCut(a, dt);
    stepCut(b, dt);
  }
  assert.deepEqual(a, b, 'same seed, same game');
  const c = initCut(43, 'normal');
  for (let i = 0; i < 600; i++) stepCut(c, dt);
  const d = initCut(42, 'normal');
  for (let i = 0; i < 600; i++) stepCut(d, dt);
  assert.ok(JSON.stringify(c.fruits) !== JSON.stringify(d.fruits), 'different seeds differ');
}

// a swipe through a fruit slices it and scores
{
  const s = quiet(initCut(1, 'normal'));
  place(s, 0, K.naranja, 80, 60);
  const n = slice(s, 60, 55, 100, 65);
  assert.equal(n, 1);
  assert.ok(!s.fruits[0].active, 'fruit gone');
  assert.equal(s.score, 10);
  assert.equal(s.sliced, 1);
  assert.ok(s.events.some((e) => e.type === 'slice' && e.kind === K.naranja));
  assert.equal(s.halves.filter((h) => h.active).length, 2, 'two halves');
  assert.equal(s.stains.filter((x) => x.active).length, 1, 'juice stain');
  // a segment that misses does nothing
  place(s, 1, K.kiwi, 80, 20);
  assert.equal(slice(s, 0, 100, 20, 110), 0);
  assert.ok(s.fruits[1].active);
}

// one swipe through 3 fruits gives a combo
{
  const s = quiet(initCut(2, 'normal'));
  place(s, 0, K.sandia, 40, 50);
  place(s, 1, K.manzana, 80, 50);
  place(s, 2, K.coco, 120, 50);
  slice(s, 20, 50, 70, 50);
  slice(s, 70, 50, 140, 50);
  endSwipe(s);
  const combo = s.events.find((e) => e.type === 'combo');
  assert.ok(combo && combo.n === 3, 'combo x3');
  assert.equal(s.score, 30 + 30);
  assert.equal(s.bestCombo, 3);
  // two fruits are not a combo; the chain also closes by itself after the window
  const t = quiet(initCut(3, 'normal'));
  place(t, 0, K.kiwi, 40, 50);
  place(t, 1, K.kiwi, 60, 50);
  slice(t, 30, 50, 70, 50);
  for (let i = 0; i < Math.ceil(CHAIN_WINDOW / dt) + 2; i++) stepCut(t, dt);
  assert.ok(!t.events.some((e) => e.type === 'combo'));
  assert.equal(t.chain.n, 0);
}

// a bomb costs a life (normal) or ends the run (dificil)
{
  const s = quiet(initCut(4, 'normal'));
  const lives = s.lives;
  place(s, 0, K.bomba, 80, 60);
  slice(s, 70, 60, 90, 60);
  assert.equal(s.lives, lives - 1);
  assert.equal(s.bombs, 1);
  assert.ok(s.events.some((e) => e.type === 'bomb'));
  assert.equal(s.halves.filter((h) => h.active).length, 0, 'bombs do not split');
  const d = quiet(initCut(5, 'dificil'));
  place(d, 0, K.bomba, 80, 60);
  slice(d, 70, 60, 90, 60);
  assert.ok(d.over && d.overReason === 'bomb', 'bomb ends dificil');
  // contrarreloj: bombs cost points, never lives
  const c = quiet(initCut(6, 'normal', 'contrarreloj'));
  c.score = 100;
  place(c, 0, K.bomba, 80, 60);
  slice(c, 70, 60, 90, 60);
  assert.equal(c.score, 70);
  assert.ok(!c.over);
}

// a fallen fruit costs a life in Clásico but not in Contrarreloj
{
  const s = quiet(initCut(7, 'normal'));
  const lives = s.lives;
  place(s, 0, K.pina, 80, H + 2, 40);
  for (let i = 0; i < 60; i++) stepCut(s, dt);
  assert.equal(s.lives, lives - 1);
  assert.ok(s.events.some((e) => e.type === 'miss'));
  // falling bombs and frenzy fruits are free
  place(s, 0, K.bomba, 80, H + 2, 40);
  place(s, 1, K.kiwi, 60, H + 2, 40);
  s.fruits[1].free = true;
  for (let i = 0; i < 60; i++) stepCut(s, dt);
  assert.equal(s.lives, lives - 1);
  const c = quiet(initCut(7, 'normal', 'contrarreloj'));
  place(c, 0, K.pina, 80, H + 2, 40);
  for (let i = 0; i < 60; i++) stepCut(c, dt);
  assert.ok(!c.over && !c.events.some((e) => e.type === 'miss'));
  assert.equal(c.missed, 1);
  // running out of lives ends Clásico
  const e = quiet(initCut(8, 'dificil'));
  e.lives = 1;
  place(e, 0, K.naranja, 80, H + 2, 40);
  for (let i = 0; i < 60; i++) stepCut(e, dt);
  assert.ok(e.over && e.overReason === 'lives');
}

// ice slows time
{
  const s = quiet(initCut(9, 'normal'));
  const ref = quiet(initCut(9, 'normal'));
  place(s, 0, K.hielo, 80, 60);
  slice(s, 70, 60, 90, 60);
  assert.ok(s.freeze > 0 && s.events.some((e) => e.type === 'freeze'));
  place(s, 1, K.naranja, 40, 30, -60);
  place(ref, 1, K.naranja, 40, 30, -60);
  stepCut(s, dt);
  stepCut(ref, dt);
  const movedSlow = Math.abs(s.fruits[1].y - 30);
  const movedNormal = Math.abs(ref.fruits[1].y - 30);
  assert.ok(Math.abs(movedSlow / movedNormal - FREEZE_SCALE) < 0.05, 'moves at FREEZE_SCALE');
  for (let i = 0; i < 6 * 60; i++) stepCut(s, dt);
  assert.equal(s.freeze, 0);
  assert.ok(s.events.some((e) => e.type === 'thaw'));
}

// golden fruit is worth more; rainbow fruit starts a frenzy of side fruits
{
  const s = quiet(initCut(10, 'normal'));
  place(s, 0, K.dorada, 80, 60);
  slice(s, 70, 60, 90, 60);
  assert.equal(s.score, 50);
  assert.ok(s.events.some((e) => e.type === 'golden'));
  place(s, 0, K.arcoiris, 80, 60);
  slice(s, 70, 60, 90, 60);
  assert.ok(s.frenzy > 0 && s.events.some((e) => e.type === 'frenzy'));
  for (let i = 0; i < 60; i++) stepCut(s, dt);
  const side = s.fruits.filter((f) => f.active && f.free).length;
  assert.ok(side >= 4, `frenzy throws many fruits (${side})`);
}

// the timer ends Contrarreloj
{
  const s = initCut(11, 'facil', 'contrarreloj');
  for (let i = 0; i < (TIME_LIMIT - 1) * 60; i++) stepCut(s, dt);
  assert.ok(!s.over, 'still playing at 59 s');
  for (let i = 0; i < 2 * 60; i++) stepCut(s, dt);
  assert.ok(s.over && s.overReason === 'time');
  assert.ok(s.events.some((e) => e.type === 'over'));
  // after the end nothing scores
  const score = s.score;
  place(s, 0, K.naranja, 80, 60);
  slice(s, 70, 60, 90, 60);
  assert.equal(s.score, score);
}

// difficulty changes speed and bombs
{
  const f = initCut(1, 'facil');
  const d = initCut(1, 'dificil');
  assert.ok(f.lives > d.lives, 'facil has more lives');
  assert.equal(f.fruits.length, MAX_FRUITS);
  const count = (diff: 'facil' | 'dificil') => {
    const s = initCut(77, diff, 'contrarreloj');
    let thrown = 0;
    let bombs = 0;
    let was = s.fruits.map((fr) => fr.active);
    for (let i = 0; i < 59 * 60; i++) {
      stepCut(s, dt);
      s.fruits.forEach((fr, k) => {
        if (fr.active && !was[k]) {
          thrown++;
          if (fr.kind === K.bomba) bombs++;
        }
      });
      was = s.fruits.map((fr) => fr.active);
    }
    return { thrown, bombs };
  };
  const easy = count('facil');
  const hard = count('dificil');
  assert.ok(hard.thrown > easy.thrown, `dificil throws more (${hard.thrown} > ${easy.thrown})`);
  assert.ok(hard.bombs > easy.bombs, `dificil has more bombs (${hard.bombs} > ${easy.bombs})`);
}

// long simulated run with an auto-slicer that never throws
{
  for (const diff of ['facil', 'normal', 'dificil'] as const) {
    for (const mode of ['clasico', 'contrarreloj'] as const) {
      const s = initCut(1234, diff, mode);
      let frames = 0;
      let swipes = 0;
      while (!s.over && frames < 60 * 300) {
        stepCut(s, dt);
        frames++;
        // auto-slicer: cuts every visible fruit that is not a bomb with a short stroke
        if (frames % 4 === 0) {
          for (const f of s.fruits) {
            if (!f.active || f.wait > 0 || f.kind === K.bomba || f.y > H - 4 || f.y < 0) continue;
            const r = FRUIT_R[f.kind];
            const seg = [f.x - r - 1, f.y - 1, f.x + r + 1, f.y + 1] as const;
            const risky = s.fruits.some((b) => b.active && b.kind === K.bomba && segDist(b.x, b.y, ...seg) <= FRUIT_R[K.bomba] + 1);
            if (risky) continue;
            slice(s, ...seg);
            swipes++;
          }
          endSwipe(s);
        }
        s.events.length = 0;
        for (const f of s.fruits) assert.ok(Number.isFinite(f.x) && Number.isFinite(f.y), 'finite positions');
      }
      assert.ok(swipes > 20, `the auto-slicer played ${diff}/${mode} (${swipes})`);
      assert.ok(s.score > 100, `${diff}/${mode} scored ${s.score}`);
      if (mode === 'contrarreloj') assert.ok(s.over && s.overReason === 'time', 'contrarreloj ends by time');
      // finish the halves animation after the end
      for (let i = 0; i < 200; i++) stepCut(s, dt);
      assert.ok(s.halves.every((h) => !h.active), 'halves fall off');
    }
  }
}

console.log('corta-frutas ok');
