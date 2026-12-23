/**
 * Small helpers shared by the solo arcade games (atrapa, rompebloques, gusanito):
 * a world-scaled play field, a shake layer, the "¡Toca para empezar!" overlay and web keys.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, ZoomIn, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { BUFFER_HEADER, SPRITE_STRIDE } from '../../engine/arena';
import { pushTrack, type Track } from '../../engine/pacing';

/** Render buffer + shared value for `Sprite`s. */
export function useFrameBuffer(slots: number) {
  const [buf] = useState(() => new Array<number>(BUFFER_HEADER + slots * SPRITE_STRIDE).fill(0));
  const frame = useSharedValue<number[]>(new Array(BUFFER_HEADER + slots * SPRITE_STRIDE).fill(0));
  const [track] = useState<Track>(() => ({ prev: buf.slice(), cur: buf.slice(), fresh: false, show: (b) => frame.set(b) }));
  const push = () => pushTrack(track, buf);
  return { buf, frame, push };
}

/** Screen shake offset (header of the frame buffer). A helper so games don't write the hook's buffer inline. */
export function setShake(buf: number[], x: number, y: number) {
  buf[0] = x;
  buf[1] = y;
}

/** Pixels per world unit so a W×H world fits the measured area. */
export function worldScale(areaW: number, areaH: number, W: number, H: number) {
  if (areaW <= 0 || areaH <= 0) return 0;
  return Math.max(1, Math.min(areaW / W, areaH / H));
}

/** Bordered play field of world size W×H; children use world→px `scale`. Shake comes from buffer header. */
export function PlayField({ W, H, scale, frame, bg, children }: { W: number; H: number; scale: number; frame: SharedValue<number[]>; bg?: string; children: ReactNode }) {
  const { theme } = useTheme();
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: (frame.value[0] ?? 0) * scale }, { translateY: (frame.value[1] ?? 0) * scale }] }));
  return (
    <View
      style={{
        width: W * scale + 4,
        height: H * scale + 4,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: bg ?? theme.colors.surfaceAlt,
        overflow: 'hidden',
        boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
        alignSelf: 'center',
      }}
    >
      <Animated.View style={[{ width: W * scale, height: H * scale }, shake]}>{children}</Animated.View>
    </View>
  );
}

/** "¡Toca para empezar!" card over the field. */
export function StartOverlay({ emoji, title, hint, onStart, button = '¡Toca para empezar!' }: { emoji: string; title: string; hint: string; onStart: () => void; button?: string }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onStart}
      accessibilityRole="button"
      accessibilityLabel={button}
      style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.35)', padding: 16 }}
    >
      <Animated.View
        entering={ZoomIn.springify().damping(14).stiffness(220).mass(1)}
        style={{
          alignItems: 'center',
          gap: 8,
          padding: 20,
          maxWidth: 300,
          borderRadius: radius.xl,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: palette.sunshine,
          boxShadow: `5px 5px 0px ${theme.colors.shadow}`,
        }}
      >
        <Text style={{ fontSize: 46, lineHeight: 56 }}>{emoji}</Text>
        <Text variant="h2" center color={palette.ink}>
          {title}
        </Text>
        <Text variant="small" center color={palette.ink}>
          {hint}
        </Text>
        <View style={{ marginTop: 4, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.tangerine }}>
          <Text variant="bodyBold" color="#fff">
            {button}
          </Text>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/** Big centered message (e.g. "¡Chocaste!"). */
export function FieldMessage({ text, emoji }: { text: string; emoji?: string }) {
  return (
    <Animated.View entering={FadeIn.duration(150)} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.3)' }}>
      {emoji ? <Text style={{ fontSize: 52, lineHeight: 62 }}>{emoji}</Text> : null}
      <Text variant="h1" color={palette.cream} center>
        {text}
      </Text>
    </Animated.View>
  );
}

/** Window key listeners on web (codes like 'ArrowLeft', 'KeyA', 'Space'). */
export function useWebKeys(onDown: (code: string) => boolean | void, onUp?: (code: string) => void) {
  const down = useRef(onDown);
  const up = useRef(onUp);
  useEffect(() => {
    down.current = onDown;
    up.current = onUp;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const d = (e: KeyboardEvent) => {
      if (e.repeat && e.code === 'Space') return;
      if (down.current(e.code)) e.preventDefault();
    };
    const u = (e: KeyboardEvent) => up.current?.(e.code);
    window.addEventListener('keydown', d);
    window.addEventListener('keyup', u);
    return () => {
      window.removeEventListener('keydown', d);
      window.removeEventListener('keyup', u);
    };
  }, []);
}

export const LEFT_KEYS = ['ArrowLeft', 'KeyA'];
export const RIGHT_KEYS = ['ArrowRight', 'KeyD'];
export const UP_KEYS = ['ArrowUp', 'KeyW'];
export const DOWN_KEYS = ['ArrowDown', 'KeyS'];

export function starsFor(score: number, t1: number, t2: number, t3: number) {
  return score >= t3 ? 3 : score >= t2 ? 2 : score >= t1 ? 1 : 0;
}
