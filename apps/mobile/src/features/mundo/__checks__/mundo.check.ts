/**
 * Pure-logic checks for Mundo Pandi (not imported by the app).
 *   cd apps/mobile && npx tsx src/features/mundo/__checks__/mundo.check.ts
 */
import { BLOCK_BY_INDEX, BLOCKS, isUnlocked } from '../blocks';
import { blueprintCells, BLUEPRINTS, rotateCells, stampEdits } from '../blueprints';
import { applyEdits, fitsPortal, placeArrivalPortal, portalEdits, areaOf, bounds, cellOf, deserialize, getBlock, GROW_MARGIN, inBounds, keyOf, LEGACY_OFFSET, livePortals, MAX_BLOCKS, MAX_HISTORY, newHistory, newWorld, PORTAL, pushHistory, raycast, redo, serialize, START_SIZES, SX, SY, SZ, undo, withoutPortals, type World } from '../logic';

let failed = 0;
const ok = (cond: boolean, msg: string) => {
  if (!cond) {
    failed++;
    console.error(`✗ ${msg}`);
  }
};

// keys
for (const [x, y, z] of [[0, 0, 0], [SX - 1, SY - 1, SZ - 1], [3, 7, 11]] as const) {
  const c = cellOf(keyOf(x, y, z));
  ok(c.x === x && c.y === y && c.z === z, `keyOf/cellOf ${x},${y},${z}`);
}

// blocks catalog
ok(new Set(BLOCKS.map((b) => b.index)).size === BLOCKS.length && new Set(BLOCKS.map((b) => b.id)).size === BLOCKS.length, 'unique block ids');
ok(BLOCKS.every((b, i) => b.index === i + 1), 'block indexes are 1..n');
ok(BLOCKS.filter((b) => !b.level).length >= 6, 'enough free blocks');
ok(isUnlocked(5, null) && isUnlocked(undefined, 1) && !isUnlocked(5, 4) && isUnlocked(5, 5), 'isUnlocked');

// edits + history
const w: World = newWorld();
const h = newHistory();
pushHistory(h, applyEdits(w, [{ x: 1, y: 0, z: 1, b: 1 }, { x: 999, y: 0, z: 0, b: 1 }, { x: 2, y: 0, z: 1, b: 2 }]));
ok(w.size === 2, 'out-of-bounds edits are ignored');
ok(applyEdits(w, [{ x: 1, y: 0, z: 1, b: 1 }]).length === 0, 'no-op edits make no change');
pushHistory(h, applyEdits(w, [{ x: 1, y: 0, z: 1, b: 0 }]));
ok(getBlock(w, 1, 0, 1) === 0 && w.size === 1, 'remove');
undo(w, h);
ok(getBlock(w, 1, 0, 1) === 1, 'undo restores');
undo(w, h);
ok(w.size === 0 && undo(w, h) === null, 'undo to empty');
redo(w, h);
redo(w, h);
ok(w.size === 1 && getBlock(w, 2, 0, 1) === 2 && redo(w, h) === null, 'redo');
for (let i = 0; i < MAX_HISTORY + 10; i++) pushHistory(h, applyEdits(w, [{ x: 5, y: 0, z: 5, b: (i % 3) + 1 }, { x: 6, y: 1, z: 5, b: ((i + 1) % 3) + 1 }]));
ok(h.undo.length === MAX_HISTORY && h.redo.length === 0, 'history is capped and redo cleared');

