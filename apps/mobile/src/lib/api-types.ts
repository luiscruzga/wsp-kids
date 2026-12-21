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
}

export interface LastLocation {
  lat: number;
  lng: number;
  accuracy: number | null;
  updatedAt: string;
}

export type ChildWithSettings = User & { settings: ChildSettings; unreadAlerts?: number; lastLocation?: LastLocation | null };

export interface Me extends User {
  children?: ChildWithSettings[];
  settings?: ChildSettings;
  parents?: User[];
  authMode: 'clerk' | 'mock';
  /** Kids only: name change waiting for a parent. */
  pendingNameChange?: ProfileChange | null;
}

export interface Friend {
  friendshipId: string;
  user: User;
  since: string;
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

export type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call' | 'skin' | 'poll' | 'buzz';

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
  name: string;
  emoji: string;
  color: string;
  createdBy: string;
  members: User[];
  lastMessage: Message | null;
  unreadCount: number;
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
  rooms: { id: string; updatedAt: string; unreadCount: number }[];
  incomingCalls: (Call & { roomName: string })[];
  serverTime: string;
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
