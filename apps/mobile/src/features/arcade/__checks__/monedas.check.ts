/** Run: npx tsx src/features/arcade/__checks__/monedas.check.ts */
import { check } from '../games/fiesta-common/check-harness';
import * as sim from '../games/monedas/sim';

check<sim.CoinState>('monedas', sim, sim.SLOTS, sim.DURATION);
