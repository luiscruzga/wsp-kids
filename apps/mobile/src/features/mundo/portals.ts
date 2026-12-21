/**
 * Mundo Pandi portals: a 2-block column of the portal block whose base leads to another world.
 * Own worlds link with `L<local id>`; friends' shared worlds with `C<creation id>`. When a kid links
 * two of their own worlds, the other one gets a portal back so they can travel both ways.
 */
import { BLOCKS } from './blocks';
import { deserialize, livePortals, localTarget, newWorld, placeArrivalPortal, serialize } from './logic';
import { cleanName, createWorld, MAX_NAME, readWorld, saveWorld, worldsNow } from './store';

/** Adds a portal back to `fromId` in my local world `toId` (if it doesn't have one already). */
export async function linkBack(toId: string, fromId: string): Promise<void> {
  const meta = worldsNow().find((m) => m.id === toId);
  if (!meta || toId === fromId) return;
  const w = deserialize(await readWorld(toId), BLOCKS.length);
  const back = localTarget(fromId);
  if (livePortals(w).some((p) => p.target === back)) return;
  w.legacy = false;
  if (placeArrivalPortal(w, back)) saveWorld(toId, serialize(w), w.size);
}

/** A brand-new world behind a portal ("Más allá de …") that already has the way back. Null when full. */
export function createPortalWorld(fromId: string, fromName: string, start: number): string | null {
  const w = newWorld(start);
  placeArrivalPortal(w, localTarget(fromId));
  const prefix = 'Más allá de ';
  const name = cleanName(`${prefix}${fromName}`.slice(0, MAX_NAME));
  return createWorld(name, { serialized: serialize(w), blocks: w.size });
}
