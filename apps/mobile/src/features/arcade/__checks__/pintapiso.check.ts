/** Run: npx tsx src/features/arcade/__checks__/pintapiso.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/pintapiso/sim';

check<sim.PaintState>('pintapiso', sim, sim.SLOTS, sim.DURATION);
