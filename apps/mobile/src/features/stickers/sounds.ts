import { Asset } from 'expo-asset';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import type { VoiceEffect } from '@/lib/api-types';
import { prefs } from '@/lib/storage';

/** ORIGINAL synthesized effects (scripts/gen-sounds.mjs). Ids must match SOUND_IDS in the API. */
export const SOUNDS = [
  { id: 'boing', label: 'Boing', emoji: '🦘', src: require('../../../assets/sounds/boing.wav') },
  { id: 'pop', label: 'Pop', emoji: '🫧', src: require('../../../assets/sounds/pop.wav') },
  { id: 'tada', label: '¡Tadá!', emoji: '🎺', src: require('../../../assets/sounds/tada.wav') },
  { id: 'risa', label: 'Risa', emoji: '😂', src: require('../../../assets/sounds/risa.wav') },
  { id: 'redoble', label: 'Redoble', emoji: '🥁', src: require('../../../assets/sounds/redoble.wav') },
  { id: 'silbido', label: 'Silbido', emoji: '🎐', src: require('../../../assets/sounds/silbido.wav') },
  { id: 'laser', label: 'Láser', emoji: '🔫', src: require('../../../assets/sounds/laser.wav') },
  { id: 'moneda', label: 'Moneda', emoji: '🪙', src: require('../../../assets/sounds/moneda.wav') },
  { id: 'burbuja', label: 'Burbujas', emoji: '🫧', src: require('../../../assets/sounds/burbuja.wav') },
  { id: 'ding', label: 'Ding', emoji: '🔔', src: require('../../../assets/sounds/ding.wav') },
  { id: 'bocina', label: 'Corneta', emoji: '📯', src: require('../../../assets/sounds/bocina.wav') },
  { id: 'triste', label: 'Triste', emoji: '🎷', src: require('../../../assets/sounds/triste.wav') },
  { id: 'aplausos', label: 'Aplausos', emoji: '👏', src: require('../../../assets/sounds/aplausos.wav') },
  { id: 'grillos', label: 'Grillos', emoji: '🦗', src: require('../../../assets/sounds/grillos.wav') },
  { id: 'beso', label: 'Beso', emoji: '😘', src: require('../../../assets/sounds/beso.wav') },
  { id: 'magia', label: 'Magia', emoji: '✨', src: require('../../../assets/sounds/magia.wav') },
] as const;
export type SoundId = (typeof SOUNDS)[number]['id'];

export const VOICE_EFFECTS: { id: VoiceEffect; label: string; emoji: string; rate: number }[] = [
  { id: 'normal', label: 'Normal', emoji: '🙂', rate: 1 },
  { id: 'ardilla', label: 'Ardilla', emoji: '🐿️', rate: 1.7 },
  { id: 'robot', label: 'Robot', emoji: '🤖', rate: 0.9 },
  { id: 'gigante', label: 'Gigante', emoji: '🦕', rate: 0.62 },
];
const rateOf = (e?: VoiceEffect | null) => VOICE_EFFECTS.find((v) => v.id === e)?.rate ?? 1;

// ---------- mute preference ----------
let muted = false;
const listeners = new Set<() => void>();
prefs
  .get('sticker-sounds-muted')
  .then((v) => {
    muted = v === '1';
    listeners.forEach((l) => l());
  })
  .catch(() => {});

export function setStickerSoundsMuted(v: boolean) {
  muted = v;
  prefs.set('sticker-sounds-muted', v ? '1' : '0').catch(() => {});
  listeners.forEach((l) => l());
}
export const isStickerSoundsMuted = () => muted;
export function useStickerSoundsMuted() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => muted,
    () => false,
  );
}

// ---------- playback ----------
export interface SoundSource {
  soundId?: string | null;
  url?: string | null;
  effect?: VoiceEffect | null;
}

let stopCurrent: (() => void) | null = null;
let modeSet = false;

async function resolveUri(src: SoundSource): Promise<string | number | null> {
  if (src.url) return src.url;
  const s = SOUNDS.find((x) => x.id === src.soundId);
  if (!s) return null;
  if (Platform.OS !== 'web') return s.src;
  const asset = Asset.fromModule(s.src);
  return asset.uri;
}

/** Web: Web Audio lets us change pitch with the rate (no correction) and add a ring-modulated "robot" voice. */
let ctx: AudioContext | null = null;
const decoded = new Map<string, Promise<AudioBuffer>>();
async function playWeb(uri: string, effect?: VoiceEffect | null): Promise<() => void> {
  const AC = (globalThis as any).AudioContext ?? (globalThis as any).webkitAudioContext;
  ctx ??= new AC() as AudioContext;
  const c = ctx!;
  if (c.state === 'suspended') await c.resume().catch(() => {});
  let p = decoded.get(uri);
  if (!p) {
    p = fetch(uri)
      .then((r) => r.arrayBuffer())
      .then((b) => c.decodeAudioData(b));
    decoded.set(uri, p);
    p.catch(() => decoded.delete(uri));
  }
  const buf = await p;
  const src = c.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rateOf(effect);
  let node: AudioNode = src;
  let osc: OscillatorNode | null = null;
  if (effect === 'robot') {
    const ring = c.createGain();
    ring.gain.value = 0;
    osc = c.createOscillator();
    osc.frequency.value = 55;
    osc.connect(ring.gain);
    osc.start();
    src.connect(ring);
    node = ring;
  }
  node.connect(c.destination);
  src.start();
  const stop = () => {
    try {
      src.stop();
      osc?.stop();
    } catch {
      /* already stopped */
    }
  };
  src.onended = () => osc?.stop();
  return stop;
}

async function playNative(uri: string | number, effect?: VoiceEffect | null): Promise<() => void> {
  if (!modeSet) {
    modeSet = true;
    // playsInSilentMode must be true: on Android, false means nothing plays while the phone is on vibrate/silent
    // (most kids' phones). Volume follows the media volume, and stickers can be muted in the sticker picker.
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'mixWithOthers' }).catch(() => {});
  }
  const player = createAudioPlayer(uri as never);
  const rate = rateOf(effect);
  try {
    player.shouldCorrectPitch = false;
  } catch {
    /* not settable on this platform */
  }
  if (rate !== 1) player.setPlaybackRate(rate);
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    sub.remove();
    try {
      player.remove();
    } catch {
      /* noop */
    }
  };
  const sub = player.addListener('playbackStatusUpdate', (s) => {
    if (s.didJustFinish) release();
  });
  player.play();
  return () => {
    try {
      player.pause();
    } catch {
      /* noop */
    }
    release();
  };
}

/** Plays a sticker sound (one at a time). `force` ignores the mute preference (explicit taps). */
export async function playStickerSound(src: SoundSource, opts: { force?: boolean } = {}): Promise<boolean> {
  if (muted && !opts.force) return false;
  const uri = await resolveUri(src);
  if (uri == null) return false;
  stopCurrent?.();
  try {
    stopCurrent = Platform.OS === 'web' ? await playWeb(String(uri), src.effect) : await playNative(uri, src.effect);
    return true;
  } catch (e) {
    console.warn('[stickers] sound failed', (e as Error).message);
    return false;
  }
}

export function stopStickerSound() {
  stopCurrent?.();
  stopCurrent = null;
}
