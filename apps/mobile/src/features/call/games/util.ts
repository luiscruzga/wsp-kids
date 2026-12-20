import type { GameCtx, GameSession } from './types';

/** Parents listening in incognito join as `observer-<userId>`: never players. */
export const isObserverId = (id: string) => id.startsWith('observer-');

export function shuffle<T>(list: readonly T[], rand: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const randInt = (min: number, max: number, rand: () => number) => min + Math.floor(rand() * (max - min + 1));

/** Picks one entry not in `used` (falls back to any entry once the bank is exhausted). */
export function pickFresh<T>(bank: readonly T[], used: readonly T[], rand: () => number): T {
  const fresh = bank.filter((x) => !used.includes(x));
  const from = fresh.length ? fresh : bank;
  return from[Math.floor(rand() * from.length)];
}

/** Picks `n` distinct entries. */
export function pickMany<T>(bank: readonly T[], n: number, used: readonly T[], rand: () => number): T[] {
  const out: T[] = [];
  for (let i = 0; i < n; i++) out.push(pickFresh(bank, [...used, ...out], rand));
  return out;
}

/**
 * Host election when the host leaves: the first player (sorted by identity) still present wins.
 * If no player is left, the first present non-observer participant takes over.
 */
export function electHost(players: readonly string[], present: readonly string[]): string | null {
  const alive = players.filter((p) => present.includes(p) && !isObserverId(p)).sort();
  if (alive.length) return alive[0];
  const any = present.filter((p) => !isObserverId(p)).sort();
  return any[0] ?? null;
}

/** Two sessions started at the same time: the earliest (then the smallest sid) wins everywhere. */
export function preferSession(a: GameSession, b: GameSession): GameSession {
  if (a.startedAt !== b.startedAt) return a.startedAt < b.startedAt ? a : b;
  return a.sid < b.sid ? a : b;
}

/** Should a freshly received snapshot replace the local one? */
export function acceptSnapshot(local: GameSession | null, incoming: GameSession): boolean {
  if (!local) return true;
  if (local.sid !== incoming.sid) return preferSession(local, incoming) === incoming;
  return incoming.v > local.v || (incoming.v === local.v && incoming.host !== local.host);
}

export const newSid = (rand: () => number = Math.random) => Math.floor(rand() * 2 ** 31).toString(36) + Date.now().toString(36);

/** Players currently present (used to count votes / waits only on connected kids). */
export const presentPlayers = (s: GameSession, ctx: GameCtx) => s.players.filter((p) => ctx.present.includes(p));

export const addScore = (scores: Record<string, number>, id: string, delta: number) => ({ ...scores, [id]: Math.max(0, (scores[id] ?? 0) + delta) });

/** Ids with the top score (empty if nobody scored). */
export function leaders(scores: Record<string, number>, players: readonly string[]): string[] {
  const max = Math.max(0, ...players.map((p) => scores[p] ?? 0));
  if (max <= 0) return [];
  return players.filter((p) => (scores[p] ?? 0) === max);
}

/** Common handling of join/leave for games that don't need anything special. */
export function sysJoinLeave<D>(s: GameSession<D>, a: { type: string; from: string }): GameSession<D> | null {
  if (a.type === 'sys:join') {
    if (s.players.includes(a.from) || isObserverId(a.from)) return s;
    return { ...s, players: [...s.players, a.from], scores: { ...s.scores, [a.from]: s.scores[a.from] ?? 0 } };
  }
  if (a.type === 'sys:left') return { ...s, players: s.players.filter((p) => p !== a.from) };
  return null;
}

export const finish = <D>(s: GameSession<D>, winners?: string[]): GameSession<D> => ({ ...s, over: true, winners: winners ?? leaders(s.scores, s.players) });

// ---------- UTF-8 without relying on TextEncoder/TextDecoder (Hermes-safe) ----------

export function utf8Encode(str: string): Uint8Array<ArrayBuffer> {
  const out: number[] = [];
  for (const ch of str) {
    let c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else {
      c = Math.min(c, 0x10ffff);
      out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
  }
  return new Uint8Array(out);
}

export function utf8Decode(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++];
    let c: number;
    if (b < 0x80) c = b;
    else if (b < 0xe0) c = ((b & 31) << 6) | (bytes[i++] & 63);
    else if (b < 0xf0) c = ((b & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    else c = ((b & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    s += String.fromCodePoint(c);
  }
  return s;
}
