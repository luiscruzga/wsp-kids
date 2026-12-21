import { usePresence } from '@/hooks/queries';
import type { Presence, StatusMessage, User } from '@/lib/api-types';
import { formatRelativePast, formatTime } from '@/lib/format';

/** Fallback when the presence endpoint does not cover a user (e.g. group members who are not friends). */
const ONLINE_MS = 150_000;

export function isOnline(user: Pick<User, 'id' | 'lastSeenAt'> | null | undefined, p?: Presence | null): boolean {
  if (p) return p.online;
  return !!user?.lastSeenAt && Date.now() - new Date(user.lastSeenAt).getTime() < ONLINE_MS;
}

/** "📞 En videollamada", "🎮 Jugando Gato", "📚 Aprendiendo" (null without activity). */
export function activityText(p: Presence | null | undefined): string | null {
  const a = p?.activity;
  if (!a) return null;
  if (a.kind === 'call') return `📞 ${a.callKind === 'voice' ? 'En llamada' : 'En videollamada'}${a.label ? ` · 🎮 ${a.label}` : ''}`;
  if (a.kind === 'playing') return a.label ? `🎮 Jugando ${a.label}` : '🎮 Jugando';
  return a.label ? `📚 Aprendiendo: ${a.label}` : '📚 Aprendiendo';
}

/** Full presence line for headers/sheets: activity > "En línea" > "Visto hace 5 min". */
export function presenceLine(user: Pick<User, 'id' | 'lastSeenAt'> | null | undefined, p?: Presence | null): string {
  const act = activityText(p);
  if (act) return act;
  if (isOnline(user, p)) return 'En línea';
  const seen = p?.lastSeenAt ?? user?.lastSeenAt;
  return seen ? `Visto ${formatRelativePast(seen)}` : '';
}

export function statusLine(s: StatusMessage | null | undefined): string | null {
  if (!s || (!s.emoji && !s.text)) return null;
  return `${s.emoji} ${s.text}`.trim();
}

export function statusExpiryText(s: StatusMessage | null | undefined): string | null {
  if (!s?.expiresAt) return null;
  const d = new Date(s.expiresAt);
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay ? `se borra a las ${formatTime(d)}` : `se borra mañana a las ${formatTime(d)}`;
}

/** Presence map + helpers bound to it. */
export function usePresenceMap(enabled = true) {
  const q = usePresence(enabled);
  const map = q.data;
  return {
    map,
    get: (id: string | undefined) => (id ? map?.get(id) : undefined),
  };
}
