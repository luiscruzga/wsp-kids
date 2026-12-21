/**
 * "Escape room": Búho Lupa is locked in the library. Five locks, each one a challenge (choose, true/false,
 * complete or put in order). A wrong try gives a hint; the second time Lupa helps and the lock opens anyway.
 */
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { escapeChallenges, ESCAPE_LOCKS as LOCKS } from '../logic/extra';
import type { QuizItem } from '../logic/pool';
import { Critter, LockArt } from '../ui/Critters';
import { CoinCounter, FxStage, Sunburst, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, Pill, QuestionCard, type OptionState } from '../ui/kit';
import { OrderBoard } from './OrderBoard';
import { AskCard, optionLabel, useCoinBank, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const LOCK_COLORS = [palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum];

function Door({ open, opened, current }: { open: boolean; opened: number; current: number }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const swing = useSharedValue(0);
  useEffect(() => {
    if (open && !reduced) swing.value = withTiming(1, { duration: 900 });
  }, [open, reduced, swing]);
  const doorStyle = useAnimatedStyle(() => ({ transform: [{ perspective: 600 }, { rotateY: `${swing.value * -70}deg` }], transformOrigin: 'left center' }));
  return (
    <View style={{ height: 230, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.ink2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {open && <Sunburst size={360} color={palette.sunshine} style={{ position: 'absolute' }} />}
      {open && (
        <Animated.View entering={reduced ? undefined : ZoomIn.delay(300).springify()} style={{ position: 'absolute' }}>
          <Critter id="lupa" mood="party" size={110} react={1} />
        </Animated.View>
      )}
      <Animated.View style={[{ width: 170, height: 210, borderRadius: 14, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.tangerineDark, paddingVertical: 8, alignItems: 'center', justifyContent: 'space-around', opacity: open && reduced ? 0 : 1 }, doorStyle]}>
        {Array.from({ length: LOCKS }, (_, i) => {
          const isOpen = i < opened;
          return (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, opacity: i === current || isOpen ? 1 : 0.6, transform: [{ scale: i === current && !open ? 1.12 : 1 }] }}>
              <LockArt open={isOpen} color={LOCK_COLORS[i]!} size={30} />
              <Text variant="tiny" color={palette.paper}>
                {isOpen ? '¡Abierto!' : i === current ? '← este' : `Candado ${i + 1}`}
              </Text>
            </View>
          );
        })}
      </Animated.View>
      {!open && (
        <View style={{ position: 'absolute', right: 8, bottom: 6 }}>
          <Critter id="lupa" mood="think" size={64} react={opened} />
        </View>
      )}
    </View>
  );
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, onFinish, pace } = props;
  const fx = useFx();
  const bank = useCoinBank();
  const challenges = useMemo(() => escapeChallenges(pack, seed, missed), [pack, seed, missed]);
  const [index, setIndex] = useState(0);
  const [tries, setTries] = useState(0);
  const [removed, setRemoved] = useState<number[]>([]);
  const [status, setStatus] = useState<'ask' | 'open' | 'helped'>('ask');
  const [firstTry, setFirstTry] = useState(0);
  const [coins, setCoins] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [escaped, setEscaped] = useState(false);
  const [over, setOver] = useState(false);
  const [w, setW] = useState(320);
  const wobble = useWobble(tries);

  useFinishWhen(over, () => {
    bank(coins);
    return { score: firstTry * 150 + (challenges.length - firstTry) * 50, correct: firstTry, total: challenges.length, missedIds, questionIds: challenges.map((c) => c.item.id.replace(/#s$/, '')), coins: coins || undefined, stars: firstTry >= challenges.length ? 3 : firstTry >= challenges.length - 2 ? 2 : 1, headline: '¡Escapaste de la biblioteca! 🗝️' };
  }, onFinish);

  const c = challenges[index];
  if (!c && !escaped) return null;

  const unlock = (first: boolean) => {
    if (first) {
      learnFx.level();
      setFirstTry((n) => n + 1);
      setCoins((n) => n + 2);
      fx.burst(w / 2, 120, { emoji: '🗝️', big: true });
      fx.coins(w / 2, 120, 2);
    } else {
      learnFx.good();
      fx.burst(w / 2, 120, { emoji: '🔓' });
    }
    setStatus(first ? 'open' : 'helped');
  };
  const next = () => {
    if (index + 1 >= challenges.length) {
      setEscaped(true);
      learnFx.win();
      fx.burst(w / 2, 110, { emoji: '🎉', big: true });
    } else {
      setIndex(index + 1);
      setTries(0);
      setRemoved([]);
      setStatus('ask');
    }
  };
  const answerQuiz = (item: QuizItem, i: number) => {
    if (status !== 'ask' || paused || removed.includes(i)) return;
    if (i === item.answer) return unlock(tries === 0);
    learnFx.bad();
    if (!missedIds.includes(item.id)) setMissedIds((m) => [...m, item.id]);
    if (tries >= 1) {
      setTries(2);
      unlock(false);
      return;
    }
    // hint: remove the wrong one and another wrong option
    const others = item.options.map((_, k) => k).filter((k) => k !== item.answer && k !== i);
    setRemoved(item.kind === 'tf' ? [i] : [i, ...others.slice(0, item.options.length > 3 ? 1 : 0)]);
    setTries(1);
  };
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  return (
    <View style={{ gap: 12 }} onLayout={onLayout}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
        <Pill>
          <Text variant="small">🔒 {Math.min(index + (status === 'ask' ? 0 : 1), LOCKS)}/{challenges.length} abiertos</Text>
        </Pill>
        <View style={{ flex: 1 }} />
        <CoinCounter value={coins} />
      </View>
      <Door open={escaped} opened={index + (status === 'ask' ? 0 : 1)} current={escaped ? -1 : index} />
      {escaped ? (
        <View style={{ gap: 10 }}>
          <YayBanner text="¡La puerta se abrió! 🚪✨" sub="Lupa está libre gracias a ti" />
          <Button label="Ver resultado" size="lg" onPress={() => setOver(true)} />
        </View>
      ) : c!.kind === 'quiz' ? (
        <Animated.View key={index} style={[{ gap: 10 }, wobble]}>
          <AskCard item={c!.item} compact />
          {tries === 1 && status === 'ask' && (
            <Animated.View entering={FadeIn}>
              <Text variant="bodyBold" center>
                🦉 Pista de Lupa: saqué {c!.item.kind === 'tf' ? 'la opción que no era' : 'opciones que no eran'}. ¡Inténtalo otra vez!
              </Text>
            </Animated.View>
          )}
          <View style={{ gap: 8, flexDirection: c!.item.kind === 'tf' ? 'row' : 'column' }}>
            {c!.item.options.map((_, i) => {
              const it = c!.item as QuizItem;
              const st: OptionState = status === 'ask' ? (removed.includes(i) ? 'dim' : 'idle') : i === it.answer ? 'right' : 'dim';
              return (
                <View key={`${index}-${i}`} style={it.kind === 'tf' ? { flex: 1 } : undefined}>
                  <OptionButton compact label={optionLabel(it, i)} index={it.kind === 'tf' ? undefined : i} state={st} disabled={status !== 'ask' || removed.includes(i)} onPress={() => answerQuiz(it, i)} />
                </View>
              );
            })}
          </View>
        </Animated.View>
      ) : (
        <View key={index} style={{ gap: 10 }}>
          <QuestionCard>
            <Text variant="tiny" muted>
              CANDADO DE ORDEN
            </Text>
            <Text variant="h3">{c!.item.prompt}</Text>
          </QuestionCard>
          {status === 'ask' && <OrderBoard items={c!.item.items} letters={c!.item.letters} seed={seed + index} explanation={c!.item.explanation} advanceMs={Math.min(600, pace.advanceMs)} onDone={(first) => {
            if (!first) {
              const id = c!.item.id.replace(/#s$/, '');
              if (!missedIds.includes(id)) setMissedIds((m) => [...m, id]);
            }
            unlock(first);
          }} />}
        </View>
      )}
      {!escaped && status !== 'ask' && (
        <View style={{ gap: 10 }}>
          <YayBanner text={status === 'open' ? '¡Clic! Candado abierto 🔓' : 'Lupa te ayudó a abrirlo 🦉'} sub={c!.kind === 'quiz' && status === 'helped' ? `Era: ${optionLabel(c!.item, c!.item.answer)}${c!.item.explanation ? ` · ${c!.item.explanation}` : ''}` : null} />
          <Button label={index + 1 >= challenges.length ? '¡Abrir la puerta!' : 'Siguiente candado'} onPress={next} />
        </View>
      )}
    </View>
  );
}

export default function EscapeGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}

