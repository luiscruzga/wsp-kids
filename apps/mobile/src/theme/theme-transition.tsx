/**
 * Native theme switch: a circle painted with the *new* background color grows from the
 * toggle button while candy confetti bursts out; the theme flips under it at full cover
 * and the circle dissolves. (Web uses the View Transitions API, see theme-transition.web.tsx.)
 */
import { useEffect, useState } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import { candy, type Theme } from './tokens';

export interface Origin {
  x: number;
  y: number;
}

interface Job {
  to: Theme;
  origin: Origin;
  apply: () => void;
  key: number;
}

let push: ((job: Job) => void) | null = null;
let counter = 0;

export function runThemeTransition(opts: { from: Theme; to: Theme; origin?: Origin; apply: () => void }) {
  const { width, height } = Dimensions.get('window');
  const origin = opts.origin ?? { x: width - 40, y: 60 };
  if (!push) return opts.apply();
  push({ to: opts.to, origin, apply: opts.apply, key: ++counter });
}

const PARTICLES = Array.from({ length: 14 }, (_, i) => i);

function Splash({ job, onDone }: { job: Job; onDone: () => void }) {
  const { width, height } = Dimensions.get('window');
  const maxR = Math.hypot(Math.max(job.origin.x, width - job.origin.x), Math.max(job.origin.y, height - job.origin.y));
  const size = 40;
  const scale = useSharedValue(0);
  const opacity = useSharedValue(1);
  const burst = useSharedValue(0);

  useEffect(() => {
    burst.value = withTiming(1, { duration: 700, easing: Easing.out(Easing.cubic) });
    scale.value = withTiming((maxR * 2) / size + 1, { duration: 520, easing: Easing.bezier(0.7, 0, 0.2, 1) }, (finished) => {
      if (!finished) return;
      runOnJS(job.apply)();
      opacity.value = withDelay(60, withTiming(0, { duration: 320 }, (f) => f && runOnJS(onDone)()));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const circle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }], opacity: opacity.value }));

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          {
            position: 'absolute',
            left: job.origin.x - size / 2,
            top: job.origin.y - size / 2,
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: job.to.colors.bg,
          },
          circle,
        ]}
      />
      {PARTICLES.map((i) => (
        <Particle key={i} index={i} origin={job.origin} progress={burst} />
      ))}
    </View>
  );
}

function Particle({ index, origin, progress }: { index: number; origin: Origin; progress: { value: number } }) {
  const angle = (index / PARTICLES.length) * Math.PI * 2 + (index % 2 ? 0.2 : -0.1);
  const dist = 70 + (index % 4) * 28;
  const color = candy[index % candy.length];
  const s = index % 3 === 0 ? 12 : 8;
  const style = useAnimatedStyle(() => {
    const p = progress.value;
    return {
      opacity: p < 0.85 ? 1 : (1 - p) / 0.15,
      transform: [
        { translateX: Math.cos(angle) * dist * p },
        { translateY: Math.sin(angle) * dist * p + 30 * p * p },
        { rotate: `${p * 280}deg` },
        { scale: 1 - p * 0.4 },
      ],
    };
  });
  return (
    <Animated.View
      style={[
        {
          position: 'absolute',
          left: origin.x - s / 2,
          top: origin.y - s / 2,
          width: s,
          height: index % 3 === 0 ? s : s * 1.8,
          borderRadius: index % 3 === 0 ? s / 2 : 2,
          backgroundColor: color,
          borderWidth: 1.5,
          borderColor: '#1E1B2E',
        },
        style,
      ]}
    />
  );
}

export function ThemeTransitionLayer() {
  const [job, setJob] = useState<Job | null>(null);
  useEffect(() => {
    push = (j) => setJob(j);
    return () => {
      push = null;
    };
  }, []);
  if (!job) return null;
  return <Splash key={job.key} job={job} onDone={() => setJob(null)} />;
}
