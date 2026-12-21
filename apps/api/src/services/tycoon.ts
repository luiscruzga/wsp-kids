/**
 * "Mi tiendita": a tycoon where the kid's shop only grows with coins earned by doing chores, homework and
 * learning games. There is no real money, no income over time and no timers.
 *
 * Coins are DERIVED from what progress already records (xp_events + learn plays that counted for XP, so the
 * anti-cheat limits of progress also cap coins). Balance = earned − user_economy.coinsSpent.
 * This service only touches `coinsSpent` and `tycoon` of user_economy (pets use the other columns).
 */
import { and, count, eq, gt, inArray, sql, sum } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { plays, userEconomy, xpEvents } from '../db/schema.js';
import { ApiError, conflict, notFound } from '../lib/errors.js';

// ───────────────────────── catalog ─────────────────────────

export type TycoonCategory = 'ampliacion' | 'puesto' | 'maquina' | 'deco' | 'ayudante';

export interface TycoonItem {
  id: string;
  name: string;
  emoji: string;
  category: TycoonCategory;
  cost: number;
  /** Minimum shop stage (0–4) to buy it. */
  stage: number;
  /** Popularity points: more happy customers walk by. */
  pop: number;
  /** Expansions only: how many other things the shop needs first. */
  needsItems?: number;
}

export interface TycoonShop {
  id: string;
  name: string;
  emoji: string;
  /** Palette token of the app (tangerine, sky…). */
  color: string;
  /** What the shop sells (shown in the windows and carried by customers). */
  products: string[];
}

export const TYCOON_SHOPS: TycoonShop[] = [
  { id: 'heladeria', name: 'Heladería', emoji: '🍦', color: 'bubblegum', products: ['🍦', '🍨', '🍧', '🧁'] },
  { id: 'panaderia', name: 'Panadería', emoji: '🥐', color: 'sunshine', products: ['🥐', '🍞', '🥖', '🍩'] },
  { id: 'jugueteria', name: 'Juguetería', emoji: '🧸', color: 'sky', products: ['🧸', '🪀', '🚂', '🪁'] },
  { id: 'libreria', name: 'Librería', emoji: '📚', color: 'grape', products: ['📚', '📖', '✏️', '🖍️'] },
  { id: 'jugos', name: 'Puesto de jugos', emoji: '🧃', color: 'mint', products: ['🧃', '🍊', '🍓', '🍍'] },
  { id: 'floreria', name: 'Florería', emoji: '🌷', color: 'lime', products: ['🌷', '🌻', '🌹', '💐'] },
];

export const TYCOON_STAGES = [
  { stage: 0, name: 'Carrito', emoji: '🛒' },
  { stage: 1, name: 'Puesto', emoji: '⛺' },
  { stage: 2, name: 'Local', emoji: '🏠' },
  { stage: 3, name: 'Tienda', emoji: '🏬' },
  { stage: 4, name: 'Gran tienda', emoji: '🏰' },
] as const;

const I = (id: string, name: string, emoji: string, category: TycoonCategory, cost: number, stage: number, pop: number, needsItems?: number): TycoonItem => ({ id, name, emoji, category, cost, stage, pop, ...(needsItems ? { needsItems } : {}) });

/** Expansions in order: owning N of them = stage N. */
export const TYCOON_EXPANSIONS = ['amp-puesto', 'amp-local', 'amp-tienda', 'amp-gran'] as const;

