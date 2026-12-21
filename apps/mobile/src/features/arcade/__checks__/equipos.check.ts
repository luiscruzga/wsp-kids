/** Run: npx tsx src/features/arcade/__checks__/equipos.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/equipos/sim';

check<sim.TeamState>('equipos', sim, sim.SLOTS, sim.DURATION + sim.OVERTIME);

const fail = (msg: string) => {
  throw new Error(`equipos: ${msg}`);
};

// seat layouts
const eq = (a: number[], b: number[]) => a.length === b.length && a.every((v, i) => v === b[i]);
if (!eq(sim.arrange(1, '2', 'mezclados').teams, [0, 1, 0, 1])) fail('2v2 mezclados');
if (!eq(sim.arrange(2, '2', 'juntos').teams, [0, 0, 1, 1])) fail('2v2 juntos');
if (!eq(sim.arrange(3, '2', 'juntos').teams, [0, 0, 0, 1, 1, 1])) fail('3 humans together grow the teams to 3v3');
if (sim.arrange(4, '2', 'juntos').seats !== 8) fail('4 humans together → 4v4');
if (sim.arrange(4, '2', 'mezclados').seats !== 4) fail('4 humans mixed stay 2v2');
if (!eq(sim.arrange(2, '3x2', 'juntos').teams, [0, 0, 1, 2, 1, 2])) fail('3 teams, 2 humans together');
if (!eq(sim.arrange(3, '3x2', 'juntos').teams, [0, 1, 2, 0, 1, 2])) fail('3 teams, 3 humans fall back to mixed');
for (const size of ['2', '3', '4', '3x2'] as const)
  for (const mix of ['juntos', 'mezclados'] as const)
    for (let h = 1; h <= 8; h++) {
      const a = sim.arrange(h, size, mix);
      if (a.seats !== a.teams.length || a.seats < h || a.seats > sim.MAX_PLAYERS) fail(`bad layout ${size}/${mix}/${h}`);
      const counts = [0, 0, 0];
      a.teams.forEach((t) => counts[t]++);
      const used = counts.filter((c) => c > 0);
      if (used.some((c) => c !== used[0])) fail(`uneven teams ${size}/${mix}/${h}`);
    }

// full bot matches for every layout: they end, scores only grow, teammates rank together, sprites fit the buffer
for (const size of ['2', '3', '4', '3x2'] as const) {
  const layout = sim.arrange(1, size, 'mezclados');
  const players = layout.teams.map((_, i) => ({ name: `P${i}`, emoji: '🐼', color: '#fff', cpu: true }));
  for (const seed of [1, 7, 99]) {
    let s = sim.init(players, seed, { difficulty: 'normal', teams: layout.teams });
    if (s.teams !== (size === '3x2' ? 3 : 2)) fail(`team count ${size}`);
    const out = new Array(2 + sim.SLOTS * 5).fill(0);
    let prev = 0;
    let steps = 0;
    while (!sim.isOver(s) && steps < 60 * 200) {
      s = sim.step(s, players.map((_, i) => sim.bot(s, i, 'normal')), 1 / 60);
      const total = s.score.reduce((a, b) => a + b, 0);
      if (total < prev) fail('score went down');
      prev = total;
      if (s.carry.some((c) => c < 0 || c > sim.MAX_CARRY)) fail('bad carry');
      if (steps % 30 === 0) {
        sim.pack(s, out);
        if (out.length !== 2 + sim.SLOTS * 5 || out.some((v) => !Number.isFinite(v))) fail('pack wrote outside the buffer or NaN');
      }
      steps++;
    }
    if (!sim.isOver(s)) fail(`match never ends (${size})`);
    if (prev === 0) fail(`bots never scored (${size}, seed ${seed})`);
    const r = sim.ranking(s);
    const per = layout.seats / s.teams;
    for (let k = 0; k < per; k++) if (s.team[r[k]] !== s.team[r[0]]) fail('ranking must list the winning team first');
    console.log(`equipos ${size} seed ${seed}: ${s.score.join('-')} (meta ${s.goal}) en ${Math.round(s.time)} s`);
  }
}
console.log('✓ equipos teams ok');
