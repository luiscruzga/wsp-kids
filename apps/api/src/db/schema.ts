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
    /** Profile status ("🎮 Jugando"), visible to friends. Expires at statusExpiresAt (null = never). */
    statusEmoji: text(),
    statusText: text(),
    statusExpiresAt: ts(),
    bio: text(),
    /** Kid's own privacy toggle "Mostrar lo que estoy haciendo" (parents can force it off in child_settings.shareActivity). */
    showActivity: boolean().notNull().default(true),
    /**
     * Kids only, optional: their RUT ("12345678-5") sealed with BETEL_TOKEN_KEY (lib/secret-box). Lets Pandi fill the
     * school portal user and match the student in Betel+ by itself. Only the kid's linked adults ever see it.
     */
    rutEnc: text(),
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
  /** If false, a name change becomes a request the parent approves. */
  canChangeName: boolean().notNull().default(true),
  /** If false, friends never see what the kid is doing (calls/games/learning). */
  shareActivity: boolean().notNull().default(true),
  /** Chat extras: if false the kid can't send "zumbidos" (buzz). */
  canBuzz: boolean().notNull().default(true),
  /** Share videos and links (TikTok, Instagram, YouTube…) with preview. Off until an adult turns it on. */
  canLinks: boolean().notNull().default(false),
  /** Blocks (services/blocks.ts). Family chats and SOS always work. */
  blockedRoomIds: jsonb().$type<string[]>().notNull().default([]),
  blockedFriendIds: jsonb().$type<string[]>().notNull().default([]),
  chatBlocked: boolean().notNull().default(false),
  gamesBlocked: boolean().notNull().default(false),
  appBlocked: boolean().notNull().default(false),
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

/** Chat background. preset/animated: id defined by the app; photo: https URL (allowlist). */
export type Wallpaper = { kind: 'preset' | 'animated' | 'photo'; value: string };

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
    /** Family group: all the kids who share an adult (transitively) plus all their adults. Membership kept in sync by the server. */
    familyGroup: boolean().notNull().default(false),
    iconUrl: text(),
    wallpaper: jsonb().$type<Wallpaper>(),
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
    /** Per-user wallpaper override ("solo para mí"). */
    wallpaper: jsonb().$type<Wallpaper>(),
  },
  (t) => [primaryKey({ columns: [t.roomId, t.userId] }), index('room_members_user_idx').on(t.userId)],
);

export type MessageMeta = {
  mediaId?: string;
  width?: number;
  height?: number;
  gameId?: string;
  sticker?: string;
  /** custom sticker (its image is `mediaId`) */
  stickerId?: string;
  /** shared sticker pack card */
  stickerPackId?: string;
  /** sticker with audio: recorded clip or built-in sound + playback effect */
  audioMediaId?: string;
  audioDurationMs?: number;
  soundId?: string;
  voiceEffect?: 'normal' | 'ardilla' | 'robot' | 'gigante';
  noticePreset?: string;
  callKind?: 'voice' | 'video';
  callId?: string;
  clientId?: string;
  /** kind 'skin': shared skin card */
  skinId?: string;
  skinName?: string;
  skinMediaId?: string;
  /** kind 'challenge_card' ("Retar"): beat my score in a game */
  dare?: { kind: 'arcade' | 'learn' | 'call' | 'party'; gameId: string; score: number };
  /** 'arcade' card: id of an Arcade game (the catalog lives in the app; unknown ids show a generic card). */
  arcadeId?: string;
  /** 'link' message: preview of the shared video/link (services/links.ts). */
  link?: import('../services/links.js').LinkPreview;
  /** 'buzz' message: animation style (classic shake, water balloon, pie…). */
  buzzStyle?: string;
  /** 'gif' message: GIPHY GIF (rating G, checked when sent) and the search that found it ("más buscados"). */
  gif?: { id: string; width: number; height: number; title: string };
  gifQuery?: string;
  /** 'announcement' (drop-in from a parent): members who already heard it. */
  heardBy?: string[];
};

/** Reaction to a message (one per person, like WhatsApp): emoji, built-in sticker or a GIF (Giphy id, rating G). */
export type MessageReaction = { userId: string; kind: 'emoji' | 'sticker' | 'gif'; value: string; at: string };

/** Chat extras: a replaced version of an edited message. */
export type MessageEdit = { body: string; bodyOriginal: string | null; flagged: boolean; at: string /* when it was replaced */ };