export const TYCOON_ITEMS: TycoonItem[] = [
  // ampliaciones (each one needs the previous one and a few things in the shop)
  I('amp-puesto', 'Armar un puesto', '⛺', 'ampliacion', 120, 0, 4, 3),
  I('amp-local', 'Abrir un local', '🏠', 'ampliacion', 400, 1, 8, 9),
  I('amp-tienda', 'Agrandar la tienda', '🏬', 'ampliacion', 1000, 2, 12, 18),
  I('amp-gran', 'Gran tienda', '🏰', 'ampliacion', 2200, 3, 20, 28),
  // puestos y muebles
  I('mostrador', 'Mostrador', '🧺', 'puesto', 30, 0, 1),
  I('pizarra', 'Pizarra de precios', '🪧', 'puesto', 40, 0, 1),
  I('caja', 'Caja registradora', '🧮', 'puesto', 60, 0, 1),
  I('vitrina', 'Vitrina', '🪟', 'puesto', 90, 1, 2),
  I('estante', 'Estante', '🗄️', 'puesto', 110, 1, 2),
  I('mesa', 'Mesa con sillas', '🪑', 'puesto', 140, 1, 2),
  I('vitrina2', 'Vitrina grande', '🖼️', 'puesto', 220, 2, 3),
  I('barra', 'Barra', '🛎️', 'puesto', 260, 2, 3),
  I('terraza', 'Terraza', '⛱️', 'puesto', 420, 3, 4),
  // máquinas
  I('campanita', 'Campanita de la puerta', '🔔', 'maquina', 25, 0, 1),
  I('radio', 'Radio con música', '📻', 'maquina', 70, 1, 2),
  I('refri', 'Refrigerador', '🧊', 'maquina', 150, 1, 2),
  I('maquina', 'Máquina mágica', '⚙️', 'maquina', 240, 2, 3),
  I('reparto', 'Moto de reparto', '🛵', 'maquina', 300, 2, 3),
  I('burbujas', 'Máquina de burbujas', '🫧', 'maquina', 340, 2, 3),
  I('pantalla', 'Pantalla de pedidos', '🖥️', 'maquina', 480, 3, 4),
  I('robot', 'Robot repartidor', '🤖', 'maquina', 650, 3, 5),
  I('cohete', 'Cohete de reparto', '🚀', 'maquina', 900, 4, 6),
  // decoración
  I('planta', 'Planta', '🪴', 'deco', 25, 0, 1),
  I('banderines', 'Banderines', '🎏', 'deco', 30, 0, 1),
  I('toldo', 'Toldo de colores', '🎪', 'deco', 35, 0, 1),
  I('globos', 'Globos', '🎈', 'deco', 60, 1, 1),
  I('letrero', 'Letrero luminoso', '💡', 'deco', 80, 1, 2),
  I('luces', 'Guirnalda de luces', '✨', 'deco', 90, 1, 2),
  I('alfombra', 'Alfombra de bienvenida', '🧶', 'deco', 100, 1, 1),
  I('cuadro', 'Cuadro', '🎨', 'deco', 120, 2, 2),
  I('banca', 'Banca', '🛋️', 'deco', 130, 2, 2),
  I('lampara', 'Farol', '🏮', 'deco', 150, 2, 2),
  I('arbol', 'Árbol', '🌳', 'deco', 200, 2, 2),
  I('buzon', 'Buzón de cartas', '📮', 'deco', 240, 3, 2),
  I('fuente', 'Fuente', '⛲', 'deco', 380, 3, 4),
  I('arcoiris', 'Arcoíris', '🌈', 'deco', 520, 3, 4),
  I('estatua', 'Estatua de Pandi', '🗿', 'deco', 800, 4, 6),
  I('fuegos', 'Fuegos artificiales', '🎆', 'deco', 1000, 4, 6),
  // ayudantes
  I('ay-panda', 'Pandi en la caja', '🐼', 'ayudante', 100, 1, 3),
  I('ay-zorro', 'Zorro repartidor', '🦊', 'ayudante', 180, 1, 3),
  I('ay-gata', 'Gata chef', '🐱', 'ayudante', 260, 2, 4),
  I('ay-rana', 'Rana mesera', '🐸', 'ayudante', 320, 2, 4),
  I('ay-conejo', 'Conejo saludador', '🐰', 'ayudante', 400, 3, 5),
  I('ay-buho', 'Búho contador', '🦉', 'ayudante', 500, 3, 5),
  I('ay-pinguino', 'Pingüino del frío', '🐧', 'ayudante', 700, 4, 6),
  I('ay-dragon', 'Dragón cocinero', '🐉', 'ayudante', 1200, 4, 8),
];

const ITEM_BY_ID = new Map(TYCOON_ITEMS.map((i) => [i.id, i]));

/** Coins per good thing. The only ways to earn. */
export const TYCOON_RATES = {
  welcome: 60,
  chore: 40,
  homework: 30,
  challenge: 15,
  learnPlay: 5,
  learnStar: 5,
} as const;

