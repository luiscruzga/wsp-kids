import type { AlertRow, CallRow, ChildSettingsRow, GameRow, MessageRow, UserRow } from '../db/schema.js';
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
  };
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
}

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
    if (meta.noticePreset) outMeta.noticePreset = meta.noticePreset;
    if (meta.callKind) outMeta.callKind = meta.callKind;
    if (meta.callId) outMeta.callId = meta.callId;
    if (meta.clientId) outMeta.clientId = meta.clientId;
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
  return out;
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