export const messages = pgTable(
  'messages',
  {
    id: text().primaryKey(),
    roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    senderId: text().references(() => users.id, { onDelete: 'set null' }),
    kind: text({ enum: ['text', 'image', 'game', 'sticker', 'system', 'parent_notice', 'call', /* chat extras */ 'poll', 'buzz', /* avatar */ 'skin', /* progress */ 'challenge_card', /* arcade invite card */ 'arcade', /* shared video/link with preview */ 'link', /* voice note */ 'voice', /* GIPHY GIF */ 'gif', /* parent's drop-in announcement (family chats) */ 'announcement'] }).notNull(),
    body: text().notNull().default(''),
    bodyOriginal: text(),
    meta: jsonb().$type<MessageMeta>(),
    flagged: boolean().notNull().default(false),
    flagCategories: jsonb().$type<string[]>().notNull().default([]),
    severity: integer().notNull().default(0),
    createdAt: createdAt(),
    // ── chat extras: edit / delete (history kept for parents) ──
    /** Bumped on edit, delete or poll vote so clients pick up changes (`changedSince`). */
    updatedAt: ts().notNull().defaultNow(),
    editedAt: ts(),
    deletedAt: ts(),
    deletedBy: text().references(() => users.id, { onDelete: 'set null' }),
    /** Previous versions (oldest first). Only shown in parent/admin views. */
    edits: jsonb().$type<MessageEdit[]>().notNull().default([]),
    /** Users that deleted the message "solo para mí". */
    hiddenFor: jsonb().$type<string[]>().notNull().default([]),
    /** Reply: the quoted message (same room). */
    replyToId: text(),
    reactions: jsonb().$type<MessageReaction[]>().notNull().default([]),
  },
  (t) => [
    index('messages_room_updated_idx').on(t.roomId, t.updatedAt),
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
    /** chat: chat images · avatar: public avatars/icons · study: school material for AI study packs (parents only, never served to kids). */
    /** sticker: custom sticker images (512×512) · audio: sound clips of stickers with audio (≤ 5 s). */
    kind: text({ enum: ['chat', 'avatar', 'study', 'sticker', 'audio'] }).notNull().default('chat'),
    mime: text().notNull(),
    size: integer().notNull(),
    storage: text({ enum: ['db', 'blob'] }).notNull(),
    blobPath: text(),
    data: bytea(),
    width: integer(),
    height: integer(),
    /** audio only (reported by the client, capped server-side). */
    durationMs: integer(),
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
    /** Where the metadata comes from. roblox → externalId = universeId; steam → appid; appstore → trackId. */
    source: text({ enum: ['pandi', 'roblox', 'steam', 'appstore', 'manual'] }).notNull().default('pandi'),
    externalId: text(),
    contentRating: text(),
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
    uniqueIndex('games_source_external_uq').on(t.source, t.externalId).where(sql`${t.externalId} is not null`),
    index('games_source_idx').on(t.source),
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
    /** Extra minutes granted for this day (approved requests, completed chores, direct grants). */
    bonusMinutes: integer().notNull().default(0),
    lastPingAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.childId, t.day] })],
);

export const timeRequests = pgTable(
  'time_requests',
  {
    id: text().primaryKey(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    minutes: integer().notNull(),
    reason: text(),
    status: text({ enum: ['pending', 'approved', 'denied', 'task'] }).notNull().default('pending'),
    grantedMinutes: integer(),
    taskId: text(),
    resolvedBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    resolvedAt: ts(),
  },
  (t) => [index('time_requests_child_idx').on(t.childId, t.status, t.createdAt)],
);

export const choreTasks = pgTable(
  'chore_tasks',
  {
    id: text().primaryKey(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    emoji: text().notNull().default('⭐'),
    rewardMinutes: integer().notNull(),
    status: text({ enum: ['open', 'submitted', 'approved', 'rejected'] }).notNull().default('open'),
    note: text(),
    photoMediaId: text().references(() => media.id, { onDelete: 'set null' }),
    requestId: text().references(() => timeRequests.id, { onDelete: 'set null' }),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    submittedAt: ts(),
    reviewedAt: ts(),
    reviewedBy: text().references(() => users.id, { onDelete: 'set null' }),
    dueOn: date({ mode: 'string' }),
  },
  (t) => [index('chore_tasks_child_idx').on(t.childId, t.status, t.createdAt)],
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

// ───────────────────────────── Learning (study packs) ─────────────────────────────

export type StudySubject = 'matematicas' | 'lenguaje' | 'ingles' | 'historia' | 'ciencias' | 'otro';
export type StudyQuestionData = {
  id: string;
  type: 'mc' | 'tf' | 'fill' | 'order' | 'match';
  prompt: string;
  options?: string[];
  answer?: number | boolean | string[];
  pairs?: { a: string; b: string }[];
  explanation?: string | null;
  difficulty: 1 | 2 | 3;
  topic?: string | null;
};
export type StudyVocabData = { term: string; meaning: string; example?: string | null };
export type StudyTheme = { emoji: string; color: string; world: string | null };

export const studyPacks = pgTable(
  'study_packs',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    subject: text({ enum: ['matematicas', 'lenguaje', 'ingles', 'historia', 'ciencias', 'otro'] }).notNull(),
    grade: text(),
    kind: text({ enum: ['material', 'book'] }).notNull().default('material'),
    status: text({ enum: ['generating', 'draft', 'published', 'failed'] }).notNull().default('generating'),
    error: text(),
    summary: text(),
    theme: jsonb().$type<StudyTheme>().notNull(),
    vocabulary: jsonb().$type<StudyVocabData[]>().notNull().default([]),
    questions: jsonb().$type<StudyQuestionData[]>().notNull().default([]),
    sourceMediaIds: jsonb().$type<string[]>().notNull().default([]),
    sourceText: text(),
    focus: text(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
    generatedAt: ts(),
    model: text(),
  },
  (t) => [index('study_packs_owner_idx').on(t.ownerId, t.createdAt), index('study_packs_status_idx').on(t.status)],
);

export const studyPackChildren = pgTable(
  'study_pack_children',
  {
    packId: text().notNull().references(() => studyPacks.id, { onDelete: 'cascade' }),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.packId, t.childId] }), index('study_pack_children_child_idx').on(t.childId)],
);

