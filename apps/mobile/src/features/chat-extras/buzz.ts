import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import { Platform, Vibration } from 'react-native';
import { useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming } from 'react-native-reanimated';

import type { Message } from '@/lib/api-types';
import { playBuzzSound } from './buzz-sound';
import { buzzStyleOf, type BuzzStyle } from './buzz-styles';

/** A buzz older than this when it first shows up (e.g. after reopening the chat) doesn't shake. */
const FRESH_MS = 45_000;
const PATTERN = [0, 350, 120, 350, 120, 500];

/** Vibration + haptics + sound. Runs even with reduced motion (only the shake is skipped). */
export function buzzFeedback() {
  if (Platform.OS === 'web') {
    try {
      (navigator as Navigator & { vibrate?: (p: number[]) => boolean }).vibrate?.(PATTERN);
    } catch {
      /* not supported */
    }
  } else {
    Vibration.vibrate(PATTERN);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }
  playBuzzSound();
}

/**
 * Shakes the chat view (Reanimated) when a new buzz from someone else arrives while the chat is open.
 * Buzzes already present on the first load don't trigger. Returns the animated style for the chat container.
 */
export function useBuzzShake(messages: Message[], meId: string | undefined, ready: boolean) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const rot = useSharedValue(0);
  const seen = useRef<Set<string> | null>(null);

  const [overlay, setOverlay] = useState<{ key: number; style: BuzzStyle } | null>(null);

  /** Classic buzz: shake now. Other styles: play the throw animation; the shake comes with the impact. */
  const play = (styleId?: string | null) => {
    const style = buzzStyleOf(styleId);
    if (style.id === 'clasico') shake();
    else setOverlay({ key: Date.now(), style });
  };

  const shake = () => {
    buzzFeedback();
    if (reduced) return;
    const steps = [-14, 14, -12, 12, -9, 9, -6, 6, -3, 0];
    x.value = withSequence(...steps.map((v) => withTiming(v, { duration: 45 })));
    rot.value = withSequence(...steps.map((v) => withTiming(v / 8, { duration: 45 })));
  };

  useEffect(() => {
    if (!ready) return;
    if (!seen.current) {
      seen.current = new Set(messages.filter((m) => m.kind === 'buzz').map((m) => m.id));
      return;
    }
    let fire: Message | null = null;
    for (const m of messages) {
      if (m.kind !== 'buzz' || seen.current.has(m.id)) continue;
      seen.current.add(m.id);
      if (m.sender?.id !== meId && !m.pending && Date.now() - new Date(m.createdAt).getTime() < FRESH_MS) fire = m;
    }
    if (fire) play(fire.meta?.buzzStyle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, ready, meId]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { rotate: `${rot.value}deg` }] }));
  return { style, shake, play, overlay, clearOverlay: () => setOverlay(null) };
}
