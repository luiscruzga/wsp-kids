/**
 * The "zumbido" animation over the chat: someone pops up in the corner and throws something (a water balloon, a pie,
 * a snowball…) that flies across the screen and splats in the middle, with drops, crumbs or feathers flying out.
 * Confetti shoots from the bottom corners and bubbles float up. Pointer events pass through; reduced motion gets a
 * short, still version.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import type { BuzzStyle } from './buzz-styles';

const THROW_AT = 380;
const FLIGHT_MS = 560;
export const IMPACT_AT = THROW_AT + FLIGHT_MS;
const TOTAL_MS = 2900;

type Size = { w: number; h: number };

export function BuzzOverlay({ style, onImpact, onDone }: { style: BuzzStyle; onImpact?: () => void; onDone: () => void }) {
  const reduced = useReducedMotion();
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const hasImpact = !!style.projectile;
    const t1 = hasImpact ? setTimeout(() => onImpact?.(), reduced ? 0 : IMPACT_AT) : null;
    const t2 = setTimeout(onDone, reduced ? 1400 : TOTAL_MS);
    if (!hasImpact) onImpact?.();
    return () => {
      if (t1) clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onLayout = (e: LayoutChangeEvent) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={onLayout}>
      {size &&
        (reduced ? (
          <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(300)} style={{ position: 'absolute', left: size.w / 2 - 60, top: size.h / 2 - 60, width: 120, height: 120, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 84, lineHeight: 100 }}>{style.emoji}</Text>
          </Animated.View>
        ) : (
          <Scene style={style} size={size} />
        ))}
    </View>
  );
}

function Scene({ style, size }: { style: BuzzStyle; size: Size }) {
  const cx = size.w / 2;
  const cy = size.h / 2;
  const from = { x: 64, y: size.h - 110 };
  const [seeds] = useState(() => style.particles.map((_, i) => ({ r1: Math.random(), r2: Math.random(), r3: Math.random(), i })));

  if (style.id === 'burbujas') return <>{seeds.map((s, i) => <Bubble key={i} emoji={style.particles[i]!} size={size} seed={s} />)}</>;
  if (style.id === 'confeti')
    return (
      <>
        {seeds.map((s, i) => (
          <Particle key={i} emoji={style.particles[i]!} origin={{ x: i % 2 ? size.w - 30 : 30, y: size.h - 30 }} angle={i % 2 ? -110 - s.r1 * 40 : -70 + s.r1 * 40} distance={size.h * (0.55 + s.r2 * 0.35)} delay={80 + s.r3 * 260} gravity={size.h * 0.5} duration={1700} />
        ))}
      </>
    );

  return (
    <>
      {style.thrower && <Thrower emoji={style.thrower} from={from} />}
      {style.projectile && <Projectile emoji={style.projectile} from={from} to={{ x: cx, y: cy }} />}
      {style.splat && <Splat color={style.splat} alpha={style.splatOpacity ?? 0.6} cx={cx} cy={cy} />}
      {seeds.map((s, i) => (
        <Particle key={i} emoji={style.particles[i]!} origin={{ x: cx, y: cy }} angle={(360 / seeds.length) * i + s.r1 * 30} distance={110 + s.r2 * Math.min(size.w, size.h) * 0.35} delay={IMPACT_AT + s.r3 * 80} gravity={style.id === 'almohada' ? 40 : 160} duration={style.id === 'almohada' ? 1800 : 1100} />
      ))}
    </>
  );
}

/** The kid (or chef, snowman, panda) that pops up in the corner, winds up and throws. */
function Thrower({ emoji, from }: { emoji: string; from: { x: number; y: number } }) {
  const y = useSharedValue(140);
  const rot = useSharedValue(0);
  const op = useSharedValue(1);
  useEffect(() => {
    y.value = withSequence(withTiming(0, { duration: 260, easing: Easing.out(Easing.back(1.6)) }), withDelay(1500, withTiming(160, { duration: 300 })));
    rot.value = withSequence(withDelay(160, withTiming(-22, { duration: 200 })), withTiming(18, { duration: 140 }), withTiming(0, { duration: 260 }));
    op.value = withDelay(1900, withTiming(0, { duration: 300 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const st = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ translateY: y.value }, { rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: from.x - 46, top: from.y - 46, alignItems: 'center' }, st]}>
      <View style={{ position: 'absolute', top: -34, left: 56, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
        <Text variant="bodyBold" color={palette.ink}>
          ¡Toma!
        </Text>
      </View>
      <Text style={{ fontSize: 76, lineHeight: 92 }}>{emoji}</Text>
    </Animated.View>
  );
}

/** Flies in an arc from the thrower to the middle of the screen, spinning and growing (it comes at you). */
function Projectile({ emoji, from, to }: { emoji: string; from: { x: number; y: number }; to: { x: number; y: number } }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(THROW_AT, withTiming(1, { duration: FLIGHT_MS, easing: Easing.in(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const st = useAnimatedStyle(() => {
    const t = p.value;
    const x = from.x + (to.x - from.x) * t;
    const y = from.y + (to.y - from.y) * t - 240 * Math.sin(Math.PI * t);
    return {
      opacity: t <= 0 || t >= 1 ? 0 : 1,
      transform: [{ translateX: x - 30 }, { translateY: y - 30 }, { scale: 0.7 + 2.3 * t }, { rotate: `${t * 540}deg` }],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 60, height: 60, alignItems: 'center', justifyContent: 'center' }, st]}>
      <Text style={{ fontSize: 44, lineHeight: 54 }}>{emoji}</Text>
    </Animated.View>
  );
}

/** The splat on the "glass": grows on impact, wobbles, then drips down and fades. */
function Splat({ color, alpha, cx, cy }: { color: string; alpha: number; cx: number; cy: number }) {
  const s = useSharedValue(0);
  const drip = useSharedValue(0);
  const op = useSharedValue(0);
  useEffect(() => {
    op.value = withDelay(IMPACT_AT, withSequence(withTiming(alpha, { duration: 60 }), withDelay(900, withTiming(0, { duration: 800 }))));
    s.value = withDelay(IMPACT_AT, withSequence(withTiming(1.15, { duration: 150, easing: Easing.out(Easing.quad) }), withTiming(0.95, { duration: 120 }), withTiming(1, { duration: 120 })));
    drip.value = withDelay(IMPACT_AT + 500, withTiming(1, { duration: 1300, easing: Easing.in(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const blob = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ scale: s.value }] }));
  const drops = useAnimatedStyle(() => ({ height: 30 + drip.value * 140 }));
  const R = 120;
  const lobes = [
    [-0.9, -0.4, 0.55],
    [0.85, -0.55, 0.5],
    [0.95, 0.5, 0.45],
    [-0.7, 0.75, 0.5],
    [0.1, -1, 0.42],
    [-0.2, 1.0, 0.4],
  ];
  return (
    <Animated.View style={[{ position: 'absolute', left: cx - R, top: cy - R, width: R * 2, height: R * 2 }, blob]}>
      <View style={{ position: 'absolute', inset: 0, borderRadius: R, backgroundColor: color }} />
      {lobes.map(([x, y, r], i) => (
        <View key={i} style={{ position: 'absolute', left: R + x! * R - r! * R * 0.6, top: R + y! * R - r! * R * 0.6, width: r! * R * 1.2, height: r! * R * 1.2, borderRadius: R, backgroundColor: color }} />
      ))}
      {[-0.5, 0.05, 0.55].map((x, i) => (
        <Animated.View key={`d${i}`} style={[{ position: 'absolute', left: R + x * R - 12, top: R + 40, width: 24 - i * 4, borderBottomLeftRadius: 12, borderBottomRightRadius: 12, backgroundColor: color }, drops]} />
      ))}
    </Animated.View>
  );
}

/** One drop / crumb / feather / confetti piece: flies out at an angle, then gravity pulls it down while it fades. */
function Particle({ emoji, origin, angle, distance, delay, gravity, duration }: { emoji: string; origin: { x: number; y: number }; angle: number; distance: number; delay: number; gravity: number; duration: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(delay, withTiming(1, { duration, easing: Easing.out(Easing.cubic) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const rad = (angle * Math.PI) / 180;
  const st = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t === 0 ? 0 : 1 - t * t * t,
      transform: [
        { translateX: origin.x - 18 + Math.cos(rad) * distance * t },
        { translateY: origin.y - 18 + Math.sin(rad) * distance * t + gravity * t * t },
        { rotate: `${angle + t * 220}deg` },
        { scale: 0.6 + 0.6 * Math.min(1, t * 3) },
      ],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }, st]}>
      <Text style={{ fontSize: 28, lineHeight: 34 }}>{emoji}</Text>
    </Animated.View>
  );
}

/** Bubbles float up from the bottom, swaying, and pop near the top. */
function Bubble({ emoji, size, seed }: { emoji: string; size: Size; seed: { r1: number; r2: number; r3: number; i: number } }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(seed.r3 * 700, withTiming(1, { duration: 1700 + seed.r2 * 600, easing: Easing.out(Easing.quad) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const x0 = 20 + seed.r1 * (size.w - 80);
  const big = 30 + seed.r2 * 34;
  const st = useAnimatedStyle(() => {
    const t = p.value;
    return {
      opacity: t === 0 ? 0 : t > 0.85 ? (1 - t) / 0.15 : 1,
      transform: [{ translateX: x0 + Math.sin(t * 9 + seed.i) * 26 }, { translateY: size.h + 40 - t * (size.h * (0.7 + seed.r1 * 0.3)) }, { scale: t > 0.9 ? 1.4 : 1 }],
    };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, st]}>
      <Text style={{ fontSize: big, lineHeight: big * 1.2 }}>{emoji}</Text>
    </Animated.View>
  );
}
