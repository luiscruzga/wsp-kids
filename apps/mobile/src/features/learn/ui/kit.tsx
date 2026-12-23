/** Small building blocks shared by the learning screens and games. */
import { Star } from 'lucide-react-native';
import { useEffect, useMemo, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { BurstOnChange } from './effects';
import { candy, palette, radius } from '@/theme/tokens';

export function Stars({ value, size = 18, gap = 2 }: { value: number; size?: number; gap?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap }} accessibilityLabel={`${value} de 3 estrellas`}>
      {[0, 1, 2].map((i) => (
        <Star key={i} size={size} color={theme.colors.border} fill={i < value ? palette.sunshine : 'transparent'} strokeWidth={2.2} />
      ))}
    </View>
  );
}

export function BigStars({ value }: { value: number }) {
  const reduced = useReducedMotion();
  return (
    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-end' }} accessibilityLabel={`${value} de 3 estrellas`}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} entering={reduced ? undefined : ZoomIn.delay(250 + i * 220).springify().damping(9).stiffness(220).mass(1)} style={{ transform: [{ translateY: i === 1 ? -10 : 0 }] }}>
          <Star size={i === 1 ? 64 : 50} color={palette.ink} fill={i < value ? palette.sunshine : palette.sand} strokeWidth={2} />
        </Animated.View>
      ))}
    </View>
  );
}

/** Progress bar with ink outline. */
export function ProgressBar({ value, color, height = 12, style }: { value: number; color?: string; height?: number; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const v = Math.max(0, Math.min(1, value));
  return (
    <View style={[{ height, borderRadius: height, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden' }, style]}>
      <View style={{ width: `${v * 100}%`, height: '100%', backgroundColor: color ?? theme.colors.primary }} />
    </View>
  );
}

/** Countdown bar driven by props (ms remaining / total). */
export function TimerBar({ remaining, total }: { remaining: number; total: number }) {
  const r = total ? remaining / total : 0;
  return <ProgressBar value={r} color={r > 0.5 ? palette.mint : r > 0.25 ? palette.sunshine : palette.danger} height={10} />;
}

export function Hearts({ value, max }: { value: number; max: number }) {
  return (
    <Text style={{ fontSize: 18, letterSpacing: 1 }} accessibilityLabel={`${value} vidas`}>
      {Array.from({ length: max }, (_, i) => (i < value ? '❤️' : '🤍')).join('')}
    </Text>
  );
}

export function Pill({ children, color, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: color ?? theme.colors.surface }, style]}>{children}</View>;
}

export type OptionState = 'idle' | 'right' | 'wrong' | 'dim';

/** Big tappable answer with sticker look. */
export function OptionButton({ label, index, state = 'idle', onPress, disabled, color, compact }: { label: string; index?: number; state?: OptionState; onPress?: () => void; disabled?: boolean; color?: string; compact?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = state === 'right' ? palette.mint : state === 'wrong' ? palette.danger : color ?? c.surface;
  const fg = state === 'wrong' ? palette.paper : state === 'right' || color ? palette.ink : c.text;
  const letters = 'ABCD';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: state === 'right' }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ opacity: state === 'dim' ? 0.45 : 1, transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }] })}
    >
      {({ pressed }) => (
        <View style={[styles.option, { minHeight: compact ? 48 : 58, backgroundColor: bg, borderColor: c.border, boxShadow: pressed || state === 'dim' ? undefined : `3px 3px 0px ${c.shadow}` }]}>
          {index !== undefined && (
            <View style={[styles.letter, { borderColor: c.border, backgroundColor: state === 'idle' ? candy[index % candy.length] : c.surface }]}>
              <Text variant="tiny" color={palette.ink}>
                {state === 'right' ? '✓' : state === 'wrong' ? '✗' : letters[index] ?? index + 1}
              </Text>
            </View>
          )}
          <Text variant="bodyBold" color={fg} style={{ flex: 1 }}>
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Short celebratory/feedback line that pops in. */
export function Feedback({ ok, text, sub }: { ok: boolean; text: string; sub?: string | null }) {
  const { theme } = useTheme();
  return (
    <Animated.View entering={ok ? ZoomIn.springify().damping(11).stiffness(220).mass(1) : FadeIn.duration(160)} style={[styles.feedback, { backgroundColor: ok ? palette.mint : theme.colors.notice, borderColor: theme.colors.border, boxShadow: ok ? `3px 3px 0px ${theme.colors.shadow}` : undefined }]} accessibilityLiveRegion="polite">
      <Text variant="bodyBold" color={palette.ink}>
        {text}
      </Text>
      {!!sub && (
        <Text variant="small" color={palette.ink}>
          {sub}
        </Text>
      )}
      {ok && <BurstOnChange trigger={`${text}|${sub ?? ''}`} />}
    </Animated.View>
  );
}

const CONFETTI_COLORS = [palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum, palette.grape];

function Piece({ i, width, height }: { i: number; width: number; height: number }) {
  const y = useSharedValue(-20);
  const r = useSharedValue(0);
  const seed = useMemo(() => {
    const s = Math.sin(i * 999) * 10000;
    return s - Math.floor(s);
  }, [i]);
  const x = seed * width;
  useEffect(() => {
    const delay = (i % 12) * 40;
    y.value = withDelay(delay, withTiming(height + 40, { duration: 1400 + seed * 900, easing: Easing.in(Easing.quad) }));
    r.value = withDelay(delay, withTiming(360 * (seed > 0.5 ? 2 : -2), { duration: 2000 }));
  }, [height, i, r, seed, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x + Math.sin(y.value / 40) * 18 }, { translateY: y.value }, { rotate: `${r.value}deg` }] }));
  return <Animated.View style={[{ position: 'absolute', top: 0, left: 0, width: 10, height: 14, borderRadius: 2, backgroundColor: CONFETTI_COLORS[i % CONFETTI_COLORS.length] }, style]} />;
}

