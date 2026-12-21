import { eq, sql } from 'drizzle-orm';
import { hashPassword } from '../lib/crypto.js';
import { newId } from '../lib/ids.js';
import { analyze, severityRank, type Category } from '../moderation/index.js';
import type { DB } from './client.js';
import { upsertCatalog } from './catalog.js';
import { seedStudyDemo } from './seed-study.js';
import { seedProgressDemo } from './seed-progress.js';
import {
  alerts,
  choreTasks,
  timeRequests,
  callParticipants,
  calls,
  childSettings,
  friendships,
  games,
  locations,
  messages,
  moderationTerms,
  notifications,
  parentChildren,
  purchaseRequests,
  roomMembers,
  rooms,
  users,
  type MessageMeta,
} from './schema.js';

export const DEMO_PASSWORD = 'pandi1234';
const av = (style: string, seed: string) => `https://api.dicebear.com/9.x/${style}/png?seed=${encodeURIComponent(seed)}&size=128`;

export const SEED_GAMES: { name: string; platform: 'roblox' | 'minecraft' | 'mobile' | 'pc' | 'console' | 'other'; placeId?: string; genre: string; minAge: number; description: string; url?: string }[] = [
  { name: 'Adopt Me!', platform: 'roblox', placeId: '920587237', genre: 'Mascotas', minAge: 7, description: 'Adopta y cuida mascotas, decora tu casa y cambia con amigos.' },
  { name: 'Brookhaven RP', platform: 'roblox', placeId: '4924922222', genre: 'Rol', minAge: 7, description: 'Juego de rol en una ciudad: casas, autos y mucha imaginación.' },
  { name: 'Blox Fruits', platform: 'roblox', placeId: '2753915549', genre: 'Aventura', minAge: 10, description: 'Aventura pirata con frutas de poder y combates.' },
  { name: 'Tower of Hell', platform: 'roblox', placeId: '1962086868', genre: 'Obby', minAge: 7, description: 'Sube la torre sin checkpoints. ¡Pura habilidad!' },
  { name: 'Natural Disaster Survival', platform: 'roblox', placeId: '189707', genre: 'Supervivencia', minAge: 7, description: 'Sobrevive a tornados, terremotos y tsunamis.' },
  { name: 'Work at a Pizza Place', platform: 'roblox', placeId: '192800', genre: 'Simulación', minAge: 7, description: 'Trabaja en equipo en una pizzería: cocina, reparte y gana.' },
  { name: 'Royale High', platform: 'roblox', placeId: '735030788', genre: 'Rol', minAge: 9, description: 'Escuela de fantasía con vestidos, clases y bailes.' },
  { name: 'Piggy', platform: 'roblox', placeId: '4623386862', genre: 'Terror suave', minAge: 9, description: 'Escapa de Piggy resolviendo puzles.' },
  { name: 'Doors', platform: 'roblox', placeId: '6516141723', genre: 'Terror', minAge: 10, description: 'Atraviesa puertas misteriosas en un hotel lleno de sustos.' },
  { name: 'Grow a Garden', platform: 'roblox', placeId: '126884695634066', genre: 'Simulación', minAge: 7, description: 'Planta, cosecha y haz crecer el jardín más bonito.' },
  { name: 'Dress to Impress', platform: 'roblox', placeId: '15101393044', genre: 'Moda', minAge: 8, description: 'Crea looks según el tema y gana la pasarela.' },
  { name: 'Theme Park Tycoon 2', platform: 'roblox', placeId: '69184822', genre: 'Construcción', minAge: 7, description: 'Construye tu propio parque de diversiones.' },
  { name: 'Jailbreak', platform: 'roblox', placeId: '606849621', genre: 'Acción', minAge: 9, description: 'Policías y ladrones en un mundo abierto.' },
  { name: 'Arsenal', platform: 'roblox', placeId: '286090429', genre: 'Acción', minAge: 10, description: 'Shooter rápido estilo cartoon.' },
  { name: 'Speed Run 4', platform: 'roblox', placeId: '183364845', genre: 'Obby', minAge: 7, description: 'Corre a toda velocidad por niveles de colores.' },
  { name: 'Bee Swarm Simulator', platform: 'roblox', placeId: '1537690962', genre: 'Simulación', minAge: 7, description: 'Cría abejas, junta polen y haz miel.' },
  { name: 'MeepCity', platform: 'roblox', placeId: '370731277', genre: 'Social', minAge: 8, description: 'Ciudad social con casas, mascotas y minijuegos.' },
  { name: 'Pet Simulator 99', platform: 'roblox', placeId: '8737899170', genre: 'Mascotas', minAge: 8, description: 'Colecciona mascotas y explora mundos.' },
  { name: 'Minecraft', platform: 'minecraft', genre: 'Construcción', minAge: 7, description: 'Construye y explora un mundo de bloques.', url: 'https://www.minecraft.net' },
  { name: 'Among Us', platform: 'mobile', genre: 'Deducción', minAge: 9, description: 'Encuentra al impostor en la nave.', url: 'https://www.innersloth.com/games/among-us/' },
  { name: 'Stumble Guys', platform: 'mobile', genre: 'Party', minAge: 7, description: 'Carreras locas con obstáculos y caídas.', url: 'https://www.stumbleguys.com' },
  { name: 'Fall Guys', platform: 'console', genre: 'Party', minAge: 7, description: 'Show de obstáculos con frijolitos adorables.', url: 'https://www.fallguys.com' },
  { name: 'Mario Kart 8 Deluxe', platform: 'console', genre: 'Carreras', minAge: 6, description: 'Carreras con caparazones y plátanos.', url: 'https://www.nintendo.com' },
  { name: 'Pokémon GO', platform: 'mobile', genre: 'Aventura', minAge: 9, description: 'Atrapa Pokémon en el mundo real (¡con un adulto!).', url: 'https://pokemongolive.com' },
  { name: 'Toca Boca World', platform: 'mobile', genre: 'Creatividad', minAge: 6, description: 'Crea historias en un mundo lleno de personajes.', url: 'https://tocaboca.com' },
];

