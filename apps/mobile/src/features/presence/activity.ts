/**
 * Self-reported activity ("🎮 Jugando Gato", "📚 Aprendiendo") for friends' presence.
 * Light on the server: debounced, sent only on change and as a keepalive every ~60 s while
 * the app is in the foreground. Calls are derived server-side (no report needed).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';

import { useMe } from '@/hooks/queries';
import { put } from '@/lib/api';

export type Activity = { kind: 'playing' | 'learning'; label?: string | null; ttlMinutes?: number } | null;

const KEEPALIVE_MS = 60_000;
const DEBOUNCE_MS = 1200;

let current: Activity = null;
let sentKey = 'none';
let sentAt = 0;
let debounce: ReturnType<typeof setTimeout> | null = null;
let keepalive: ReturnType<typeof setInterval> | null = null;
/** External game ("Jugar" on Roblox…): cleared when the kid comes back to Pandi. */
let external = false;
let wentAway = false;

const keyOf = (a: Activity) => (a ? `${a.kind}|${a.label ?? ''}` : 'none');

async function send(force = false) {
  const k = keyOf(current);
  if (!force && k === sentKey && (k === 'none' || Date.now() - sentAt < KEEPALIVE_MS - 5000)) return;
  sentKey = k;
  sentAt = Date.now();
  try {
    await put('/v1/presence', { activity: current });
  } catch {
    sentKey = 'stale'; // retry on the next change/keepalive
  }
}

function ensureKeepalive() {
  if (current && !keepalive) {
    keepalive = setInterval(() => {
      if (AppState.currentState === 'active' && current && !external) void send(true);
    }, KEEPALIVE_MS);
  } else if (!current && keepalive) {
    clearInterval(keepalive);
    keepalive = null;
  }
}

export function reportActivity(a: Activity, immediate = false) {
  current = a;
  if (!a || a.kind !== 'playing' || !external) external = false;
  if (debounce) clearTimeout(debounce);
  debounce = null;
  ensureKeepalive();
  if (immediate) void send();
  else debounce = setTimeout(() => void send(), DEBOUNCE_MS);
}

AppState.addEventListener('change', (s) => {
  if (s !== 'active') {
    wentAway = true;
    return;
  }
  if (external && wentAway) {
    external = false;
    reportActivity(null, true);
  } else if (current && Date.now() - sentAt > KEEPALIVE_MS - 5000) void send(true);
  wentAway = false;
});

/** The kid tapped "Jugar" on an external game: show "Jugando Roblox: <name>" for up to 2 h or until back. */
export function reportExternalGame(platformLabel: string | null, name: string) {
  const label = (platformLabel ? `${platformLabel}: ${name}` : name).slice(0, 60);
  current = { kind: 'playing', label, ttlMinutes: 120 };
  external = true;
  wentAway = false;
  if (debounce) clearTimeout(debounce);
  ensureKeepalive();
  void send(true);
}

/** Report an activity while the calling screen is mounted (kids only). */
export function useActivity(a: Activity) {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const k = keyOf(a);
  useEffect(() => {
    if (!isKid || !a) return;
    reportActivity(a);
    return () => {
      if (keyOf(current) === keyOf(a)) reportActivity(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isKid, k]);
}
