import { useEffect, useMemo } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { candy, palette } from '@/theme/tokens';
import { Rng } from '../rng';

function Piece({ x, delay, color, w, h, drift, spin, fall }: { x: number; delay: number; color: string; w: number; h: number; drift: number; spin: number; fall: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: 1900 + (delay % 700), easing: Easing.out(Easing.quad) }));
  }, [t, delay]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value < 0.85 ? 1 : (1 - t.value) / 0.15,
    transform: [{ translateX: x + Math.sin(t.value * 6) * drift }, { translateY: -30 + t.value * fall }, { rotate: `${t.value * spin}deg` }],
  }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: w, height: h, backgroundColor: color, borderRadius: 2, borderWidth: 1.5, borderColor: palette.ink }, style]} />;
}

/** Sticker confetti burst for wins and podiums (skipped with reduced motion). */
export function Confetti({ count = 46, seed = 7, reducedMotion }: { count?: number; seed?: number; reducedMotion?: boolean }) {
  const { width, height } = useWindowDimensions();
  const pieces = useMemo(() => {
    const r = new Rng(seed);
    return Array.from({ length: count }, (_, i) => ({
      key: i,
      x: r.range(0, width),
      delay: r.int(500),
      color: candy[r.int(candy.length)],
      w: r.range(7, 12),
      h: r.range(10, 18),
      drift: r.range(10, 40),
      spin: r.range(-540, 540),
      fall: height * r.range(0.7, 1.05),
    }));
  }, [count, seed, width, height]);
  if (reducedMotion) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p) => (
        <Piece {...p} key={p.key} />
      ))}
    </View>
  );
}
