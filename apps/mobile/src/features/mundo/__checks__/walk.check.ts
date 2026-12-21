/** Pure-logic checks for walking/conquest. Run: npx tsx src/features/mundo/__checks__/walk.check.ts */
import { BLUEPRINTS, stampEdits } from '../blueprints';
import { applyEdits, placeArrivalPortal, portalEdits, areaOf, keyOf, localTarget, newWorld, type World } from '../logic';
import { arrivalSpot, canStand, HALF, HEIGHT, makeWalker, placeStars, portalUnder, reachable, solidAt, stepWalker, touchedStar, type Walker } from '../walk/physics';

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
  const w: World = newWorld();
  const a = areaOf(w);
  const p = makeWalker({ x: 80, y: 0, z: 80 });
  for (let i = 0; i < 900; i++) stepWalker(w, p, { x: 1, z: 0.4, jump: i % 50 === 0 }, 1 / 60);
  ok(p.x <= a.x1 - HALF + 1e-6 && p.z <= a.z1 - HALF + 1e-6 && p.y >= 0, 'stays on the island');
  ok(p.x > a.x1 - 1, 'reached the edge');
}

// stairs: auto-hop climbs one-block steps without pressing jump
{
  const w: World = newWorld();
  applyEdits(w, [0, 1, 2, 3].flatMap((s) => Array.from({ length: s + 1 }, (_, y) => ({ x: 80 + s, y, z: 75, b: 4 }))));
  const p = makeWalker({ x: 77, y: 0, z: 75 });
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
  const w: World = newWorld();
  applyEdits(w, Array.from({ length: 160 }, (_, z) => [0, 1].map((y) => ({ x: 84, y, z, b: 4 }))).flat());
  const p = makeWalker({ x: 80, y: 0, z: 75 });
  for (let i = 0; i < 300; i++) stepWalker(w, p, { x: 1, z: 0, jump: i % 20 === 0 }, 1 / 60);
  ok(p.x < 84, 'wall blocks');
}

// every blueprint: stars exist, are standable, reachable and deterministic
for (const bp of BLUEPRINTS) {
  const w: World = newWorld();
  applyEdits(w, stampEdits(bp.id, { x: 80, y: 0, z: 80 }, 0));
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

// portals: walk into one to travel; arriving puts you next to the way back
{
  const w = newWorld();
  applyEdits(w, portalEdits({ x: 80, y: 0, z: 70 }));
  w.portals.set(keyOf(80, 0, 70), 'Lother');
  ok(!solidAt(w, 80, 0, 70) && !solidAt(w, 80, 1, 70), 'portals can be walked into');
  const p = makeWalker({ x: 80, y: 0, z: 74 });
  let seen: string | null = null;
  for (let i = 0; i < 240 && !seen; i++) {
    stepWalker(w, p, { x: 0, z: -1, jump: false }, 1 / 60);
    seen = portalUnder(w, p)?.target ?? null;
  }
  ok(seen === 'Lother', `walked into the portal (${seen})`);
  const spot = arrivalSpot(w, 'Lother');
  ok(!!spot && Math.abs(spot.x - 80) + Math.abs(spot.z - 70) <= 2 && canStand(w, spot.x, spot.y, spot.z), 'arrival next to the portal back');
  ok(arrivalSpot(w, 'Lnowhere') === null, 'no arrival spot without a portal back');
  const fresh = newWorld();
  placeArrivalPortal(fresh, localTarget('home'));
  const s2 = arrivalSpot(fresh, localTarget('home'));
  ok(!!s2 && placeStars(fresh).stars.length === 5, 'a world made behind a portal is ready to walk');
}

if (failed) {
  console.error(`${failed} checks failed`);
  process.exit(1);
}
console.log('walk ok');
