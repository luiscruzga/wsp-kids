/**
 * Shared creations: Taller games (GameSpec) and Mundo Pandi worlds (compact voxel text).
 * Pure validation + visibility rules; the routes live in routes/creations.ts.
 *
 * Visibility: owner · the owner's parents / admin · approved friends of the owner when `shared`.
 * Everything else → 404.
 */
import { and, eq, inArray } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { creationLikes, creations, media, type UserRow } from '../db/schema.js';
import { badRequest, inappropriate, notFound } from '../lib/errors.js';
import { analyze } from '../moderation/index.js';
import { approvedFriendIds, isParentOf, usersMap } from './access.js';
import { specTexts, zGameSpec, type GameSpec } from './creator-ai.js';
import { refreshTerms } from './messages.js';
import { avatarMediaUrl, toUser } from './serialize.js';

export type CreationRow = typeof creations.$inferSelect;
export type CreationKind = CreationRow['kind'];

export const MAX_CREATIONS_PER_USER = 60;
/** Serialized `data` size cap (bytes of JSON). Worlds can be much bigger than games. */
export const MAX_DATA_BYTES = 200_000;
export const MAX_WORLD_BYTES = 600_000;
export const TITLE_MAX = 40;

// World grid: keep in sync with apps/mobile/src/features/mundo/logic.ts (SX, SY, SZ, MAX_BLOCKS…) and blocks.ts.
export const WORLD = { sx: 160, sy: 40, sz: 160, maxBlock: 64, maxBlocks: 30_000, maxPortals: 24 } as const;
const OLD_WORLD = { sx: 24, sy: 16, sz: 24 } as const;

export interface WorldData {
  v: 1;
  /** `m2;start;key.block[.length],…;key:target,…` in base 36 (runs along x), or the old `m1;runs`. */
  blocks: string;
}

function countRuns(body: string, rowLen: number, cells: number): number | null {
  if (!body) return 0;
  const seen = new Set<number>();
  for (const run of body.split(',')) {
    const parts = run.split('.');
    if (parts.length < 2 || parts.length > 3 || parts.some((p) => !p)) return null;
    const k = parseInt(parts[0]!, 36);
    const b = parseInt(parts[1]!, 36);
    const len = parts[2] ? parseInt(parts[2], 36) : 1;
    if (!Number.isInteger(k) || !Number.isInteger(b) || !Number.isInteger(len)) return null;
    if (k < 0 || b < 1 || b > WORLD.maxBlock || len < 1 || len > rowLen || k + len > cells) return null;
    if (Math.floor(k / rowLen) !== Math.floor((k + len - 1) / rowLen)) return null; // runs never wrap
    for (let j = 0; j < len; j++) seen.add(k + j);
    if (seen.size > WORLD.maxBlocks) return null;
  }
  return seen.size;
}

/** Validates the compact world text. Returns the number of blocks, or null when it is not a valid world. */
export function countWorldBlocks(text: string): number | null {
  if (/^m1;[0-9a-z.,]*$/.test(text)) return countRuns(text.slice(3), OLD_WORLD.sx, OLD_WORLD.sx * OLD_WORLD.sy * OLD_WORLD.sz);
  const m = /^m2;([0-9a-z]{1,3});([0-9a-z.,]*);([0-9A-Za-z:,_-]*)$/.exec(text);
  if (!m) return null;
  const start = parseInt(m[1]!, 36);
  if (start < 16 || start > WORLD.sx || start % 2) return null;
  const cells = WORLD.sx * WORLD.sy * WORLD.sz;
  if (m[3]) {
    const portals = m[3].split(',');
    if (portals.length > WORLD.maxPortals) return null;
    for (const p of portals) {
      const pm = /^([0-9a-z]{1,6}):([LC][A-Za-z0-9_-]{1,64})$/.exec(p);
      if (!pm || parseInt(pm[1]!, 36) >= cells) return null;
    }
  }
  return countRuns(m[2]!, WORLD.sx, cells);
}

export interface CleanCreation {
  data: GameSpec | WorldData;
  meta: Record<string, unknown>;
  /** Free texts inside the payload that must pass moderation. */
  texts: string[];
}