export const TYCOON_EARN = [
  { source: 'chore', label: 'Tareas de la casa', emoji: '🧹', coins: TYCOON_RATES.chore, hint: 'por cada tarea que tu familia aprueba' },
  { source: 'homework', label: 'Deberes del colegio', emoji: '📒', coins: TYCOON_RATES.homework, hint: 'por cada deber que marcas como hecho' },
  { source: 'learn', label: 'Jugar en Aprender', emoji: '🧠', coins: TYCOON_RATES.learnPlay, hint: `por partida, más ${TYCOON_RATES.learnStar} por cada estrella ⭐` },
  { source: 'challenge', label: 'Desafíos', emoji: '🎯', coins: TYCOON_RATES.challenge, hint: 'por cada desafío que cobras' },
] as const;

export const tycoonCatalog = () => ({ shops: TYCOON_SHOPS, stages: TYCOON_STAGES, items: TYCOON_ITEMS, earn: TYCOON_EARN, welcome: TYCOON_RATES.welcome });

// ───────────────────────── state ─────────────────────────

export const TYCOON_NAME_MAX = 30;

interface Saved {
  shop: string;
  name: string | null;
  owned: string[];
  hidden: string[];
}

function readSaved(raw: Record<string, unknown> | undefined | null): Saved {
  const r = raw ?? {};
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ITEM_BY_ID.has(x)))] : []);
  const owned = list(r.owned);
  return {
    shop: TYCOON_SHOPS.some((s) => s.id === r.shop) ? (r.shop as string) : TYCOON_SHOPS[0]!.id,
    name: typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, TYCOON_NAME_MAX) : null,
    owned,
    hidden: list(r.hidden).filter((id) => owned.includes(id)),
  };
}

export const stageOf = (owned: string[]) => TYCOON_EXPANSIONS.filter((id) => owned.includes(id)).length;
const popularityOf = (owned: string[]) => owned.reduce((n, id) => n + (ITEM_BY_ID.get(id)?.pop ?? 0), 0);

export interface CoinBreakdown {
  source: 'welcome' | 'chore' | 'homework' | 'learn' | 'challenge';
  label: string;
  emoji: string;
  count: number;
  coins: number;
}

/** Coins earned so far, with where they came from. */
export async function coinsEarned(db: DB, userId: string): Promise<{ earned: number; breakdown: CoinBreakdown[] }> {
  const events = await db
    .select({ source: xpEvents.source, n: count() })
    .from(xpEvents)
    .where(and(eq(xpEvents.userId, userId), inArray(xpEvents.source, ['chore', 'homework', 'challenge']), sql`(${xpEvents.refId} is null or ${xpEvents.refId} not like 'parade%')`)) // the skin parade pays XP only
    .groupBy(xpEvents.source);
  const n = (s: string) => Number(events.find((e) => e.source === s)?.n ?? 0);
  // only learn plays that counted for XP: progress' anti-cheat limits also cap coins
  const [learn] = await db
    .select({ n: count(), stars: sum(plays.stars) })
    .from(plays)
    .where(and(eq(plays.userId, userId), eq(plays.kind, 'learn'), gt(plays.xp, 0)));
  const learnPlays = Number(learn?.n ?? 0);
  const learnStars = Number(learn?.stars ?? 0);
  const breakdown: CoinBreakdown[] = [
    { source: 'chore', label: 'Tareas de la casa', emoji: '🧹', count: n('chore'), coins: n('chore') * TYCOON_RATES.chore },
    { source: 'homework', label: 'Deberes del colegio', emoji: '📒', count: n('homework'), coins: n('homework') * TYCOON_RATES.homework },
    { source: 'learn', label: 'Jugar en Aprender', emoji: '🧠', count: learnPlays, coins: learnPlays * TYCOON_RATES.learnPlay + learnStars * TYCOON_RATES.learnStar },
    { source: 'challenge', label: 'Desafíos', emoji: '🎯', count: n('challenge'), coins: n('challenge') * TYCOON_RATES.challenge },
    { source: 'welcome', label: 'Regalo de bienvenida', emoji: '🎁', count: 1, coins: TYCOON_RATES.welcome },
  ];
  return { earned: breakdown.reduce((t, b) => t + b.coins, 0), breakdown };
}

async function economyRow(db: DB, userId: string) {
  const [row] = await db.select({ coinsSpent: userEconomy.coinsSpent, tycoon: userEconomy.tycoon }).from(userEconomy).where(eq(userEconomy.userId, userId)).limit(1);
  return row ?? { coinsSpent: 0, tycoon: {} as Record<string, unknown> };
}

