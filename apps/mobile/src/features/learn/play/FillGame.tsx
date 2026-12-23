import { Delete, Lightbulb } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Rng } from '../rng';
import { wordPool } from '../logic/pool';
import { hintTile, makeTiles, type Tile } from '../logic/tiles';
import { learnFx } from '../ui/fx';
import { Feedback, Pill, ProgressBar, QuestionCard, useShake } from '../ui/kit';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const ROUNDS = 6;

export default function FillGame({ pack, seed, missed, onFinish, pace }: GameProps) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const words = useMemo(() => {
    const pool = wordPool(pack, { numbers: true });
    const rng = new Rng(seed);
    const miss = new Set(missed);
    return [...rng.shuffle(pool.filter((w) => miss.has(w.id))), ...rng.shuffle(pool.filter((w) => !miss.has(w.id)))].slice(0, ROUNDS);
  }, [pack, seed, missed]);
  const [index, setIndex] = useState(0);
  const word = words[index];
  const round = useMemo(() => (word ? makeTiles(word.word, seed + index * 31, word.word.length > 8 ? 2 : 3) : null), [word, seed, index]);
  const [placed, setPlaced] = useState<(Tile | null)[]>([]);
  const [tries, setTries] = useState(0);
  const [status, setStatus] = useState<'playing' | 'right' | 'reveal'>('playing');
  const [wrongFlash, setWrongFlash] = useState(0);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [missedIds, setMissedIds] = useState<string[]>([]);
  const [hints, setHints] = useState(0);
  const [done, setDone] = useState(false);
  const shake = useShake(wrongFlash);

  useEffect(() => {
    setPlaced(round ? round.answer.map(() => null) : []);
    setTries(0);
    setHints(0);
    setStatus('playing');
  }, [round]);

  const next = () => {
    if (index + 1 >= words.length) setDone(true);
    else setIndex((i) => i + 1);
  };

  useEffect(() => {
    if (status !== 'right') return;
    const t = setTimeout(() => {
      if (index + 1 >= words.length) setDone(true);
      else setIndex(index + 1);
    }, pace.advanceMs);
    return () => clearTimeout(t);
  }, [status, index, words.length, pace.advanceMs]);

  useFinishWhen(done, () => ({ score, correct, total: words.length, missedIds }), onFinish);

  if (!word || !round) return null;
  const used = new Set(placed.filter(Boolean).map((t) => t!.id));

  const check = (p: (Tile | null)[]) => {
    if (p.some((x) => !x)) return;
    const ok = p.every((t, i) => t!.ch === round.answer[i]);
    if (ok) {
      learnFx.good();
      setStatus('right');
      setCorrect((c) => c + 1);
      setScore((s) => s + Math.max(20, 100 - tries * 30 - hints * 30));
      return;
    }
    learnFx.bad();
    setWrongFlash((n) => n + 1);
    if (tries === 0) setMissedIds((m) => [...m, word.id]);
    if (tries >= 1) setStatus('reveal');
    else {
      setTries((t) => t + 1);
      setTimeout(() => setPlaced((cur) => (cur === p ? round.answer.map(() => null) : cur)), 500);
    }
  };

  const put = (tile: Tile) => {
    if (status !== 'playing') return;
    const slot = placed.findIndex((p) => !p);
    if (slot < 0) return;
    learnFx.tap();
    const p = placed.slice();
    p[slot] = tile;
    setPlaced(p);
    check(p);
  };
  const takeBack = (slot: number) => {
    if (status !== 'playing' || !placed[slot]) return;
    const p = placed.slice();
    p[slot] = null;
    setPlaced(p);
  };
  const clear = () => setPlaced(round.answer.map(() => null));
  const hint = () => {
    const h = hintTile(round.answer, placed, round.tiles);
    if (!h) return;
    const p = placed.map((t, i) => (i === h.slot ? h.tile : t && t.id === h.tile.id ? null : t));
    setHints((n) => n + 1);
    setPlaced(p);
    check(p);
  };

  const slotSize = round.answer.length > 9 ? 30 : round.answer.length > 6 ? 38 : 46;

  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pill>
          <Text variant="small">
            {index + 1}/{words.length}
          </Text>
        </Pill>
        <ProgressBar value={index / words.length} style={{ flex: 1 }} />
        <Pill color={palette.mint}>
          <Text variant="small" color={palette.ink}>
            {score} pts
          </Text>
        </Pill>
      </View>
      <Animated.View key={index} entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ gap: 14 }}>
        <QuestionCard>
          <Text variant="tiny" muted>
            ARMA LA RESPUESTA
          </Text>
          <Text variant="h3">{word.hint}</Text>
        </QuestionCard>
        <Animated.View style={[{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }, shake]}>
          {placed.map((t, i) => (
            <Pressable key={i} onPress={() => takeBack(i)} accessibilityRole="button" accessibilityLabel={t ? `Letra ${t.ch}, toca para quitar` : 'Espacio vacío'}>
              <View style={{ width: slotSize, height: slotSize + 8, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, borderStyle: t ? 'solid' : 'dashed', alignItems: 'center', justifyContent: 'center', backgroundColor: status === 'right' ? palette.mint : t ? palette.sunshine : theme.colors.surfaceAlt }}>
                <Text variant="h2" color={palette.ink}>
                  {status === 'reveal' ? round.answer[i] : t?.ch ?? ''}
                </Text>
              </View>
            </Pressable>
          ))}
        </Animated.View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
          {round.tiles.map((t) => {
            const isUsed = used.has(t.id);
            return (
              <Pressable key={t.id} disabled={isUsed || status !== 'playing'} onPress={() => put(t)} accessibilityRole="button" accessibilityLabel={`Letra ${t.ch}`} style={({ pressed }) => ({ transform: [{ translateY: pressed ? 2 : 0 }] })}>
                <View style={{ width: 48, height: 52, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: isUsed ? theme.colors.surfaceAlt : theme.colors.surface, opacity: isUsed ? 0.35 : 1, boxShadow: isUsed ? undefined : `3px 3px 0px ${theme.colors.shadow}` }}>
                  <Text variant="h2">{t.ch}</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </Animated.View>
      {status === 'playing' && (
        <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center' }}>
          <Button label="Pista" icon={Lightbulb} variant="sunshine" size="sm" onPress={hint} />
          <Button label="Borrar" icon={Delete} variant="secondary" size="sm" onPress={clear} />
        </View>
      )}
      {status === 'playing' && tries > 0 && <Feedback ok={false} text="Casi… ¡inténtalo otra vez!" />}
      {status === 'right' && <Feedback ok text={`¡Muy bien! ${word.word}`} sub={word.extra} />}
      {status === 'reveal' && (
        <View style={{ gap: 10 }}>
          <Feedback ok={false} text={`Era: ${word.word}`} sub={word.extra} />
          <Button label={index + 1 >= words.length ? 'Ver resultado' : 'Siguiente'} onPress={next} />
        </View>
      )}
    </View>
  );
}
