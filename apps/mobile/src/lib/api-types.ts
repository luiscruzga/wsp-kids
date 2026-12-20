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
  limits?: { minutesToday: number; limitMinutes: number; quietNow: boolean; quietStart: string; quietEnd: string } | null;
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
