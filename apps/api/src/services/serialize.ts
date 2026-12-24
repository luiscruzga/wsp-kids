import type { AlertRow, CallRow, ChildSettingsRow, GameRow, MessageReaction, MessageRow, PollRow, PollVoteRow, UserRow } from '../db/schema.js';
import { hmac } from '../lib/crypto.js';
import type { ExternalGame, GameSource, Platform } from './game-sources.js';

export type PublicUser = ReturnType<typeof toUser>;

/** Public user shape. Email is only included when `withEmail` (self, own parent/child, admin). */
export function toUser(u: UserRow, withEmail = false) {
  return {
    id: u.id,
    role: u.role,
    username: u.username,
    displayName: u.displayName,
    email: withEmail ? u.email : null,
    avatarUrl: u.avatarUrl,
    birthday: withEmail ? u.birthday : null,
    friendCode: u.friendCode,
    status: u.status,
    createdAt: u.createdAt.toISOString(),
    lastSeenAt: u.lastSeenAt ? u.lastSeenAt.toISOString() : null,
    statusMessage: toStatusMessage(u),
    bio: u.bio ?? null,
    ...(withEmail ? { showActivity: u.showActivity } : {}),
  };
}

/** Profile status ("🎮 Jugando"); null when empty or expired. */
export function toStatusMessage(u: Pick<UserRow, 'statusEmoji' | 'statusText' | 'statusExpiresAt'>, now = Date.now()) {
  if (!u.statusEmoji && !u.statusText) return null;
  if (u.statusExpiresAt && u.statusExpiresAt.getTime() <= now) return null;
  return { emoji: u.statusEmoji ?? '', text: u.statusText ?? '', expiresAt: u.statusExpiresAt ? u.statusExpiresAt.toISOString() : null };
}

export function toSettings(s: ChildSettingsRow) {
  return {
    childId: s.childId,
    canVideo: s.canVideo,
    canVoice: s.canVoice,
    canImages: s.canImages,
    canCreateRooms: s.canCreateRooms,
    quietHoursEnabled: s.quietHoursEnabled,
    quietStart: s.quietStart,
    quietEnd: s.quietEnd,
    dailyLimitMinutes: s.dailyLimitMinutes,
    shareLocation: s.shareLocation,
    alertSensitivity: s.alertSensitivity,
    maskBadWords: s.maskBadWords,
    monthlyBudgetClp: s.monthlyBudgetClp,
    blockedGameIds: s.blockedGameIds ?? [],
    canChangeName: s.canChangeName,
    shareActivity: s.shareActivity,
    canBuzz: s.canBuzz,
    canLinks: s.canLinks,
    blockedRoomIds: s.blockedRoomIds,
    blockedFriendIds: s.blockedFriendIds,
    chatBlocked: s.chatBlocked,
    gamesBlocked: s.gamesBlocked,
    appBlocked: s.appBlocked,
  };
}

export function toGame(g: GameRow) {
  return {
    id: g.id,
    name: g.name,
    platform: g.platform,
    source: g.source,
    externalId: g.externalId,
    contentRating: g.contentRating,
    robloxPlaceId: g.robloxPlaceId,
    url: g.url ?? (g.robloxPlaceId ? `https://www.roblox.com/games/${g.robloxPlaceId}` : null),
    thumbnailUrl: g.thumbnailUrl,
    genre: g.genre,
    minAge: g.minAge,
    description: g.description,
    isCurated: g.isCurated,
    recommendCount: g.recommendCount,
  };
}
export type GameDTO = ReturnType<typeof toGame>;

/** Unified search/trending item: catalog game or external store result. */
export interface GameResult {
  id: string;
  inCatalog: boolean;
  source: GameSource;
  externalId: string | null;
  name: string;
  platform: Platform;
  thumbnailUrl: string | null;
  url: string | null;
  genre: string | null;
  minAge: number | null;
  contentRating: string | null;
  playerCount?: number | null;
  recommendCount?: number;
}