// serialization round trip (with every blueprint stamped)
for (const bp of BLUEPRINTS) {
  const cells = blueprintCells(bp.id);
  ok(cells.length > 5, `${bp.id} has blocks`);
  ok(cells.every((c) => BLOCK_BY_INDEX[c.b]), `${bp.id} uses known blocks`);
  ok(Math.min(...cells.map((c) => c.y)) === 0, `${bp.id} sits on the floor`);
  for (let t = 0; t < 4; t++) {
    for (const anchor of [{ x: 0, y: 0, z: 0 }, { x: SX - 1, y: 0, z: SZ - 1 }, { x: 80, y: SY - 1, z: 80 }, { x: 80, y: 0, z: 80 }]) {
      const edits = stampEdits(bp.id, anchor, t);
      ok(edits.length === cells.length && edits.every((e) => inBounds(e.x, e.y, e.z)), `${bp.id} fits (turn ${t})`);
    }
  }
  ok(rotateCells(rotateCells(cells, 1), 3).every((c, i) => c.x === cells[i]!.x && c.z === cells[i]!.z), `${bp.id} rotates back`);
  const world: World = newWorld();
  applyEdits(world, stampEdits(bp.id, { x: 80, y: 0, z: 80 }, 1));
  const text = serialize(world);
  const back = deserialize(text, BLOCKS.length);
  ok(back.size === world.size && [...world].every(([k, b]) => back.get(k) === b), `${bp.id} serializes (${world.size} blocks → ${text.length} chars)`);
}
ok(BLUEPRINTS.length >= 12 && BLUEPRINTS.filter((b) => !b.level).length >= 3, 'blueprint catalog');
ok(deserialize('garbage').size === 0 && deserialize(null).size === 0 && deserialize('m1;zz.1,-5.1,1.999,3.1.zzzz,4.2').size === 2, 'deserialize is tolerant');
ok(deserialize('m2;1c;zz.1,-5.1,1.999,3.1.zzzz,4.2;nope,1:L').size === 2, 'm2 deserialize is tolerant');
// a run must not wrap to the next row
const edge: World = newWorld();
applyEdits(edge, [{ x: SX - 1, y: 0, z: 0, b: 1 }, { x: 0, y: 0, z: 1, b: 1 }]);
ok(deserialize(serialize(edge)).size === 2 && serialize(edge).split(',').length === 2, 'runs stop at row ends');

// picking
const p: World = newWorld();
let hit = raycast(p, [80.5, 10, 80.5], [0, -1, 0]);
ok(!!hit && hit.cell === null && hit.place?.x === 80 && hit.place.y === 0 && hit.place.z === 80, 'ray hits the ground');
ok(raycast(p, [5.5, 10, 5.5], [0, -1, 0]) === null, 'no ground outside the island');
applyEdits(p, [{ x: 80, y: 0, z: 80, b: 1 }]);
hit = raycast(p, [80.5, 10, 80.5], [0, -1, 0]);
ok(hit?.cell?.y === 0 && hit.place?.y === 1, 'ray hits the top of a block');
hit = raycast(p, [-10, 0.5, 80.5], [1, 0, 0]);
ok(hit?.cell?.x === 80 && hit.place?.x === 79, 'ray from outside hits the side');
ok(raycast(p, [80.5, 60, 80.5], [0, 1, 0]) === null && raycast(p, [-5, 5, -5], [-1, 0, 0]) === null, 'rays that miss');
hit = raycast(p, [120, 30, 120], [-0.5, -0.6, -0.5]);
ok(!!hit && (hit.cell !== null || hit.place !== null), 'diagonal ray lands');
const b = bounds(p);
ok(b?.min.x === 80 && b.max.y === 0 && bounds(newWorld()) === null, 'bounds');

// the island starts at the chosen size and grows as you build near its edge
{
  const w = newWorld(START_SIZES.grande);
  const a0 = areaOf(w);
  ok(a0.x1 - a0.x0 === 48 && a0.z1 - a0.z0 === 48 && a0.x0 === 56, `starts at 48 (got ${a0.x1 - a0.x0})`);
  applyEdits(w, [{ x: a0.x1 - 2, y: 0, z: 80, b: 1 }]);
  const a1 = areaOf(w);
  ok(a1.x1 > a0.x1 && a1.x1 >= a0.x1 - 2 + 1 + GROW_MARGIN && a1.x0 === a0.x0 && (a1.x1 - a0.x1) % 8 === 0, `grows toward the build (${a0.x1} → ${a1.x1})`);
  applyEdits(w, [{ x: SX - 1, y: 0, z: SZ - 1, b: 1 }, { x: 0, y: 0, z: 0, b: 1 }]);
  const a2 = areaOf(w);
  ok(a2.x0 === 0 && a2.z0 === 0 && a2.x1 === SX && a2.z1 === SZ, 'never grows past the grid');
  const g = newWorld(START_SIZES.gigante);
  ok(areaOf(g).x1 - areaOf(g).x0 === 96, 'gigante starts at 96');
}

