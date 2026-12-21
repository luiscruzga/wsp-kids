/** Run: npx tsx src/features/arcade/__checks__/ritmo.check.ts */
import { judgeTap, LEAD_IN, makeSong, maxScore, newScore, SONGS, starsFor, sweepMisses, TIMING } from '../games/ritmo/logic';

const fail = (m: string): never => {
  throw new Error(m);
};
const assert = {
  ok: (v: unknown, m = 'expected truthy') => void (v || fail(m)),
  equal: (a: unknown, b: unknown, m?: string) => void (a === b || fail(m ?? `${String(a)} !== ${String(b)}`)),
  deepEqual: (a: unknown, b: unknown, m?: string) => void (JSON.stringify(a) === JSON.stringify(b) || fail(m ?? 'not deep equal')),
};

for (const info of SONGS) {
  for (const d of ['facil', 'normal', 'dificil'] as const) {
    const s = makeSong(info.id, d);
    // deterministic
    assert.deepEqual(s, makeSong(info.id, d), 'same song every time');
    assert.ok(s.notes.length > 20, `${info.id}/${d} has notes (${s.notes.length})`);
    assert.ok(s.notes.every((n) => n.lane >= 0 && n.lane < TIMING[d].lanes && n.pitch >= 0 && n.pitch <= 11), 'lanes and pitches in range');
    assert.ok(s.notes.every((n, i) => i === 0 || n.t > s.notes[i - 1].t), 'sorted, no stacked notes');
    assert.ok(s.notes[0].t >= LEAD_IN, 'lead-in');
    assert.ok(s.end > s.notes[s.notes.length - 1].t, 'end after last note');
    assert.ok(s.beats.some((b) => b.kind === 'kick') && s.beats.some((b) => b.kind === 'snare'), 'backing');
  }
  // fácil is sparser than difícil
  assert.ok(makeSong(info.id, 'facil').notes.length < makeSong(info.id, 'dificil').notes.length, 'facil sparser');
}

// perfect play
const song = makeSong('nube', 'normal');
const sc = newScore();
for (const n of song.notes) {
  const r = judgeTap(song, sc, n.lane, n.t + 0.01, 'normal');
  assert.ok(r && r.j === 'perfect', 'perfect hit');
}
assert.equal(sc.perfect, song.notes.length);
assert.equal(sc.score, maxScore(makeSong('nube', 'normal')));
assert.equal(starsFor(sc.score, maxScore(song)), 3);

// windows: good, then nothing
const s2 = makeSong('bambu', 'normal');
const sc2 = newScore();
const n0 = s2.notes[0];
assert.equal(judgeTap(s2, sc2, n0.lane, n0.t - 0.5, 'normal'), null, 'too early = nothing');
assert.equal(judgeTap(s2, sc2, n0.lane, n0.t + 0.1, 'normal')?.j, 'good');
// a judged note can't be hit twice
assert.ok(judgeTap(s2, sc2, n0.lane, n0.t + 0.1, 'normal')?.note !== n0);

// misses sweep and reset combo
const s3 = makeSong('galaxia', 'facil');
const sc3 = newScore();
const missed = sweepMisses(s3, sc3, s3.end, 'facil');
assert.equal(missed.length, s3.notes.length);
assert.equal(sc3.combo, 0);
assert.equal(sc3.score, 0);
assert.equal(sweepMisses(s3, sc3, s3.end, 'facil').length, 0, 'not swept twice');
console.log('ritmo ok', SONGS.map((x) => `${x.id}:${makeSong(x.id, 'normal').notes.length}`).join(' '));
