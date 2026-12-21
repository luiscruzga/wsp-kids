/**
 * "Desfile de skins": every day (app time zone) has a theme; each kid can present ONE look (a snapshot of
 * their 3D avatar + the skin they wear) and approved friends vote it with 1–5 stars.
 * Everything is scoped to the kid's circle (the kid + approved friends). Rewards are XP only, once per day.
 */
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { paradeEntries, paradeVotes, skins, xpEvents, type UserRow } from '../db/schema.js';
import { addDays, isoDay } from '../lib/time.js';
import { approvedFriendIds, usersMap } from './access.js';
import { grantXp, periodKeys, type XpResult } from './progress.js';
import { avatarMediaUrl, toUser } from './serialize.js';

export interface ParadeTheme {
  id: string;
  title: string;
  emoji: string;
  hint: string;
}

const T = (id: string, emoji: string, title: string, hint: string): ParadeTheme => ({ id, emoji, title, hint });

/** Pandi's own theme list. Keep ids stable (they are stored in the entries). */
export const PARADE_THEMES: ParadeTheme[] = [
  T('playa', '🏖️', 'Día de playa', 'Colores de verano, lentes y mucho sol'),
  T('superheroes', '🦸', 'Superhéroes', 'Capa, antifaz y pose de valiente'),
  T('un-color', '🎨', 'Todo de un color', 'Elige un color y úsalo en todo tu look'),
  T('selva', '🦜', 'Animales de la selva', 'Tigres, ranas, loros… ¡ruge!'),
  T('espacio', '🚀', 'Viaje al espacio', 'Astronautas, marcianos y galaxias'),
  T('arcoiris', '🌈', 'Arcoíris', 'Mientras más colores, mejor'),
  T('deportes', '⚽', 'Día de deportes', 'Listos para el partido'),
  T('piratas', '🏴‍☠️', 'Piratas al abordaje', 'Rayas, pañuelos y tesoros'),
  T('fiesta', '🎉', 'Fiesta de cumpleaños', 'El look más alegre que tengas'),
  T('invierno', '⛄', 'Invierno helado', 'Azules, blancos y mucho abrigo'),
  T('granja', '🐮', 'La granja', 'Vaquitas, pollitos y overoles'),
  T('magia', '🪄', 'Magos y hechizos', 'Estrellas, capas y sombreros'),
  T('robots', '🤖', 'Robots del futuro', 'Metal, luces y tornillos'),
  T('dulces', '🍭', 'Mundo de dulces', 'Rosado, menta y colores caramelo'),
  T('mar', '🐠', 'Fondo del mar', 'Buzos, peces y sirenas'),
  T('noche', '🌙', 'Noche estrellada', 'Colores oscuros con brillos'),
  T('frutas', '🍉', 'Ensalada de frutas', 'Sandía, frutilla, plátano…'),
  T('rock', '🎸', 'Estrellas de rock', 'Chaqueta, pelo loco y actitud'),
  T('dieciocho', '🪁', 'Fiesta dieciochera', 'Huasos, volantines y rojo, blanco y azul'),
  T('dinosaurios', '🦖', 'Dinosaurios', 'Verde, escamas y dientes'),
  T('cuentos', '📖', 'Personajes de cuentos', 'Caballeros, hadas y dragones'),
  T('opuestos', '☯️', 'Blanco y negro', 'Solo esos dos colores'),
  T('explorador', '🧭', 'Exploradores', 'Listos para la aventura'),
  T('pijamada', '🛌', 'Pijamada', 'El look más cómodo del mundo'),
  T('bosque', '🌲', 'Bosque encantado', 'Verdes, cafés y hojitas'),
  T('ninjas', '🥷', 'Ninjas silenciosos', 'Oscuro y misterioso'),
  T('profesiones', '👩‍🚒', 'Cuando sea grande', 'Doctora, chef, bombero…'),
  T('primavera', '🌸', 'Primavera', 'Flores y colores pastel'),
  T('fuego-hielo', '🔥', 'Fuego o hielo', 'Elige tu lado: rojos o azules'),
  T('gatos', '🐱', 'Gatitos y perritos', 'Tu mascota favorita'),
  T('retro', '📼', 'Look retro', 'Como se vestían tus papás'),
  T('elegante', '🎩', 'Gala elegante', 'Sombrero de copa y brillo'),
  T('pandas', '🐼', 'Día del panda', 'Blanco, negro y mucho bambú'),
  T('desierto', '🌵', 'Desierto', 'Cactus, arena y sol'),
  T('monstruos', '👾', 'Monstruos amistosos', 'Raros pero tiernos'),
  T('oro', '🥇', 'Todo dorado', 'Amarillos y brillos de campeón'),
  T('lluvia', '☔', 'Día de lluvia', 'Botas, paraguas y charcos'),
  T('circo', '🎪', 'El gran circo', 'Rayas, lunares y colores fuertes'),
  T('aves', '🐧', 'Pingüinos y aves', 'Plumas, picos y alas'),
  T('colores-locos', '🤪', 'Colores locos', 'Combina lo que nadie combinaría'),
  T('heroes-eco', '♻️', 'Héroes del planeta', 'Verdes y azules para cuidar la Tierra'),
  T('medieval', '🏰', 'Castillos y reinos', 'Reyes, reinas y escudos'),
  T('gemelos', '👯', 'Gemelos', 'Ponte de acuerdo con un amigo y vístanse igual'),
  T('libre', '⭐', 'Tema libre', 'Tu mejor look, sin reglas'),
];