/** Validates `data` for its kind. Throws 400 with a kid-friendly message. */
export function cleanCreationData(kind: CreationKind, raw: unknown): CleanCreation {
  if (Buffer.byteLength(JSON.stringify(raw ?? null), 'utf8') > (kind === 'world' ? MAX_WORLD_BYTES : MAX_DATA_BYTES)) throw badRequest('Esa creación es demasiado grande para compartirla');
  if (kind === 'game') {
    const parsed = zGameSpec.safeParse(raw);
    if (!parsed.success) throw badRequest('Ese juego no es válido', parsed.error.flatten());
    return { data: parsed.data, meta: { mechanic: parsed.data.mechanic }, texts: specTexts(parsed.data) };
  }
  const o = raw as { v?: unknown; blocks?: unknown } | null;
  if (!o || typeof o !== 'object' || o.v !== 1 || typeof o.blocks !== 'string' || Object.keys(o).length !== 2) throw badRequest('Ese mundo no es válido');
  const blocks = countWorldBlocks(o.blocks);
  if (blocks === null) throw badRequest('Ese mundo no es válido');
  if (blocks === 0) throw badRequest('Tu mundo está vacío. ¡Pon algunos bloques primero!');
  return { data: { v: 1, blocks: o.blocks }, meta: { blocks }, texts: [] };
}

export async function assertTextsOk(db: DB, texts: string[]) {
  await refreshTerms(db);
  if (texts.some((t) => t && analyze(t).flagged)) throw inappropriate('Tu creación tiene un texto que no usamos en Pandi. Cámbialo y prueba de nuevo. 🙂');
}

/** Cover picture: an own image uploaded with `avatar: true` (PNG/JPEG/WebP). */
export async function assertThumb(db: DB, user: UserRow, mediaId: string) {
  const [m] = await db.select({ ownerId: media.ownerId, kind: media.kind, mime: media.mime }).from(media).where(eq(media.id, mediaId)).limit(1);
  if (!m || m.ownerId !== user.id || m.kind !== 'avatar') throw notFound('Imagen');
  if (!m.mime.startsWith('image/')) throw badRequest('La portada debe ser una imagen');
}

export async function canViewCreation(db: DB, viewer: UserRow, row: CreationRow): Promise<boolean> {
  if (row.ownerId === viewer.id || viewer.role === 'admin') return true;
  if (viewer.role === 'parent') return isParentOf(db, viewer.id, row.ownerId);
  return row.shared && (await approvedFriendIds(db, viewer.id)).includes(row.ownerId);
}

export async function loadVisibleCreation(db: DB, viewer: UserRow, id: string): Promise<CreationRow> {
  const [row] = await db.select().from(creations).where(eq(creations.id, id)).limit(1);
  if (!row || !(await canViewCreation(db, viewer, row))) throw notFound('Creación');
  return row;
}

export async function loadOwnCreation(db: DB, viewer: UserRow, id: string): Promise<CreationRow> {
  const [row] = await db.select().from(creations).where(eq(creations.id, id)).limit(1);
  if (!row || row.ownerId !== viewer.id) throw notFound('Creación');
  return row;
}

export function toCreation(row: CreationRow, owner: UserRow | undefined, origin: string, viewer: { id: string; liked: boolean }, withData: boolean) {
  const meta = row.meta ?? {};
  return {
    id: row.id,
    kind: row.kind,
    owner: owner ? toUser(owner) : null,
    title: row.title,
    emoji: row.emoji,
    thumbUrl: row.thumbMediaId ? avatarMediaUrl(origin, row.thumbMediaId) : null,
    shared: row.shared,
    mine: row.ownerId === viewer.id,
    liked: viewer.liked,
    likeCount: row.likeCount,
    playCount: row.playCount,
    remixOfId: row.remixOfId,
    /** worlds: number of blocks · games: mechanic */
    blocks: typeof meta.blocks === 'number' ? meta.blocks : null,
    mechanic: typeof meta.mechanic === 'string' ? meta.mechanic : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(withData ? { data: row.data } : {}),
  };
}

export async function serializeCreations(db: DB, rows: CreationRow[], origin: string, viewer: UserRow, withData = false) {
  const owners = await usersMap(db, rows.map((r) => r.ownerId));
  const liked = rows.length
    ? new Set(
        (
          await db
            .select({ id: creationLikes.creationId })
            .from(creationLikes)
            .where(and(eq(creationLikes.userId, viewer.id), inArray(creationLikes.creationId, rows.map((r) => r.id))))
        ).map((r) => r.id),
      )
    : new Set<string>();
  return rows.map((r) => toCreation(r, owners.get(r.ownerId), origin, { id: viewer.id, liked: liked.has(r.id) }, withData));
}
