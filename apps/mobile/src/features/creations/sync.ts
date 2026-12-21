/**
 * Shared creations: the kid's device stays the source of truth (Taller library, Mundo worlds).
 * This module remembers which local items are published (`local id → server id`), uploads them
 * and uploads them again when they change. Works offline: a failed upload is retried the next
 * time the hub opens.
 */
import { useEffect, useSyncExternalStore } from 'react';

import { api, del, patch, post } from '@/lib/api';
import type { Creation, CreationKind, CreationRemix } from '@/lib/api-types';
import { prefs } from '@/lib/storage';
import { BLOCKS } from '@/features/mundo/blocks';
import { deserialize, parseTarget, serialize, sharedTarget } from '@/features/mundo/logic';
import { readWorld, type WorldMeta } from '@/features/mundo/store';
import type { SavedGame } from '@/features/taller/store';

export interface ShareLink {
  serverId: string;
  /** Local `updatedAt` (ms) of the version that is on the server. */
  syncedAt: number;
  /** Title that is on the server (a rename doesn't touch `updatedAt`). */
  title?: string;
}
interface LinkData {
  loaded: boolean;
  game: Record<string, ShareLink>;
  world: Record<string, ShareLink>;
  /** Local copies made with "Hacer mi versión": local id → original creation id. */
  remixOf: Record<string, string>;
}

const KEY = 'creations/links';
let data: LinkData = { loaded: false, game: {}, world: {}, remixOf: {} };
const listeners = new Set<() => void>();
const set = (patchData: Partial<LinkData>, persist = true) => {
  data = { ...data, ...patchData };
  listeners.forEach((l) => l());
  if (persist) prefs.set(KEY, JSON.stringify({ game: data.game, world: data.world, remixOf: data.remixOf })).catch(() => {});
};

const rec = <T,>(v: unknown): Record<string, T> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, T>) : {});

let loading: Promise<void> | null = null;
export function loadLinks(): Promise<void> {
  if (!loading) {
    loading = (async () => {
      try {
        const raw = await prefs.get(KEY);
        const v = raw ? (JSON.parse(raw) as Partial<LinkData>) : {};
        set({ loaded: true, game: rec(v.game), world: rec(v.world), remixOf: rec(v.remixOf) }, false);
      } catch {
        set({ loaded: true }, false);
      }
    })();
  }
  return loading;
}

export function useShareLinks(): LinkData {
  const snap = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => data,
    () => data,
  );
  useEffect(() => {
    void loadLinks();
  }, []);
  return snap;
}

const setLink = (kind: CreationKind, localId: string, link: ShareLink | null) => {
  const next = { ...data[kind] };
  if (link) next[localId] = link;
  else delete next[localId];
  set({ [kind]: next });
};

export const rememberRemix = (localId: string, originalId: string) => set({ remixOf: { ...data.remixOf, [localId]: originalId } });

/** Create or update the published copy. A copy that vanished from the server (404) is published again. */
async function upsert(kind: CreationKind, localId: string, body: { title: string; emoji?: string; data: unknown; thumbMediaId?: string }, syncedAt: number): Promise<Creation> {
  const link = data[kind][localId];
  let out: Creation | null = null;
  if (link) {
    try {
      out = await patch<Creation>(`/v1/creations/${link.serverId}`, { ...body, shared: true });
    } catch (e) {
      if ((e as { status?: number })?.status !== 404) throw e;
    }
  }
  if (!out) {
    const remixOfId = data.remixOf[localId];
    try {
      out = await post<Creation>('/v1/creations', { kind, ...body, shared: true, ...(remixOfId ? { remixOfId } : {}) });
    } catch (e) {
      // the original was deleted or is no longer visible: publish without the remix link
      if (!remixOfId || (e as { status?: number })?.status !== 404) throw e;
      out = await post<Creation>('/v1/creations', { kind, ...body, shared: true });
    }
  }
  setLink(kind, localId, { serverId: out.id, syncedAt, title: body.title });
  return out;
}

