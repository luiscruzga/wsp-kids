/** Pure-logic checks for walking/conquest. Run: npx tsx src/features/mundo/__checks__/walk.check.ts */
import { BLUEPRINTS, stampEdits } from '../blueprints';
import { applyEdits, SX, SZ, type World } from '../logic';
import { canStand, HALF, HEIGHT, makeWalker, placeStars, reachable, solidAt, stepWalker, touchedStar, type Walker } from '../walk/physics';

let failed = 0;
const ok = (c: boolean, m: string) => {
  if (!c) {
    failed++;
    console.error(`✗ ${m}`);
  }
};
const inside = (w: World, p: Walker) => {
  for (const dx of [-HALF + 0.01, HALF - 0.01]) for (const dz of [-HALF + 0.01, HALF - 0.01]) for (const dy of [0.01, HEIGHT - 0.01]) if (solidAt(w, Math.floor(p.x + dx), Math.floor(p.y + dy), Math.floor(p.z + dz))) return true;
  return false;
};

// empty world: walk to the edge, never leave the island, never sink
{
  const w: World = new Map();
  const p = makeWalker({ x: 12, y: 0, z: 12 });
  for (let i = 0; i < 600; i++) stepWalker(w, p, { x: 1, z: 0.4, jump: i % 50 === 0 }, 1 / 60);
  ok(p.x <= SX - HALF + 1e-6 && p.z <= SZ - HALF + 1e-6 && p.y >= 0, 'stays on the island');
  ok(p.x > SX - 1, 'reached the edge');
}

// stairs: auto-hop climbs one-block steps without pressing jump
{
  const w: World = new Map();
  applyEdits(w, [0, 1, 2, 3].flatMap((s) => Array.from({ length: s + 1 }, (_, y) => ({ x: 10 + s, y, z: 5, b: 4 }))));
  const p = makeWalker({ x: 7, y: 0, z: 5 });
  let top = 0;
  for (let i = 0; i < 400; i++) {
    stepWalker(w, p, { x: 1, z: 0, jump: false }, 1 / 60);
    top = Math.max(top, p.y);
    ok(!inside(w, p), `never inside a block (stairs, step ${i})`);
    if (failed) break;
  }
  ok(top >= 4, `climbed the stairs (top ${top.toFixed(2)})`);
}

// a 2-block wall stops the walker
{
  const w: World = new Map();
  applyEdits(w, Array.from({ length: SZ }, (_, z) => [0, 1].map((y) => ({ x: 14, y, z, b: 4 }))).flat());
  const p = makeWalker({ x: 10, y: 0, z: 5 });
  for (let i = 0; i < 300; i++) stepWalker(w, p, { x: 1, z: 0, jump: i % 20 === 0 }, 1 / 60);
  ok(p.x < 14, 'wall blocks');
}

// every blueprint: stars exist, are standable, reachable and deterministic
for (const bp of BLUEPRINTS) {
  const w: World = new Map();
  applyEdits(w, stampEdits(bp.id, { x: 12, y: 0, z: 12 }, 0));
  ok(w.size > 0, `${bp.id}: stamped`);
  const a = placeStars(w, 5);
  const b = placeStars(w, 5);
  ok(JSON.stringify(a) === JSON.stringify(b), `${bp.id}: deterministic`);
  ok(a.stars.length === 5, `${bp.id}: 5 stars (got ${a.stars.length})`);
  const reach = new Set(reachable(w, a.spawn).map((c) => `${c.x},${c.y},${c.z}`));
  for (const s of a.stars) ok(canStand(w, s.x, s.y, s.z) && reach.has(`${s.x},${s.y},${s.z}`), `${bp.id}: star reachable`);
  // buildings without stairs keep their stars on the meadow; stepped ones (pyramid) get stars up high
  if (bp.id === 'piramide') ok(a.stars.some((s) => s.y > 0), 'piramide: a star up on the steps');
  const p = makeWalker(a.stars[0]);
  ok(touchedStar(p, a.stars, a.stars.map(() => false)) === 0, `${bp.id}: touching works`);
}

if (failed) {
  console.error(`${failed} checks failed`);
  process.exit(1);
}
console.log('walk ok');
