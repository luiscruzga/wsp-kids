import { and, desc, eq, gte, inArray, isNotNull, lt } from 'drizzle-orm';
import type { DB } from '../db/client.js';
import { alerts, callParticipants, calls, messages, roomMembers, rooms, type UserRow } from '../db/schema.js';
import { env } from '../env.js';
import { aiConfig, languageModel } from '../lib/ai.js';
import { addDays, isoDay, zonedParts } from '../lib/time.js';
import { CATEGORY_LABELS } from '../moderation/index.js';
import { gamesMap, usersMap } from './access.js';
import { toGame, toUser } from './serialize.js';

export async function buildSummary(db: DB, child: UserRow, from: Date, to: Date) {
  const end = addDays(to, 1); // inclusive `to`
  const memberships = await db.select({ roomId: roomMembers.roomId }).from(roomMembers).where(eq(roomMembers.userId, child.id));
  const roomIds = memberships.map((m) => m.roomId);

  const roomMsgs = roomIds.length
    ? await db
        .select({
          id: messages.id,
          roomId: messages.roomId,
          senderId: messages.senderId,
          kind: messages.kind,
          body: messages.body,
          meta: messages.meta,
          flagged: messages.flagged,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(and(inArray(messages.roomId, roomIds), gte(messages.createdAt, from), lt(messages.createdAt, end)))
        .orderBy(desc(messages.createdAt))
        .limit(20000)
    : [];
  const own = roomMsgs.filter((m) => m.senderId === child.id && m.kind !== 'system');

  // per day (child's own messages)
  const days: { date: string; messages: number; flagged: number }[] = [];
  for (let d = new Date(from); d < end; d = addDays(d, 1)) days.push({ date: isoDay(d), messages: 0, flagged: 0 });
  const dayIdx = new Map(days.map((d, i) => [d.date, i]));
  const heat = new Map<string, number>();
  for (const m of own) {
    const zp = zonedParts(m.createdAt);
    const i = dayIdx.get(zp.date);
    if (i !== undefined) {
      days[i]!.messages++;
      if (m.flagged) days[i]!.flagged++;
    }
    const k = `${zp.weekday}:${zp.hour}`;
    heat.set(k, (heat.get(k) ?? 0) + 1);
  }
  const heatmap = [...heat.entries()].map(([k, count]) => {
    const [weekday, hour] = k.split(':').map(Number);
    return { weekday: weekday!, hour: hour!, count };
  });

  // by friend (other senders in shared rooms)
  const byFriendMap = new Map<string, { messages: number; flagged: number }>();
  for (const m of roomMsgs) {
    if (!m.senderId || m.senderId === child.id || m.kind === 'system') continue;
    const cur = byFriendMap.get(m.senderId) ?? { messages: 0, flagged: 0 };
    cur.messages++;
    if (m.flagged) cur.flagged++;
    byFriendMap.set(m.senderId, cur);
  }

  const alertRows = await db
    .select()
    .from(alerts)
    .where(and(eq(alerts.childId, child.id), gte(alerts.createdAt, from), lt(alerts.createdAt, end)));
  const byCat = new Map<string, number>();
  const offenders = new Map<string, { count: number; terms: Set<string> }>();
  for (const a of alertRows) {
    byCat.set(a.category, (byCat.get(a.category) ?? 0) + 1);
    const sid = a.meta?.senderId;
    if (sid && a.category !== 'sos') {
      const o = offenders.get(sid) ?? { count: 0, terms: new Set<string>() };
      o.count++;
      for (const t of a.matchedTerms ?? []) o.terms.add(t);
      offenders.set(sid, o);
    }
  }

  const gameCounts = new Map<string, number>();
  for (const m of roomMsgs) if (m.kind === 'game' && m.meta?.gameId) gameCounts.set(m.meta.gameId, (gameCounts.get(m.meta.gameId) ?? 0) + 1);
  const gmap = await gamesMap(db, gameCounts.keys());

  // calls the child participated in
  const partRows = await db
    .select({ joinedAt: callParticipants.joinedAt, leftAt: callParticipants.leftAt, endedAt: calls.endedAt, callId: calls.id })
    .from(callParticipants)
    .innerJoin(calls, eq(calls.id, callParticipants.callId))
    .where(and(eq(callParticipants.userId, child.id), eq(callParticipants.hidden, false), gte(callParticipants.joinedAt, from), lt(callParticipants.joinedAt, end)));
  const callMinutes = Math.round(
    partRows.reduce((acc, p) => {
      const stop = p.leftAt ?? p.endedAt ?? new Date(Math.min(Date.now(), p.joinedAt.getTime() + 3600_000));
      return acc + Math.max(0, stop.getTime() - p.joinedAt.getTime());
    }, 0) / 60_000,
  );

  const umap = await usersMap(db, [...byFriendMap.keys(), ...offenders.keys()]);
  const byFriend = [...byFriendMap.entries()]
    .filter(([id]) => umap.get(id)?.role === 'child') // friends only: family chats with adults don't count
    .map(([id, v]) => ({ user: toUser(umap.get(id)!), ...v }))
    .sort((a, b) => b.messages - a.messages);
  const offendersOut = [...offenders.entries()]
    .filter(([id]) => umap.has(id) || id === child.id)
    .map(([id, v]) => ({ user: toUser(id === child.id ? child : umap.get(id)!), count: v.count, terms: [...v.terms].slice(0, 10) }))
    .sort((a, b) => b.count - a.count);
  const topGames = [...gameCounts.entries()]
    .filter(([id]) => gmap.has(id))
    .map(([id, count]) => ({ game: toGame(gmap.get(id)!), count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 8);
  const byCategory = [...byCat.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count);

  const totals = {
    messages: own.length,
    flagged: own.filter((m) => m.flagged).length,
    images: own.filter((m) => m.kind === 'image').length,
    calls: new Set(partRows.map((p) => p.callId)).size,
    callMinutes,
    rooms: new Set(own.map((m) => m.roomId)).size,
    friendsActive: byFriend.length,
  };

  const highlights = ruleHighlights(child, totals, byFriend, byCategory, offendersOut, topGames, heatmap);

  let aiSummary: string | null = null;
  if (summaryAiEnabled() && totals.messages + byFriend.length > 0) {
    aiSummary = await aiSummarize(db, child, roomIds, from, end, totals, byCategory, topGames).catch((e) => {
      console.warn('[summary] AI failed', (e as Error).message);
      return null;
    });
  }

  return {
    childId: child.id,
    from: isoDay(from),
    to: isoDay(to),
    totals,
    perDay: days,
    heatmap,
    byFriend,
    byCategory,
    offenders: offendersOut,
    topGames,
    aiSummary,
    highlights,
  };
}

function ruleHighlights(
  child: UserRow,
  totals: { messages: number; flagged: number; calls: number; callMinutes: number; images: number },
  byFriend: { user: { displayName: string }; messages: number }[],
  byCategory: { category: string; count: number }[],
  offenders: { user: { id: string; displayName: string }; count: number; terms: string[] }[],
  topGames: { game: { name: string }; count: number }[],
  heatmap: { hour: number; count: number }[],
) {
  const h: string[] = [];
  const name = child.displayName;
  if (!totals.messages && !byFriend.length) return [`${name} no tuvo actividad en este período.`];
  h.push(`${name} envió ${totals.messages} mensaje${totals.messages === 1 ? '' : 's'}${totals.images ? ` y ${totals.images} imagen${totals.images === 1 ? '' : 'es'}` : ''}.`);
  if (byFriend[0]) h.push(`Con quien más habló: ${byFriend.slice(0, 3).map((f) => f.user.displayName).join(', ')}.`);
  if (topGames[0]) h.push(`Juego más comentado: ${topGames[0].game.name}${topGames[1] ? `, seguido de ${topGames[1].game.name}` : ''}.`);
  if (totals.calls) h.push(`Participó en ${totals.calls} llamada${totals.calls === 1 ? '' : 's'} (${totals.callMinutes} min en total).`);
  const own = offenders.find((o) => o.user.id === child.id);
  if (own) h.push(`⚠️ ${name} escribió ${own.count} mensaje${own.count === 1 ? '' : 's'} marcado${own.count === 1 ? '' : 's'} (${own.terms.slice(0, 4).join(', ')}). Vale la pena conversarlo.`);
  const othersOff = offenders.filter((o) => o.user.id !== child.id);
  if (othersOff.length) h.push(`En sus salas, ${othersOff.slice(0, 3).map((o) => `${o.user.displayName} (${o.count})`).join(', ')} dijeron cosas marcadas.`);
  const serious = byCategory.filter((c) => ['stranger_danger', 'self_harm', 'sexual', 'scam', 'sos'].includes(c.category));
  if (serious.length) h.push(`🚨 Revisa con prioridad: ${serious.map((c) => `${CATEGORY_LABELS[c.category] ?? c.category} (${c.count})`).join(', ')}.`);
  else if (!totals.flagged && !byCategory.length) h.push('✅ No hubo alertas: ¡conversaciones sanas!');
  const late = heatmap.filter((x) => x.hour >= 22 || x.hour < 6).reduce((a, b) => a + b.count, 0);
  if (late) h.push(`🌙 Hubo ${late} mensaje${late === 1 ? '' : 's'} en horario nocturno.`);
  return h;
}

/**
 * The AI summary sends the kids' recent messages to the AI provider, so it is opt-in:
 * AI_SUMMARY_ENABLED=true with a configured provider, or (legacy) a Vercel AI Gateway key.
 */
export const summaryAiEnabled = () => Boolean(env.aiGatewayKey || (env.aiSummaryEnabled && aiConfig()));

async function aiSummarize(
  db: DB,
  child: UserRow,
  roomIds: string[],
  from: Date,
  end: Date,
  totals: Record<string, number>,
  byCategory: { category: string; count: number }[],
  topGames: { game: { name: string }; count: number }[],
) {
  const { generateText } = await import('ai');
  const cfg = env.aiGatewayKey ? null : aiConfig();
  const model = cfg ? languageModel(cfg, 'fast') : env.aiSummaryModel;
  const recent = roomIds.length
    ? await db
        .select({ body: messages.body, senderId: messages.senderId, createdAt: messages.createdAt, roomName: rooms.name, kind: messages.kind })
        .from(messages)
        .innerJoin(rooms, eq(rooms.id, messages.roomId))
        .where(and(inArray(messages.roomId, roomIds), gte(messages.createdAt, from), lt(messages.createdAt, end), isNotNull(messages.senderId)))
        .orderBy(desc(messages.createdAt))
        .limit(120)
    : [];
  const umap = await usersMap(db, recent.map((m) => m.senderId ?? ''));
  const transcript = recent
    .reverse()
    .map((m) => `[${m.roomName}] ${umap.get(m.senderId ?? '')?.displayName ?? '?'}: ${m.kind === 'text' ? m.body : `(${m.kind})`}`)
    .join('\n')
    .slice(0, 12000);
  const { text } = await generateText({
    model,
    instructions:
      'Eres un asistente de control parental. Resume en español de Chile, en 4-6 frases cálidas y concretas, de qué hablaron los niños, el tono general, ' +
      'y cualquier señal de riesgo (malas palabras, bullying, datos personales, contacto con extraños, estafas, autolesión). No inventes nada. No uses markdown.',
    prompt: `Niño/a: ${child.displayName}\nEstadísticas: ${JSON.stringify(totals)}\nAlertas: ${JSON.stringify(byCategory)}\nJuegos: ${topGames.map((g) => g.game.name).join(', ')}\n\nConversación (más antigua primero):\n${transcript}`,
    maxOutputTokens: 400,
  });
  return text.trim() || null;
}