export function catalogResult(g: GameRow, playerCount?: number | null): GameResult {
  const d = toGame(g);
  return {
    id: d.id,
    inCatalog: true,
    source: d.source,
    externalId: d.externalId,
    name: d.name,
    platform: d.platform,
    thumbnailUrl: d.thumbnailUrl,
    url: d.url,
    genre: d.genre,
    minAge: d.minAge,
    contentRating: d.contentRating,
    ...(playerCount != null ? { playerCount } : {}),
    recommendCount: d.recommendCount,
  };
}

export function externalResult(e: ExternalGame): GameResult {
  return {
    id: `ext:${e.source}:${e.externalId}`,
    inCatalog: false,
    source: e.source,
    externalId: e.externalId,
    name: e.name,
    platform: e.platform,
    thumbnailUrl: e.thumbnailUrl,
    url: e.url,
    genre: e.genre,
    minAge: e.minAge,
    contentRating: e.contentRating,
    ...(e.playerCount != null ? { playerCount: e.playerCount } : {}),
  };
}

const MEDIA_TTL_S = 3600;
export function signedMediaUrl(origin: string, mediaId: string, now = Date.now()) {
  // Round expiry to the hour so URLs are cacheable for a while
  const exp = Math.ceil(now / 1000 / MEDIA_TTL_S) * MEDIA_TTL_S + MEDIA_TTL_S;
  const sig = hmac(`${mediaId}.${exp}`);
  return `${origin}/v1/media/${mediaId}?exp=${exp}&sig=${sig}`;
}
export const avatarMediaUrl = (origin: string, mediaId: string) => `${origin}/v1/media/${mediaId}/avatar`;

export interface MessageCtx {
  origin: string;
  users: Map<string, UserRow>;
  games: Map<string, GameRow>;
  /** include bodyOriginal (only parents of sender / admin) */
  canSeeOriginal?: (m: MessageRow) => boolean;
  // ── chat extras ──
  /** Who is looking (myVotes, hidden "solo para mí"). */
  viewerId?: string;
  /** Parent/admin incognito view: keeps deleted content and edit history. */
  parentView?: boolean;
  /** Poll data for `poll` messages (see services/chat-extras.ts loadPolls). Voters must be in `users`. */
  polls?: Map<string, PollInfo>;
  /** Quoted messages of replies (services/chat-extras.ts loadReplies). Their senders should be in `users`. */
  replies?: Map<string, MessageRow>;
}

export const gifUrl = (id: string) => `https://media.giphy.com/media/${id}/200w.webp`;

/** Reactions grouped by type (😂 3 · 👍 1…), most used first; `userIds` lets the app show who reacted. */
export function groupReactions(list: MessageReaction[], viewerId?: string) {
  const groups = new Map<string, { kind: MessageReaction['kind']; value: string; url?: string; count: number; userIds: string[]; mine: boolean; at: string }>();
  for (const r of list) {
    const key = `${r.kind}:${r.value}`;
    const g = groups.get(key) ?? { kind: r.kind, value: r.value, ...(r.kind === 'gif' ? { url: gifUrl(r.value) } : {}), count: 0, userIds: [], mine: false, at: r.at };
    g.count++;
    g.userIds.push(r.userId);
    if (r.userId === viewerId) g.mine = true;
    if (r.at < g.at) g.at = r.at;
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.at.localeCompare(b.at)).map(({ at: _at, ...g }) => g);
}

/** Short preview of a message, for quotes and notifications. */
export function previewOf(m: Pick<MessageRow, 'kind' | 'body' | 'meta'>): string {
  switch (m.kind) {
    case 'text':
      return m.body.slice(0, 140);
    case 'image':
      return m.body ? `📷 ${m.body.slice(0, 120)}` : '📷 Imagen';
    case 'voice':
      return `🎤 Audio (${formatClock(m.meta?.audioDurationMs ?? 0)})`;
    case 'sticker':
      return '✨ Sticker';
    case 'game':
      return '🎮 Juego';
    case 'arcade':
      return `🕹️ ${m.body}`;
    case 'link':
      return `🎬 ${m.meta?.link?.title ?? 'Video'}`;
    case 'poll':
      return `📊 ${m.body}`;
    case 'buzz':
      return '📳 Zumbido';
    case 'gif':
      return '🎞️ GIF';
    case 'announcement':
      return `📢 Comunicado${m.body ? `: ${m.body.slice(0, 120)}` : ''}`;
    default:
      return m.body.slice(0, 140) || '💬 Mensaje';
  }
}

