import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

const native = Platform.OS !== 'web';
const run = (fn: () => Promise<void>) => {
  if (native) fn().catch(() => {});
};

/** Haptic feedback for the learning games (no-op on web). */
export const learnFx = {
  tap: () => run(() => Haptics.selectionAsync()),
  good: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  bad: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  hit: () => run(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)),
  win: () => run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
};
