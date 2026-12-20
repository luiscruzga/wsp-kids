/** Run: npx tsx src/features/arcade/__checks__/pelota.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/pelota/sim';

check<sim.PelotaState>('pelota', sim, sim.SLOTS, sim.DURATION);
