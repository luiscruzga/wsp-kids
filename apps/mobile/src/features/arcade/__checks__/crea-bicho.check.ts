import { addToGallery, BODIES, GALLERY_MAX, parseGallery, randomLook, randomName, removeFromGallery } from '../games/crea-bicho/logic';

// Tiny assert (the app has no @types/node). Run with: npx tsx <this file>
const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = "expected truthy") => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? `${JSON.stringify(a)} !deep= ${JSON.stringify(b)}`)),
};

assert.deepEqual(randomLook(5), randomLook(5));
const looks = Array.from({ length: 40 }, (_, i) => randomLook(i * 31 + 1));
assert.ok(new Set(looks.map((l) => l.body)).size > 2, 'variety');
assert.ok(looks.every((l) => l.accent !== l.color), 'accent differs from body');
assert.ok(looks.every((l) => BODIES.some((b) => b.value === l.body)));
assert.ok(randomName(3).length >= 4);
let g = addToGallery([], '  Pepito  ', looks[0], 1);
assert.equal(g[0].name, 'Pepito');
assert.equal(addToGallery([], '   ', looks[0], 2)[0].name, 'Sin nombre');
for (let i = 0; i < 40; i++) g = addToGallery(g, 'B' + i, looks[i % 40], 10 + i);
assert.equal(g.length, GALLERY_MAX);
assert.equal(g[0].name, 'B39', 'newest first');
assert.equal(removeFromGallery(g, g[0].id).length, GALLERY_MAX - 1);
// storage round trip + defensive parsing
assert.deepEqual(parseGallery(JSON.stringify(g)), g);
assert.deepEqual(parseGallery('nope'), []);
assert.deepEqual(parseGallery(JSON.stringify([{ id: 1, name: 'x', look: { body: 'triangle', color: '#000' } }, null])), []);
assert.deepEqual(parseGallery(null), []);
console.log('crea-bicho ok');
