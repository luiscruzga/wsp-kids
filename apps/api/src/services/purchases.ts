import type { DB } from '../db/client.js';
import type { purchaseRequests } from '../db/schema.js';
import { gamesMap, usersMap } from './access.js';
import { toGame, toUser } from './serialize.js';

type Row = typeof purchaseRequests.$inferSelect;

/** Formats CLP like $12.990 (thousands with dots, no decimals). */
export const formatClp = (n: number) => `$${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

export async function purchaseDtos(db: DB, rows: Row[]) {
  const umap = await usersMap(db, rows.map((r) => r.childId));
  const gmap = await gamesMap(db, rows.map((r) => r.gameId ?? ''));
  return rows.map((r) => ({
    id: r.id,
    child: umap.get(r.childId) ? toUser(umap.get(r.childId)!) : null,
    item: r.item,
    amountClp: r.amountClp,
    game: r.gameId && gmap.get(r.gameId) ? toGame(gmap.get(r.gameId)!) : null,
    note: r.note,
    decisionNote: r.decisionNote,
    status: r.status,
    createdAt: r.createdAt.toISOString(),
    decidedAt: r.decidedAt?.toISOString() ?? null,
  }));
}

export async function purchaseDto(db: DB, row: Row) {
  return (await purchaseDtos(db, [row]))[0]!;
}
