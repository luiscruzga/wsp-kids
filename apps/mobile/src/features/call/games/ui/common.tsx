import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, Text as RNText, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';

export interface PersonInfo {
  name: string;
  avatarUrl?: string | null;
  local: boolean;
}
export type PeopleMap = Record<string, PersonInfo>;

export const nameOf = (people: PeopleMap, id: string | null | undefined) => (id ? (people[id]?.local ? 'Tú' : (people[id]?.name ?? 'Alguien')) : 'Nadie');

export function haptic(kind: 'tap' | 'success' | 'warning' = 'tap') {
  if (Platform.OS === 'web') return;
  if (kind === 'tap') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  else Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
}

/** Self-updating countdown (only this tiny component re-renders). */
export function Countdown({ endsAt, hostNow }: { endsAt: number; hostNow: () => number }) {
  const [left, setLeft] = useState(() => Math.max(0, endsAt - hostNow()));
  useEffect(() => {
    const id = setInterval(() => setLeft(Math.max(0, endsAt - hostNow())), 250);
    return () => clearInterval(id);
  }, [endsAt, hostNow]);
  const s = Math.ceil(left / 1000);
  const label = s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}`;
  const hot = s <= 5;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: hot ? palette.danger : palette.sunshine, borderWidth: 2, borderColor: palette.ink }}>
      <Text variant="tiny" color={hot ? '#fff' : palette.ink}>
        ⏱️ {label}
      </Text>
    </View>
  );
}

/** Ink-outlined "sticker" card used for forehead words and hints. */
export function StickerCard({ children, bg = palette.cream, rotate = -2, small }: { children: React.ReactNode; bg?: string; rotate?: number; small?: boolean }) {
  return (
    <View
      style={{
        backgroundColor: bg,
        borderWidth: 2,
        borderColor: palette.ink,
        borderRadius: radius.md,
        paddingHorizontal: small ? 8 : 12,
        paddingVertical: small ? 3 : 6,
        boxShadow: `3px 3px 0px ${palette.ink}`,
        transform: [{ rotate: `${rotate}deg` }],
        alignItems: 'center',
      }}
    >
      {children}
    </View>
  );
}

const CONFETTI_COLORS = [palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum, palette.grape];

function Piece({ i, w, h }: { i: number; w: number; h: number }) {
  const p = useSharedValue(0);
  const x0 = ((i * 53) % 100) / 100;
  useEffect(() => {
    p.value = withDelay((i % 10) * 70, withTiming(1, { duration: 1800 + (i % 7) * 200, easing: Easing.out(Easing.quad) }));
  }, [p, i]);
  const style = useAnimatedStyle(() => ({
    opacity: 1 - Math.max(0, p.value - 0.75) * 4,
    transform: [{ translateX: x0 * w + Math.sin(p.value * 8 + i) * 18 }, { translateY: -20 + p.value * (h + 40) }, { rotate: `${p.value * 720 * (i % 2 ? 1 : -1)}deg` }],
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 10, height: 6, borderRadius: 2, backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length] }, style]} />;
}

/** One-shot confetti burst; remount (change `key`) to replay. */
export function Confetti({ width, height, count = 40 }: { width: number; height: number; count?: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height, overflow: 'hidden' }}>
      {Array.from({ length: count }, (_, i) => (
        <Piece key={i} i={i} w={width} h={height} />
      ))}
    </View>
  );
}

/** Big emoji that pops in (used for hints / reveals). Change `key` to replay. */
export function PopEmoji({ emoji, size = 64 }: { emoji: string; size?: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withTiming(1, { duration: 1400 });
  }, [p]);
  const style = useAnimatedStyle(() => {
    const v = p.value;
    const s = v < 0.2 ? v * 6 : v < 0.3 ? 1.2 - (v - 0.2) * 2 : 1;
    return { opacity: v > 0.85 ? (1 - v) * 6.6 : 1, transform: [{ scale: s }, { translateY: -v * 16 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={style}>
      <RNText style={{ fontSize: size }}>{emoji}</RNText>
    </Animated.View>
  );
}