// old worlds (m1, 24 × 16 × 24) land in the middle and keep their small island until edited
{
  const old = deserialize('m1;0.1.5,o.2,' + (23 + 23 * 24 + 15 * 576).toString(36) + '.4', BLOCKS.length);
  ok(old.legacy && old.size === 7, 'old world read');
  ok(getBlock(old, LEGACY_OFFSET, 0, LEGACY_OFFSET) === 1 && getBlock(old, LEGACY_OFFSET + 4, 0, LEGACY_OFFSET) === 1 && getBlock(old, LEGACY_OFFSET + 23, 15, LEGACY_OFFSET + 23) === 4, 'old blocks moved to the middle');
  const a = areaOf(old);
  ok(a.x0 === LEGACY_OFFSET && a.x1 === LEGACY_OFFSET + 24, 'old island kept');
  const again = deserialize(serialize(old), BLOCKS.length);
  ok(!again.legacy && again.size === old.size && [...old].every(([k, v]) => again.get(k) === v), 'saved again as m2');
}

// portals: placed, linked, saved, dropped when broken; remixes have none
{
  const w = newWorld();
  const base = { x: 70, y: 0, z: 70 };
  ok(fitsPortal(w, base), 'portal fits on the meadow');
  applyEdits(w, portalEdits(base));
  ok(!fitsPortal(w, base) && getBlock(w, 70, 1, 70) === PORTAL, 'portal column');
  w.portals.set(keyOf(70, 0, 70), 'Lw123abc');
  w.portals.set(keyOf(10, 0, 10), 'Lghost'); // no portal there
  const text = serialize(w);
  ok(text.startsWith('m2;1c;') && text.endsWith(`;${keyOf(70, 0, 70).toString(36)}:Lw123abc`), `portals saved (${text})`);
  const back = deserialize(text, BLOCKS.length);
  ok(back.portals.size === 1 && back.portals.get(keyOf(70, 0, 70)) === 'Lw123abc' && livePortals(back).length === 1, 'portals read back');
  ok(deserialize(text.replace('Lw123abc', 'X<bad>'), BLOCKS.length).portals.size === 0, 'bad targets are dropped');
  applyEdits(back, [{ x: 70, y: 0, z: 70, b: 0 }, { x: 70, y: 1, z: 70, b: 0 }]);
  ok(!serialize(back).includes(':L'), 'removed portal is not saved');
  const plain = withoutPortals(deserialize(text, BLOCKS.length));
  ok(plain.portals.size === 0 && ![...plain.values()].includes(PORTAL), 'remix copy has no portals');
  const fresh = newWorld();
  ok(placeArrivalPortal(fresh, 'Lhome') && livePortals(fresh).length === 1 && fresh.size === 2, 'arrival portal placed');
}

// a world can't go over the block limit
{
  const w = newWorld();
  const edits = [];
  for (let i = 0; i < MAX_BLOCKS + 50; i++) edits.push({ x: i % SX, y: Math.floor(i / (SX * SZ)), z: Math.floor(i / SX) % SZ, b: 1 });
  applyEdits(w, edits);
  ok(w.size === MAX_BLOCKS, 'block limit');
  ok(applyEdits(w, [{ x: 0, y: 0, z: 0, b: 2 }]).length === 1, 'painting still works when full');
}

console.log(failed ? `${failed} check(s) failed` : `mundo: all checks passed (${BLUEPRINTS.length} planos, ${BLOCKS.length} bloques)`);
if (failed) process.exit(1);
