/**
 * Pure-logic checks for Mundo Pandi (not imported by the app).
 *   cd apps/mobile && npx tsx src/features/mundo/__checks__/mundo.check.ts
 */
import { BLOCK_BY_INDEX, BLOCKS, isUnlocked } from '../blocks';
import { blueprintCells, BLUEPRINTS, rotateCells, stampEdits } from '../blueprints';
import { applyEdits, bounds, cellOf, deserialize, getBlock, inBounds, keyOf, MAX_HISTORY, newHistory, pushHistory, raycast, redo, serialize, SX, SY, SZ, undo, type World } from '../logic';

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
const w: World = new Map();
const h = newHistory();
pushHistory(h, applyEdits(w, [{ x: 1, y: 0, z: 1, b: 1 }, { x: 99, y: 0, z: 0, b: 1 }, { x: 2, y: 0, z: 1, b: 2 }]));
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
    for (const anchor of [{ x: 0, y: 0, z: 0 }, { x: SX - 1, y: 0, z: SZ - 1 }, { x: 12, y: SY - 1, z: 12 }, { x: 12, y: 0, z: 12 }]) {
      const edits = stampEdits(bp.id, anchor, t);
      ok(edits.length === cells.length && edits.every((e) => inBounds(e.x, e.y, e.z)), `${bp.id} fits (turn ${t})`);
    }
  }
  ok(rotateCells(rotateCells(cells, 1), 3).every((c, i) => c.x === cells[i]!.x && c.z === cells[i]!.z), `${bp.id} rotates back`);
  const world: World = new Map();
  applyEdits(world, stampEdits(bp.id, { x: 12, y: 0, z: 12 }, 1));
  const text = serialize(world);
  const back = deserialize(text, BLOCKS.length);
  ok(back.size === world.size && [...world].every(([k, b]) => back.get(k) === b), `${bp.id} serializes (${world.size} blocks → ${text.length} chars)`);
}
ok(BLUEPRINTS.length >= 12 && BLUEPRINTS.filter((b) => !b.level).length >= 3, 'blueprint catalog');
ok(deserialize('garbage').size === 0 && deserialize(null).size === 0 && deserialize('m1;zz.1,-5.1,1.999,3.1.zzzz,4.2').size === 2, 'deserialize is tolerant');
// a run must not wrap to the next row
const edge: World = new Map();
applyEdits(edge, [{ x: SX - 1, y: 0, z: 0, b: 1 }, { x: 0, y: 0, z: 1, b: 1 }]);
ok(deserialize(serialize(edge)).size === 2 && serialize(edge).split(',').length === 2, 'runs stop at row ends');

// picking
const p: World = new Map();
let hit = raycast(p, [5.5, 10, 5.5], [0, -1, 0]);
ok(!!hit && hit.cell === null && hit.place?.x === 5 && hit.place.y === 0 && hit.place.z === 5, 'ray hits the ground');
applyEdits(p, [{ x: 5, y: 0, z: 5, b: 1 }]);
hit = raycast(p, [5.5, 10, 5.5], [0, -1, 0]);
ok(hit?.cell?.y === 0 && hit.place?.y === 1, 'ray hits the top of a block');
hit = raycast(p, [-10, 0.5, 5.5], [1, 0, 0]);
ok(hit?.cell?.x === 5 && hit.place?.x === 4, 'ray from outside hits the side');
ok(raycast(p, [5.5, 30, 5.5], [0, 1, 0]) === null && raycast(p, [-5, 5, -5], [-1, 0, 0]) === null, 'rays that miss');
hit = raycast(p, [40, 30, 40], [-0.5, -0.6, -0.5]);
ok(!!hit && (hit.cell !== null || hit.place !== null), 'diagonal ray lands');
const b = bounds(p);
ok(b?.min.x === 5 && b.max.y === 0 && bounds(new Map()) === null, 'bounds');

console.log(failed ? `${failed} check(s) failed` : `mundo: all checks passed (${BLUEPRINTS.length} planos, ${BLOCKS.length} bloques)`);
if (failed) process.exit(1);