/** `full` adds the coin balance and its breakdown (the kid and their parents); friends only see the shop. */
export async function tycoonState(db: DB, userId: string, full: boolean) {
  const row = await economyRow(db, userId);
  const saved = readSaved(row.tycoon);
  const stage = stageOf(saved.owned);
  const base = {
    userId,
    shop: saved.shop,
    name: saved.name,
    stage,
    stageName: TYCOON_STAGES[stage]!.name,
    owned: saved.owned,
    hidden: saved.hidden,
    popularity: popularityOf(saved.owned),
    total: TYCOON_ITEMS.length,
  };
  if (!full) return { ...base, coins: null };
  const { earned, breakdown } = await coinsEarned(db, userId);
  return { ...base, coins: { earned, spent: row.coinsSpent, balance: Math.max(0, earned - row.coinsSpent), breakdown } };
}

/**
 * Writes only OUR columns (pets live in the same row). Optimistic: the write only lands if nobody
 * spent coins since `expectSpent` was read, so two taps can't pay twice or lose a bought item.
 */
async function saveTycoon(db: DB, userId: string, saved: Saved, expectSpent: number, addSpent = 0) {
  const done = await db
    .insert(userEconomy)
    .values({ userId, coinsSpent: addSpent, tycoon: { ...saved } })
    .onConflictDoUpdate({
      target: userEconomy.userId,
      set: { coinsSpent: sql`${userEconomy.coinsSpent} + ${addSpent}`, tycoon: { ...saved }, updatedAt: new Date() },
      setWhere: eq(userEconomy.coinsSpent, expectSpent),
    })
    .returning({ userId: userEconomy.userId });
  if (!done.length) throw conflict('Tu tiendita cambió recién. Prueba de nuevo. 🙂');
}

/** Why an item can't be bought yet (null = it can, money aside). */
export function lockReason(item: TycoonItem, owned: string[]): string | null {
  const stage = stageOf(owned);
  if (item.category === 'ampliacion') {
    const idx = TYCOON_EXPANSIONS.indexOf(item.id as (typeof TYCOON_EXPANSIONS)[number]);
    if (idx > stage) return `Primero necesitas: ${ITEM_BY_ID.get(TYCOON_EXPANSIONS[idx - 1]!)!.name}`;
    const have = owned.filter((id) => ITEM_BY_ID.get(id)?.category !== 'ampliacion').length;
    if (item.needsItems && have < item.needsItems) return `Te faltan ${item.needsItems - have} cosas en tu tiendita para ampliarla`;
    return null;
  }
  if (item.stage > stage) return `Se desbloquea cuando tu tiendita sea: ${TYCOON_STAGES[item.stage]!.name}`;
  return null;
}

export async function buyItem(db: DB, userId: string, itemId: string) {
  const item = ITEM_BY_ID.get(itemId);
  if (!item) throw notFound('Mejora');
  const row = await economyRow(db, userId);
  const saved = readSaved(row.tycoon);
  if (saved.owned.includes(item.id)) throw conflict('Ya tienes esa mejora 🙂');
  const lock = lockReason(item, saved.owned);
  if (lock) throw new ApiError(423, 'locked', lock);
  const { earned } = await coinsEarned(db, userId);
  const balance = earned - row.coinsSpent;
  if (balance < item.cost) throw new ApiError(409, 'conflict', `Te faltan ${item.cost - balance} monedas. ¡Las ganas con tus tareas y jugando en Aprender!`, { missing: item.cost - balance });
  const before = stageOf(saved.owned);
  saved.owned.push(item.id);
  await saveTycoon(db, userId, saved, row.coinsSpent, item.cost);
  return { item, stageUp: stageOf(saved.owned) > before, state: await tycoonState(db, userId, true) };
}

export async function updateTycoon(db: DB, userId: string, patch: { shop?: string; name?: string | null; hidden?: string[] }) {
  const row = await economyRow(db, userId);
  const saved = readSaved(row.tycoon);
  if (patch.shop !== undefined) saved.shop = patch.shop;
  if (patch.name !== undefined) saved.name = patch.name;
  if (patch.hidden !== undefined) saved.hidden = [...new Set(patch.hidden)].filter((id) => saved.owned.includes(id) && ITEM_BY_ID.get(id)?.category !== 'ampliacion');
  await saveTycoon(db, userId, saved, row.coinsSpent);
  return tycoonState(db, userId, true);
}