export const gameStamp = (g: SavedGame) => Date.parse(g.updatedAt) || 0;

export function shareGame(g: SavedGame): Promise<Creation> {
  return upsert('game', g.id, { title: g.spec.title, emoji: g.spec.emoji, data: g.spec }, gameStamp(g));
}

async function uploadCover(dataUrl: string | undefined): Promise<string | undefined> {
  const m = dataUrl ? /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/.exec(dataUrl) : null;
  if (!m) return undefined;
  try {
    const r = await api<{ id: string }>('/v1/media', { method: 'POST', body: { dataBase64: m[2], mime: m[1], avatar: true } });
    return r.id;
  } catch {
    return undefined; // the cover is a nice-to-have
  }
}

/**
 * The shared copy of a world: portals to my own worlds point to their shared copies (the ones that
 * aren't shared are closed), so friends can travel between my worlds too.
 */
function sharedBlocks(text: string): string {
  const w = deserialize(text, BLOCKS.length);
  for (const [k, target] of [...w.portals]) {
    const t = parseTarget(target);
    if (t?.kind !== 'local') continue;
    const link = data.world[t.id];
    if (link) w.portals.set(k, sharedTarget(link.serverId));
    else w.portals.delete(k);
  }
  return serialize(w);
}

export async function shareWorld(meta: WorldMeta, thumb?: string): Promise<Creation> {
  const text = await readWorld(meta.id);
  const blocks = text ? sharedBlocks(text) : null;
  if (!blocks || meta.blocks < 1) throw Object.assign(new Error('Tu mundo está vacío. ¡Pon algunos bloques primero!'), { status: 400 });
  const thumbMediaId = await uploadCover(thumb);
  return upsert('world', meta.id, { title: meta.name, emoji: '🧱', data: { v: 1, blocks }, ...(thumbMediaId ? { thumbMediaId } : {}) }, meta.updatedAt);
}

/** Stops sharing: the published copy is removed (the local one stays). */
export async function unshare(kind: CreationKind, localId: string): Promise<void> {
  const link = data[kind][localId];
  if (!link) return;
  try {
    await del(`/v1/creations/${link.serverId}`);
  } catch (e) {
    if ((e as { status?: number })?.status !== 404) throw e;
  }
  setLink(kind, localId, null);
}

/** Forget the link of something deleted locally and remove its published copy (best effort). */
export function forgetLocal(kind: CreationKind, localId: string) {
  if (data[kind][localId]) void unshare(kind, localId).catch(() => setLink(kind, localId, null));
  if (data.remixOf[localId]) {
    const remixOf = { ...data.remixOf };
    delete remixOf[localId];
    set({ remixOf });
  }
}

let syncing = false;
/** Re-uploads every shared item that changed since it was published. Silent: errors are retried next time. */
export async function syncChanged(input: { games?: SavedGame[]; worlds?: WorldMeta[]; thumbs?: Record<string, string> }): Promise<void> {
  if (syncing) return;
  syncing = true;
  try {
    await loadLinks();
    for (const g of input.games ?? []) {
      const link = data.game[g.id];
      if (link && gameStamp(g) > link.syncedAt) await shareGame(g).catch(() => {});
    }
    for (const w of input.worlds ?? []) {
      const link = data.world[w.id];
      if (link && (w.updatedAt > link.syncedAt || (link.title !== undefined && link.title !== w.name))) await shareWorld(w, input.thumbs?.[w.id]).catch(() => {});
    }
  } finally {
    syncing = false;
  }
}

export const fetchRemix = (id: string) => post<CreationRemix>(`/v1/creations/${id}/remix`);
export const reportPlay = (id: string, score?: number) => post(`/v1/creations/${id}/play`, score === undefined ? {} : { score: Math.max(0, Math.min(1_000_000, Math.round(score))) }).catch(() => {});
