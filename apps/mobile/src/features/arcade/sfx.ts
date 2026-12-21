/**
 * Native (Android): the same original recipes as web, rendered offline to small WAV files in
 * the cache folder the first time each sound is needed, then played with pooled expo-audio
 * players. Everything is best-effort: if audio fails, games keep their haptics.
 */
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';

import { RECIPES, renderRecipe, wavBytes, type SfxName } from './fx/recipes';

export type { SfxName } from './fx/recipes';

const VERSION = 1;
const POOL = 3;
const pools = new Map<SfxName, { players: AudioPlayer[]; next: number }>();
let broken = false;

function fileFor(name: SfxName): File {
  const file = new File(Paths.cache, `pandi-sfx-v${VERSION}-${name}.wav`);
  if (!file.exists) {
    file.create({ overwrite: true });
    file.writeSync(wavBytes(renderRecipe(RECIPES[name])));
  }
  return file;
}

function pool(name: SfxName) {
  let p = pools.get(name);
  if (!p) {
    const uri = fileFor(name).uri;
    p = { players: Array.from({ length: POOL }, () => createAudioPlayer({ uri })), next: 0 };
    pools.set(name, p);
  }
  return p;
}

export function playSfx(name: SfxName, opts: { pitch?: number; volume?: number } = {}): void {
  if (broken || !RECIPES[name]) return;
  try {
    const p = pool(name);
    const player = p.players[p.next];
    p.next = (p.next + 1) % p.players.length;
    player.volume = Math.min(1, opts.volume ?? 1);
    if (opts.pitch && opts.pitch !== 1) {
      try {
        player.shouldCorrectPitch = false;
        player.setPlaybackRate(Math.max(0.5, Math.min(2, opts.pitch)));
      } catch {
        // rate is optional
      }
    }
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {
    broken = true;
  }
}

/** Renders and loads sounds ahead of time (call when a game mounts). */
export function preloadSfx(names: SfxName[] = ['tap', 'good', 'bad', 'win', 'bump', 'pop', 'flip', 'match']): void {
  if (broken) return;
  setTimeout(() => {
    try {
      names.forEach((n) => pool(n));
    } catch {
      broken = true;
    }
  }, 50);
}
