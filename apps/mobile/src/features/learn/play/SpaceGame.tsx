/** "Patrulla espacial": Capitana Chispa zaps the asteroid with the right answer. Wrong ones just smile and float away. */
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
// Tap targets that move with animations use gesture-handler's Pressable: it hit-tests the real native view,
// so taps still land with Reanimated's synchronous UI-prop updates on Android (see docs/performance.md).
import { Pressable } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { QuizItem } from '../logic/pool';
import { pickRun } from '../logic/run';
import { AsteroidArt, Critter, RocketArt } from '../ui/Critters';
import { FxStage, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { AskCard, cheer, GameHud, OopsCard, optionLabel, runOutcome, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const SCENE_H = 330;
const ROCK = 64;

function Rock({ i, n, item, w, motion, state, onPress, disabled }: { i: number; n: number; item: QuizItem; w: number; motion: number; state: 'fly' | 'smile' | 'boom' | 'right'; onPress: () => void; disabled: boolean }) {
  const reduced = useReducedMotion();
  const y = useSharedValue(0);
  const boom = useSharedValue(0);
  const away = useSharedValue(0);
  const colW = w / n;
  const travel = SCENE_H - 150;
  useEffect(() => {
    if (reduced) {
      y.value = 40 + (i % 2) * 40;
      return;
    }
    const dur = Math.round((5200 + i * 700) / motion);
    y.value = 0;
    // drift down, then float back up: never "hits" anything
    y.value = withDelay(i * 350, withRepeat(withTiming(travel, { duration: dur, easing: Easing.inOut(Easing.quad) }), -1, true));
    return () => cancelAnimation(y);
  }, [i, item.id, motion, reduced, travel, y]);
  useEffect(() => {
    if (state === 'boom') {
      cancelAnimation(y);
      boom.value = withSequence(withTiming(1.3, { duration: 140 }), withTiming(0, { duration: 260 }));
    } else if (state === 'smile') {
      away.value = withTiming(1, { duration: 700 });
    }
  }, [away, boom, state, y]);
  const style = useAnimatedStyle(() => ({
    opacity: state === 'boom' ? Math.min(1, boom.value + 0.01) : 1 - away.value * 0.6,
    transform: [{ translateY: y.value - away.value * 30 }, { scale: state === 'boom' ? boom.value : 1 }, { rotate: `${y.value * 0.6}deg` }],
  }));
  const label = optionLabel(item, i);
  return (
    <Animated.View style={[{ position: 'absolute', top: 8, left: i * colW, width: colW, alignItems: 'center' }, style]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Asteroide: ${label}`} disabled={disabled || state !== 'fly'} onPress={onPress} style={({ pressed }) => ({ alignItems: 'center', transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <AsteroidArt size={ROCK} smile={state === 'smile'} />
        <View style={{ marginTop: -10, maxWidth: colW - 6, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: state === 'right' ? palette.mint : palette.sunshine }}>
          <Text variant={label.length > 14 ? 'tiny' : 'small'} color={palette.ink} numberOfLines={3} center>
            {label}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

function Laser({ x, y, w }: { x: number; y: number; w: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withSequence(withTiming(1, { duration: 120 }), withTiming(0, { duration: 250 }));
  }, [p]);
  const fromX = w / 2;
  const fromY = SCENE_H - 70;
  const len = Math.hypot(x - fromX, y - fromY);
  const ang = Math.atan2(y - fromY, x - fromX);
  const style = useAnimatedStyle(() => ({ opacity: p.value }));
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: (fromX + x) / 2 - len / 2, top: (fromY + y) / 2 - 3, width: len, height: 6, borderRadius: 3, backgroundColor: palette.lime, borderWidth: 1.5, borderColor: palette.paper, transform: [{ rotate: `${ang}rad` }] }, style]} />;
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
  const [laser, setLaser] = useState<{ k: number; x: number; y: number } | null>(null);
  const wobble = useWobble(s.phase === 'retry' || s.phase === 'wrong' ? `${s.index}-${s.tries}` : 0);

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins);
    return runOutcome(s, { headline: s.best >= 5 ? '¡Patrulla estelar! 🚀' : undefined });
  }, onFinish);

  if (!item) return null;
  const n = item.options.length;

  const tap = (i: number) => {
    if (s.phase !== 'ask' && s.phase !== 'retry') return;
    const x = (w / n) * i + w / n / 2;
    const y = SCENE_H / 2 - 30;
    if (i === item.answer) {
      const streak = s.tries === 0 ? s.streak + 1 : 0;
      learnFx.zap();
      setLaser({ k: Date.now(), x, y });
      setTimeout(() => {
        if (streak >= 3) learnFx.streak();
        else learnFx.good();
        fx.burst(x, offY + y, { emoji: streak >= 3 ? '🌟' : '✨', big: true });
        if (s.tries === 0) fx.coins(x, offY + y, streak >= 3 ? 2 : 1);
      }, 120);
    } else {
      learnFx.bad();
      fx.text(x, offY + y, '¡Uy! 😊', palette.sky);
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
      <Animated.View onLayout={onLayout} style={[{ height: SCENE_H, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.night2, overflow: 'hidden' }, wobble]}>
        {Array.from({ length: 22 }, (_, k) => (
          <View key={k} style={{ position: 'absolute', left: (k * 97) % Math.max(1, w), top: (k * 53) % SCENE_H, width: k % 3 ? 3 : 5, height: k % 3 ? 3 : 5, borderRadius: 3, backgroundColor: k % 4 ? palette.moon : palette.sunshine, opacity: 0.8 }} />
        ))}
        {item.options.map((_, i) => (
          <Rock
            key={`${s.index}-${i}`}
            i={i}
            n={n}
            item={item}
            w={w}
            motion={pace.motion}
            state={s.phase === 'right' && i === item.answer ? 'boom' : s.removed.includes(i) ? 'smile' : s.phase === 'wrong' && i === item.answer ? 'right' : 'fly'}
            disabled={paused || (s.phase !== 'ask' && s.phase !== 'retry')}
            onPress={() => tap(i)}
          />
        ))}
        {laser && <Laser key={laser.k} x={laser.x} y={laser.y} w={w} />}
        <View style={{ position: 'absolute', bottom: 6, left: w / 2 - 28, alignItems: 'center' }}>
          <RocketArt size={56} />
        </View>
        <View style={{ position: 'absolute', bottom: 4, left: 6 }}>
          <Critter id="chispa" mood={mood} size={62} react={`${s.index}-${s.phase}-${s.tries}`} />
        </View>
      </Animated.View>
      {s.phase === 'ask' && (
        <Text variant="small" muted center>
          Toca el asteroide con la respuesta correcta ✨ Tienen todo el tiempo del universo.
        </Text>
      )}
      {s.phase === 'retry' && (
        <Text variant="bodyBold" center>
          Ese era un asteroide amistoso 😊 ¡Prueba otro!
        </Text>
      )}
      {s.phase === 'right' && <YayBanner text={`${cheer(s.index)} 🚀`} sub={s.streak >= 3 ? `¡Racha de ${s.streak}! 🔥` : null} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="chispa" onNext={() => dispatch({ type: 'next' })} />}
    </View>
  );
}

export default function SpaceGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
