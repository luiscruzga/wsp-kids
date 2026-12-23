/** Full-screen "wow" when something is bought or the shop grows a stage: confetti, rings and a big bouncing sticker. */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeOut, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { ParticleLayer, useEmitter } from '@/features/arcade/fx/ParticleLayer';
import { palette, radius } from '@/theme/tokens';

export interface Celebration {
  id: number;
  emoji: string;
  title: string;
  /** A whole new stage: bigger show. */
  big: boolean;
}

/** Confetti showers from the top (3 rounds with extra rings for a new stage). Returns the timers to clear. */
function confettiRounds(emitter: ReturnType<typeof useEmitter>, big: boolean, w: number, h: number, cx: number, cy: number) {
  const timers: ReturnType<typeof setTimeout>[] = [];
  const rounds = big ? 3 : 1;
  for (let r = 0; r < rounds; r++)
    timers.push(
      setTimeout(() => {
        for (let i = 0; i < 3; i++) emitter.burst(w * (0.2 + i * 0.3), -10, { kind: 'confetti', count: big ? 16 : 9, speed: 320, angle: Math.PI / 2, spread: 2.2, life: 1.8, gravity: 420 });
        if (r > 0) emitter.ring(cx, cy, r % 2 ? palette.bubblegum : palette.mint, Math.min(w, h) * 0.7);
      }, r * 420),
    );
  return timers;
}

export function CelebrationLayer({ item, reducedMotion, onDone }: { item: Celebration | null; reducedMotion: boolean; onDone: () => void }) {
  const emitter = useEmitter();
  const [size, setSize] = useState({ w: 0, h: 0 });
  const s = useSharedValue(0);

  useEffect(() => {
    if (!item || !size.w) return;
    const { w, h } = size;
    const cx = w / 2;
    const cy = h * 0.42;
    fx.play(item.big ? 'levelup' : 'coin');
    fx.haptic(item.big ? 'success' : 'medium');
    s.set(0);
    s.set(withSequence(withSpring(1, { damping: 7, stiffness: 200, mass: 1 }), withDelay(item.big ? 1500 : 800, withTiming(0, { duration: 220 }))));
    emitter.ring(cx, cy, palette.sunshine, Math.min(w, h) * (item.big ? 0.9 : 0.5));
    emitter.burst(cx, cy, { kind: 'star', count: item.big ? 14 : 7, speed: item.big ? 420 : 300, colors: [palette.sunshine, palette.cream], gravity: 240, life: 1 });
    const timers = reducedMotion ? [] : confettiRounds(emitter, item.big, w, h, cx, cy);
    timers.push(setTimeout(onDone, item.big ? 2300 : 1400));
    return () => timers.forEach(clearTimeout);
  }, [item?.id, size.w]);

  const style = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value * 2), transform: [{ scale: 0.3 + s.value * 0.7 }, { rotate: `${(1 - s.value) * -14 - 2}deg` }] }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <ParticleLayer emitter={emitter} />
      {item && (
        <Animated.View key={item.id} exiting={FadeOut.duration(150)} style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center', paddingBottom: '16%', paddingHorizontal: 24 }]}>
          <Animated.View accessibilityLiveRegion="polite" style={[{ alignItems: 'center', gap: 4, paddingHorizontal: 22, paddingVertical: 14, borderRadius: radius.xl, borderWidth: 3, borderColor: palette.ink, backgroundColor: item.big ? palette.sunshine : palette.cream, boxShadow: `6px 6px 0px ${palette.ink}` }, style]}>
            <Text style={{ fontSize: item.big ? 84 : 60, lineHeight: item.big ? 98 : 72 }}>{item.emoji}</Text>
            <Text variant={item.big ? 'h2' : 'h3'} color={palette.ink} center>
              {item.title}
            </Text>
          </Animated.View>
        </Animated.View>
      )}
    </View>
  );
}