/** packId is plain text (no FK): it can also be a built-in pack id (`builtin:<slug>`) that lives only in the app. */
export const studyResults = pgTable(
  'study_results',
  {
    id: text().primaryKey(),
    packId: text().notNull(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** Only for built-in packs (the app sends title/subject; the server has no copy of them). */
    packTitle: text(),
    packSubject: text(),
    game: text().notNull(),
    score: integer().notNull(),
    correct: integer().notNull(),
    total: integer().notNull(),
    stars: integer().notNull().default(0),
    durationSec: integer().notNull().default(0),
    missedIds: jsonb().$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [index('study_results_child_pack_idx').on(t.childId, t.packId), index('study_results_child_created_idx').on(t.childId, t.createdAt)],
);

/**
 * Shared library of AI-made questions for the built-in packs (`builtin:<subject>:<topic>:<grade>`):
 * when a kid has seen every question of a built-in game, new ones are generated once and every other kid gets them too.
 */
export const studyBankQuestions = pgTable(
  'study_bank_questions',
  {
    id: text().primaryKey(),
    packId: text().notNull(),
    /** Lowercased prompt, to never store the same question twice for a pack. */
    promptKey: text().notNull(),
    question: jsonb().$type<StudyQuestionData>().notNull(),
    enabled: boolean().notNull().default(true),
    createdBy: text().references(() => users.id, { onDelete: 'set null' }),
    model: text(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('study_bank_pack_prompt_uq').on(t.packId, t.promptKey), index('study_bank_pack_created_idx').on(t.packId, t.createdAt), index('study_bank_creator_created_idx').on(t.createdBy, t.createdAt)],
);

/** packId is plain text (no FK) to keep challenges independent from pack deletion (cleaned up explicitly). */
export const studyChallenges = pgTable(
  'study_challenges',
  {
    id: text().primaryKey(),
    packId: text().notNull(),
    fromId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    toId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    questionIds: jsonb().$type<string[]>().notNull().default([]),
    fromScore: integer().notNull(),
    toScore: integer(),
    status: text({ enum: ['pending', 'done', 'expired'] }).notNull().default('pending'),
    createdAt: createdAt(),
    expiresAt: ts().notNull(),
    completedAt: ts(),
  },
  (t) => [index('study_challenges_to_idx').on(t.toId, t.createdAt), index('study_challenges_from_idx').on(t.fromId, t.createdAt), index('study_challenges_pack_idx').on(t.packId)],
);

// ───────────────────────────── Profile & presence ─────────────────────────────

/** Self-reported activity (games, learning). Calls are derived from call_participants. Expires at expiresAt. */
export const userPresence = pgTable('user_presence', {
  userId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  kind: text({ enum: ['playing', 'learning'] }).notNull(),
  label: text(),
  startedAt: ts().notNull().defaultNow(),
  updatedAt: ts().notNull().defaultNow(),
  expiresAt: ts().notNull(),
});

/** History of profile edits (name/status/bio) + name-change requests when the parent turned off canChangeName. */
export const profileChanges = pgTable(
  'profile_changes',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    field: text({ enum: ['displayName', 'status', 'bio'] }).notNull(),
    oldValue: text(),
    newValue: text(),
    status: text({ enum: ['applied', 'pending', 'approved', 'rejected', 'blocked'] }).notNull().default('applied'),
    flagCategories: jsonb().$type<string[]>().notNull().default([]),
    decidedBy: text().references(() => users.id, { onDelete: 'set null' }),
    decidedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('profile_changes_user_idx').on(t.userId, t.createdAt), index('profile_changes_status_idx').on(t.userId, t.status)],
);

// ───────────────────────────── Chat extras (polls, antispam) ─────────────────────────────

export type PollOption = { id: string; text: string };

/** One row per `poll` message. Texts are stored masked (originals live in messages.bodyOriginal for parents). */
export const polls = pgTable('polls', {
  messageId: text().primaryKey().references(() => messages.id, { onDelete: 'cascade' }),
  roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
  creatorId: text().references(() => users.id, { onDelete: 'set null' }),
  question: text().notNull(),
  options: jsonb().$type<PollOption[]>().notNull(),
  multiple: boolean().notNull().default(false),
  anonymous: boolean().notNull().default(false),
  closesAt: ts(),
  closedAt: ts(),
  createdAt: createdAt(),
});

export const pollVotes = pgTable(
  'poll_votes',
  {
    messageId: text().notNull().references(() => polls.messageId, { onDelete: 'cascade' }),
    optionId: text().notNull(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.optionId, t.userId] }), index('poll_votes_user_idx').on(t.userId)],
);

