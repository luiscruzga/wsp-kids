import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

import { playLearnSfx } from './sfx';

const native = Platform.OS !== 'web';
const run = (fn: () => Promise<void>) => {
  if (native) fn().catch(() => {});
};

/**
 * Feedback for the learning games: haptics on Android, soft synthesized sounds on web.
 * Learn-local for now; can be unified with the arcade FX system later.
 */
export const learnFx = {
  tap: () => {
    run(() => Haptics.selectionAsync());
    playLearnSfx('tap');
  },
  good: () => {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    playLearnSfx('good');
  },
  streak: () => {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    playLearnSfx('streak');
  },
  coin: () => playLearnSfx('coin'),
  pop: () => playLearnSfx('pop'),
  zap: () => {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
    playLearnSfx('zap');
  },
  splash: () => playLearnSfx('splash'),
  /** wrong answer: gentle, never a buzzer */
  bad: () => {
    run(() => Haptics.selectionAsync());
    playLearnSfx('oops');
  },
  hit: () => {
    run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium));
    playLearnSfx('good');
  },
  level: () => {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    playLearnSfx('level');
  },
  win: () => {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success));
    playLearnSfx('win');
  },
};
