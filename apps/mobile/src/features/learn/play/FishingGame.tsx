/** "Pesca de palabras": Michi fishes the fish that carries the right answer. Wrong fish just swim away. */
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
// Tap targets that move with animations use gesture-handler's Pressable: it hit-tests the real native view,
// so taps still land with Reanimated's synchronous UI-prop updates on Android (see docs/performance.md).
import { Pressable } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { QuizItem } from '../logic/pool';
import { pickRun } from '../logic/run';
import { Critter, FishArt } from '../ui/Critters';
import { FxStage, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { AskCard, cheer, GameHud, OopsCard, optionLabel, runOutcome, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const FISH_COLORS = [palette.tangerine, palette.bubblegum, palette.sunshine, palette.lime];
const ROW_H = 66;
const FISH_W = 150;

function Fish({ i, item, w, motion, state, caught, onPress, disabled }: { i: number; item: QuizItem; w: number; motion: number; state: 'swim' | 'gone' | 'caught' | 'right'; caught: boolean; onPress: () => void; disabled: boolean }) {
  const reduced = useReducedMotion();
  const x = useSharedValue(i % 2 ? Math.max(0, w - FISH_W) : 0);
  const up = useSharedValue(0);
  const fade = useSharedValue(1);
  const [dir, setDir] = useState(i % 2 ? -1 : 1);
  const span = Math.max(0, w - FISH_W - 8);

  useEffect(() => {
    if (reduced || span <= 0) {
      x.value = (span / Math.max(1, item.options.length)) * i;
      return;
    }
    const dur = Math.round((6500 + i * 1300) / motion);
    const from = i % 2 ? span : 0;
    const to = i % 2 ? 0 : span;
    x.value = from;
    x.value = withDelay(i * 200, withRepeat(withTiming(to, { duration: dur, easing: Easing.inOut(Easing.sin) }), -1, true));
    const t = setInterval(() => setDir((d) => -d), dur);
    return () => {
      clearInterval(t);
      cancelAnimation(x);
    };
  }, [i, item.id, motion, reduced, span, x, item.options.length]);

  useEffect(() => {
    if (state === 'caught') {
      cancelAnimation(x);
      up.value = withTiming(1, { duration: 500, easing: Easing.out(Easing.back(2)) });
    } else if (state === 'gone') {
      fade.value = withTiming(0.25, { duration: 400 });
    }
  }, [fade, state, up, x]);

  const style = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateX: x.value }, { translateY: -up.value * (i * ROW_H + 40) }, { rotate: `${up.value * -25}deg` }] }));
  const label = optionLabel(item, i);
  return (
    <Animated.View style={[{ position: 'absolute', top: 70 + i * ROW_H, left: 4, width: FISH_W }, style]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Pez: ${label}`} disabled={disabled || state !== 'swim'} onPress={onPress} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
        <View style={{ alignItems: 'center' }}>
          <FishArt color={state === 'right' || caught ? palette.mint : FISH_COLORS[i % FISH_COLORS.length]!} size={70} flip={dir < 0} />
          <View style={{ marginTop: -6, maxWidth: FISH_W, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper }}>
            <Text variant={label.length > 18 ? 'tiny' : 'small'} color={palette.ink} numberOfLines={2} center>
              {label}
            </Text>
          </View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, ids, onFinish, pace } = props;
  const { theme } = useTheme();
  const fx = useFx();
  const bank = useCoinBank();
  const items = useMemo(() => pickRun(pack, seed, ids?.length ?? 10, { missed, ids, maxOptions: 4 }), [pack, seed, missed, ids]);
  const { s, dispatch, item, mood, last } = useRun(items, pace, paused, { retry: true, maxTries: 2 });
  const [w, setW] = useState(320);
  const [offY, setOffY] = useState(0);
  const wobble = useWobble(s.phase === 'retry' || s.phase === 'wrong' ? `${s.index}-${s.tries}` : 0);

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins);
    return runOutcome(s, { headline: s.firstTry >= 8 ? '¡Pescador experto! 🎣' : undefined });
  }, onFinish);

  if (!item) return null;
  const h = 80 + item.options.length * ROW_H;

  const tap = (i: number) => {
    if (s.phase !== 'ask' && s.phase !== 'retry') return;
    const y = offY + 70 + i * ROW_H + 30;
    if (i === item.answer) {
      const streak = s.tries === 0 ? s.streak + 1 : 0;
      learnFx.splash();
      setTimeout(() => (streak >= 3 ? learnFx.streak() : learnFx.good()), 120);
      fx.burst(w / 2, y, { emoji: '🐟', big: streak >= 3 });
      if (s.tries === 0) fx.coins(w / 2, y, streak >= 3 ? 2 : 1);
    } else {
      learnFx.bad();
      fx.text(w / 2, y, 'Ese no 🫧', palette.sky);
    }
    dispatch({ type: 'answer', choice: i });
  };

  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setOffY(e.nativeEvent.layout.y);
  };
  return (
    <View style={{ gap: 12 }}>
      <GameHud index={s.index} total={s.items.length} streak={s.streak} coins={s.coins} />
      <AskCard item={item} compact />
      <Animated.View onLayout={onLayout} style={[{ height: h, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sky, overflow: 'hidden' }, wobble]}>
        {/* sky + dock */}
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 56, backgroundColor: palette.cream }} />
        <View style={{ position: 'absolute', left: 0, right: 0, top: 52, height: 8, backgroundColor: palette.paper, opacity: 0.7 }} />
        <View style={{ position: 'absolute', left: 0, top: 40, width: 110, height: 14, backgroundColor: palette.tangerine, borderWidth: 2, borderColor: palette.ink, borderRadius: 4 }} />
        <View style={{ position: 'absolute', left: 8, top: -6 }}>
          <Critter id="michi" mood={mood} size={56} react={`${s.index}-${s.phase}-${s.tries}`} />
        </View>
        {/* rod + line */}
        <View style={{ position: 'absolute', left: 58, top: 6, width: 70, height: 4, backgroundColor: palette.ink, transform: [{ rotate: '-25deg' }] }} />
        <View style={{ position: 'absolute', left: 122, top: -8, width: 2, height: h, backgroundColor: palette.ink, opacity: 0.35 }} />
        {Array.from({ length: 6 }, (_, k) => (
          <View key={k} style={{ position: 'absolute', left: (k * 73) % Math.max(1, w), top: 90 + ((k * 41) % Math.max(1, h - 100)), width: 10, height: 10, borderRadius: 5, borderWidth: 1.5, borderColor: palette.paper, opacity: 0.6 }} />
        ))}
        {item.options.map((_, i) => (
          <Fish
            key={`${s.index}-${i}`}
            i={i}
            item={item}
            w={w}
            motion={pace.motion}
            caught={s.phase === 'right' && i === item.answer}
            state={s.phase === 'right' && i === item.answer ? 'caught' : s.removed.includes(i) ? 'gone' : s.phase === 'wrong' && i === item.answer ? 'right' : 'swim'}
            disabled={paused || (s.phase !== 'ask' && s.phase !== 'retry')}
            onPress={() => tap(i)}
          />
        ))}
      </Animated.View>
      {s.phase === 'ask' && (
        <Text variant="small" muted center>
          Toca el pez con la respuesta correcta 🎣
        </Text>
      )}
      {s.phase === 'retry' && (
        <Animated.View entering={FadeIn}>
          <Text variant="bodyBold" center>
            ¡Ese se escapó! Prueba con otro pez 🐠
          </Text>
        </Animated.View>
      )}
      {s.phase === 'right' && <YayBanner text={`${cheer(s.index)} 🎣`} sub={s.streak >= 3 ? `¡Racha de ${s.streak}! 🔥` : s.tries > 0 ? '¡Lo lograste al segundo intento!' : null} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="michi" onNext={() => dispatch({ type: 'next' })} />}
    </View>
  );
}

export default function FishingGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