/** Antispam offences per (user, room). A row with mutedUntil is a short mute; parents see it in their notifications. */
export const spamEvents = pgTable(
  'spam_events',
  {
    id: text().primaryKey(),
    roomId: text().notNull().references(() => rooms.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    rule: text({ enum: ['burst', 'repeat', 'media', 'muted'] }).notNull(),
    mutedUntil: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('spam_events_user_room_idx').on(t.userId, t.roomId, t.createdAt)],
);

// ───────────────────────────── Avatar 3D & skins ─────────────────────────────

/** Avatar 3D config (validated by routes/avatar.ts). snapshotMediaId: 2D PNG used as users.avatarUrl. */
export const avatarProfiles = pgTable('avatar_profiles', {
  userId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  config: jsonb().$type<Record<string, unknown>>().notNull(),
  snapshotMediaId: text().references(() => media.id, { onDelete: 'set null' }),
  updatedAt: ts().notNull().defaultNow(),
});

/** A skin = one PNG texture atlas (Pandi UV layout) stored as media kind 'avatar'. */
export const skins = pgTable(
  'skins',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    mediaId: text().notNull().references(() => media.id, { onDelete: 'cascade' }),
    source: text({ enum: ['paint', 'image', 'template'] }).notNull().default('paint'),
    /** visible to approved friends ("Skins de mis amigos") */
    shared: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [index('skins_owner_idx').on(t.ownerId, t.createdAt), index('skins_shared_idx').on(t.shared, t.ownerId)],
);

/** Skins of friends saved to "Mis skins". */
export const skinSaves = pgTable(
  'skin_saves',
  {
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    skinId: text().notNull().references(() => skins.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.skinId] }), index('skin_saves_skin_idx').on(t.skinId)],
);

export type SkinRow = typeof skins.$inferSelect;

// ───────────────────────────── Stickers ─────────────────────────────

/** Custom sticker packs ("Mis stickers"). Built-in packs live only in the app. */
export const stickerPacks = pgTable(
  'sticker_packs',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    emoji: text().notNull().default('🎨'),
    /** The automatic "Mis stickers" pack (one per user). */
    isDefault: boolean().notNull().default(false),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [index('sticker_packs_owner_idx').on(t.ownerId, t.createdAt)],
);

/** A sticker inside a pack. `mediaId` may belong to someone else when the sticker was saved from a chat. */
export const stickers = pgTable(
  'stickers',
  {
    id: text().primaryKey(),
    packId: text().notNull().references(() => stickerPacks.id, { onDelete: 'cascade' }),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    mediaId: text().notNull().references(() => media.id, { onDelete: 'cascade' }),
    /** Text drawn on the sticker (moderated on creation). */
    text: text(),
    emoji: text(),
    /** Original sticker when saved from a chat message. */
    sourceStickerId: text(),
    createdAt: createdAt(),
  },
  (t) => [index('stickers_pack_idx').on(t.packId, t.createdAt), index('stickers_owner_idx').on(t.ownerId)],
);

/** Packs shared by friends and added to my library. */
export const stickerPackSaves = pgTable(
  'sticker_pack_saves',
  {
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    packId: text().notNull().references(() => stickerPacks.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.packId] })],
);

