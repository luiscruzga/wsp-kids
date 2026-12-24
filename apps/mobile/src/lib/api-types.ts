// Mirrors docs/api-contract.md. Keep both in sync.

export type Role = 'admin' | 'parent' | 'child';

export interface User {
  id: string;
  role: Role;
  username: string | null;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
  birthday: string | null;
  friendCode: string | null;
  status: 'active' | 'suspended';
  createdAt: string;
  lastSeenAt: string | null;
  /** Profile status visible to friends ("🎮 Jugando"); null when empty or expired. */
  statusMessage?: StatusMessage | null;
  /** Short description (≤ 160). */
  bio?: string | null;
  /** Only in own/parent views: kid's "Mostrar lo que estoy haciendo". */
  showActivity?: boolean;
}

export interface StatusMessage {
  emoji: string;
  text: string;
  expiresAt: string | null;
}

export type StatusExpiry = '1h' | '8h' | 'today';

export interface ProfileChange {
  id: string;
  childId: string;
  child?: User;
  field: 'displayName' | 'status' | 'bio';
  oldValue: string | null;
  newValue: string | null;
  /** blocked = rejected by moderation, never published */
  status: 'applied' | 'pending' | 'approved' | 'rejected' | 'blocked';
  flagCategories: string[];
  decidedBy: User | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface PresenceActivity {
  kind: 'call' | 'playing' | 'learning';
  /** 'Gato', 'Roblox: Adopt Me!'; for calls, the in-call game if any */
  label: string | null;
  callKind?: 'voice' | 'video';
  since: string;
}

export interface Presence {
  userId: string;
  online: boolean;
  lastSeenAt: string | null;
  activity: PresenceActivity | null;
}

export interface ProfilePatch {
  displayName?: string;
  status?: { emoji: string; text: string; expiresIn?: StatusExpiry | null } | null;
  bio?: string | null;
  showActivity?: boolean;
}

export interface ChildSettings {
  childId: string;
  canVideo: boolean;
  canVoice: boolean;
  canImages: boolean;
  canCreateRooms: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  dailyLimitMinutes: number;
  shareLocation: boolean;
  alertSensitivity: 'low' | 'medium' | 'high';
  maskBadWords: boolean;
  monthlyBudgetClp: number;
  blockedGameIds: string[];
  /** false ⇒ a name change becomes a request the parent approves */
  canChangeName?: boolean;
  /** false ⇒ friends never see what the kid is doing */
  shareActivity?: boolean;
  /** false ⇒ the kid can't send "zumbidos" (chat extras) */
  canBuzz?: boolean;
  /** true ⇒ the kid can share videos and links with preview (off until an adult turns it on) */
  canLinks?: boolean;
  /** Blocks: chats and friends (messages and calls) closed for the kid, and chat / games / the whole app paused. */
  blockedRoomIds?: string[];
  blockedFriendIds?: string[];
  chatBlocked?: boolean;
  gamesBlocked?: boolean;
  appBlocked?: boolean;
}

/** Why something is closed for the kid (`Room.blocked`, and `details.scope` of a 403 `blocked`). */
export type BlockScope = 'app' | 'chat' | 'games' | 'room' | 'friend';

export type LinkPlatform = 'youtube' | 'tiktok' | 'instagram' | 'spotify' | 'roblox';

export interface LinkPreview {
  url: string;
  platform: LinkPlatform;
  /** Player shown inside the chat (null = preview only). */
  embedUrl: string | null;
  shape: 'vertical' | 'wide' | 'square';
  title: string | null;
  author: string | null;
  thumbnailUrl: string | null;
}

export interface LastLocation {
  lat: number;
  lng: number;
  accuracy: number | null;
  updatedAt: string;
}

export type ChildWithSettings = User & {
  settings: ChildSettings;
  unreadAlerts?: number;
  /** adults linked to this child, me included */
  guardianCount?: number;
  /** "12.345.678-5", only for the kid's adults */
  rut?: string | null;
  lastLocation?: LastLocation | null;
};

/** `DELETE /v1/me` */
export interface DeleteAccountResult {
  ok: true;
  /** Children deleted too because this adult was their only tutor. */
  deletedChildren: number;
}

export interface Me extends User {
  children?: ChildWithSettings[];
  settings?: ChildSettings;
  parents?: User[];
  authMode: 'clerk' | 'mock';
  /** Kids only: name change waiting for a parent. */
  pendingNameChange?: ProfileChange | null;
}

export interface Friend {
  /** `family:<adultId>` for family entries. */
  friendshipId: string;
  user: User;
  since: string;
  /** One of the kid's own adults (kid's own view only, listed first). */
  family?: true;
}

/** GET /v1/family: everyone linked to me through parent ↔ child (never other families). */
export interface FamilyInfo {
  members: User[];
  canCreateGroup: boolean;
  group: Room | null;
}

export interface FriendRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  requester: User;
  target: User;
  requestedByParent: User;
  createdAt: string;
  direction: 'incoming' | 'outgoing';
}

