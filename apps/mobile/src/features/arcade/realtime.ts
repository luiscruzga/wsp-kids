/**
 * Real-time "fiesta" arena games that can be played over a call.
 *
 * How to sync one (sketch, host-authoritative):
 * - Host runs `game.init(players, seed, { difficulty, variant })` and the fixed-step loop
 *   (`STEP` = 1/60 s) exactly like `engine/arena.tsx` `ArenaHost`, using remote players'
 *   latest `PlayerInput` ({ x, y, action }, sent by guests ~30 Hz) and `game.bot` for empty seats.
 * - Host broadcasts the packed render buffer (`game.pack(state, out)`, a flat number[]
 *   of 2 + slots × 5 numbers) at ~20–30 Hz plus `game.hud(state)` at ~5–10 Hz; guests feed
 *   the buffer into the same shared value that `game.Scene` reads (interpolate if needed).
 * - `isOver` / `ranking` end the round; rounds and podium as in `ArenaHost`.
 * Sims are deterministic (seeded), so lockstep (sync inputs only) is also possible.
 */
import { game as empujones } from './games/empujones';
import { game as equipos } from './games/equipos';
import { game as monedas } from './games/monedas';
import { game as pelota } from './games/pelota';
import { game as pintapiso } from './games/pintapiso';
import type { RealtimeGame } from './engine/arena';

export { STEP, WORLD, NO_INPUT, arenaPlayers } from './engine/arena';
export type { ArenaEvent, ArenaHud, PlayerInput, RealtimeGame, RealtimeOptions, SceneProps } from './engine/arena';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const REALTIME_GAMES: Record<string, RealtimeGame<any>> = {
  empujones,
  equipos,
  monedas,
  pelota,
  pintapiso,
};
