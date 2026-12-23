import { useMemo, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { orderPool } from '../logic/pool';
import { Rng } from '../rng';
import { Pill, ProgressBar, QuestionCard } from '../ui/kit';
import { OrderBoard } from './OrderBoard';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const ROUNDS = 5;

export default function OrderGame({ pack, seed, missed, onFinish, pace }: GameProps) {
  const reduced = useReducedMotion();
  const rounds = useMemo(() => {
    const rng = new Rng(seed);
    const pool = orderPool(pack);
    const miss = new Set(missed);
    const real = rng.shuffle(pool.filter((o) => !o.letters));
    const words = rng.shuffle(pool.filter((o) => o.letters));
    const prioritized = [...real.filter((o) => miss.has(o.id)), ...real.filter((o) => !miss.has(o.id))];
    // mostly real "order" questions, topped up with word scrambles
    return [...prioritized.slice(0, Math.max(3, ROUNDS - words.length)), ...words].slice(0, ROUNDS);
  }, [pack, seed, missed]);
  const [index, setIndex] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [score, setScore] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const round = rounds[index];

  useFinishWhen(done, () => ({ score, correct, total: rounds.length, missedIds }), onFinish);
  if (!round) return null;

  const onDone = (firstTry: boolean) => {
    if (firstTry) {
      setCorrect((c) => c + 1);
      setScore((s) => s + 100 + round.items.length * 10);
    } else {
      setMissedIds((m) => [...m, round.id.replace(/#s$/, '')]);
    }
    if (index + 1 >= rounds.length) setDone(true);
    else setIndex(index + 1);
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pill>
          <Text variant="small">
            {index + 1}/{rounds.length}
          </Text>
        </Pill>
        <ProgressBar value={index / rounds.length} style={{ flex: 1 }} />
        <Pill color={palette.mint}>
          <Text variant="small" color={palette.ink}>
            {score} pts
          </Text>
        </Pill>
      </View>
      <Animated.View key={index} entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ gap: 14 }}>
        <QuestionCard>
          <Text variant="tiny" muted>
            {round.letters ? 'ORDENA LAS LETRAS' : 'ORDENA'}
          </Text>
          <Text variant="h3">{round.prompt}</Text>
        </QuestionCard>
        <OrderBoard key={round.id} items={round.items} letters={round.letters} seed={seed + index} explanation={round.explanation} advanceMs={pace.advanceMs} onDone={onDone} />
      </Animated.View>
    </View>
  );
}
