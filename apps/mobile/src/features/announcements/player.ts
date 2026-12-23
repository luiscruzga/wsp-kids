/**
 * Plays parents' comunicados ("drop in") out loud, one after the other.
 *
 * Entry points (any of them may fire for the same announcement; each one plays once per device):
 * - the background notification task (lib/push.ts): data-only push, also with the app closed;
 * - AnnouncementCenter: `/v1/sync` while the app is open (web included).
 *
 * Plain module (no React): the background task runs without UI. The overlay subscribes with useAnnouncementNow().
 */
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { post } from '@/lib/api';
import type { LiveAnnouncement } from '@/lib/api-types';
import { prefs } from '@/lib/storage';

const SEEN_KEY = 'announcementsPlayed';
const SEEN_MAX = 40;
/** Too old to interrupt anyone (the chat still shows it). Same as the server's window. */
const MAX_AGE_MS = 15 * 60_000;

let seen: Set<string> | null = null;
const queue: { a: LiveAnnouncement; done: () => void }[] = [];
let running = false;
let current: LiveAnnouncement | null = null;
let player: AudioPlayer | null = null;
let skip: (() => void) | null = null;
const listeners = new Set<() => void>();
/** Set by push.ts: true while a call screen is open (don't fight the call for audio focus). */
let inCall = () => false;
export function setInCallProbe(fn: () => boolean) {
  inCall = fn;
}

function emit(next: LiveAnnouncement | null) {
  current = next;
  listeners.forEach((l) => l());
}

/** The announcement playing right now (for the overlay). */
export function useAnnouncementNow() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
    () => null,
  );
}

async function loadSeen() {
  if (seen) return seen;
  let ids: string[] = [];
  try {
    ids = JSON.parse((await prefs.get(SEEN_KEY)) ?? '[]');
  } catch {
    ids = [];
  }
  seen = new Set(Array.isArray(ids) ? ids : []);
  return seen;
}

async function remember(id: string) {
  const s = await loadSeen();
  s.add(id);
  const ids = [...s].slice(-SEEN_MAX);
  seen = new Set(ids);
  await prefs.set(SEEN_KEY, JSON.stringify(ids)).catch(() => {});
}

/** Tells the server I heard it (the sender sees "Lo escuchó …"). In the background there may be no session yet: sync retries. */
export function ackAnnouncement(a: Pick<LiveAnnouncement, 'id' | 'roomId'>) {
  post(`/v1/rooms/${a.roomId}/announcements/${a.id}/heard`).catch(() => {});
}

const firstName = (a: LiveAnnouncement) => a.sender?.displayName ?? 'tu familia';

function speak(text: string) {
  return new Promise<void>((resolve) => {
    const t = setTimeout(resolve, 4000 + text.length * 120);
    const end = () => {
      clearTimeout(t);
      resolve();
    };
    Speech.speak(text, { language: 'es-CL', rate: 0.98, onDone: end, onStopped: end, onError: end });
  });
}

function playUrl(uri: string, durationMs: number) {
  return new Promise<void>((resolve) => {
    const p = createAudioPlayer({ uri }, { updateInterval: 500 });
    player = p;
    let finished = false;
    const end = () => {
      if (finished) return;
      finished = true;
      clearTimeout(t);
      sub.remove();
      p.remove();
      if (player === p) player = null;
      resolve();
    };
    const t = setTimeout(end, Math.max(durationMs, 1000) + 10_000);
    const sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) end();
    });
    skip = end;
    p.volume = 1;
    p.play();
  });
}

/** On the phone the clip is downloaded first (streaming signed links failed on some Android players, see VoiceMessage). */
async function localUri(a: LiveAnnouncement): Promise<string | null> {
  if (!a.audioUrl) return null;
  if (Platform.OS === 'web') return a.audioUrl;
  try {
    const { File, Paths } = await import('expo-file-system');
    const file = new File(Paths.cache, `announcement-${a.id}.m4a`);
    if (file.exists && file.size > 0) return file.uri;
    return (await File.downloadFileAsync(a.audioUrl, file, { idempotent: true })).uri;
  } catch {
    return a.audioUrl;
  }
}

async function playOne(a: LiveAnnouncement) {
  const uri = localUri(a); // downloads while the intro is spoken
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: inCall() ? 'mixWithOthers' : 'duckOthers' }).catch(() => {});
  let stopped = false;
  skip = () => {
    stopped = true;
    Speech.stop();
  };
  await speak(`Comunicado de ${firstName(a)}`);
  const file = await uri;
  if (!stopped && file) await playUrl(file, a.durationMs);
  else if (!stopped && a.body) await speak(a.body);
  skip = null;
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
}

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const item = queue.shift()!;
    emit(item.a);
    await playOne(item.a).catch(() => {});
    ackAnnouncement(item.a);
    item.done();
  }
  emit(null);
  running = false;
}

/**
 * Plays it unless this device already did (then only re-sends "heard"). Resolves when it finished playing:
 * the background task waits for it so Android keeps the app alive meanwhile.
 */
export async function playAnnouncement(a: LiveAnnouncement): Promise<void> {
  if (!a?.id || !a.roomId) return;
  const s = await loadSeen();
  if (s.has(a.id) || queue.some((q) => q.a.id === a.id) || current?.id === a.id) {
    if (s.has(a.id)) ackAnnouncement(a);
    return;
  }
  if (Date.now() - new Date(a.createdAt).getTime() > MAX_AGE_MS) return;
  await remember(a.id);
  return new Promise<void>((done) => {
    queue.push({ a, done });
    run();
  });
}

/** "Detener": cuts the one playing (the next in line still plays). */
export function skipAnnouncement() {
  skip?.();
  if (player) {
    player.pause();
  }
}