/** Favorites: `ref` is a built-in id (`pack:slug`) or a custom sticker id. */
export const stickerFavorites = pgTable(
  'sticker_favorites',
  {
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    ref: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.ref] }), index('sticker_favorites_user_idx').on(t.userId, t.createdAt)],
);

export type StickerPackRow = typeof stickerPacks.$inferSelect;
export type StickerRow = typeof stickers.$inferSelect;

export type UserRow = typeof users.$inferSelect;
export type ProfileChangeRow = typeof profileChanges.$inferSelect;
export type UserPresenceRow = typeof userPresence.$inferSelect;
export type ChildSettingsRow = typeof childSettings.$inferSelect;
export type MessageRow = typeof messages.$inferSelect;
export type RoomRow = typeof rooms.$inferSelect;
export type RoomMemberRow = typeof roomMembers.$inferSelect;
export type GameRow = typeof games.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
export type CallRow = typeof calls.$inferSelect;
export type TimeRequestRow = typeof timeRequests.$inferSelect;
export type ChoreTaskRow = typeof choreTasks.$inferSelect;
export type StudyPackRow = typeof studyPacks.$inferSelect;
export type StudyChallengeRow = typeof studyChallenges.$inferSelect;
export type PollRow = typeof polls.$inferSelect;
export type PollVoteRow = typeof pollVotes.$inferSelect;

// ───────────────────────────── Colegio (Betel+) ─────────────────────────────

/** A parent's Betel+ session (school portal account). Only the Betel+ token is kept, AES-256-GCM encrypted; never the password or the RUN. */
export const schoolLinks = pgTable(
  'school_links',
  {
    id: text().primaryKey(),
    parentId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    schoolHost: text().notNull(),
    /** HMAC of `schoolHost:username`, to recognize a re-link without storing the RUN. */
    accountHash: text().notNull(),
    /** "•••• 678" (last 3 digits) so the parent can tell accounts apart. */
    usernameHint: text().notNull(),
    tokenEnc: text(),
    status: text({ enum: ['active', 'expired'] }).notNull().default('active'),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [uniqueIndex('school_links_account_uq').on(t.parentId, t.accountHash), index('school_links_parent_idx').on(t.parentId)],
);

/** Pandi child ↔ Betel+ student profile (one per child) + homework-gate settings and sync state. */
export const schoolChildLinks = pgTable(
  'school_child_links',
  {
    childId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
    linkId: text().notNull().references(() => schoolLinks.id, { onDelete: 'cascade' }),
    betelProfileId: text().notNull(),
    studentName: text().notNull().default(''),
    courseName: text().notNull().default(''),
    gateEnabled: boolean().notNull().default(true),
    gateMode: text({ enum: ['strict', 'remind'] }).notNull().default('strict'),
    daysAhead: integer().notNull().default(2),
    lastSyncAt: ts(),
    lastSyncStatus: text({ enum: ['never', 'ok', 'error', 'expired'] }).notNull().default('never'),
    lastSyncError: text(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [uniqueIndex('school_child_links_profile_uq').on(t.linkId, t.betelProfileId)],
);

/** Normalized "school duties" cache per child (replaced on each sync). */
export const schoolDuties = pgTable(
  'school_duties',
  {
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** Stable key from the source: `ev:<eventId>`, `msg:<messageId>`, `act:<messageId>:<kind>`. */
    dutyKey: text().notNull(),
    kind: text({ enum: ['test', 'assignment', 'bring', 'sign', 'other'] }).notNull(),
    title: text().notNull(),
    subject: text().notNull().default(''),
    dueOn: date({ mode: 'string' }),
    source: text({ enum: ['event', 'task', 'action'] }).notNull(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.childId, t.dutyKey] }), index('school_duties_due_idx').on(t.childId, t.dueOn)],
);

/** Kid's answer per duty per day ("¡Sí, ya estudié!" / "Todavía no"). */
export const schoolConfirmations = pgTable(
  'school_confirmations',
  {
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    dutyKey: text().notNull(),
    day: date({ mode: 'string' }).notNull(),
    answer: text({ enum: ['done', 'not_yet'] }).notNull(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.childId, t.dutyKey, t.day] })],
);

/** Each homework check before playing (log for parents) and permission requests. */
export const schoolChecks = pgTable(
  'school_checks',
  {
    id: text().primaryKey(),
    childId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    day: date({ mode: 'string' }).notNull(),
    game: text(),
    /** Snapshot of the duties asked and the answers. */
    items: jsonb().$type<{ dutyKey: string; kind: string; title: string; subject: string; dueOn: string | null; answer: 'done' | 'not_yet' }[]>().notNull().default([]),
    mode: text({ enum: ['strict', 'remind'] }).notNull(),
    outcome: text({ enum: ['play', 'not_yet', 'request'] }).notNull(),
    requestStatus: text({ enum: ['pending', 'approved', 'denied'] }),
    decisionNote: text(),
    resolvedBy: text().references(() => users.id, { onDelete: 'set null' }),
    resolvedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('school_checks_child_idx').on(t.childId, t.createdAt), index('school_checks_day_idx').on(t.childId, t.day)],
);

