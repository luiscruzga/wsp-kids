import { Play } from 'lucide-react-native';
import { useEffect, useMemo, useReducer, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { duelInit, duelReducer, duelWinner, type DuelState } from '../logic/duel';
import { pickQuiz, quizPool } from '../logic/pool';
import { learnFx } from '../ui/fx';
import { TimerBar } from '../ui/kit';
import { useCountdown } from '../ui/useCountdown';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const ROUNDS = 9;
const PLAYERS = [
  { name: 'Azul', color: palette.sky, emoji: '🐳' },
  { name: 'Naranja', color: palette.tangerine, emoji: '🦊' },
] as const;

function Half({ s, player, onBuzz, rotated }: { s: DuelState; player: 0 | 1; onBuzz: (choice: number) => void; rotated: boolean }) {
  const { theme } = useTheme();
  const item = s.items[s.index]!;
  const p = PLAYERS[player];
  const locked = s.locked[player];
  const reveal = s.phase === 'reveal';
  const myPick = s.picks[player];
  return (
    <View style={{ flex: 1, transform: rotated ? [{ rotate: '180deg' }] : undefined, backgroundColor: p.color, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, padding: 12, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 22, lineHeight: 28 }}>{p.emoji}</Text>
        <Text variant="bodyBold" color={palette.ink} style={{ flex: 1 }}>
          {p.name}
        </Text>
        <View style={{ paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper }}>
          <Text variant="h3" color={palette.ink}>
            {s.scores[player]}
          </Text>
        </View>
      </View>
      <Text variant="bodyBold" color={palette.ink} numberOfLines={4}>
        {item.prompt}
      </Text>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignContent: 'flex-end' }}>
        {item.options.map((o, i) => {
          const right = reveal && i === item.answer;
          const wrong = myPick === i && i !== item.answer;
          return (
            <Pressable
              key={i}
              disabled={locked || reveal}
              onPress={() => onBuzz(i)}
              accessibilityRole="button"
              accessibilityLabel={`${p.name}: ${o}`}
              style={({ pressed }) => ({ width: '48%', flexGrow: 1, transform: [{ scale: pressed ? 0.96 : 1 }] })}
            >
              <View style={{ minHeight: 52, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: right ? palette.mint : wrong ? palette.danger : palette.paper, opacity: locked && !wrong ? 0.5 : 1 }}>
                <Text variant="small" color={wrong ? palette.paper : palette.ink} center numberOfLines={3}>
                  {item.kind === 'tf' ? (i === 0 ? '👍 Verdadero' : '👎 Falso') : o}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      {reveal && s.winner === player && (
        <Text variant="bodyBold" color={palette.ink} center>
          ¡Punto para ti! ⚡
        </Text>
      )}
      {locked && !reveal && (
        <Text variant="small" color={palette.ink} center>
          ¡Ups! Espera la próxima 🙈
        </Text>
      )}
    </View>
  );
}

export default function DuelGame({ pack, seed, paused, onFinish, pace }: GameProps) {
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const rotate = width < 768;
  const items = useMemo(() => pickQuiz(quizPool(pack, seed), seed, ROUNDS, {}), [pack, seed]);
  const [s, dispatch] = useReducer(duelReducer, items, duelInit);
  const [started, setStarted] = useState(false);
  const item = s.items[s.index];
  // 2 players need a clock, but Tranquilo/Normal give a lot more time
  const limit = Math.round(15000 * pace.hardTimerScale);
  const { remaining } = useCountdown(limit, started && s.phase === 'question' && !paused, s.index, () => dispatch({ type: 'timeout' }));

  useEffect(() => {
    if (s.phase !== 'reveal' || paused) return;
    const t = setTimeout(() => dispatch({ type: 'next' }), 1600 + pace.advanceMs);
    return () => clearTimeout(t);
  }, [s.phase, s.index, paused, pace.advanceMs]);

  useFinishWhen(
    s.phase === 'done',
    () => {
      const w = duelWinner(s);
      return { score: Math.max(...s.scores) * 100, correct: s.scores[0] + s.scores[1], total: s.items.length, missedIds: [], stars: 3, headline: w === 'tie' ? `¡Empate ${s.scores[0]} a ${s.scores[1]}! 🤝` : `¡Ganó ${PLAYERS[w].name} ${PLAYERS[w].emoji}! ${s.scores[w]} a ${s.scores[w === 0 ? 1 : 0]}` };
    },
    onFinish,
  );

  if (!item) return null;
  if (!started) {
    return (
      <View style={{ gap: 14, alignItems: 'center', paddingTop: 12 }}>
        <Text style={{ fontSize: 64, lineHeight: 74 }}>🤺</Text>
        <Text variant="h1" center>
          Duelo de {ROUNDS} preguntas
        </Text>
        <Text center muted style={{ maxWidth: 420 }}>
          {rotate ? 'Pongan el teléfono sobre la mesa: Azul juega abajo y Naranja arriba.' : 'Azul juega a la izquierda y Naranja a la derecha.'} ¡El primero que responde bien gana el punto! Si te equivocas, esperas la siguiente.
        </Text>
        <Button label="¡Empezar!" icon={Play} size="lg" onPress={() => setStarted(true)} />
      </View>
    );
  }

  const buzz = (player: 0 | 1) => (choice: number) => {
    if (choice === item.answer) learnFx.win();
    else learnFx.bad();
    dispatch({ type: 'buzz', player, choice });
  };

  const center = (
    <View style={{ gap: 6, paddingVertical: 6, paddingHorizontal: rotate ? 0 : 6, width: rotate ? '100%' : 120, justifyContent: 'center' }}>
      <Text variant="tiny" center muted>
        RONDA {s.index + 1}/{s.items.length}
      </Text>
      <TimerBar remaining={s.phase === 'question' ? remaining : 0} total={limit} />
      {s.phase === 'reveal' && s.winner === null && (
        <Text variant="small" center>
          Nadie acertó: era “{item.options[item.answer]}”
        </Text>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1, flexDirection: rotate ? 'column' : 'row', gap: 8, backgroundColor: theme.colors.bg }}>
      {rotate ? <Half s={s} player={1} rotated onBuzz={buzz(1)} /> : <Half s={s} player={0} rotated={false} onBuzz={buzz(0)} />}
      {center}
      {rotate ? <Half s={s} player={0} rotated={false} onBuzz={buzz(0)} /> : <Half s={s} player={1} rotated={false} onBuzz={buzz(1)} />}
    </View>
  );
}