const CUSTOM_TERMS: { term: string; category: Category; severity: 'low' | 'medium' | 'high' }[] = [
  { term: 'manco', category: 'bullying', severity: 'low' },
  { term: 'noob', category: 'bullying', severity: 'low' },
  { term: 'sapo', category: 'bullying', severity: 'low' },
  { term: 'flaite', category: 'bullying', severity: 'low' },
  { term: 'cuico', category: 'bullying', severity: 'low' },
];

export async function seedGamesAndTerms(db: DB) {
  for (const g of SEED_GAMES) {
    const exists = g.placeId
      ? await db.select({ id: games.id }).from(games).where(eq(games.robloxPlaceId, g.placeId)).limit(1)
      : await db.select({ id: games.id }).from(games).where(sql`lower(${games.name}) = ${g.name.toLowerCase()}`).limit(1);
    if (exists.length) continue;
    await db.insert(games).values({
      id: newId(),
      name: g.name,
      platform: g.platform,
      source: g.placeId ? 'roblox' : 'pandi',
      robloxPlaceId: g.placeId ?? null,
      url: g.url ?? null,
      genre: g.genre,
      minAge: g.minAge,
      description: g.description,
      isCurated: true,
      recommendCount: Math.floor(Math.random() * 12),
    });
  }
  // Store catalog (≥100 games with official images) built by scripts/build-catalog.ts
  await upsertCatalog(db);
  for (const t of CUSTOM_TERMS) await db.insert(moderationTerms).values({ id: newId(), ...t }).onConflictDoNothing();
}

/** Demo screen time (idempotent): Valentina gets a 60-min limit, two chores and a pending request. */
export async function seedScreenTimeDemo(db: DB) {
  const [valen] = await db.select().from(users).where(eq(users.username, 'valen')).limit(1);
  const [andrea] = await db.select().from(users).where(eq(users.email, 'mama.andrea@pandi.dev')).limit(1);
  if (!valen || !andrea) return;
  const [hasTask] = await db.select({ id: choreTasks.id }).from(choreTasks).where(eq(choreTasks.childId, valen.id)).limit(1);
  if (hasTask) return;
  await db.insert(childSettings).values({ childId: valen.id, dailyLimitMinutes: 60 }).onConflictDoUpdate({ target: childSettings.childId, set: { dailyLimitMinutes: 60 } });
  const now = Date.now();
  await db.insert(choreTasks).values([
    { id: newId(), childId: valen.id, title: 'Ordenar tu pieza', emoji: '🧹', rewardMinutes: 20, createdBy: andrea.id, createdAt: new Date(now - 3 * 3600_000) },
    {
      id: newId(),
      childId: valen.id,
      title: 'Leer un capítulo de un libro',
      emoji: '📖',
      rewardMinutes: 30,
      status: 'submitted',
      note: '¡Leí el capítulo 4 de Harry Potter!',
      createdBy: andrea.id,
      createdAt: new Date(now - 26 * 3600_000),
      submittedAt: new Date(now - 3600_000),
    },
  ]);
  await db.insert(timeRequests).values({ id: newId(), childId: valen.id, minutes: 15, reason: '¡Quiero terminar mi casa en Bloxburg!', createdAt: new Date(now - 10 * 60_000) });
}

