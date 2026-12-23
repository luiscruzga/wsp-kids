/**
 * Where a tapped notification should open in the app (`data.url`, an in-app path).
 * The app (native tap handler, web service worker and the "Avisos" list) navigates to `data.url`; this fills it in
 * from the notification `type` and ids so every push deep-links, also in builds already installed.
 * An explicit `data.url` always wins. Unknown types fall back to the role's home.
 */
type Role = 'admin' | 'parent' | 'child';
type Data = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v) ? v : null);
const isAdult = (role: Role) => role !== 'child';

export function notificationUrl(data: Data, role: Role): string {
  if (typeof data.url === 'string' && data.url.startsWith('/')) return data.url;
  const type = typeof data.type === 'string' ? data.type : '';
  const roomId = str(data.roomId);
  const childId = str(data.childId);

  // chats and calls: both kids and adults are members of the room
  if ((type === 'message' || type === 'announcement') && roomId) return `/app/chats/${roomId}`;
  if (type === 'call' && roomId) {
    const callId = str(data.callId);
    return callId ? `/app/call/${roomId}?callId=${callId}` : `/app/chats/${roomId}`;
  }

  if (isAdult(role)) {
    if (type === 'alert') return roomId ? `/app/parent/watch/${roomId}` : '/app/parent/alerts';
    if (type === 'sos') return '/app/parent/alerts';
    if (type.startsWith('friend')) return '/app/parent/friends';
    if (type === 'time_request' || type.startsWith('task_')) return '/app/parent/time';
    if (type === 'purchase') return '/app/parent/purchases';
    if (type.startsWith('pet_trade')) return '/app/parent/trades';
    if (type.startsWith('study_pack')) return '/app/parent/learn';
    if (type.startsWith('school_')) return '/app/parent/school';
    if (type === 'antispam') return '/app/parent/activity';
    if ((type === 'profile_name_request' || type === 'coparent') && childId) return `/app/parent/child/${childId}`;
    return '/app/parent';
  }

  if (type.startsWith('friend')) return '/app/friends';
  if (type.startsWith('time_') || type.startsWith('task_')) return '/app/time';
  if (type.startsWith('pet_trade')) return '/app/mascotas';
  if (type.startsWith('study_')) {
    const packId = str(data.packId);
    return packId ? `/app/learn/${packId}` : '/app/learn';
  }
  if (type.startsWith('club_')) return '/app/club';
  if (type.startsWith('world_')) return '/app/mundo';
  if (type === 'filter_shared' || type === 'call_filter') return '/app/filters';
  if (type.startsWith('profile_name')) return '/app/profile';
  return '/app/chats';
}