export type SchoolLinkRow = typeof schoolLinks.$inferSelect;
export type SchoolChildLinkRow = typeof schoolChildLinks.$inferSelect;
export type SchoolDutyRow = typeof schoolDuties.$inferSelect;
export type SchoolCheckRow = typeof schoolChecks.$inferSelect;

// ───────────────────────────── Progress: XP, levels, challenges, wall ─────────────────────────────

/** One row per kid: total XP/level, equipped cosmetics and parent switches. */
export const userProgress = pgTable('user_progress', {
  userId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  xp: integer().notNull().default(0),
  level: integer().notNull().default(1),
  title: text(),
  frame: text(),
  badge: text(),
  /** Day (APP_TZ) of the last challenge reroll (1 per day). */
  rerollDay: date({ mode: 'string' }),
  /** Consecutive days with every daily challenge claimed. */
  streak: integer().notNull().default(0),
  lastSweepDay: date({ mode: 'string' }),
  /** Monday (YYYY-MM-DD) of the last week whose league result was settled. */
  leagueSettledWeek: date({ mode: 'string' }),
  /** Parent switch: posts on the friends wall. */
  wallSharing: boolean().notNull().default(true),
  updatedAt: ts().notNull().defaultNow(),
});

/** Each reported game play (client-reported, sanity-limited server-side). */
export const plays = pgTable(
  'plays',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    clientId: text().notNull(),
    kind: text({ enum: ['arcade', 'learn', 'call', 'party'] }).notNull(),
    gameId: text().notNull(),
    category: text(),
    score: integer(),
    won: boolean(),
    durationSec: integer().notNull(),
    correct: integer(),
    total: integer(),
    stars: integer().notNull().default(0),
    xp: integer().notNull().default(0),
    /** Why the play gave less XP than the formula ('too_short' | 'game_hour' | 'daily_cap' | 'budget'). */
    capped: text(),
    day: date({ mode: 'string' }).notNull(),
    playedAt: ts().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('plays_user_client_idx').on(t.userId, t.clientId),
    index('plays_user_created_idx').on(t.userId, t.createdAt),
    index('plays_user_day_idx').on(t.userId, t.day),
  ],
);

/** Every XP grant (plays, challenges, chests, good behavior, league). Week/day in APP_TZ. */
export const xpEvents = pgTable(
  'xp_events',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    source: text({ enum: ['play', 'challenge', 'chest', 'chore', 'homework', 'league'] }).notNull(),
    refId: text(),
    xp: integer().notNull(),
    day: date({ mode: 'string' }).notNull(),
    week: date({ mode: 'string' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('xp_events_user_week_idx').on(t.userId, t.week),
    index('xp_events_user_day_idx').on(t.userId, t.day, t.source),
    /** One-time rewards (skin parade): a second concurrent grant is a no-op. */
    uniqueIndex('xp_events_once_uq').on(t.userId, t.refId).where(sql`ref_id like 'parade%'`),
  ],
);

/** Per-game stats: best score and mastery ("trofeos", 0..3). */
export const gameStats = pgTable(
  'game_stats',
  {
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['arcade', 'learn', 'call', 'party'] }).notNull(),
    gameId: text().notNull(),
    plays: integer().notNull().default(0),
    wins: integer().notNull().default(0),
    stars3: integer().notNull().default(0),
    best: integer(),
    bestAt: ts(),
    mastery: integer().notNull().default(0),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.kind, t.gameId] })],
);

/** Daily (3) and weekly (5) challenges generated per kid. periodKey = day or Monday (APP_TZ). */
export const challenges = pgTable(
  'challenges',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    period: text({ enum: ['daily', 'weekly'] }).notNull(),
    periodKey: date({ mode: 'string' }).notNull(),
    templateId: text().notNull(),
    param: text(),
    target: integer().notNull(),
    progress: integer().notNull().default(0),
    xp: integer().notNull(),
    chest: boolean().notNull().default(false),
    /** distinct_games: game keys already counted. */
    seen: jsonb().$type<string[]>().notNull().default([]),
    /** 0..n-1 while active; a rerolled challenge moves to a negative slot (unique per period). */
    slot: integer().notNull().default(0),
    completedAt: ts(),
    claimedAt: ts(),
    replacedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [index('challenges_user_period_idx').on(t.userId, t.period, t.periodKey), uniqueIndex('challenges_slot_idx').on(t.userId, t.period, t.periodKey, t.slot)],
);