/** Confetti burst over its parent (absolute). Skipped with reduced motion. */
export function Confetti({ width, height, count = 36 }: { width: number; height: number; count?: number }) {
  const reduced = useReducedMotion();
  if (reduced || width <= 0) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {Array.from({ length: count }, (_, i) => (
        <Piece key={i} i={i} width={width} height={height} />
      ))}
    </View>
  );
}

/** Little "+120" that floats up. */
export function FloatingPoints({ points }: { points: number }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  const o = useSharedValue(1);
  useEffect(() => {
    if (reduced) return;
    y.value = withTiming(-36, { duration: 700 });
    o.value = withSequence(withTiming(1, { duration: 400 }), withTiming(0, { duration: 300 }));
  }, [o, reduced, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }], opacity: o.value }));
  if (points <= 0) return null;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', right: 8, top: -6 }, style]}>
      <Text variant="h2" color={palette.tangerine}>
        +{points}
      </Text>
    </Animated.View>
  );
}

/** Gentle wobble when `trigger` changes (wrong answer): a soft tilt, never a scary shake. */
export function useShake(trigger: unknown) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  useEffect(() => {
    if (reduced || !trigger) return;
    x.value = withSequence(withTiming(-1, { duration: 90 }), withTiming(1, { duration: 120 }), withTiming(-0.5, { duration: 110 }), withSpring(0, { damping: 8, stiffness: 200, mass: 1 }));
  }, [reduced, trigger, x]);
  return useAnimatedStyle(() => ({ transform: [{ translateX: x.value * 5 }, { rotate: `${x.value * 1.5}deg` }] }));
}

/** Prompt card: the question in a big sticker. */
export function QuestionCard({ children, color, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  return <View style={[styles.question, { backgroundColor: color ?? theme.colors.surface, borderColor: theme.colors.border, boxShadow: `4px 4px 0px ${theme.colors.shadow}` }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: radius.md, borderWidth: 2 },
  letter: { width: 28, height: 28, borderRadius: 8, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  feedback: { borderWidth: 2, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  question: { borderWidth: 2, borderRadius: radius.lg, padding: 18, gap: 8 },
});
