import { ArrowRight, BookOpen, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { AppModal, Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { orderPool, questionToQuiz, shuffleOptions, type OrderItem, type QuizItem } from '../logic/pool';
import { Rng } from '../rng';
import { learnFx } from '../ui/fx';
import { Feedback, OptionButton, Pill, QuestionCard, type OptionState } from '../ui/kit';
import { OrderBoard } from './OrderBoard';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const SECTIONS: { topic: string; title: string; emoji: string }[] = [
  { topic: 'personajes', title: 'Los personajes', emoji: '🧑‍🤝‍🧑' },
  { topic: 'lugar', title: 'El lugar', emoji: '📍' },
  { topic: 'hechos', title: 'Los hechos', emoji: '📜' },
  { topic: 'quien-lo-dijo', title: '¿Quién lo dijo?', emoji: '💬' },
];

type Step = { kind: 'quiz'; item: QuizItem; section: string } | { kind: 'order'; item: OrderItem; section: string };

export default function DetectiveGame({ pack, seed, onFinish, me }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const steps = useMemo<Step[]>(() => {
    const rng = new Rng(seed);
    const quiz = pack.questions.map(questionToQuiz).filter((q): q is QuizItem => !!q);
    const out: Step[] = [];
    const used = new Set<string>();
    for (const sec of SECTIONS) {
      const group = rng.shuffle(quiz.filter((q) => (q.topic ?? '').toLowerCase() === sec.topic)).slice(0, sec.topic === 'hechos' ? 3 : 2);
      group.forEach((q) => {
        used.add(q.id);
        out.push({ kind: 'quiz', item: shuffleOptions(q, rng), section: sec.title });
      });
    }
    // packs without topics: just take some questions
    const rest = rng.shuffle(quiz.filter((q) => !used.has(q.id)));
    while (out.length < 7 && rest.length) out.push({ kind: 'quiz', item: shuffleOptions(rest.shift()!, rng), section: 'Más pistas' });
    const ord = orderPool(pack, false)[0];
    if (ord) out.push({ kind: 'order', item: ord, section: 'La línea del tiempo' });
    return out;
  }, [pack, seed]);

  const [started, setStarted] = useState(false);
  const [read, setRead] = useState(false);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [clues, setClues] = useState<string[]>([]);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [done, setDone] = useState(false);
  const step = steps[index];
  const total = steps.length;

  useFinishWhen(
    done,
    () => ({
      score: clues.length * 120,
      correct: clues.length,
      total,
      missedIds,
      headline: clues.length / Math.max(1, total) >= 0.6 ? '¡Caso resuelto, detective! 🕵️' : 'Caso archivado… ¡vuelve a investigar!',
    }),
    onFinish,
  );

  const advance = () => {
    setChosen(null);
    if (index + 1 >= total) setDone(true);
    else setIndex(index + 1);
  };

  if (!started) {
    return (
      <View style={{ gap: 14, alignItems: 'center' }}>
        <Text style={{ fontSize: 64, lineHeight: 74 }}>🕵️</Text>
        <Text variant="h1" center>
          Caso: {pack.title}
        </Text>
        <Text center muted style={{ maxWidth: 440 }}>
          Detective {me?.displayName?.split(' ')[0] ?? 'Pandi'}, este libro esconde {total} pistas. Responde bien para encontrarlas y resolver el caso.
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {!!pack.summary && <Button label="Leer primero" icon={BookOpen} variant="secondary" onPress={() => setRead(true)} />}
          <Button label="¡Investigar!" icon={Search} size="lg" onPress={() => setStarted(true)} />
        </View>
        <AppModal visible={read} onClose={() => setRead(false)} title={pack.title} maxWidth={640}>
          <Text style={{ lineHeight: 26 }}>{pack.summary}</Text>
          <Button label="¡A investigar!" icon={Search} onPress={() => { setRead(false); setStarted(true); }} />
        </AppModal>
      </View>
    );
  }
  if (!step) return null;

  const stateFor = (i: number): OptionState => {
    if (chosen === null || step.kind !== 'quiz') return 'idle';
    if (i === step.item.answer) return 'right';
    if (i === chosen) return 'wrong';
    return 'dim';
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pill color={palette.sunshine}>
          <Text variant="small" color={palette.ink}>
            🔍 Pistas {clues.length}/{total}
          </Text>
        </Pill>
        <Text variant="small" muted style={{ flex: 1 }} numberOfLines={1}>
          {step.section}
        </Text>
      </View>
      {!!clues.length && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {clues.map((c, i) => (
            <Animated.View key={`${c}-${i}`} entering={reduced ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)} style={{ maxWidth: 180, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, transform: [{ rotate: i % 2 ? '2deg' : '-2deg' }] }}>
              <Text variant="tiny" color={palette.ink} numberOfLines={2}>
                📌 {c}
              </Text>
            </Animated.View>
          ))}
        </ScrollView>
      )}
      <Animated.View key={index} entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ gap: 12 }}>
        {step.kind === 'quiz' ? (
          <>
            <QuestionCard color={palette.cream}>
              <Text variant="h3" color={palette.ink}>
                {step.item.prompt}
              </Text>
            </QuestionCard>
            <View style={{ gap: 8 }}>
              {step.item.options.map((o, i) => (
                <OptionButton
                  key={i}
                  label={step.item.kind === 'tf' ? (i === 0 ? '👍 Verdadero' : '👎 Falso') : o}
                  index={step.item.kind === 'tf' ? undefined : i}
                  state={stateFor(i)}
                  disabled={chosen !== null}
                  onPress={() => {
                    setChosen(i);
                    if (i === step.item.answer) {
                      learnFx.good();
                      setClues((c) => [...c, step.item.options[step.item.answer]!]);
                    } else {
                      learnFx.bad();
                      setMissedIds((m) => [...m, step.item.id]);
                    }
                  }}
                />
              ))}
            </View>
            {chosen !== null && (
              <View style={{ gap: 10 }}>
                {chosen === step.item.answer ? <Feedback ok text="¡Pista encontrada! 📌" sub={step.item.explanation} /> : <Feedback ok={false} text="Esa pista no era…" sub={`Era: ${step.item.options[step.item.answer]}${step.item.explanation ? ` · ${step.item.explanation}` : ''}`} />}
                <Button label={index + 1 >= total ? 'Resolver el caso' : 'Siguiente pista'} iconRight={ArrowRight} onPress={advance} />
              </View>
            )}
          </>
        ) : (
          <>
            <QuestionCard color={palette.cream}>
              <Text variant="h3" color={palette.ink}>
                {step.item.prompt}
              </Text>
            </QuestionCard>
            <OrderBoard
              items={step.item.items}
              seed={seed + index}
              explanation={step.item.explanation}
              onDone={(ok) => {
                if (ok) setClues((c) => [...c, 'La línea del tiempo']);
                else setMissedIds((m) => [...m, step.item.id]);
                advance();
              }}
            />
          </>
        )}
      </Animated.View>
    </View>
  );
}