/** Rewards (XP only, once per day each). */
export const PARADE_XP = { enter: 15, votes: 5, votesNeeded: 3, win: 20 } as const;

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
/** Deterministic theme of a day. 17 is coprime with the list size, so every theme shows up before repeating. */
export function themeOfDay(day: string): ParadeTheme {
  const n = PARADE_THEMES.length;
  return PARADE_THEMES[(((dayNumber(day) * 17 + 5) % n) + n) % n]!;
}
export const themeById = (id: string) => PARADE_THEMES.find((t) => t.id === id) ?? PARADE_THEMES[PARADE_THEMES.length - 1]!;

export function paradeDays(now = new Date()) {
  const k = periodKeys(now);
  const yesterday = isoDay(addDays(new Date(`${k.day}T00:00:00Z`), -1));
  return { today: k.day, yesterday, closesAt: k.dayResetsAt };
}

/** The kid plus approved friends. */
export async function circleOf(db: DB, userId: string): Promise<string[]> {
  return [userId, ...(await approvedFriendIds(db, userId)).filter((id) => id !== userId)];
}

type EntryRow = typeof paradeEntries.$inferSelect;

/** Scores stay hidden while the day is open until the viewer has voted that look (own look: always visible). */
export async function serializeEntries(db: DB, rows: EntryRow[], viewer: UserRow, origin: string, today: string) {
  if (!rows.length) return [];
  const owners = await usersMap(db, rows.map((r) => r.userId));
  const myVotes = new Map(
    (await db.select({ entryId: paradeVotes.entryId, stars: paradeVotes.stars }).from(paradeVotes).where(and(eq(paradeVotes.voterId, viewer.id), inArray(paradeVotes.entryId, rows.map((r) => r.id))))).map(
      (v) => [v.entryId, v.stars],
    ),
  );
  const skinIds = [...new Set(rows.map((r) => (r.look as { skinId?: string | null }).skinId).filter((s): s is string => !!s))];
  const skinRows = skinIds.length ? await db.select().from(skins).where(inArray(skins.id, skinIds)) : [];
  const skinMap = new Map(skinRows.map((s) => [s.id, s]));
  return rows.map((r) => {
    const look = r.look as { config: Record<string, unknown>; skinId?: string | null };
    const skin = look.skinId ? skinMap.get(look.skinId) : undefined;
    const mine = r.userId === viewer.id;
    const myVote = myVotes.get(r.id) ?? null;
    const open = r.day === today;
    const visible = mine || !open || myVote !== null;
    const owner = owners.get(r.userId);
    return {
      id: r.id,
      day: r.day,
      themeId: r.themeId,
      user: owner ? toUser(owner) : null,
      // a skin deleted after the parade simply falls back to the avatar's own clothes
      config: { ...look.config, skinId: skin ? skin.id : null },
      skin: skin ? { id: skin.id, name: skin.name, textureUrl: avatarMediaUrl(origin, skin.mediaId) } : null,
      mine,
      myVote,
      votes: visible ? r.votes : null,
      starsTotal: visible ? r.starsTotal : null,
      createdAt: r.createdAt.toISOString(),
    };
  });
}

/** Best first: more stars, then more votes, then who presented first. */
const RANK = [desc(paradeEntries.starsTotal), desc(paradeEntries.votes), asc(paradeEntries.createdAt)];

export async function podiumOf(db: DB, viewer: UserRow, day: string, origin: string, today: string) {
  const circle = await circleOf(db, viewer.id);
  const rows = await db.select().from(paradeEntries).where(and(eq(paradeEntries.day, day), inArray(paradeEntries.userId, circle))).orderBy(...RANK);
  if (!rows.length) return null;
  const myIndex = rows.findIndex((r) => r.userId === viewer.id);
  const top = await serializeEntries(db, rows.slice(0, 3), viewer, origin, today);
  return {
    day,
    theme: themeById(rows[0]!.themeId),
    total: rows.length,
    podium: top.map((e, i) => ({ rank: i + 1, entry: e })),
    myRank: myIndex >= 0 ? myIndex + 1 : null,
    /** A real win needs someone to compete with and at least one vote. */
    iWon: myIndex === 0 && rows.length >= 2 && rows[0]!.votes > 0,
  };
}

/** XP that can be earned only once per (kid, ref): the unique index `xp_events_once_uq` settles races. */
export async function grantOnce(db: DB, userId: string, ref: string, xp: number): Promise<XpResult | null> {
  const [dup] = await db.select({ id: xpEvents.id }).from(xpEvents).where(and(eq(xpEvents.userId, userId), eq(xpEvents.refId, ref))).limit(1);
  if (dup) return null;
  return grantXp(db, userId, 'challenge', ref, xp);
}

export async function votesCastOn(db: DB, voterId: string, day: string) {
  const [row] = await db
    .select({ n: count() })
    .from(paradeVotes)
    .innerJoin(paradeEntries, eq(paradeEntries.id, paradeVotes.entryId))
    .where(and(eq(paradeVotes.voterId, voterId), eq(paradeEntries.day, day)));
  return Number(row?.n ?? 0);
}

/** Recomputes the cached totals of an entry from its votes (safe under concurrent votes). */
export async function refreshTotals(db: DB, entryId: string) {
  const [agg] = await db.select({ n: count(), total: sql<number>`coalesce(sum(${paradeVotes.stars}), 0)` }).from(paradeVotes).where(eq(paradeVotes.entryId, entryId));
  const [row] = await db
    .update(paradeEntries)
    .set({ votes: Number(agg?.n ?? 0), starsTotal: Number(agg?.total ?? 0) })
    .where(eq(paradeEntries.id, entryId))
    .returning();
  return row!;
}