export interface Game {
  id: string;
  name: string;
  platform: 'roblox' | 'minecraft' | 'mobile' | 'pc' | 'console' | 'other';
  robloxPlaceId: string | null;
  url: string | null;
  thumbnailUrl: string | null;
  genre: string | null;
  minAge: number | null;
  description: string | null;
  isCurated: boolean;
  recommendCount: number;
  /** Where the game comes from. Older rows may omit it (treated as 'pandi'). */
  source?: GameSource;
  externalId?: string | null;
  /** Store rating as shown by the source: '9+', 'E10+', 'PEGI 7', 'Minimal'… */
  contentRating?: string | null;
}

export type GameSource = 'pandi' | 'roblox' | 'steam' | 'appstore' | 'manual';
export type ExternalGameSource = 'roblox' | 'steam' | 'appstore';

/** Search / trending result. `id` is a catalog id when `inCatalog`, else `ext:<source>:<externalId>`. */
export interface GameResult {
  id: string;
  inCatalog: boolean;
  source: GameSource;
  externalId: string | null;
  name: string;
  platform: Game['platform'];
  thumbnailUrl: string | null;
  url: string | null;
  genre: string | null;
  minAge: number | null;
  contentRating: string | null;
  playerCount?: number | null;
  recommendCount?: number;
}

export interface GameSearchResponse {
  items: GameResult[];
  sources: Partial<Record<ExternalGameSource | 'pandi', 'ok' | 'error' | 'skipped'>>;
}

/** Chat wallpaper. preset/animated values are ids known by the app; photo is an https image URL. */
export interface Wallpaper {
  kind: 'preset' | 'animated' | 'photo';
  value: string;
}

export interface GifItem {
  id: string;
  previewUrl: string;
  url: string;
  width: number;
  height: number;
  title: string;
}

export type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call' | 'skin' | 'poll' | 'buzz' | 'challenge_card' | 'arcade' | 'link' | 'voice' | 'gif' | 'announcement';

export interface Message {
  id: string;
  roomId: string;
  sender: User | null;
  kind: MessageKind;
  body: string;
  meta: {
    mediaId?: string;
    mediaUrl?: string;
    width?: number;
    height?: number;
    game?: Game;
    sticker?: string;
    /** custom sticker (image in mediaUrl) */
    stickerId?: string;
    /** shared sticker pack card */
    stickerPackId?: string;
    audioMediaId?: string;
    audioUrl?: string;
    audioDurationMs?: number;
    /** built-in sound (assets/sounds) */
    soundId?: string;
    voiceEffect?: VoiceEffect;
    noticePreset?: string;
    callKind?: 'voice' | 'video';
    /** kind 'skin' */
    skinId?: string;
    skinName?: string;
    skinTextureUrl?: string;
    /** kind 'poll' (chat extras) */
    poll?: Poll;
    /** kind 'challenge_card' ("Retar"): beat my score */
    dare?: { kind: PlayKind; gameId: string; score: number };
    /** 'arcade' card ("¡Juguemos!"): Arcade game id from features/arcade/registry. */
    arcadeId?: string;
    /** 'link': shared video/link preview (TikTok, Instagram, YouTube, Spotify, Roblox). */
    link?: LinkPreview;
    /** 'buzz': animation style (see features/chat-extras/buzz-styles). */
    buzzStyle?: string;
    /** 'gif': GIPHY GIF (rating G) */
    gif?: { id: string; url: string; width: number; height: number; title: string };
    /** 'announcement' (comunicado): members who already heard it */
    heardBy?: string[];
    clientId?: string;
  } | null;
  flagged: boolean;
  flagCategories: string[];
  createdAt: string;
  roomName?: string;
  /** parent views only: unmasked text of their own child's message */
  bodyOriginal?: string;
  /** client-only optimistic flag */
  pending?: boolean;
  clientId?: string;
  // ── chat extras ──
  editedAt?: string;
  /** deleted "para todos": kids get body '' and meta null; parents keep the content */
  deletedAt?: string;
  /** only in `changes`: the viewer deleted it "solo para mí" */
  hidden?: true;
  /** parent/admin views only: previous versions, oldest first */
  edits?: MessageEdit[];
  /** reactions grouped by type (one per person) */
  reactions?: ReactionGroup[];
  /** reply: the quoted message */
  replyTo?: ReplyQuote;
}

export type ReactionKind = 'emoji' | 'sticker' | 'gif';
export interface ReactionGroup {
  kind: ReactionKind;
  /** emoji, built-in sticker id or Giphy id */
  value: string;
  /** gif image */
  url?: string;
  count: number;
  userIds: string[];
  mine: boolean;
}

export interface ReplyQuote {
  id: string;
  deleted: boolean;
  senderId: string | null;
  senderName: string | null;
  kind: MessageKind;
  preview: string;
  mediaUrl?: string;
}