/** "Cofres sorpresa": cosmetic rewards only (never purchasable). */
export const chests = pgTable(
  'chests',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    source: text().notNull(),
    reward: jsonb().$type<{ ref: string | null; xp: number }>(),
    openedAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [
    index('chests_user_idx').on(t.userId, t.openedAt),
    /** The weekly club chest: once per kid and week, whatever club they're in. */
    uniqueIndex('chests_club_week_uq').on(t.userId, t.source).where(sql`source like 'club:%'`),
  ],
);

/** Cosmetics unlocked outside the level road (chests). */
export const unlocks = pgTable(
  'unlocks',
  {
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    ref: text().notNull(),
    source: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.ref] })],
);

/** Things a kid achieved; they choose which ones to share on the wall. */
export const achievements = pgTable(
  'achievements',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['level_up', 'trophy', 'top_score', 'challenge_streak', 'skin', 'league', 'chest'] }).notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    postId: text(),
    createdAt: createdAt(),
  },
  (t) => [index('achievements_user_idx').on(t.userId, t.createdAt)],
);

export const wallPosts = pgTable(
  'wall_posts',
  {
    id: text().primaryKey(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    achievementId: text().notNull(),
    kind: text().notNull(),
    data: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index('wall_posts_user_idx').on(t.userId, t.createdAt), uniqueIndex('wall_posts_achievement_idx').on(t.achievementId)],
);

/** One reaction per kid and post: a fixed emoji or a preset cheer (no free text). */
export const wallReactions = pgTable(
  'wall_reactions',
  {
    postId: text().notNull().references(() => wallPosts.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    reaction: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.postId, t.userId] })],
);

export type UserProgressRow = typeof userProgress.$inferSelect;
export type PlayRow = typeof plays.$inferSelect;
export type ChallengeRow = typeof challenges.$inferSelect;
export type ChestRow = typeof chests.$inferSelect;
export type AchievementRow = typeof achievements.$inferSelect;
export type WallPostRow = typeof wallPosts.$inferSelect;
export type StudyBankQuestionRow = typeof studyBankQuestions.$inferSelect;

// ───────────────────────── creations (Taller games + Mundo Pandi worlds), clubs, parade, pets, tycoon ─────────────────────────

/** A kid's saved creation: a Taller game spec or a Mundo Pandi world. `shared` = visible to approved friends. */
export const creations = pgTable(
  'creations',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    kind: text({ enum: ['game', 'world'] }).notNull(),
    /** Moderated, ≤ 40. */
    title: text().notNull(),
    emoji: text(),
    /** Validated payload: GameSpec (game) or the compact world serialization (world). Size-capped by the route. */
    data: jsonb().$type<unknown>().notNull(),
    /** Optional cover picture (own PNG/JPEG media). */
    thumbMediaId: text().references(() => media.id, { onDelete: 'set null' }),
    shared: boolean().notNull().default(false),
    /** The creation this one was remixed from (kept even if the original is deleted: plain id, no FK). */
    remixOfId: text(),
    likeCount: integer().notNull().default(0),
    playCount: integer().notNull().default(0),
    /** Feature-specific extras (e.g. world conquest challenge: { stars: n }). */
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [index('creations_owner_idx').on(t.ownerId, t.kind, t.createdAt), index('creations_shared_idx').on(t.shared, t.kind, t.ownerId)],
);

export const creationLikes = pgTable(
  'creation_likes',
  {
    creationId: text().notNull().references(() => creations.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.creationId, t.userId] })],
);

/** One row per (creation, visitor): plays/visits and the visitor's best result (world conquest time, game score). */
export const creationVisits = pgTable(
  'creation_visits',
  {
    creationId: text().notNull().references(() => creations.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    count: integer().notNull().default(1),
    /** Best conquest time in ms (worlds), lower is better. */
    bestTimeMs: integer(),
    /** Best score (games), higher is better. */
    bestScore: integer(),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.creationId, t.userId] }), index('creation_visits_user_idx').on(t.userId, t.updatedAt)],
);

/** Clubs: small teams of approved friends that add up weekly XP. */
export const clubs = pgTable('clubs', {
  id: text().primaryKey(),
  /** Moderated, ≤ 30. */
  name: text().notNull(),
  emoji: text().notNull().default('🐼'),
  /** Palette token name (tangerine, sky…). */
  color: text().notNull().default('tangerine'),
  ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
  meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});

