import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { playSfx } from './sfx';
import { getSettings } from './store';
import type { Fx } from './types';

const native = Platform.OS !== 'web';
const hap = (fn: () => Promise<void>) => {
  if (native && getSettings().haptics) fn().catch(() => {});
};
const snd = (n: Parameters<typeof playSfx>[0]) => {
  if (getSettings().sound) playSfx(n);
};

/** Feedback for games: haptics on Android, synthesized blips on web. Respects the arcade toggle. */
export const fx: Fx = {
  tap: () => {
    hap(() => Haptics.selectionAsync());
    snd('tap');
  },
  good: () => {
    hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    snd('good');
  },
  bad: () => {
    hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
    snd('bad');
  },
  bump: () => {
    hap(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    snd('bump');
  },
  win: () => {
    hap(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    snd('win');
  },
};