export const formatClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

export type PollInfo = { poll: PollRow; votes: PollVoteRow[] };

export function toMessage(m: MessageRow, ctx: MessageCtx) {
  const sender = m.senderId ? ctx.users.get(m.senderId) : undefined;
  const meta = m.meta ?? null;
  let outMeta: Record<string, unknown> | null = null;
  if (meta) {
    outMeta = {};
    if (meta.mediaId) {
      outMeta.mediaId = meta.mediaId;
      outMeta.mediaUrl = signedMediaUrl(ctx.origin, meta.mediaId);
    }
    if (meta.width) outMeta.width = meta.width;
    if (meta.height) outMeta.height = meta.height;
    if (meta.gameId) {
      const g = ctx.games.get(meta.gameId);
      if (g) outMeta.game = toGame(g);
    }
    if (meta.sticker) outMeta.sticker = meta.sticker;
    if (meta.stickerId) outMeta.stickerId = meta.stickerId;
    if (meta.stickerPackId) outMeta.stickerPackId = meta.stickerPackId;
    if (meta.audioMediaId) {
      outMeta.audioMediaId = meta.audioMediaId;
      outMeta.audioUrl = signedMediaUrl(ctx.origin, meta.audioMediaId);
    }
    if (meta.audioDurationMs) outMeta.audioDurationMs = meta.audioDurationMs;
    if (meta.soundId) outMeta.soundId = meta.soundId;
    if (meta.voiceEffect) outMeta.voiceEffect = meta.voiceEffect;
    if (meta.noticePreset) outMeta.noticePreset = meta.noticePreset;
    if (meta.callKind) outMeta.callKind = meta.callKind;
    if (meta.callId) outMeta.callId = meta.callId;
    if (meta.clientId) outMeta.clientId = meta.clientId;
    if (meta.skinId) {
      outMeta.skinId = meta.skinId;
      outMeta.skinName = meta.skinName ?? '';
      if (meta.skinMediaId) outMeta.skinTextureUrl = avatarMediaUrl(ctx.origin, meta.skinMediaId);
    }
    if (meta.dare) outMeta.dare = meta.dare; // progress: "Retar" card
    if (meta.arcadeId) outMeta.arcadeId = meta.arcadeId;
    if (meta.link) outMeta.link = meta.link;
    if (meta.buzzStyle) outMeta.buzzStyle = meta.buzzStyle; // "¡Juguemos!" Arcade card
    if (meta.gif) outMeta.gif = { ...meta.gif, url: gifUrl(meta.gif.id) };
    if (meta.heardBy) outMeta.heardBy = meta.heardBy;
  }
  const out: Record<string, unknown> = {
    id: m.id,
    roomId: m.roomId,
    sender: sender ? toUser(sender) : null,
    kind: m.kind,
    body: m.body,
    meta: outMeta,
    flagged: m.flagged,
    flagCategories: m.flagCategories ?? [],
    createdAt: m.createdAt.toISOString(),
  };
  if (m.bodyOriginal && ctx.canSeeOriginal?.(m)) out.bodyOriginal = m.bodyOriginal;
  if (m.reactions?.length) out.reactions = groupReactions(m.reactions, ctx.viewerId);
  if (m.replyToId) {
    const q = ctx.replies?.get(m.replyToId);
    const qSender = q?.senderId ? ctx.users.get(q.senderId) : undefined;
    const gone = !q || (!!q.deletedAt && !ctx.parentView) || (!!ctx.viewerId && !ctx.parentView && q.hiddenFor?.includes(ctx.viewerId));
    out.replyTo = gone
      ? { id: m.replyToId, deleted: true, senderId: q?.senderId ?? null, senderName: qSender?.displayName ?? null, kind: q?.kind ?? 'text', preview: '🚫 Mensaje eliminado' }
      : {
          id: q.id,
          deleted: false,
          senderId: q.senderId,
          senderName: qSender?.displayName ?? null,
          kind: q.kind,
          preview: previewOf(q),
          ...(q.kind === 'image' && q.meta?.mediaId ? { mediaUrl: signedMediaUrl(ctx.origin, q.meta.mediaId) } : {}),
        };
  }
  applyChatExtras(out, m, ctx);
  return out;
}

