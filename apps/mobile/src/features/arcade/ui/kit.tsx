/**
 * Small building blocks shared by the arcade games (sticker-pop look).
 * Games should prefer these + components/ui over ad hoc styles.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { PlayerProfile } from '../types';

/** "mm:ss" clock for game timers (not a time of day, so not formatTime). */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export const fmt = (n: number) => formatNumber(n);

/** Seconds elapsed while not paused. `initial` lets saved games resume their clock. */
export function useGameClock(paused: boolean, running = true, initial = 0) {
  const [secs, setSecs] = useState(initial);
  useEffect(() => {
    if (paused || !running) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [paused, running]);
  return [secs, setSecs] as const;
}

/** Measures the available area so boards can size cells to fit (phones, tablets, desktop). */
export function useStage() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setSize((s) => (Math.abs(s.width - width) < 1 && Math.abs(s.height - height) < 1 ? s : { width, height }));
  };
  return { ...size, onLayout, ready: size.width > 0 && size.height > 0 };
}

export function StatPill({ label, value, color, icon }: { label: string; value: ReactNode; color?: string; icon?: string }) {
  const { theme } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${typeof value === 'string' || typeof value === 'number' ? value : ''}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        paddingHorizontal: 10,
        paddingVertical: 4,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: color ?? theme.colors.surface,
        boxShadow: `2px 2px 0px ${theme.colors.shadow}`,
      }}
    >
      {icon ? <Text style={{ fontSize: 15 }}>{icon}</Text> : null}
      <View>
        <Text variant="tiny" color={color ? palette.ink : theme.colors.textMuted}>
          {label.toUpperCase()}
        </Text>
        <Text variant="bodyBold" color={color ? palette.ink : theme.colors.text} style={{ lineHeight: 18 }}>
          {value}
        </Text>
      </View>
    </View>
  );
}

export function HudRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', alignItems: 'center' }, style]}>{children}</View>;
}

/** Shows whose turn it is: "Turno de 🦊 Sofi". */
export function TurnBanner({ player, text, active = true }: { player?: PlayerProfile; text?: string; active?: boolean }) {
  const { theme } = useTheme();
  return (
    <Animated.View
      key={`${player?.name}-${text}`}
      entering={ZoomIn.springify().damping(14).stiffness(220).mass(1)}
      accessibilityLiveRegion="polite"
      style={{
        alignSelf: 'center',
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        paddingHorizontal: 14,
        paddingVertical: 6,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: player?.color ?? theme.colors.surface,
        opacity: active ? 1 : 0.7,
        boxShadow: `3px 3px 0px ${theme.colors.shadow}`,
      }}
    >
      {player && <Text style={{ fontSize: 20 }}>{player.emoji}</Text>}
      <Text variant="bodyBold" color={player ? palette.ink : theme.colors.text}>
        {text ?? `Turno de ${player?.name}`}
      </Text>
    </Animated.View>
  );
}

/** Scoreboard chips for turn-based games. */
export function PlayerScores({ players, scores, current }: { players: PlayerProfile[]; scores: (number | string)[]; current?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
      {players.map((p, i) => (
        <View
          key={i}
          accessible
          accessibilityLabel={`${p.name}: ${scores[i]}`}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 10,
            paddingVertical: 4,
            borderRadius: radius.md,
            borderWidth: 2,
            borderColor: theme.colors.border,
            backgroundColor: current === i ? p.color : theme.colors.surface,
            transform: [{ scale: current === i ? 1.06 : 1 }],
            boxShadow: current === i ? `3px 3px 0px ${theme.colors.shadow}` : undefined,
          }}
        >
          <Text style={{ fontSize: 16 }}>{p.emoji}</Text>
          <Text variant="small" color={current === i ? palette.ink : theme.colors.text} numberOfLines={1} style={{ maxWidth: 90 }}>
            {p.name}
          </Text>
          <Text variant="bodyBold" color={current === i ? palette.ink : theme.colors.text}>
            {typeof scores[i] === 'number' ? fmt(scores[i] as number) : scores[i]}
          </Text>
        </View>
      ))}
    </View>
  );
}

export interface TileProps {
  size: number;
  bg?: string;
  children?: ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  selected?: boolean;
  label?: string;
  radius?: number;
  lift?: number;
  style?: StyleProp<ViewStyle>;
}

/** Square sticker cell that presses into its hard shadow. */
export function Tile({ size, bg, children, onPress, onLongPress, disabled, selected, label, radius: r = radius.sm, lift = 2, style }: TileProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled || (!onPress && !onLongPress)}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: r,
          borderWidth: 2,
          borderColor: selected ? c.primary : c.border,
          backgroundColor: bg ?? c.surface,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ translateX: pressed ? lift : 0 }, { translateY: pressed ? lift : 0 }],
          boxShadow: pressed || !lift ? undefined : `${lift}px ${lift}px 0px ${c.shadow}`,
        },
        selected && { borderWidth: 3 },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** Centered board frame (cream card with ink outline). */
export function BoardFrame({ children, style, padding = 8 }: { children: ReactNode; style?: StyleProp<ViewStyle>; padding?: number }) {
  const { theme } = useTheme();
  return (
    <View
      style={[
        {
          alignSelf: 'center',
          padding,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surfaceAlt,
          boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** Floating text that pops in for combos / "+10" etc. */
export function Pop({ children, color }: { children: ReactNode; color?: string }) {
  return (
    <Animated.View entering={FadeIn.duration(120)} pointerEvents="none">
      <Text variant="h3" color={color}>
        {children}
      </Text>
    </Animated.View>
  );
}

/** Calls `fn` once after `ms` whenever `deps` change and `when` is true. */
export function useAfter(when: boolean, ms: number, fn: () => void, deps: unknown[]) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => {
    if (!when) return;
    const t = setTimeout(() => ref.current(), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [when, ms, ...deps]);
}

/** Watching a race: the board to show is the leader's (each kid sees their own). */
export const leaderOf = (progress: number[]) => progress.indexOf(Math.max(...progress));
