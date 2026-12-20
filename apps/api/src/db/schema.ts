import { sql } from 'drizzle-orm';
import {
  boolean,
  customType,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer | Uint8Array | string }>({
  dataType: () => 'bytea',
  fromDriver(value) {
    if (typeof value === 'string') {
      // neon-http returns '\x..' hex strings
      return Buffer.from(value.startsWith('\\x') ? value.slice(2) : value, 'hex');
    }
    return Buffer.from(value);
  },
  toDriver(value) {
    return value;
  },
});

const ts = (name?: string) => (name ? timestamp(name, { withTimezone: true, mode: 'date' }) : timestamp({ withTimezone: true, mode: 'date' }));
const createdAt = () => ts().notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: text().primaryKey(),
    clerkId: text().unique(),
    role: text({ enum: ['admin', 'parent', 'child'] }).notNull().default('parent'),
    username: text(),
    displayName: text().notNull(),
    email: text(),
    avatarUrl: text(),
    birthday: date({ mode: 'string' }),
    friendCode: text(),
    status: text({ enum: ['active', 'suspended'] }).notNull().default('active'),
    passwordHash: text(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
    lastSeenAt: ts(),
  },
  (t) => [
    uniqueIndex('users_username_uq').on(sql`lower(${t.username})`),
    uniqueIndex('users_email_uq').on(sql`lower(${t.email})`),
    uniqueIndex('users_friend_code_uq').on(t.friendCode),
    index('users_role_idx').on(t.role),
    index('users_created_idx').on(t.createdAt),
  ],
);

export const parentChildren = pgTable(
  'parent_children',
  {
    parentId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    relation: text().notNull().default('tutor'),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.parentId, t.childId] }), index('parent_children_child_idx').on(t.childId)],
);

export const childSettings = pgTable('child_settings', {
  childId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  canVideo: boolean().notNull().default(true),
  canVoice: boolean().notNull().default(true),
  canImages: boolean().notNull().default(true),
  canCreateRooms: boolean().notNull().default(true),
  quietHoursEnabled: boolean().notNull().default(true),
  quietStart: text().notNull().default('21:00'),
  quietEnd: text().notNull().default('07:30'),
  dailyLimitMinutes: integer().notNull().default(0),
  shareLocation: boolean().notNull().default(true),
  alertSensitivity: text({ enum: ['low', 'medium', 'high'] }).notNull().default('medium'),
  maskBadWords: boolean().notNull().default(true),
  monthlyBudgetClp: integer().notNull().default(0),
  blockedGameIds: jsonb().$type<string[]>().notNull().default([]),
  updatedAt: ts().notNull().defaultNow(),
});

export const friendships = pgTable(
  'friendships',
  {
    id: text().primaryKey(),
    childA: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    childB: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    requesterId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    targetId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    requestedByParentId: text().references(() => users.id, { onDelete: 'set null' }),
    approvedByParentId: text().references(() => users.id, { onDelete: 'set null' }),
    status: text({ enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    createdAt: createdAt(),
    decidedAt: ts(),
  },
  (t) => [uniqueIndex('friendships_pair_uq').on(t.childA, t.childB), index('friendships_target_idx').on(t.targetId, t.status)],
);

export const rooms = pgTable(
  'rooms',
  {
    id: text().primaryKey(),
    kind: text({ enum: ['direct', 'group'] }).notNull().default('group'),
    name: text().notNull(),
    emoji: text().notNull().default('💬'),
    color: text().notNull().default('#FF6B3D'),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    directKey: text(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [uniqueIndex('rooms_direct_key_uq').on(t.directKey), index('rooms_updated_idx').on(t.updatedAt)],
);

export const roomMembers = pgTable(
  'room_members',
  {
    roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: ['owner', 'member'] }).notNull().default('member'),
    joinedAt: ts().notNull().defaultNow(),
    lastReadAt: ts(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] }), index('room_members_user_idx').on(t.userId)],
);

export type MessageMeta = {
  mediaId?: string;
  width?: number;
  height?: number;
  gameId?: string;
  sticker?: string;
  noticePreset?: string;
  callKind?: 'voice' | 'video';
  callId?: string;
  clientId?: string;
};

export const messages = pgTable(
  'messages',
  {
    id: text().primaryKey(),
    roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    senderId: text().references(() => users.id, { onDelete: 'set null' }),
    kind: text({ enum: ['text', 'image', 'game', 'sticker', 'system', 'parent_notice', 'call'] }).notNull(),
    body: text().notNull().default(''),
    bodyOriginal: text(),
    meta: jsonb().$type<MessageMeta>(),
    flagged: boolean().notNull().default(false),
    flagCategories: jsonb().$type<string[]>().notNull().default([]),
    severity: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index('messages_room_created_idx').on(t.roomId, t.createdAt),
    index('messages_sender_created_idx').on(t.senderId, t.createdAt),
    index('messages_flagged_idx').on(t.flagged, t.createdAt),
  ],
);

export const media = pgTable(
  'media',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    roomId: text().references(() => rooms.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['chat', 'avatar'] }).notNull().default('chat'),
    mime: text().notNull(),
    size: integer().notNull(),
    storage: text({ enum: ['db', 'blob'] }).notNull(),
    blobPath: text(),
    data: bytea(),
    width: integer(),
    height: integer(),
    createdAt: createdAt(),
  },
  (t) => [index('media_owner_idx').on(t.ownerId)],
);

