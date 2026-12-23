/**
 * "Mira y escucha" (English): Miss Lulú shows a picture and you pick the English word.
 * Where the device can speak (web), some rounds are "listen and pick the picture" 🔊.
 */
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { pictureRounds, type PictureRound as Round } from '../logic/extra';
import { Critter } from '../ui/Critters';
import { FxStage, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { canSpeak, speak } from '../ui/speak';
import { cheer, GameHud, OopsCard, runOutcome, SpeakButton, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, onFinish, pace } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const bank = useCoinBank();
  const rounds = useMemo(() => pictureRounds(pack.vocabulary, seed, 10, canSpeak, missed), [pack.vocabulary, seed, missed]);
  const { s, dispatch, mood, last } = useRun(rounds, pace, paused, { retry: true, maxTries: 2 });
  const item = s.items[s.index] as Round | undefined;
  const [w, setW] = useState(320);
  const wobble = useWobble(s.phase === 'retry' || s.phase === 'wrong' ? `${s.index}-${s.tries}` : 0);

  useEffect(() => {
    if (item?.mode === 'listen' && s.phase === 'ask') speak(item.word, 'en-US');
  }, [item, s.phase]);

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins);
    return runOutcome(s, { headline: s.firstTry >= 9 ? 'Excellent! 🌟' : s.firstTry >= 6 ? 'Great job! 🎉' : 'Good try! 💪' });
  }, onFinish);
  if (!item) return null;

  const tap = (i: number) => {
    if ((s.phase !== 'ask' && s.phase !== 'retry') || paused || s.removed.includes(i)) return;
    if (i === item.answer) {
      const st = s.tries === 0 ? s.streak + 1 : 0;
      if (st >= 3) learnFx.streak();
      else learnFx.good();
      fx.burst(w / 2, 170, { emoji: item.pic ?? '⭐', big: st >= 3 });
      if (s.tries === 0) fx.coins(w / 2, 170, st >= 3 ? 2 : 1);
      speak(item.word, 'en-US');
    } else learnFx.bad();
    dispatch({ type: 'answer', choice: i });
  };
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const twoCols = item.options.every((o) => o.length <= 16);

  return (
    <View style={{ gap: 12 }} onLayout={onLayout}>
      <GameHud index={s.index} total={s.items.length} streak={s.streak} coins={s.coins} />
      <Animated.View key={s.index} entering={reduced ? undefined : FadeInDown.springify().damping(15).stiffness(220).mass(1)} style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.mint, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Critter id="teacher" mood={mood} size={78} react={`${s.index}-${s.phase}-${s.tries}`} />
        <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
          {item.mode === 'listen' ? (
            <>
              <SpeakButton text={item.word} lang="en-US" size={72} />
              <Text variant="bodyBold" color={palette.ink} center>
                Toca 🔊 para escuchar otra vez
              </Text>
            </>
          ) : item.pic ? (
            <>
              <Text style={{ fontSize: 76, lineHeight: 90 }}>{item.pic}</Text>
              <Text variant="bodyBold" color={palette.ink}>
                What is this?
              </Text>
            </>
          ) : (
            <Text variant="h2" color={palette.ink} center>
              {item.prompt}
            </Text>
          )}
        </View>
      </Animated.View>
      <Animated.View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, wobble]}>
        {item.options.map((o, i) => {
          const gone = s.removed.includes(i);
          const right = s.phase === 'right' && i === item.answer;
          const reveal = s.phase === 'wrong' && i === item.answer;
          return (
            <Pressable key={`${s.index}-${i}`} accessibilityRole="button" accessibilityLabel={o} disabled={gone || (s.phase !== 'ask' && s.phase !== 'retry')} onPress={() => tap(i)} style={({ pressed }) => ({ width: twoCols ? '48%' : '100%', flexGrow: 1, opacity: gone ? 0.35 : 1, transform: [{ translateY: pressed ? 2 : 0 }] })}>
              <View style={{ minHeight: item.mode === 'listen' ? 86 : 62, alignItems: 'center', justifyContent: 'center', padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: right || reveal ? palette.mint : gone ? theme.colors.surfaceAlt : candy[i % candy.length], boxShadow: gone ? undefined : `3px 3px 0px ${theme.colors.shadow}` }}>
                <Text variant={item.mode === 'listen' ? 'h3' : 'h2'} color={palette.ink} center>
                  {o}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </Animated.View>
      {s.phase === 'retry' && (
        <Text variant="bodyBold" center>
          Almost! Try again 🙂
        </Text>
      )}
      {s.phase === 'right' && <YayBanner text={`${cheer(s.index)} ${item.word}`} sub={item.es} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="teacher" onNext={() => dispatch({ type: 'next' })} />}
    </View>
  );
}

export default function PictureWordGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