// ───────────── chat extras: edit / delete / polls ─────────────

/** Adds editedAt, poll results, deletion and (parent views only) the edit history. */
function applyChatExtras(out: Record<string, unknown>, m: MessageRow, ctx: MessageCtx) {
  if (m.editedAt) out.editedAt = m.editedAt.toISOString();
  if (m.kind === 'poll') {
    const p = ctx.polls?.get(m.id);
    if (p) out.meta = { ...((out.meta as Record<string, unknown> | null) ?? {}), poll: toPoll(p, ctx) };
  }
  if (ctx.parentView) {
    if (m.edits?.length) {
      const seeOriginal = Boolean(ctx.canSeeOriginal?.(m));
      out.edits = m.edits.map((e) => ({ body: e.body, at: e.at, flagged: e.flagged, ...(seeOriginal && e.bodyOriginal ? { bodyOriginal: e.bodyOriginal } : {}) }));
    }
    if (m.deletedAt) out.deletedAt = m.deletedAt.toISOString(); // content stays visible for parents
  } else if (m.deletedAt) {
    // kids: the bubble becomes "🚫 Mensaje eliminado"
    const clientId = m.meta?.clientId;
    out.deletedAt = m.deletedAt.toISOString();
    out.body = '';
    out.meta = clientId ? { clientId } : null;
    out.flagged = false;
    out.flagCategories = [];
    delete out.reactions;
    delete out.replyTo;
    delete out.editedAt;
    delete out.bodyOriginal;
  }
  if (ctx.viewerId && m.hiddenFor?.includes(ctx.viewerId)) out.hidden = true;
}

export function pollClosed(p: Pick<PollRow, 'closedAt' | 'closesAt'>, now = Date.now()) {
  return Boolean(p.closedAt) || (p.closesAt ? p.closesAt.getTime() <= now : false);
}

function toPoll({ poll, votes }: PollInfo, ctx: MessageCtx) {
  const closed = pollClosed(poll);
  const showVoters = ctx.parentView || !poll.anonymous;
  return {
    question: poll.question,
    multiple: poll.multiple,
    anonymous: poll.anonymous,
    closesAt: poll.closesAt ? poll.closesAt.toISOString() : null,
    closed,
    closedAt: poll.closedAt ? poll.closedAt.toISOString() : closed && poll.closesAt ? poll.closesAt.toISOString() : null,
    creatorId: poll.creatorId,
    totalVoters: new Set(votes.map((v) => v.userId)).size,
    myVotes: ctx.viewerId ? votes.filter((v) => v.userId === ctx.viewerId).map((v) => v.optionId) : [],
    options: poll.options.map((o) => {
      const vs = votes.filter((v) => v.optionId === o.id);
      return {
        id: o.id,
        text: o.text,
        votes: vs.length,
        ...(showVoters
          ? {
              voters: vs
                .map((v) => ctx.users.get(v.userId))
                .filter((u): u is UserRow => Boolean(u))
                .map((u) => toUser(u)),
            }
          : {}),
      };
    }),
  };
}

export function toCall(call: CallRow, startedBy: UserRow | undefined, participantCount: number) {
  return {
    id: call.id,
    roomId: call.roomId,
    kind: call.kind,
    startedBy: startedBy ? toUser(startedBy) : null,
    startedAt: call.startedAt.toISOString(),
    endedAt: call.endedAt ? call.endedAt.toISOString() : null,
    participantCount,
  };
}

export function toAlert(a: AlertRow, child: UserRow | undefined, roomName: string | null) {
  return {
    id: a.id,
    child: child ? toUser(child) : null,
    roomId: a.roomId,
    roomName,
    messageId: a.messageId,
    category: a.category,
    severity: a.severity,
    excerpt: a.excerpt,
    matchedTerms: a.matchedTerms ?? [],
    status: a.status,
    meta: a.meta ?? null,
    createdAt: a.createdAt.toISOString(),
  };
}
