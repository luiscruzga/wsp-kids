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

export type MessageKind = 'text' | 'image' | 'game' | 'sticker' | 'system' | 'parent_notice' | 'call';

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
    noticePreset?: string;
    callKind?: 'voice' | 'video';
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
