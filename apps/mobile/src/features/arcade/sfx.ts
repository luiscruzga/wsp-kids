/**
 * Native (Android): the same original recipes as web, rendered offline to small WAV files in
 * the cache folder the first time each sound is needed, then played by the local `pandi-sfx`
 * module (SoundPool). Everything is best-effort: if audio fails, games keep their haptics.
 */
import { File, Paths } from 'expo-file-system';

import { PandiSfx } from '../../../modules/pandi-sfx';
import { RECIPES, renderRecipe, wavBytes, type SfxName } from './fx/recipes';

export type { SfxName } from './fx/recipes';

const VERSION = 1;
const loaded = new Set<SfxName>();
let broken = !PandiSfx;

/** Renders the WAV if this phone doesn't have it yet and hands it to the player. */
function load(name: SfxName) {
  if (loaded.has(name)) return;
  const file = new File(Paths.cache, `pandi-sfx-v${VERSION}-${name}.wav`);
  if (!file.exists) {
    file.create({ overwrite: true });
    file.writeSync(wavBytes(renderRecipe(RECIPES[name])));
  }
  PandiSfx?.load(name, decodeURIComponent(file.uri.replace(/^file:\/\//, '')));
  loaded.add(name);
}

export function playSfx(name: SfxName, opts: { pitch?: number; volume?: number } = {}): void {
  if (broken || !RECIPES[name]) return;
  try {
    load(name);
    PandiSfx?.play(name, opts.volume ?? 1, opts.pitch ?? 1);
  } catch {
    broken = true;
  }
}

const COMMON: SfxName[] = ['tap', 'good', 'bad', 'win', 'bump', 'pop', 'flip', 'match', 'go', 'coin', 'hit', 'drop', 'lose', 'levelup'];

/**
 * Prepares every sound ahead of time (call when a game mounts, while the kid picks the mode), one at
 * a time so nothing hitches: synthesizing a sound for the first time in the middle of a game drops frames.
 */
export function preloadSfx(first: SfxName[] = COMMON): void {
  const queue = [...new Set([...first, ...(Object.keys(RECIPES) as SfxName[])])].filter((n) => !loaded.has(n));
  const step = () => {
    const name = queue.shift();
    if (!name || broken) return;
    try {
      load(name);
    } catch {
      broken = true;
      return;
    }
    setTimeout(step, 40);
  };
  setTimeout(step, 120);
}