/** Idempotent demo seed. */
export async function seed(db: DB) {
  await seedGamesAndTerms(db);
  const [already] = await db.select({ id: users.id }).from(users).where(eq(users.email, 'admin@pandi.dev')).limit(1);
  if (already) {
    await seedScreenTimeDemo(db);
    await seedStudyDemo(db);
    await seedProgressDemo(db);
    return { skipped: true };
  }

  const pw = await hashPassword(DEMO_PASSWORD);
  const mk = (role: 'admin' | 'parent' | 'child', displayName: string, extra: Partial<typeof users.$inferInsert>) => ({
    id: newId(),
    role,
    displayName,
    passwordHash: pw,
    ...extra,
  });

  const admin = mk('admin', 'Admin Pandi', { email: 'admin@pandi.dev', username: 'admin', avatarUrl: av('bottts', 'admin-pandi') });
  const luis = mk('parent', 'Luis (papá)', { email: 'papa.luis@pandi.dev', avatarUrl: av('notionists', 'luis') });
  const carla = mk('parent', 'Carla (mamá)', { email: 'mama.carla@pandi.dev', avatarUrl: av('notionists', 'carla') });
  const pedro = mk('parent', 'Pedro (papá)', { email: 'papa.pedro@pandi.dev', avatarUrl: av('notionists', 'pedro') });
  const andrea = mk('parent', 'Andrea (mamá)', { email: 'mama.andrea@pandi.dev', avatarUrl: av('notionists', 'andrea') });
  const sofia = mk('child', 'Sofía', { username: 'sofia', friendCode: 'SOFA22', birthday: '2017-03-14', avatarUrl: av('adventurer', 'sofia') });
  const emi = mk('child', 'Emilia', { username: 'emi', friendCode: 'EMMA33', birthday: '2017-03-14', avatarUrl: av('lorelei', 'emilia') });
  const mati = mk('child', 'Matías', { username: 'mati', friendCode: 'MATT44', birthday: '2016-11-02', avatarUrl: av('big-smile', 'matias') });
  const valen = mk('child', 'Valentina', { username: 'valen', friendCode: 'VALE55', birthday: '2017-06-21', avatarUrl: av('fun-emoji', 'valentina') });
  const tomi = mk('child', 'Tomás', { username: 'tomi', friendCode: 'TOMS66', birthday: '2016-09-09', avatarUrl: av('micah', 'tomas') });
  const jose = mk('child', 'Josefa', { username: 'jose', friendCode: 'JOSE77', birthday: '2017-01-30', avatarUrl: av('thumbs', 'josefa') });
  await db.insert(users).values([admin, luis, carla, pedro, andrea, sofia, emi, mati, valen, tomi, jose]);

  await db.insert(parentChildren).values([
    { parentId: luis.id, childId: sofia.id, relation: 'padre' },
    { parentId: luis.id, childId: emi.id, relation: 'padre' },
    { parentId: carla.id, childId: sofia.id, relation: 'madre' },
    { parentId: carla.id, childId: emi.id, relation: 'madre' },
    { parentId: pedro.id, childId: mati.id, relation: 'padre' },
    { parentId: pedro.id, childId: jose.id, relation: 'padre' },
    { parentId: andrea.id, childId: valen.id, relation: 'madre' },
    { parentId: andrea.id, childId: tomi.id, relation: 'madre' },
  ]);
  await db.insert(childSettings).values([
    { childId: sofia.id, monthlyBudgetClp: 5000 },
    { childId: emi.id, monthlyBudgetClp: 5000, canVideo: false },
    { childId: mati.id, alertSensitivity: 'low' },
    { childId: valen.id, alertSensitivity: 'high' },
    { childId: tomi.id, dailyLimitMinutes: 120, monthlyBudgetClp: 10000 },
    { childId: jose.id },
  ]);

  const day = 86_400_000;
  const now = Date.now();
  const pairs: [typeof sofia, typeof sofia][] = [
    [sofia, emi],
    [sofia, mati],
    [sofia, valen],
    [emi, valen],
    [emi, tomi],
    [mati, tomi],
    [valen, tomi],
  ];
  await db.insert(friendships).values(
    pairs.map(([x, y]) => {
      const [a, b] = x.id < y.id ? [x.id, y.id] : [y.id, x.id];
      return { id: newId(), childA: a, childB: b, requesterId: x.id, targetId: y.id, status: 'approved' as const, decidedAt: new Date(now - 20 * day) };
    }),
  );
  {
    const [a, b] = sofia.id < jose.id ? [sofia.id, jose.id] : [jose.id, sofia.id];
    await db.insert(friendships).values({ id: newId(), childA: a, childB: b, requesterId: sofia.id, targetId: jose.id, requestedByParentId: luis.id, status: 'pending' });
  }

  const gameRows = await db.select().from(games);
  const gameId = (name: string) => gameRows.find((g) => g.name === name)?.id;

  const mkRoom = async (r: { name: string; emoji: string; color: string; kind: 'group' | 'direct'; members: (typeof sofia)[]; createdBy: typeof sofia }) => {
    const id = newId();
    const directKey = r.kind === 'direct' ? r.members.map((m) => m.id).sort().join(':') : null;
    await db.insert(rooms).values({ id, name: r.name, emoji: r.emoji, color: r.color, kind: r.kind, createdBy: r.createdBy.id, directKey, createdAt: new Date(now - 15 * day) });
    await db.insert(roomMembers).values(r.members.map((m) => ({ roomId: id, userId: m.id, role: m.id === r.createdBy.id ? ('owner' as const) : ('member' as const), joinedAt: new Date(now - 15 * day), lastReadAt: new Date(now - day) })));
    return { id, ...r };
  };

  const r1 = await mkRoom({ name: 'Los Robloxeros', emoji: '🎮', color: '#FF6B3D', kind: 'group', members: [sofia, emi, mati, valen, tomi], createdBy: sofia });
  const r2 = await mkRoom({ name: 'Valentina', emoji: '💖', color: '#FF7AA8', kind: 'direct', members: [sofia, valen], createdBy: sofia });
  const r3 = await mkRoom({ name: 'Adopt Me Squad', emoji: '🐶', color: '#2EC4A6', kind: 'group', members: [emi, valen, tomi], createdBy: emi });
  const r4 = await mkRoom({ name: 'Tomás', emoji: '⚡', color: '#4DA8FF', kind: 'direct', members: [mati, tomi], createdBy: mati });

  const parentsOf = new Map<string, string[]>([
    [sofia.id, [luis.id, carla.id]],
    [emi.id, [luis.id, carla.id]],
    [mati.id, [pedro.id]],
    [jose.id, [pedro.id]],
    [valen.id, [andrea.id]],
    [tomi.id, [andrea.id]],
  ]);

  type Line = { by: typeof sofia | null; text?: string; kind?: 'text' | 'game' | 'sticker' | 'parent_notice' | 'system' | 'call'; game?: string; sticker?: string; preset?: string; ago: number };
  const insertLines = async (room: Awaited<ReturnType<typeof mkRoom>>, lines: Line[]) => {
    let last = 0;
    for (const l of lines) {
      const createdAt = new Date(now - l.ago);
      last = Math.max(last, createdAt.getTime());
      const kind = l.kind ?? 'text';
      const meta: MessageMeta = {};
      if (l.game) meta.gameId = gameId(l.game);
      if (l.sticker) meta.sticker = l.sticker;
      if (l.preset) meta.noticePreset = l.preset;
      const text = l.text ?? '';
      const mod = kind === 'text' && text ? analyze(text) : null;
      const masked = mod?.flagged && mod.maskedChanged;
      const msgId = newId();
      await db.insert(messages).values({
        id: msgId,
        roomId: room.id,
        senderId: l.by?.id ?? null,
        kind,
        body: masked ? mod!.masked : text,
        bodyOriginal: masked ? text : null,
        meta: Object.keys(meta).length ? meta : null,
        flagged: Boolean(mod?.flagged),
        flagCategories: mod?.categories ?? [],
        severity: mod?.severity ? severityRank(mod.severity) : 0,
        createdAt,
      });
      if (mod?.flagged && l.by) {
        const kids = room.members;
        const order: Category[] = ['self_harm', 'stranger_danger', 'sexual', 'scam', 'violence', 'personal_info', 'bullying', 'profanity'];
        const category = order.find((c) => mod.categories.includes(c)) ?? mod.categories[0]!;
        await db.insert(alerts).values(
          kids.map((k) => ({
            id: newId(),
            childId: k.id,
            roomId: room.id,
            messageId: msgId,
            category,
            severity: mod.severity!,
            excerpt: text,
            matchedTerms: mod.hits.map((h) => h.term),
            status: l.ago > 3 * day ? ('seen' as const) : ('new' as const),
            meta: { senderId: l.by!.id, senderName: l.by!.displayName },
            createdAt,
          })),
        );
        const parentIds = [...new Set(kids.flatMap((k) => parentsOf.get(k.id) ?? []))];
        await db.insert(notifications).values(
          parentIds.map((p) => ({
            id: newId(),
            userId: p,
            type: 'alert',
            title: `⚠️ Alerta en "${room.name}"`,
            body: `${l.by!.displayName} escribió algo que revisar.`,
            data: { roomId: room.id, messageId: msgId, category },
            createdAt,
          })),
        );
      }
    }
    await db.update(rooms).set({ updatedAt: new Date(last) }).where(eq(rooms.id, room.id));
  };

  const h = 3600_000;
  await insertLines(r1, [
    { by: sofia, text: 'holaaa ¿quién se conecta a Brookhaven? 🏠', ago: 5 * day + 3 * h },
    { by: mati, text: 'yooo voy altiro', ago: 5 * day + 2.9 * h },
    { by: valen, text: 'yo también!! pero primero termino la tarea 😅', ago: 5 * day + 2.8 * h },
    { by: tomi, text: 'weón te gané en Tower of Hell ayer jajaja', ago: 4 * day + 5 * h },
    { by: null, kind: 'parent_notice', text: 'En Pandi no usamos malas palabras. ¡Hablemos con cariño! 💛', preset: 'no_bad_words', ago: 4 * day + 4.5 * h },
    { by: tomi, text: 'perdón 😬', ago: 4 * day + 4.4 * h },
    { by: emi, kind: 'game', text: '', game: 'Doors', ago: 2 * day + 6 * h },
    { by: emi, text: 'este da miedo pero es muy bacán', ago: 2 * day + 5.9 * h },
    { by: mati, text: 'nooo me da susto 👻', ago: 2 * day + 5.8 * h },
    { by: sofia, kind: 'sticker', sticker: 'party', ago: 2 * day + 5.7 * h },
    { by: sofia, kind: 'call', text: 'Sofía inició una videollamada', ago: 1 * day + 2 * h },
    { by: valen, text: 'gg!! mañana otra vez 🎉', ago: 1 * day + 1 * h },
  ]);
  await insertLines(r2, [
    { by: valen, text: 'sofi mañana llevas el cuaderno de mate?', ago: 3 * day + 8 * h },
    { by: sofia, text: 'siii y te paso los stickers de gatitos', ago: 3 * day + 7.9 * h },
    { by: valen, text: 'eres la mejor 💖', ago: 3 * day + 7.8 * h },
    { by: sofia, text: 'mi numero es 9 8765 4321 para que me llames', ago: 20 * h },
  ]);
  await insertLines(r3, [
    { by: emi, text: '¿alguien me cambia un unicornio neón? 🦄', ago: 2 * day + 9 * h },
    { by: tomi, text: 'un niño en Roblox me dijo robux gratis si le doy mi contraseña', ago: 2 * day + 8 * h },
    { by: valen, text: 'NOOO eso es estafa, no le des nada!!', ago: 2 * day + 7.9 * h },
    { by: emi, text: 'hay que decirle a los papás', ago: 2 * day + 7.8 * h },
    { by: tomi, kind: 'game', game: 'Adopt Me!', ago: 6 * h },
  ]);
  await insertLines(r4, [
    { by: mati, text: 'eres un manco jajaja', ago: 30 * h },
    { by: tomi, text: 'tú más 😂 revancha en Arsenal', ago: 29 * h },
    { by: mati, kind: 'game', game: 'Arsenal', ago: 28 * h },
  ]);

  // a finished call for the summary
  const callId = newId();
  const callStart = new Date(now - day - 2 * h);
  await db.insert(calls).values({ id: callId, roomId: r1.id, kind: 'video', startedBy: sofia.id, livekitRoom: `pandi-${r1.id}-seed`, startedAt: callStart, endedAt: new Date(callStart.getTime() + 35 * 60_000) });
  await db.insert(callParticipants).values(
    [sofia, mati, valen].map((u, i) => ({ callId, userId: u.id, joinedAt: new Date(callStart.getTime() + i * 60_000), leftAt: new Date(callStart.getTime() + 35 * 60_000) })),
  );

  await db.insert(purchaseRequests).values({ id: newId(), childId: tomi.id, item: 'Pase VIP de Adopt Me!', amountClp: 4990, gameId: gameId('Adopt Me!'), note: '¡Porfa! Junté mis tareas toda la semana 🙏' });
  await db.insert(locations).values({ childId: sofia.id, lat: -33.4372, lng: -70.6506, accuracy: 25 });
  await db.update(games).set({ recommendCount: sql`${games.recommendCount} + 3` }).where(eq(games.name, 'Doors'));
  await seedScreenTimeDemo(db);
  await seedStudyDemo(db);
  await seedProgressDemo(db);

  return { skipped: false };
}
