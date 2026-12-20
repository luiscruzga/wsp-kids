/** Run: npx tsx src/features/arcade/__checks__/empujones.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/empujones/sim';

check<sim.EmpState>('empujones', sim, sim.SLOTS, sim.DURATION);