// ───────────── Chat extras: edit/delete, polls, buzz, antispam ─────────────
export interface MessageEdit {
  body: string;
  at: string;
  flagged: boolean;
  bodyOriginal?: string;
}

export interface PollOptionResult {
  id: string;
  text: string;
  votes: number;
  /** omitted for kids when the poll is anonymous */
  voters?: User[];
}

export interface Poll {
  question: string;
  multiple: boolean;
  anonymous: boolean;
  closesAt: string | null;
  closed: boolean;
  closedAt: string | null;
  creatorId: string | null;
  totalVoters: number;
  myVotes: string[];
  options: PollOptionResult[];
}

export interface MessagesPage {
  items: Message[];
  nextCursor: string | null;
  serverTime?: string;
  changes?: Message[];
}

/** details of a 429 `slow_down` (antispam) */
export interface SlowDownDetails {
  retryAfterSec: number;
  rule: 'burst' | 'media' | 'repeat' | 'muted';
  muted: boolean;
}

export interface Call {
  id: string;
  roomId: string;
  kind: 'voice' | 'video';
  startedBy: User;
  startedAt: string;
  endedAt: string | null;
  participantCount: number;
}

export interface CallToken {
  call: Call;
  token: string;
  url: string;
  hidden: boolean;
}

export interface Room {
  id: string;
  kind: 'direct' | 'group';
  /** Direct chat between a kid and one of their adults: always allowed (quiet hours, time limit, call settings). */
  family: boolean;
  /** The whole family's group: every kid who shares an adult plus all their adults (members managed by the server). */
  familyGroup: boolean;
  name: string;
  emoji: string;
  color: string;
  createdBy: string;
  members: User[];
  lastMessage: Message | null;
  unreadCount: number;
  /** Paused by the kid's adults (then no last message, unread count or call); null = open. */
  blocked?: BlockScope | null;
  /** where the "Mensajes no leídos" divider goes */
  myLastReadAt?: string | null;
  activeCall: Call | null;
  updatedAt: string;
  /** Image icon (game art, animated emoji, GIF, photo). When null, `emoji` is shown. */
  iconUrl?: string | null;
  /** Wallpaper shared by the whole room. */
  wallpaper?: Wallpaper | null;
  /** Wallpaper only the current user sees (overrides `wallpaper`). */
  myWallpaper?: Wallpaper | null;
}

export type AlertCategory =
  | 'profanity'
  | 'bullying'
  | 'personal_info'
  | 'stranger_danger'
  | 'sexual'
  | 'violence'
  | 'self_harm'
  | 'scam'
  | 'sos'
  | 'purchase'
  | 'other';

export interface Alert {
  id: string;
  child: User;
  roomId: string | null;
  roomName: string | null;
  messageId: string | null;
  category: AlertCategory;
  severity: 'low' | 'medium' | 'high';
  excerpt: string;
  matchedTerms: string[];
  status: 'new' | 'seen' | 'resolved';
  meta: { lat?: number; lng?: number; note?: string; senderId?: string; senderName?: string } | null;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, any> | null;
  readAt: string | null;
  createdAt: string;
}

export interface PurchaseRequest {
  id: string;
  child: User;
  item: string;
  amountClp: number;
  game: Game | null;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt: string | null;
}

