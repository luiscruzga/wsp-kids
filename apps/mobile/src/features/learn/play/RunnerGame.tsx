/** "Salta la puerta": Saltarín runs towards gates; pick the gate with the right answer and he jumps through. */
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
// Tap targets that move with animations use gesture-handler's Pressable: it hit-tests the real native view,
// so taps still land with Reanimated's synchronous UI-prop updates on Android (see docs/performance.md).
import { Pressable } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { pickRun } from '../logic/run';
import { Critter } from '../ui/Critters';
import { FxStage, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { AskCard, cheer, GameHud, OopsCard, optionLabel, runOutcome, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const LANE_H = 64;
const BUNNY = 64;

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, ids, onFinish, pace } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const bank = useCoinBank();
  const items = useMemo(() => pickRun(pack, seed, ids?.length ?? 10, { missed, ids, maxOptions: 4 }), [pack, seed, missed, ids]);
  const { s, dispatch, item, mood, last } = useRun(items, pace, paused);
  const [w, setW] = useState(320);
  const [offY, setOffY] = useState(0);
  const [lane, setLane] = useState<number | null>(null);
  const gateX = useSharedValue(400);
  const bunnyY = useSharedValue(0);
  const hop = useSharedValue(0);
  const ground = useSharedValue(0);
  const wobble = useWobble(s.phase === 'wrong' ? s.index + 1 : 0);
  const lanes = item?.options.length ?? 2;
  const sceneH = lanes * LANE_H + 24;
  const waitX = Math.max(BUNNY + 70, w * 0.42);

  // gates come in, then wait for the kid (never run over them)
  useEffect(() => {
    if (!item) return;
    setLane(null);
    bunnyY.set(withTiming(((lanes - 1) / 2) * LANE_H, { duration: 250 }));
    gateX.set(w + 20);
    gateX.set(withDelay(reduced ? 0 : 250, withTiming(waitX, { duration: reduced ? 0 : Math.round(1800 / pace.motion), easing: Easing.out(Easing.cubic) })));
  }, [s.index, w]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (reduced) return;
    ground.set(withRepeat(withTiming(1, { duration: Math.round(1200 / pace.motion), easing: Easing.linear }), -1));
  }, [ground, pace.motion, reduced]);

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins);
    return runOutcome(s, { headline: s.best >= 5 ? `¡Saltaste ${s.best} puertas seguidas! 🐰` : undefined });
  }, onFinish);

  const pick = (i: number) => {
    if (!item || s.phase !== 'ask' || paused || lane !== null) return;
    learnFx.tap();
    setLane(i);
    bunnyY.set(withTiming(i * LANE_H, { duration: 200 }));
    const right = i === item.answer;
    gateX.set(withTiming(BUNNY + 24, { duration: reduced ? 0 : 420, easing: Easing.in(Easing.quad) }));
    if (right && !reduced) hop.set(withDelay(260, withSequence(withTiming(1, { duration: 200 }), withTiming(0, { duration: 260 }))));
    setTimeout(() => {
      const y = offY + 12 + i * LANE_H + LANE_H / 2;
      if (right) {
        const streak = s.streak + 1;
        if (streak >= 3) learnFx.streak();
        else learnFx.good();
        fx.burst(BUNNY + 40, y, { emoji: streak >= 3 ? '🔥' : '⭐', big: streak >= 3 });
        fx.coins(BUNNY + 40, y, streak >= 3 ? 2 : 1);
        fx.text(w / 2, y - 10, `+${100 + Math.min(s.streak, 5) * 10}`);
      } else {
        learnFx.bad();
        gateX.set(withTiming(waitX, { duration: 300 }));
      }
      dispatch({ type: 'answer', choice: i });
    }, reduced ? 0 : 460);
  };

  const gateStyle = useAnimatedStyle(() => ({ transform: [{ translateX: gateX.value }] }));
  const bunnyStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bunnyY.value - hop.value * 40 }, { rotate: `${hop.value * -20}deg` }] }));
  const groundStyle = useAnimatedStyle(() => ({ transform: [{ translateX: -ground.value * 40 }] }));
  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setOffY(e.nativeEvent.layout.y);
  };
  if (!item) return null;
  const gateW = Math.max(120, w - waitX - 12);

  return (
    <View style={{ gap: 12 }}>
      <GameHud index={s.index} total={s.items.length} streak={s.streak} coins={s.coins} />
      <AskCard item={item} compact />
      <Animated.View onLayout={onLayout} style={[{ height: sceneH, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sky, overflow: 'hidden' }, wobble]}>
        {/* scrolling grass stripes */}
        <Animated.View style={[{ position: 'absolute', left: 0, right: -40, bottom: 0, height: 14, flexDirection: 'row' }, groundStyle]}>
          {Array.from({ length: Math.ceil(w / 20) + 4 }, (_, i) => (
            <View key={i} style={{ width: 20, height: 14, backgroundColor: i % 2 ? palette.lime : palette.mint }} />
          ))}
        </Animated.View>
        {Array.from({ length: lanes }, (_, i) => (
          <View key={i} style={{ position: 'absolute', left: 0, right: 0, top: 12 + i * LANE_H + LANE_H - 4, height: 2, backgroundColor: palette.paper, opacity: 0.5 }} />
        ))}
        <Animated.View style={[{ position: 'absolute', left: 8, top: 12 + (LANE_H - BUNNY) / 2 }, bunnyStyle]}>
          <Critter id="saltarin" mood={mood} size={BUNNY} react={`${s.index}-${s.phase}`} />
        </Animated.View>
        <Animated.View style={[{ position: 'absolute', top: 12, left: 0 }, gateStyle]}>
          {item.options.map((_, i) => {
            const st = s.phase === 'ask' || s.phase === 'retry' ? (lane === i ? 'pick' : 'idle') : i === item.answer ? 'right' : i === s.chosen ? 'wrong' : 'dim';
            const bg = st === 'right' ? palette.mint : st === 'wrong' ? palette.sand : candy[i % candy.length];
            return (
              <Pressable key={i} accessibilityRole="button" accessibilityLabel={`Puerta: ${optionLabel(item, i)}`} disabled={s.phase !== 'ask'} onPress={() => pick(i)} style={({ pressed }) => ({ height: LANE_H, justifyContent: 'center', transform: [{ scale: pressed ? 0.96 : 1 }], opacity: st === 'dim' ? 0.4 : 1 })}>
                <View style={{ width: gateW, minHeight: LANE_H - 12, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: bg, boxShadow: `3px 3px 0px ${palette.ink}` }}>
                  <View style={{ width: 8, alignSelf: 'stretch', marginVertical: 6, borderRadius: 4, backgroundColor: palette.ink, opacity: 0.25 }} />
                  <Text variant={optionLabel(item, i).length > 26 ? 'small' : 'bodyBold'} color={palette.ink} numberOfLines={2} style={{ flex: 1 }}>
                    {optionLabel(item, i)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </Animated.View>
      </Animated.View>
      {s.phase === 'ask' && lane === null && (
        <Text variant="small" muted center>
          Toca la puerta con la respuesta correcta 👆 ¡Sin apuro!
        </Text>
      )}
      {s.phase === 'right' && <YayBanner text={cheer(s.index)} sub={s.streak >= 3 ? `¡Racha de ${s.streak}! 🔥` : null} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="saltarin" onNext={() => dispatch({ type: 'next' })} />}
    </View>
  );
}

export default function RunnerGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
