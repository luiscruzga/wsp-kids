import { ArrowRight } from 'lucide-react-native';
import { useEffect, useMemo, useReducer } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { pickQuiz, quizPool } from '../logic/pool';
import { triviaInit, triviaReducer, triviaTimeLimit } from '../logic/trivia';
import { learnFx } from '../ui/fx';
import { Feedback, FloatingPoints, Hearts, OptionButton, Pill, QuestionCard, TimerBar, useShake, type OptionState } from '../ui/kit';
import { useCountdown } from '../ui/useCountdown';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const CHEERS = ['¡Bien!', '¡Genial!', '¡Eso!', '¡Crack!', '¡Súper!', '¡Bacán!'];

export default function TriviaGame({ pack, seed, paused, missed, ids, challenge, onFinish }: GameProps) {
  const reduced = useReducedMotion();
  const items = useMemo(() => pickQuiz(quizPool(pack, seed), seed, ids?.length ?? 10, { missed, ids }), [pack, seed, missed, ids]);
  const [s, dispatch] = useReducer(triviaReducer, items, (it) => triviaInit(it, challenge ? Math.max(it.length, 1) : 3));
  const item = s.items[s.index];
  const limit = item ? triviaTimeLimit(item) : 10000;
  const { remaining, elapsed } = useCountdown(limit, s.phase === 'question' && !paused, s.index, () => {
    learnFx.bad();
    dispatch({ type: 'timeout' });
  });
  const shake = useShake(s.phase === 'feedback' && s.chosen !== item?.answer ? s.index + 1 : 0);
  const lastRight = s.phase === 'feedback' && s.chosen === item?.answer;

  // right answers advance by themselves
  useEffect(() => {
    if (!lastRight || paused) return;
    const t = setTimeout(() => dispatch({ type: 'next' }), 900);
    return () => clearTimeout(t);
  }, [lastRight, paused, s.index]);

  useFinishWhen(
    s.phase === 'done',
    () => ({ score: s.score, correct: s.correct, total: Math.max(s.answered, 1), missedIds: s.missed, questionIds: s.items.map((q) => q.id), headline: s.lives <= 0 ? '¡Se acabaron las vidas!' : s.maxCombo >= 5 ? `¡Combo de ${s.maxCombo}! 🔥` : undefined }),
    onFinish,
  );

  if (!item) return null;
  const answer = (i: number) => {
    if (s.phase !== 'question') return;
    if (i === item.answer) learnFx.good();
    else learnFx.bad();
    dispatch({ type: 'answer', choice: i, ms: elapsed });
  };
  const stateFor = (i: number): OptionState => {
    if (s.phase !== 'feedback') return 'idle';
    if (i === item.answer) return 'right';
    if (i === s.chosen) return 'wrong';
    return 'dim';
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {!challenge && <Hearts value={s.lives} max={3} />}
        <Pill>
          <Text variant="small">
            {s.index + 1}/{s.items.length}
          </Text>
        </Pill>
        {s.combo >= 2 && (
          <Pill color={palette.sunshine}>
            <Text variant="small" color={palette.ink}>
              🔥 x{s.combo}
            </Text>
          </Pill>
        )}
        <View style={{ flex: 1 }} />
        <View>
          <Pill color={palette.mint}>
            <Text variant="bodyBold" color={palette.ink}>
              {s.score} pts
            </Text>
          </Pill>
          {lastRight && <FloatingPoints key={s.index} points={s.lastPoints} />}
        </View>
      </View>
      <TimerBar remaining={s.phase === 'question' ? remaining : 0} total={limit} />
      <Animated.View key={s.index} entering={reduced ? undefined : FadeInDown.springify().damping(16)} style={[{ gap: 12 }, shake]}>
        <QuestionCard>
          {item.kind === 'tf' && (
            <Text variant="tiny" muted>
              ¿VERDADERO O FALSO?
            </Text>
          )}
          <Text variant="h2">{item.prompt}</Text>
        </QuestionCard>
        <View style={{ gap: 10, flexDirection: item.kind === 'tf' ? 'row' : 'column' }}>
          {item.options.map((o, i) => (
            <View key={`${s.index}-${i}`} style={item.kind === 'tf' ? { flex: 1 } : undefined}>
              <OptionButton label={item.kind === 'tf' ? (i === 0 ? '👍 Verdadero' : '👎 Falso') : o} index={item.kind === 'tf' ? undefined : i} state={stateFor(i)} onPress={() => answer(i)} disabled={s.phase !== 'question'} />
            </View>
          ))}
        </View>
      </Animated.View>
      {s.phase === 'feedback' &&
        (lastRight ? (
          <Feedback ok text={CHEERS[s.index % CHEERS.length]!} sub={s.combo >= 3 ? `¡Racha de ${s.combo}!` : null} />
        ) : (
          <View style={{ gap: 10 }}>
            <Feedback ok={false} text={s.chosen === -1 ? '⏰ ¡Se acabó el tiempo!' : 'Casi… la respuesta es:'} sub={`${item.options[item.answer]}${item.explanation ? ` · ${item.explanation}` : ''}`} />
            <Button label={s.lives <= 0 || s.index + 1 >= s.items.length ? 'Ver resultado' : 'Seguir'} iconRight={ArrowRight} onPress={() => dispatch({ type: 'next' })} />
          </View>
        ))}
    </View>
  );
}
