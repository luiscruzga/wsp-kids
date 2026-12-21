/** Run: npx tsx src/features/arcade/__checks__/equipos.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/equipos/sim';

check<sim.TeamState>('equipos', sim, sim.SLOTS, sim.DURATION + sim.OVERTIME);

// teams: a full bot match always ends with a winner or by the overtime cap, and scores only grow
const players = [0, 1, 2, 3].map((i) => ({ name: `P${i}`, emoji: '🐼', color: '#fff', cpu: true }));
for (const seed of [1, 7, 99]) {
  let s = sim.init(players, seed, { difficulty: 'normal' });
  let prev = 0;
  let steps = 0;
  while (!sim.isOver(s) && steps < 60 * 200) {
    s = sim.step(s, players.map((_, i) => sim.bot(s, i, 'normal')), 1 / 60);
    const total = s.score[0] + s.score[1];
    if (total < prev) throw new Error('equipos: score went down');
    prev = total;
    if (s.carry.some((c) => c < 0 || c > sim.MAX_CARRY)) throw new Error('equipos: bad carry');
    steps++;
  }
  if (!sim.isOver(s)) throw new Error('equipos: match never ends');
  if (prev === 0) throw new Error(`equipos: bots never scored (seed ${seed})`);
  const r = sim.ranking(s);
  if (sim.teamOf(r[0]) !== sim.teamOf(r[1])) throw new Error('equipos: ranking must list the winning team first');
  console.log(`equipos seed ${seed}: ${s.score[0]}-${s.score[1]} en ${Math.round(s.time)} s`);
}
