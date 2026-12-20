import { Eye } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FlipInEasyX, useReducedMotion } from 'react-native-reanimated';

import { Button, SkeletonCard, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { boxCounts, boxOf, dueCards, flashcardsFor, grade, type Flashcard, type LeitnerData } from '../logic/leitner';
import { getLeitner, setLeitner } from '../store';
import { learnFx } from '../ui/fx';
import { Pill, ProgressBar } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const SESSION = 12;
const BOX_LABEL = ['Nuevas', 'Aprendiendo', 'Bien', 'Muy bien', '¡Dominadas!'];

export default function CardsGame({ pack, seed, onFinish }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const cards = useMemo(() => flashcardsFor(pack), [pack]);
  const [data, setData] = useState<LeitnerData | null>(null);
  const [queue, setQueue] = useState<Flashcard[]>([]);
  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [knew, setKnew] = useState(0);
  const [missed, setMissed] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    getLeitner(pack.id).then((d) => {
      if (!alive) return;
      setData(d);
      setQueue(dueCards(cards, d, SESSION, seed));
    });
    return () => {
      alive = false;
    };
  }, [cards, pack.id, seed]);

  useFinishWhen(done, () => ({ score: knew * 50, correct: knew, total: Math.max(1, queue.length), missedIds: missed, headline: knew === queue.length ? '¡Te las sabías todas! 🧠' : 'Las que repasaste volverán pronto 🔁' }), onFinish);

  if (!data) return <SkeletonCard height={260} />;
  const card = queue[index];
  if (!card) return null;
  const counts = boxCounts(cards, data);

  const answer = (k: boolean) => {
    if (k) learnFx.good();
    else learnFx.tap();
    let next = grade(data, card.id, k);
    if (k) setKnew((n) => n + 1);
    else setMissed((m) => [...m, card.id]);
    const last = index + 1 >= queue.length;
    if (last) next = { ...next, session: next.session + 1 };
    setData(next);
    setLeitner(pack.id, next).catch(() => {});
    setFlipped(false);
    if (last) setDone(true);
    else setIndex(index + 1);
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pill>
          <Text variant="small">
            {index + 1}/{queue.length}
          </Text>
        </Pill>
        <ProgressBar value={index / queue.length} style={{ flex: 1 }} />
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {counts.map((n, i) => (
          <Pill key={i} color={candy[i % candy.length]}>
            <Text variant="tiny" color={palette.ink}>
              {BOX_LABEL[i]}: {n}
            </Text>
          </Pill>
        ))}
      </View>
      <Pressable onPress={() => setFlipped((f) => !f)} accessibilityRole="button" accessibilityLabel={flipped ? `Respuesta: ${card.back}` : `Pregunta: ${card.front}. Toca para ver la respuesta`}>
        <Animated.View
          key={`${index}-${flipped}`}
          entering={reduced ? undefined : FlipInEasyX.duration(260)}
          style={{ minHeight: 240, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: flipped ? palette.sunshine : theme.colors.surface, padding: 22, alignItems: 'center', justifyContent: 'center', gap: 10, boxShadow: `5px 5px 0px ${theme.colors.shadow}` }}
        >
          <Text variant="tiny" color={flipped ? palette.ink : theme.colors.textMuted}>
            {flipped ? 'RESPUESTA' : `CAJA ${boxOf(data, card.id)} · TOCA PARA GIRAR`}
          </Text>
          <Text variant={flipped ? 'h2' : 'h2'} center color={flipped ? palette.ink : undefined}>
            {flipped ? card.back : card.front}
          </Text>
          {flipped && card.note && (
            <Text variant="small" center color={palette.ink}>
              {card.note}
            </Text>
          )}
        </Animated.View>
      </Pressable>
      {flipped ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="😅 Repasar" variant="secondary" size="lg" onPress={() => answer(false)} style={{ flex: 1 }} />
          <Button label="😎 ¡Lo sabía!" variant="mint" size="lg" onPress={() => answer(true)} style={{ flex: 1 }} />
        </View>
      ) : (
        <Button label="Ver respuesta" icon={Eye} size="lg" onPress={() => setFlipped(true)} />
      )}
      <Text variant="small" muted center>
        Si la sabías, la tarjeta sube de caja y aparece menos. Si no, vuelve pronto.
      </Text>
    </View>
  );
}