export interface Summary {
  childId: string;
  from: string;
  to: string;
  totals: { messages: number; flagged: number; images: number; calls: number; callMinutes: number; rooms: number; friendsActive: number };
  perDay: { date: string; messages: number; flagged: number }[];
  heatmap: { weekday: number; hour: number; count: number }[];
  byFriend: { user: User; messages: number; flagged: number }[];
  byCategory: { category: string; count: number }[];
  offenders: { user: User; count: number; terms: string[] }[];
  topGames: { game: Game; count: number }[];
  aiSummary: string | null;
  highlights: string[];
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

export interface SyncState {
  unreadNotifications: number;
  unreadAlerts?: number;
  limits?: {
    minutesToday: number;
    limitMinutes: number;
    quietNow: boolean;
    quietStart: string;
    quietEnd: string;
    /** extra minutes granted today (approved requests + completed tasks) */
    bonusMinutes?: number;
    /** seconds left today (limit + bonus − used); null = no limit */
    remainingSeconds?: number | null;
    pendingRequest?: boolean;
  } | null;
  unreadMessages: number;
  /** `call`: the call going on in that room right now (checked with LiveKit), to show "en llamada" and let others join. */
  rooms: { id: string; updatedAt: string; unreadCount: number; call: { id: string; kind: 'voice' | 'video'; participantCount: number } | null }[];
  incomingCalls: (Call & { roomName: string })[];
  /** comunicados from the last 15 min I haven't heard yet (played out loud by AnnouncementCenter) */
  announcements?: LiveAnnouncement[];
  /** kids: what their adults paused right now */
  blocks?: { app: boolean; chat: boolean; games: boolean; roomIds: string[]; friendIds: string[] } | null;
  serverTime: string;
}

/** A parent's drop-in announcement, ready to play (sync and the data-only push). */
export interface LiveAnnouncement {
  id: string;
  roomId: string;
  roomName: string;
  sender: { id: string; displayName: string; avatarUrl: string | null } | null;
  body: string;
  audioUrl: string | null;
  durationMs: number;
  createdAt: string;
}

/** GIF picker before searching. */
export interface GifHome {
  enabled: boolean;
  frequent: GifItem[];
  popularSearches: string[];
  trending: GifItem[];
}

export interface AuthConfig {
  authMode: 'clerk' | 'mock';
  livekit: boolean;
  webPushPublicKey: string | null;
  demo: boolean;
}

export interface ModerationTerm {
  id: string;
  term: string;
  category: AlertCategory;
  severity: 'low' | 'medium' | 'high';
  enabled: boolean;
}

/** Recommended word list an admin can load in one click (GET /v1/admin/terms/packs). */
export interface TermPack {
  id: string;
  title: string;
  description: string;
  count: number;
  /** Terms of the pack not loaded yet. */
  missing: number;
}

export interface AdminStats {
  users: { total: number; parents: number; children: number; admins: number };
  messagesToday: number;
  flaggedToday: number;
  activeRooms: number;
  perDay: { date: string; messages: number; flagged: number }[];
  byCategory: { category: string; count: number }[];
}

export const CATEGORY_LABEL: Record<string, string> = {
  profanity: 'Malas palabras',
  bullying: 'Burlas / bullying',
  personal_info: 'Datos personales',
  stranger_danger: 'Contacto sospechoso',
  sexual: 'Contenido adulto',
  violence: 'Violencia',
  self_harm: 'Autolesión',
  scam: 'Estafa',
  sos: 'Botón de ayuda',
  purchase: 'Compra',
  other: 'Otro',
};

export const SEVERITY_LABEL: Record<string, string> = { low: 'Baja', medium: 'Media', high: 'Alta' };

// ---------- Screen time ----------
export interface TimeRequest {
  id: string;
  childId: string;
  child?: User;
  minutes: number;
  reason: string | null;
  status: 'pending' | 'approved' | 'denied' | 'task';
  grantedMinutes: number | null;
  taskId: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface ChoreTask {
  id: string;
  childId: string;
  child?: User;
  title: string;
  emoji: string;
  rewardMinutes: number;
  status: 'open' | 'submitted' | 'approved' | 'rejected';
  /** kid's note when marking it done */
  note: string | null;
  /** optional proof photo (signed media URL) */
  photoUrl: string | null;
  requestId: string | null;
  createdBy: User | null;
  createdAt: string;
  submittedAt: string | null;
  reviewedAt: string | null;
  /** YYYY-MM-DD: task disappears after this day if still open */
  dueOn: string | null;
}

export interface ScreenTimeStatus {
  date: string; // YYYY-MM-DD in APP_TZ
  limitMinutes: number; // 0 = sin límite
  bonusMinutes: number;
  usedSeconds: number;
  remainingSeconds: number | null;
  blocked: boolean;
  pendingRequest: TimeRequest | null;
  tasks: ChoreTask[];
}

export interface ScreenTimeDay {
  date: string;
  usedSeconds: number;
  limitMinutes: number;
  bonusMinutes: number;
}

// ---------- Learning (study packs generated from school material) ----------
export type Subject = 'matematicas' | 'lenguaje' | 'ingles' | 'historia' | 'ciencias' | 'otro';

/** `POST /v1/study/bank/generate`: AI-made questions added to a built-in pack's shared bank. */
export interface StudyBankGenerateResult {
  added: number;
  items: StudyQuestion[];
  reason: 'recent' | 'full' | 'daily_limit' | null;
}

export interface StudyQuestion {
  id: string;
  /** mc = alternativas, tf = verdadero/falso, fill = completar, order = ordenar, match = unir pares */
  type: 'mc' | 'tf' | 'fill' | 'order' | 'match';
  prompt: string;
  /** mc: 3–4 options; order: items in the CORRECT order (client shuffles) */
  options?: string[];
  /** mc: index of the right option; tf: boolean; fill: accepted answers (lowercase, no accents needed) */
  answer?: number | boolean | string[];
  pairs?: { a: string; b: string }[];
  explanation?: string | null;
  difficulty: 1 | 2 | 3;
  topic?: string | null;
}

export interface StudyVocab {
  term: string;
  meaning: string;
  example?: string | null;
}

export interface StudyPack {
  id: string;
  title: string;
  subject: Subject;
  /** e.g. "4° básico" */
  grade: string | null;
  kind: 'material' | 'book';
  status: 'generating' | 'draft' | 'published' | 'failed';
  error: string | null;
  childIds: string[];
  summary: string | null;
  /** visual theme for games (emoji + candy color + short world name, e.g. "El bosque de las fracciones") */
  theme: { emoji: string; color: string; world: string | null };
  vocabulary: StudyVocab[];
  questions: StudyQuestion[];
  questionCount: number;
  sourceCount: number;
  createdBy: User | null;
  createdAt: string;
  updatedAt: string;
}

/** List item (no questions). */
export type StudyPackSummary = Omit<StudyPack, 'questions' | 'vocabulary'> & { myProgress?: StudyProgress | null };

export interface StudyProgress {
  packId: string;
  plays: number;
  bestScore: number;
  stars: 0 | 1 | 2 | 3;
  lastPlayedAt: string | null;
}

export interface StudyResultInput {
  game: string;
  score: number;
  correct: number;
  total: number;
  durationSec: number;
  /** ids of questions answered wrong, to practice later */
  missedIds?: string[];
}

export interface StudyChallenge {
  id: string;
  pack: Pick<StudyPack, 'id' | 'title' | 'subject' | 'theme'>;
  from: User;
  to: User;
  questionIds: string[];
  fromScore: number | null;
  toScore: number | null;
  status: 'pending' | 'done' | 'expired';
  createdAt: string;
}

// ───────── Avatar 3D y skins ─────────
export interface AvatarPart {
  /** id from the app catalog ('none' = nothing) */
  style: string;
  color: string;
  color2?: string;
}
export interface AvatarConfig {
  v: 1;
  body: string;
  skinTone: string;
  eyes: string;
  mouth: string;
  brows?: string;
  cheeks?: boolean;
  eyeColor?: string;
  hair: AvatarPart;
  top: AvatarPart;
  bottom: AvatarPart;
  shoes: AvatarPart;
  hat: AvatarPart;
  glasses: AvatarPart;
  back: AvatarPart;
  skinId?: string | null;
  faceOverSkin?: boolean;
}
export interface Skin {
  id: string;
  owner: User | null;
  name: string;
  /** permanent PNG atlas (Pandi UV layout) */
  textureUrl: string;
  source: 'paint' | 'image' | 'template';
  shared: boolean;
  mine: boolean;
  saved: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface AvatarProfile {
  userId: string;
  config: AvatarConfig | null;
  avatarUrl: string | null;
  skin: Skin | null;
  updatedAt: string | null;
}

// ---------- Stickers ----------
export type VoiceEffect = 'normal' | 'ardilla' | 'robot' | 'gigante';
export interface CustomSticker {
  id: string;
  packId: string;
  imageUrl: string;
  text: string | null;
  emoji: string | null;
  createdAt: string;
}
export interface StickerPack {
  id: string;
  name: string;
  emoji: string;
  isDefault: boolean;
  owner: User | null;
  mine: boolean;
  saved: boolean;
  stickerCount: number;
  stickers: CustomSticker[];
  createdAt: string;
  updatedAt: string;
}
export interface StickerFavorite {
  ref: string;
  createdAt: string;
  sticker: CustomSticker | null;
}

// ---------- Colegio (Betel+) ----------
export interface SchoolLink {
  id: string;
  schoolHost: string;
  usernameHint: string;
  status: 'active' | 'expired';
  mine: boolean;
  createdAt: string;
  updatedAt: string;
}
export interface SchoolProfile {
  id: string;
  alias: string;
  schoolHost: string;
  studentName: string;
  courseName: string;
  lastSyncAt: string | null;
  lastSyncStatus: string;
  /** kid whose RUT matches this student */
  suggestedChildId: string | null;
  /** my kid already associated with this student */
  assignedChildId: string | null;
}
export interface SchoolGateSettings {
  gateEnabled: boolean;
  mode: 'strict' | 'remind';
  daysAhead: number;
}
export interface ChildSchool {
  childId: string;
  child: User;
  link: { linkId: string; betelProfileId: string; studentName: string; courseName: string; schoolHost: string; status: 'active' | 'expired' } | null;
  settings: SchoolGateSettings;
  sync: { lastSyncAt: string | null; status: 'never' | 'ok' | 'error' | 'expired'; error: string | null };
  pendingRequests: number;
  /** the kid's RUN without check digit when their RUT is saved: the school portal user (only in GET /v1/parent/school) */
  portalUser?: string | null;
}
export interface SchoolOverview {
  available: boolean;
  schools: { host: string; name: string }[];
  links: SchoolLink[];
  children: ChildSchool[];
}
export type DutyKind = 'test' | 'assignment' | 'bring' | 'sign' | 'other';
export type DutyAnswer = 'done' | 'not_yet';
export interface SchoolDuty {
  key: string;
  kind: DutyKind;
  title: string;
  subject: string;
  pandiSubject: Subject | null;
  dueOn: string | null;
  source: 'event' | 'task' | 'action';
  answerToday: DutyAnswer | null;
}
export interface SchoolCheck {
  id: string;
  childId: string;
  child?: User;
  day: string;
  game: string | null;
  items: { dutyKey: string; kind: DutyKind; title: string; subject: string; dueOn: string | null; answer: DutyAnswer; pandiSubject: Subject | null }[];
  mode: 'strict' | 'remind';
  outcome: 'play' | 'not_yet' | 'request';
  requestStatus: 'pending' | 'approved' | 'denied' | null;
  decisionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}
export interface SchoolKidStatus {
  linked: boolean;
  enabled: boolean;
  mode: 'strict' | 'remind';
  daysAhead: number;
  window: { from: string; to: string };
  today: string;
  needsCheck: boolean;
  approvedToday: boolean;
  pendingRequest: SchoolCheck | null;
  gate: SchoolDuty[];
  upcoming: SchoolDuty[];
  lastSyncAt: string | null;
}
export interface SchoolCheckResult {
  check: SchoolCheck | null;
  canPlay: boolean;
  status: SchoolKidStatus;
}

// ───────────── Progress: XP, levels, challenges, wall, leaderboards ─────────────
export type PlayKind = 'arcade' | 'learn' | 'call' | 'party';
export interface PlayInput {
  clientId: string;
  kind: PlayKind;
  gameId: string;
  category?: string;
  score?: number;
  won?: boolean;
  durationSec: number;
  correct?: number;
  total?: number;
  playedAt?: string;
}
export interface LevelInfo { level: number; xp: number; xpIntoLevel: number; xpForNext: number; maxLevel: number }
export type RewardKind = 'avatar' | 'sticker_pack' | 'wallpaper' | 'skin' | 'frame' | 'badge' | 'title' | 'chest';
export interface RewardDef { ref: string; kind: RewardKind; name: string; emoji: string }
export interface League { id: string; name: string; emoji: string; minXp: number; nextAt: number | null; nextName: string | null }
export interface ProgressSummary extends LevelInfo {
  userId: string;
  todayXp: number;
  todayPlayXp: number;
  dailyPlayCap: number;
  weekXp: number;
  league: League;
  title: RewardDef | null;
  frame: string | null;
  badge: RewardDef | null;
  trophies: number;
  streak: number;
  chestIds: string[];
  unlocked: string[];
  nextReward: { level: number; rewards: RewardDef[] } | null;
  wallSharing: boolean;
}
export interface XpResult { gained: number; before: LevelInfo; after: LevelInfo; levelUps: { level: number; rewards: RewardDef[] }[] }
export interface PlayReport {
  results: { clientId: string; xp: number; capped: string | null; duplicate?: boolean }[];
  xp: XpResult;
  newBest: { kind: PlayKind; gameId: string; score: number }[];
  trophies: { kind: PlayKind; gameId: string; mastery: number }[];
  challengesCompleted: number;
}
export interface RoadLevel { level: number; xpRequired: number; rewards: RewardDef[]; reached: boolean }
export interface RewardRoad { items: RoadLevel[]; level: number; cosmetics: RewardDef[] }
export interface Trophy { kind: PlayKind; gameId: string; plays: number; wins: number; stars3: number; best: number | null; mastery: number; updatedAt: string }
export interface Challenge {
  id: string;
  period: 'daily' | 'weekly';
  templateId: string;
  text: string;
  emoji: string;
  metric: string;
  param: string | null;
  target: number;
  progress: number;
  xp: number;
  chest: boolean;
  completed: boolean;
  claimed: boolean;
  resetsAt: string;
}
export interface ChallengesState { daily: Challenge[]; weekly: Challenge[]; canReroll: boolean; dayResetsAt: string; weekResetsAt: string; streak: number }
export interface ClaimResult { challenge: Challenge; xp: XpResult; chestId: string | null; sweep: boolean }
export interface ChestOpenResult { id: string; reward: { ref: string | null; def: RewardDef | null; xp: number }; xp: XpResult | null }
export type AchievementKind = 'level_up' | 'trophy' | 'top_score' | 'challenge_streak' | 'skin' | 'league' | 'chest';
export interface Achievement { id: string; kind: AchievementKind; data: Record<string, unknown>; postId: string | null; createdAt: string }
export interface WallPost {
  id: string;
  user: User | null;
  level: number;
  frame: string | null;
  kind: AchievementKind;
  data: Record<string, unknown>;
  reactions: { reaction: string; count: number; label: string | null }[];
  myReaction: string | null;
  mine: boolean;
  createdAt: string;
}
export type LeaderboardBoard = 'week' | 'level' | 'stars' | 'game';
export interface LeaderboardEntry { rank: number; user: User; value: number; level: number; frame: string | null; league: League | null; me: boolean }
export interface Leaderboard extends Paginated<LeaderboardEntry> { board: LeaderboardBoard; week: string; resetsAt: string; myRank: number | null }
export interface UserLevel { userId: string; level: number; frame: string | null }
export interface ChildProgress {
  summary: ProgressSummary;
  days: { date: string; xp: number; plays: number; playMinutes: number; learnMinutes: number; screenMinutes: number }[];
  recentPlays: { kind: PlayKind; gameId: string; score: number | null; won: boolean | null; durationSec: number; correct: number | null; total: number | null; xp: number; capped: string | null; at: string }[];
  wallSharing: boolean;
}

// ───────────────────────── Taller de juegos ─────────────────────────
// `GameSpec` is defined (with its limits and normalizer) in `features/taller/spec.ts`.
export type { GameSpec } from '@/features/taller/spec';
export interface GenerateGameInput { idea: string; base?: import('@/features/taller/spec').GameSpec }
export interface GenerateGameResult { spec: import('@/features/taller/spec').GameSpec; source: 'ai' }

// ───────────────────────── shared creations (Taller games + Mundo Pandi worlds) ─────────────────────────
export type CreationKind = 'game' | 'world';
/** Compact voxel text of `features/mundo/logic.ts` (`serialize`). */
export interface WorldData { v: 1; blocks: string }
export interface Creation {
  id: string; kind: CreationKind; owner: User | null; title: string; emoji: string | null; thumbUrl: string | null;
  shared: boolean; mine: boolean; liked: boolean; likeCount: number; playCount: number; remixOfId: string | null;
  /** worlds */ blocks: number | null; /** games */ mechanic: string | null; createdAt: string; updatedAt: string;
  /** Only in detail / create / update answers. */
  data?: import('@/features/taller/spec').GameSpec | WorldData;
}
export interface CreationInput { kind: CreationKind; title: string; emoji?: string; data: unknown; shared?: boolean; thumbMediaId?: string | null; remixOfId?: string }
export interface CreationPatch { title?: string; emoji?: string | null; data?: unknown; shared?: boolean; thumbMediaId?: string | null }
export interface CreationRemix { remixOfId: string; kind: CreationKind; title: string; emoji: string | null; data: unknown }
export interface CreationLikeResult { liked: boolean; likeCount: number }

// ───────────────────────── Desfile de skins ─────────────────────────
export interface ParadeTheme { id: string; title: string; emoji: string; hint: string }
export interface ParadeEntry {
  id: string;
  day: string;
  themeId: string;
  user: User | null;
  config: AvatarConfig;
  skin: { id: string; name: string; textureUrl: string } | null;
  mine: boolean;
  myVote: number | null;
  /** null = hidden: the day is open and I haven't voted this look yet. */
  votes: number | null;
  starsTotal: number | null;
  createdAt: string;
}
export interface ParadePodium { day: string; theme: ParadeTheme; total: number; podium: { rank: number; entry: ParadeEntry }[]; myRank: number | null; iWon: boolean }
export interface ParadeToday {
  day: string;
  theme: ParadeTheme;
  closesAt: string;
  myEntry: ParadeEntry | null;
  friendEntries: number;
  pendingVotes: number;
  rewards: { enter: number; votes: number; votesNeeded: number; win: number };
  yesterday: ParadePodium | null;
  xp: XpResult | null;
}
export interface ParadeEntries extends Paginated<ParadeEntry> { day: string; theme: ParadeTheme; open: boolean }
export interface ParadeEnterResult { entry: ParadeEntry; xp: XpResult | null }
export interface ParadeVoteResult { entry: ParadeEntry; votesCast: number; xp: XpResult | null }

// ───────────────────────── Mi tiendita (tycoon) ─────────────────────────
export type TycoonCategory = 'ampliacion' | 'puesto' | 'maquina' | 'deco' | 'ayudante';
export interface TycoonItem { id: string; name: string; emoji: string; category: TycoonCategory; cost: number; /** min stage 0–4 */ stage: number; pop: number; needsItems?: number }
export interface TycoonShop { id: string; name: string; emoji: string; /** palette token */ color: string; products: string[] }
export interface TycoonStage { stage: number; name: string; emoji: string }
export interface TycoonEarn { source: 'chore' | 'homework' | 'learn' | 'challenge'; label: string; emoji: string; coins: number; hint: string }
export interface TycoonCatalog { shops: TycoonShop[]; stages: TycoonStage[]; items: TycoonItem[]; earn: TycoonEarn[]; welcome: number }
export interface TycoonCoinSource { source: 'welcome' | 'chore' | 'homework' | 'learn' | 'challenge'; label: string; emoji: string; count: number; coins: number }
export interface TycoonCoins { earned: number; spent: number; balance: number; breakdown: TycoonCoinSource[] }
export interface TycoonState {
  userId: string; shop: string; name: string | null; stage: number; stageName: string; owned: string[]; hidden: string[]; popularity: number; total: number;
  /** null when looking at a friend's shop. */
  coins: TycoonCoins | null;
  /** Only in GET /v1/users/:id/tycoon. */
  owner?: User;
}
export interface TycoonBuyResult { item: TycoonItem; stageUp: boolean; state: TycoonState }
export interface TycoonPatch { shop?: string; name?: string | null; layout?: { hidden: string[] } }

// ───────────────────────── clubs (teams of friends + league of clubs) ─────────────────────────
export type ClubColor = 'tangerine' | 'sunshine' | 'mint' | 'sky' | 'bubblegum' | 'grape' | 'lime';
export interface ClubUser { id: string; displayName: string; avatarUrl: string | null }
export interface Club { id: string; name: string; emoji: string; color: ClubColor; ownerId: string; memberCount: number; weekXp: number; createdAt: string }
export interface ClubMember { user: ClubUser; role: 'owner' | 'member'; status: 'active' | 'invited'; level: number; weekXp: number; me: boolean; joinedAt: string }
export interface ClubDetail extends Club { members: ClubMember[]; invited: ClubMember[]; rank: number | null; clubsInLeague: number; isOwner: boolean }
export interface ClubInvite { club: Club; invitedBy: ClubUser | null; createdAt: string }
export interface MyClub { club: ClubDetail | null; invites: ClubInvite[]; week: string; resetsAt: string; maxMembers: number; lastWeek: { week: string; rank: number; rewarded: boolean } | null }
export interface ClubRank { rank: number; club: Club; friends: ClubUser[]; mine: boolean }
export interface ClubLeaderboard extends Paginated<ClubRank> { week: string; resetsAt: string; myRank: number | null; topXp: number }
export interface ChildClub { club: ClubDetail | null; invites: ClubInvite[]; maxMembers: number }
export interface ClubInput { name: string; emoji?: string; color?: ClubColor }

// ───────────────────────── mascotas (eggs, collection, swaps approved by parents) ─────────────────────────
export type PetRarity = 'comun' | 'especial' | 'raro' | 'legendario';
export type EggId = 'brote' | 'brillante' | 'cometa';
export interface Pet { id: string; ownerId: string; species: string; speciesName: string; emoji: string; rarity: PetRarity; name: string | null; level: number; favorite: boolean; source: 'egg' | 'trade' | 'gift'; createdAt: string }
export interface EggDef { id: EggId; name: string; emoji: string; price: number; /** percent per rarity, adds up to 100 */ odds: Record<PetRarity, number> }
export interface PetSummary { stars: { earned: number; spent: number; balance: number }; eggs: EggDef[]; openedToday: number; dailyEggs: number; maxLevel: number; owned: string[]; totalSpecies: number }
export interface EggResult { pet: Pet; isNew: boolean; leveledUp: boolean; refunded: boolean; egg: EggId; summary: PetSummary }
export type PetTradeStatus = 'pending' | 'done' | 'rejected' | 'cancelled';
export interface PetTrade { id: string; from: User | null; to: User | null; offer: Pet | null; want: Pet | null; status: PetTradeStatus; toKidOk: boolean; fromParentOk: boolean; toParentOk: boolean; createdAt: string; updatedAt: string }
export interface ParentPetTrade extends PetTrade { myChildIds: string[]; needsMyApproval: boolean }
export interface ChildPets extends Paginated<Pet> { summary: PetSummary }

// ───────────────────────── Conquista de mundos (Mundo Pandi) ─────────────────────────
export interface FlagClub { id: string; name: string; emoji: string; color: string }
/** `user` is null when the holder is not one of my friends (anonymous "otro peque"). */
export interface WorldFlag { user: { id: string; displayName: string; avatarUrl: string | null } | null; club: FlagClub | null; timeMs: number; mine: boolean }
export interface ConquestWorld extends Creation { flag: WorldFlag | null; myBestMs: number | null }
export interface FlagState { flag: WorldFlag | null; top: WorldFlag[]; myBestMs: number | null }
export interface ConquerResult extends FlagState { improved: boolean; conquered: boolean }
export interface ConquestSummary { worlds: number; conquered: number; flags: number; club: FlagClub | null; clubFlags: number; clubs: { club: FlagClub; flags: number; mine: boolean }[] }

// ───────────────────────── Filtros de videollamada ─────────────────────────
export type { Recipe as FilterRecipe } from '@/features/call/filters/recipe';
export interface CallFilter {
  id: string;
  cover: string;
  recipe: import('@/features/call/filters/recipe').Recipe;
  mine: boolean;
  /** Who gave it (filters from friends). */
  owner: { id: string; displayName: string; avatarUrl: string | null } | null;
  sharedCount?: number;
  createdAt: string;
  updatedAt: string;
}

/** Parents: what a kid plays (GET /v1/parent/children/:id/plays/report). */
export interface KidPlayReport {
  from: string;
  to: string;
  days: number;
  totals: { plays: number; minutes: number; daysActive: number; xp: number; stars: number; wins: number; accuracy: number | null };
  byKind: { kind: PlayKind; plays: number; minutes: number }[];
  byDay: { day: string; minutes: Record<PlayKind, number>; plays: number }[];
  topGames: { kind: PlayKind; gameId: string; plays: number; minutes: number; wins: number; bestScore: number | null; accuracy: number | null; lastPlayedAt: string }[];
}

export interface PlayRow {
  id: string;
  kind: PlayKind;
  gameId: string;
  category: string | null;
  score: number | null;
  won: boolean | null;
  durationSec: number;
  correct: number | null;
  total: number | null;
  stars: number;
  playedAt: string;
}
