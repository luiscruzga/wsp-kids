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
import { AppState, Platform } from 'react-native';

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

const LOG_KEY = 'announcementLog';
/**
 * Last steps on this phone (Perfil → "Diagnóstico de comunicados"): the background task has no screen and no
 * console, so this is how we see where it stopped.
 */
export function trace(msg: string) {
  const line = `${new Date().toISOString().slice(5, 19).replace('T', ' ')} ${msg}`;
  prefs
    .get(LOG_KEY)
    .then((raw) => {
      let lines: string[] = [];
      try {
        lines = JSON.parse(raw ?? '[]');
      } catch {
        lines = [];
      }
      return prefs.set(LOG_KEY, JSON.stringify([...lines, line].slice(-30)));
    })
    .catch(() => {});
}

export async function readTrace(): Promise<string[]> {
  try {
    return JSON.parse((await prefs.get(LOG_KEY)) ?? '[]');
  } catch {
    return [];
  }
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

async function forget(id: string) {
  const s = await loadSeen();
  s.delete(id);
  await prefs.set(SEEN_KEY, JSON.stringify([...s])).catch(() => {});
}

/** Tells the server I heard it (the sender sees "Lo escuchó …"). In the background there may be no session yet: sync retries. */
export function ackAnnouncement(a: Pick<LiveAnnouncement, 'id' | 'roomId'>) {
  post(`/v1/rooms/${a.roomId}/announcements/${a.id}/heard`).catch(() => {});
}

const firstName = (a: LiveAnnouncement) => a.sender?.displayName ?? 'tu familia';

/** true = it was spoken (or stopped by "Detener"). */
function speak(text: string) {
  return new Promise<boolean>((resolve) => {
    const t = setTimeout(() => {
      trace('la voz de Pandi no terminó a tiempo');
      resolve(false);
    }, 6000 + text.length * 120);
    const end = (ok: boolean) => () => {
      clearTimeout(t);
      resolve(ok);
    };
    Speech.speak(text, {
      language: 'es-CL',
      rate: 0.98,
      onDone: end(true),
      onStopped: end(true),
      onError: (e) => {
        trace(`voz de Pandi: ${e?.message ?? 'error'}`);
        end(false)();
      },
    });
  });
}

const CHIME = require('../../../assets/sounds/ding.wav');
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Plays what `p` has loaded until it ends (or the safety timeout / "Detener"). */
function playToEnd(p: AudioPlayer, maxMs: number) {
  return new Promise<'done' | 'skipped' | 'timeout'>((resolve) => {
    let finished = false;
    const end = (r: 'done' | 'skipped' | 'timeout') => {
      if (finished) return;
      finished = true;
      clearTimeout(t);
      sub.remove();
      resolve(r);
    };
    const t = setTimeout(() => {
      trace('el audio no terminó a tiempo (¿no partió?)');
      end('timeout');
    }, maxMs);
    const sub = p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) end('done');
    });
    skip = () => {
      p.pause();
      end('skipped');
    };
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
  } catch (e) {
    trace(`descarga falló: ${(e as Error).message}`);
    return a.audioUrl;
  }
}

/**
 * Chime → "Comunicado de Mamá" → the voice clip (or the text read out loud).
 *
 * App in the background or closed (Android): since Android 15 an app can only take the audio focus while it is on
 * screen or runs a media foreground service; without it expo-audio does not start playback at all. So the player is
 * first registered with expo-audio's playback service (`setActiveForLockScreen`: a media notification), which starts
 * that service. The high-priority push that woke the app allows starting it from the background.
 */
/** true = it was heard (or the person pressed "Detener"); false = the phone couldn't play it. */
async function playOne(a: LiveAnnouncement): Promise<boolean> {
  const background = Platform.OS === 'android' && AppState.currentState !== 'active';
  trace(`reproduciendo ${a.id.slice(0, 8)} (${background ? 'segundo plano' : 'app abierta'}${inCall() ? ', en llamada' : ''})`);
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: inCall() ? 'mixWithOthers' : 'duckOthers' }).catch((e) => trace(`modo de audio: ${(e as Error).message}`));
  const uri = localUri(a); // downloads while the chime plays
  const p = createAudioPlayer(CHIME, { updateInterval: 250 });
  player = p;
  if (background) {
    try {
      p.setActiveForLockScreen(true, { title: `📢 Comunicado de ${firstName(a)}`, artist: 'Pandi' });
    } catch (e) {
      trace(`servicio de audio: ${(e as Error).message}`);
    }
    await wait(700); // let the service bind and go foreground before asking for the audio focus
  }
  let heard = false;
  const chime = await playToEnd(p, 4000);
  if (chime === 'skipped') heard = true;
  else {
    skip = () => {
      heard = true;
      Speech.stop();
    };
    await speak(`Comunicado de ${firstName(a)}`);
    const file = await uri;
    if (!heard && file) {
      p.replace({ uri: file });
      const r = await playToEnd(p, Math.max(a.durationMs, 1000) + 10_000);
      heard = r !== 'timeout';
    } else if (!heard && a.body) {
      skip = () => {
        heard = true;
        Speech.stop();
      };
      heard = await speak(a.body);
    }
  }
  skip = null;
  if (background) {
    try {
      p.setActiveForLockScreen(false);
    } catch {
      /* already gone */
    }
  }
  p.remove();
  if (player === p) player = null;
  trace(`${heard ? 'escuchado' : 'NO se pudo reproducir'} ${a.id.slice(0, 8)}`);
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  return heard;
}

async function run() {
  if (running) return;
  running = true;
  while (queue.length) {
    const item = queue.shift()!;
    emit(item.a);
    const background = Platform.OS === 'android' && AppState.currentState !== 'active';
    const heard = await playOne(item.a).catch((e) => {
      trace(`error: ${(e as Error).message}`);
      return false;
    });
    // not heard in the background: forget it so it plays when the app is opened (sync still lists it for 15 min)
    if (heard || !background) ackAnnouncement(item.a);
    else await forget(item.a.id);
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
  if (Date.now() - new Date(a.createdAt).getTime() > MAX_AGE_MS) return trace(`muy antiguo, no suena: ${a.id.slice(0, 8)}`);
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
