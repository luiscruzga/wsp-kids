import { ArrowRight } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring } from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { wordPool } from '../logic/pool';
import { HANGMAN_KEYS, HANGMAN_LIVES, hangmanGuess, hangmanInit, hangmanLost, hangmanSolved, type HangmanRound } from '../logic/tiles';
import { Rng } from '../rng';
import { learnFx } from '../ui/fx';
import { Feedback, Pill, QuestionCard } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const ROUNDS = 4;

function Balloon({ wrong, popped }: { wrong: number; popped: boolean }) {
  const reduced = useReducedMotion();
  const scale = popped ? 0.35 : 1 - (wrong / HANGMAN_LIVES) * 0.5;
  const style = useAnimatedStyle(() => ({ transform: [{ scale: reduced ? scale : withSpring(scale, { damping: 10, stiffness: 200, mass: 1 }) }] }));
  const color = popped ? palette.sand : wrong >= 4 ? palette.danger : wrong >= 2 ? palette.sunshine : palette.bubblegum;
  return (
    <View style={{ height: 170, alignItems: 'center', justifyContent: 'flex-end' }} accessibilityLabel={`Globo: quedan ${HANGMAN_LIVES - wrong} intentos`}>
      <Animated.View style={[{ alignItems: 'center' }, style]}>
        <Svg width={120} height={150} viewBox="0 0 120 150">
          {popped ? (
            <Path d="M30 60 Q45 40 60 58 Q75 40 90 62 Q80 80 60 78 Q40 84 30 60 Z" fill={color} stroke={palette.ink} strokeWidth={3} />
          ) : (
            <>
              <Ellipse cx={60} cy={55} rx={46} ry={52} fill={color} stroke={palette.ink} strokeWidth={3} />
              <Ellipse cx={42} cy={36} rx={9} ry={14} fill={palette.paper} opacity={0.6} />
              <Path d="M54 106 L66 106 L60 114 Z" fill={color} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
            </>
          )}
          <Path d="M60 114 Q52 128 62 136 Q70 144 60 150" stroke={palette.ink} strokeWidth={2.5} fill="none" />
        </Svg>
      </Animated.View>
    </View>
  );
}

export default function HangmanGame({ pack, seed, missed, onFinish }: GameProps) {
  const { theme } = useTheme();
  const words = useMemo(() => {
    const rng = new Rng(seed);
    const pool = wordPool(pack);
    const miss = new Set(missed);
    return [...rng.shuffle(pool.filter((w) => miss.has(w.id))), ...rng.shuffle(pool.filter((w) => !miss.has(w.id)))].slice(0, ROUNDS);
  }, [pack, seed, missed]);
  const [index, setIndex] = useState(0);
  const word = words[index];
  const [round, setRound] = useState<HangmanRound | null>(() => (words[0] ? hangmanInit(words[0].word) : null));
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [done, setDone] = useState(false);

  useFinishWhen(done, () => ({ score, correct, total: words.length, missedIds }), onFinish);
  if (!word || !round) return null;
  const solved = hangmanSolved(round);
  const lost = hangmanLost(round);
  const over = solved || lost;

  const guess = (ch: string) => {
    if (over) return;
    const next = hangmanGuess(round, ch);
    setRound(next);
    if (next.wrong > round.wrong) learnFx.bad();
    else learnFx.tap();
    if (hangmanSolved(next)) {
      learnFx.win();
      setCorrect((c) => c + 1);
      setScore((s) => s + 60 + (HANGMAN_LIVES - next.wrong) * 20);
    } else if (hangmanLost(next)) {
      setMissedIds((m) => [...m, word.id]);
    }
  };
  const next = () => {
    if (index + 1 >= words.length) return setDone(true);
    setIndex(index + 1);
    setRound(hangmanInit(words[index + 1]!.word));
  };

  const shownWord = [...word.word.toUpperCase()];

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pill>
          <Text variant="small">
            Palabra {index + 1}/{words.length}
          </Text>
        </Pill>
        <View style={{ flex: 1 }} />
        <Pill color={palette.mint}>
          <Text variant="small" color={palette.ink}>
            {score} pts
          </Text>
        </Pill>
      </View>
      <QuestionCard>
        <Text variant="tiny" muted>
          PISTA
        </Text>
        <Text variant="bodyBold">{word.hint}</Text>
      </QuestionCard>
      <Balloon wrong={round.wrong} popped={lost} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
        {shownWord.map((ch, i) => {
          const base = ch.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          const key = ch === 'Ñ' ? 'Ñ' : base;
          const isLetter = /[A-ZÑ]/.test(key);
          const visible = !isLetter || round.guessed.includes(key) || over;
          return (
            <View key={i} style={{ width: 30, height: 40, alignItems: 'center', justifyContent: 'flex-end', borderBottomWidth: isLetter ? 3 : 0, borderColor: theme.colors.border }}>
              <Text variant="h2" color={over && !round.guessed.includes(key) && isLetter ? palette.danger : undefined}>
                {visible ? ch : ''}
              </Text>
            </View>
          );
        })}
      </View>
      {!over ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
          {HANGMAN_KEYS.map((k) => {
            const used = round.guessed.includes(k);
            const hit = used && round.letters.includes(k);
            return (
              <Pressable key={k} disabled={used} onPress={() => guess(k)} accessibilityRole="button" accessibilityLabel={`Letra ${k}`} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}>
                <View style={{ width: 38, height: 44, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: hit ? palette.mint : used ? theme.colors.surfaceAlt : theme.colors.surface, opacity: used && !hit ? 0.4 : 1 }}>
                  <Text variant="bodyBold" color={hit ? palette.ink : undefined}>
                    {k}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {solved ? <Feedback ok text="¡Salvaste el globo! 🎈" sub={word.extra} /> : <Feedback ok={false} text={`¡Se desinfló! La palabra era: ${word.word}`} sub={word.extra} />}
          <Button label={index + 1 >= words.length ? 'Ver resultado' : 'Siguiente palabra'} iconRight={ArrowRight} onPress={next} />
        </View>
      )}
      {!over && (
        <Text variant="small" muted center>
          Te quedan {HANGMAN_LIVES - round.wrong} intentos
        </Text>
      )}
    </View>
  );
}
