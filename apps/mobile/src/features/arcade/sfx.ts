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
/** At most this many players per sound (overlapping hits). Each one is a native player created on the main thread. */
const MAX_PLAYERS = 2;
const pools = new Map<SfxName, { uri: string; players: AudioPlayer[]; next: number }>();
let broken = false;

function fileFor(name: SfxName): File {
  const file = new File(Paths.cache, `pandi-sfx-v${VERSION}-${name}.wav`);
  if (!file.exists) {
    file.create({ overwrite: true });
    file.writeSync(wavBytes(renderRecipe(RECIPES[name])));
  }
  return file;
}

/** One player per sound at first; a second one only when the sound overlaps itself. */
function pool(name: SfxName) {
  let p = pools.get(name);
  if (!p) {
    const uri = fileFor(name).uri;
    p = { uri, players: [createAudioPlayer({ uri })], next: 0 };
    pools.set(name, p);
  }
  return p;
}

function pick(p: { uri: string; players: AudioPlayer[]; next: number }): AudioPlayer {
  const free = p.players.find((x) => !x.playing);
  if (free) return free;
  if (p.players.length < MAX_PLAYERS) {
    const extra = createAudioPlayer({ uri: p.uri });
    p.players.push(extra);
    return extra;
  }
  const player = p.players[p.next];
  p.next = (p.next + 1) % p.players.length;
  return player;
}

export function playSfx(name: SfxName, opts: { pitch?: number; volume?: number } = {}): void {
  if (broken || !RECIPES[name]) return;
  try {
    const player = pick(pool(name));
    const volume = Math.min(1, opts.volume ?? 1);
    if (player.volume !== volume) player.volume = volume;
    const rate = opts.pitch && opts.pitch !== 1 ? Math.max(0.5, Math.min(2, opts.pitch)) : 1;
    if (player.playbackRate !== rate) {
      try {
        player.shouldCorrectPitch = false;
        player.setPlaybackRate(rate);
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

/** Renders and loads sounds ahead of time (call when a game mounts), one per frame so the game doesn't hitch. */
export function preloadSfx(names: SfxName[] = ['tap', 'good', 'bad', 'win', 'bump', 'pop', 'flip', 'match']): void {
  if (broken) return;
  const queue = names.filter((n) => !pools.has(n));
  const step = () => {
    const name = queue.shift();
    if (!name || broken) return;
    try {
      pool(name);
    } catch {
      broken = true;
      return;
    }
    setTimeout(step, 40);
  };
  setTimeout(step, 120);
}