export type AlertMeta = { lat?: number; lng?: number; note?: string; senderId?: string; senderName?: string; purchaseId?: string };

export const alerts = pgTable(
  'alerts',
  {
    id: text().primaryKey(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    roomId: text().references(() => rooms.id, { onDelete: 'set null' }),
    messageId: text().references(() => messages.id, { onDelete: 'set null' }),
    category: text().notNull(),
    severity: text({ enum: ['low', 'medium', 'high'] }).notNull(),
    excerpt: text().notNull().default(''),
    matchedTerms: jsonb().$type<string[]>().notNull().default([]),
    status: text({ enum: ['new', 'seen', 'resolved'] }).notNull().default('new'),
    meta: jsonb().$type<AlertMeta>(),
    createdAt: createdAt(),
    resolvedBy: text().references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: ts(),
  },
  (t) => [index('alerts_child_created_idx').on(t.childId, t.createdAt), index('alerts_status_idx').on(t.status)],
);

export const devices = pgTable(
  'devices',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    platform: text({ enum: ['expo', 'web'] }).notNull(),
    token: text().notNull(), // expo push token or web push endpoint
    subscription: jsonb().$type<{ endpoint: string; keys: { p256dh: string; auth: string } }>(),
    createdAt: createdAt(),
    lastUsedAt: ts(),
  },
  (t) => [uniqueIndex('devices_token_uq').on(t.token), index('devices_user_idx').on(t.userId)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    type: text().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>(),
    readAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('notifications_user_created_idx').on(t.userId, t.createdAt)],
);

export const games = pgTable(
  'games',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    platform: text({ enum: ['roblox', 'minecraft', 'mobile', 'pc', 'console', 'other'] }).notNull().default('other'),
    robloxPlaceId: text(),
    url: text(),
    thumbnailUrl: text(),
    genre: text(),
    minAge: integer(),
    description: text(),
    isCurated: boolean().notNull().default(false),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    recommendCount: integer().notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('games_roblox_place_uq').on(t.robloxPlaceId),
    index('games_name_idx').on(sql`lower(${t.name})`),
    index('games_recommend_idx').on(t.recommendCount),
  ],
);

export const calls = pgTable(
  'calls',
  {
    id: text().primaryKey(),
    roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['voice', 'video'] }).notNull(),
    startedBy: text().references(() => users.id, { onDelete: 'set null' }),
    livekitRoom: text().notNull(),
    startedAt: ts().notNull().defaultNow(),
    endedAt: ts(),
  },
  (t) => [index('calls_room_idx').on(t.roomId, t.endedAt)],
);

export const callParticipants = pgTable(
  'call_participants',
  {
    callId: text().notNull().references(() => calls.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    hidden: boolean().notNull().default(false),
    joinedAt: ts().notNull().defaultNow(),
    leftAt: ts(),
  },
  (t) => [primaryKey({ columns: [t.callId, t.userId] })],
);

export const locations = pgTable('locations', {
  childId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  lat: doublePrecision().notNull(),
  lng: doublePrecision().notNull(),
  accuracy: doublePrecision(),
  updatedAt: ts().notNull().defaultNow(),
});

export const usageDays = pgTable(
  'usage_days',
  {
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    seconds: integer().notNull().default(0),
    lastPingAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.childId, t.day] })],
);

export const purchaseRequests = pgTable(
  'purchase_requests',
  {
    id: text().primaryKey(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    item: text().notNull(),
    amountClp: integer().notNull(),
    gameId: text().references(() => games.id, { onDelete: 'set null' }),
    note: text(),
    status: text({ enum: ['pending', 'approved', 'rejected'] }).notNull().default('pending'),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decisionNote: text(),
    decidedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('purchase_child_idx').on(t.childId, t.createdAt)],
);

export const coparentInvites = pgTable('coparent_invites', {
  code: text().primaryKey(),
  parentId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  expiresAt: ts().notNull(),
  usedBy: text().references(() => users.id, { onDelete: 'set null' }),
  usedAt: ts(),
  createdAt: createdAt(),
});

export const moderationTerms = pgTable(
  'moderation_terms',
  {
    id: text().primaryKey(),
    term: text().notNull(),
    category: text().notNull(),
    severity: text({ enum: ['low', 'medium', 'high'] }).notNull().default('medium'),
    enabled: boolean().notNull().default(true),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('moderation_terms_term_uq').on(sql`lower(${t.term})`)],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: text().primaryKey(),
    actorId: text().references(() => users.id, { onDelete: 'set null' }),
    action: text().notNull(),
    targetType: text(),
    targetId: text(),
    meta: jsonb().$type<Record<string, unknown>>(),
    ip: text(),
    createdAt: createdAt(),
  },
  (t) => [index('audit_actor_idx').on(t.actorId, t.createdAt)],
);

export const authAttempts = pgTable('auth_attempts', {
  id: text().primaryKey(),
  kind: text({ enum: ['login', 'signup', 'reset'] }).notNull(),
  userId: text().references(() => users.id, { onDelete: 'cascade' }),
  email: text(),
  codeHash: text().notNull(),
  payload: jsonb().$type<Record<string, string>>(),
  attempts: integer().notNull().default(0),
  expiresAt: ts().notNull(),
  consumedAt: ts(),
  createdAt: createdAt(),
});

export type UserRow = typeof users.$inferSelect;
export type ChildSettingsRow = typeof childSettings.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type RoomRow = typeof rooms.$inferSelect;
export type GameRow = typeof games.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
export type CallRow = typeof calls.$inferSelect;
