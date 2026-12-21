import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { comboName, type SfxName } from './fx/recipes';
import { juice } from './fx/juice';
import { playSfx, preloadSfx } from './sfx';
import { getSettings } from './store';
import type { Fx, GameDef, GameSetup, HapticKind } from './types';

const native = Platform.OS !== 'web';
const hap = (fn: () => Promise<void>) => {
  if (native && getSettings().haptics) fn().catch(() => {});
};
const snd = (n: SfxName, opts?: { pitch?: number; volume?: number }) => {
  if (getSettings().sound) playSfx(n, opts);
};

function haptic(kind: HapticKind) {
  switch (kind) {
    case 'select':
      return hap(() => Haptics.selectionAsync());
    case 'light':
      return hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    case 'medium':
      return hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    case 'heavy':
      return hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy));
    case 'success':
      return hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    case 'warning':
      return hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
  }
}

/** Feedback for games: original synthesized sounds (web + Android) and haptics on Android. Respects the arcade toggles. */
export const fx: Fx = {
  tap: () => {
    haptic('select');
    snd('tap');
  },
  good: () => {
    haptic('light');
    snd('good');
  },
  bad: () => {
    haptic('warning');
    snd('bad');
  },
  bump: () => {
    haptic('medium');
    snd('bump');
  },
  win: () => {
    haptic('success');
    snd('win');
  },
  play: (name, opts) => snd(name, opts),
  haptic,
};

export { preloadSfx };

/**
 * The `fx` given to a game by `GamePlayer`: same sounds + automatic juice.
 * - good → sparkle where the kid touched + combo meter (solo) with rising combo sounds
 * - bad → small shake + red flash, combo resets
 * - bump → tiny shake · win → full celebration
 * Real-time games (`def.juice === 'manual'`) only get sounds/haptics and drive juice themselves.
 */
export function makeGameFx(def: GameDef, setup: GameSetup): Fx {
  const manual = def.juice === 'manual' || (def.juice === undefined && !!def.arena);
  const solo = setup.mode === 'solo';
  return {
    ...fx,
    good: () => {
      fx.good();
      if (manual) return;
      juice.sparkle();
      if (solo) {
        const n = juice.comboHit();
        if (n >= 3) snd(comboName(Math.min(5, n - 2)), { volume: 0.7 });
        if (n > 0 && n % 5 === 0) {
          juice.banner(`¡COMBO x${n}!`, { emoji: n >= 10 ? '🔥' : '⚡' });
          juice.ring(undefined, undefined, '#FF7AA8', 160);
          haptic('heavy');
        }
      }
    },
    bad: () => {
      fx.bad();
      if (manual) return;
      juice.shake(5);
      juice.flash('#F2384B', 0.16);
      juice.comboReset();
    },
    bump: () => {
      fx.bump();
      if (!manual) juice.shake(3);
    },
    win: () => {
      fx.win();
      if (!manual) juice.celebrate();
    },
  };
}