export const clubMembers = pgTable(
  'club_members',
  {
    clubId: text().notNull().references(() => clubs.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    role: text({ enum: ['owner', 'member'] }).notNull().default('member'),
    /** invited = waiting for the kid to accept. A kid has at most one `active` membership (unique index). */
    status: text({ enum: ['invited', 'active'] }).notNull().default('invited'),
    invitedBy: text().references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
    joinedAt: ts(),
  },
  (t) => [
    primaryKey({ columns: [t.clubId, t.userId] }),
    index('club_members_user_idx').on(t.userId, t.status),
    uniqueIndex('club_members_one_active_uq').on(t.userId).where(sql`status = 'active'`),
  ],
);

/** "Desfile de skins": one look per kid and day (America/Santiago), voted by friends. */
export const paradeEntries = pgTable(
  'parade_entries',
  {
    id: text().primaryKey(),
    /** YYYY-MM-DD in the app time zone. */
    day: date({ mode: 'string' }).notNull(),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    themeId: text().notNull(),
    /** Snapshot of the look: { config: AvatarConfig, skinId?: string | null, builtinSkin?: string | null }. */
    look: jsonb().$type<Record<string, unknown>>().notNull(),
    /** Optional rendered picture (own media). */
    mediaId: text().references(() => media.id, { onDelete: 'set null' }),
    starsTotal: integer().notNull().default(0),
    votes: integer().notNull().default(0),
    /** Set when the day was settled (podium + rewards given). */
    settledAt: ts(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('parade_entries_day_user_uq').on(t.day, t.userId), index('parade_entries_day_idx').on(t.day)],
);

export const paradeVotes = pgTable(
  'parade_votes',
  {
    entryId: text().notNull().references(() => paradeEntries.id, { onDelete: 'cascade' }),
    voterId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** 1–5 */
    stars: integer().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.entryId, t.voterId] })],
);

/** Spendable balances are derived (earned − spent); this row only keeps what was spent plus small per-feature state. */
export const userEconomy = pgTable('user_economy', {
  userId: text().primaryKey().references(() => users.id, { onDelete: 'cascade' }),
  /** Learn stars spent on pet eggs. */
  starsSpent: integer().notNull().default(0),
  /** Tycoon coins spent on upgrades. */
  coinsSpent: integer().notNull().default(0),
  /** Tycoon state: { shop: string, upgrades: Record<string, number>, … }. */
  tycoon: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  /** Pets extras: { eggsOpened: number, equipped?: petId, … }. */
  pets: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: ts().notNull().defaultNow(),
});

export const pets = pgTable(
  'pets',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** Species id of the app catalog (client + server share the list). */
    species: text().notNull(),
    rarity: text({ enum: ['comun', 'especial', 'raro', 'legendario'] }).notNull().default('comun'),
    /** Optional nickname (moderated, ≤ 20). */
    name: text(),
    level: integer().notNull().default(1),
    source: text({ enum: ['egg', 'trade', 'gift'] }).notNull().default('egg'),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index('pets_owner_idx').on(t.ownerId, t.createdAt), uniqueIndex('pets_owner_species_uq').on(t.ownerId, t.species)],
);

/** Pet swap between two friends. It only happens after the other kid accepts AND a parent of each kid approves. */
export const petTrades = pgTable(
  'pet_trades',
  {
    id: text().primaryKey(),
    fromUserId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    toUserId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    offerPetId: text().notNull().references(() => pets.id, { onDelete: 'cascade' }),
    wantPetId: text().notNull().references(() => pets.id, { onDelete: 'cascade' }),
    status: text({ enum: ['pending', 'done', 'rejected', 'cancelled'] }).notNull().default('pending'),
    toKidOk: boolean().notNull().default(false),
    fromParentOk: boolean().notNull().default(false),
    toParentOk: boolean().notNull().default(false),
    meta: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [index('pet_trades_from_idx').on(t.fromUserId, t.status), index('pet_trades_to_idx').on(t.toUserId, t.status)],
);

/** Video-call filters made by kids in the studio: a validated recipe (services/filters.ts), no free text. */
export const callFilters = pgTable(
  'call_filters',
  {
    id: text().primaryKey(),
    ownerId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    /** One emoji shown on the filter's button. */
    cover: text().notNull(),
    recipe: jsonb().$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
    updatedAt: ts().notNull().defaultNow(),
  },
  (t) => [index('call_filters_owner_idx').on(t.ownerId, t.createdAt)],
);

/** A filter given to an approved friend (shows up in their collection). */
export const callFilterShares = pgTable(
  'call_filter_shares',
  {
    filterId: text().notNull().references(() => callFilters.id, { onDelete: 'cascade' }),
    userId: text().notNull().references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.filterId, t.userId] }), index('call_filter_shares_user_idx').on(t.userId, t.createdAt)],
);
