/**
 * "Tablero de dados": 2 to 4 kids on one device. Roll the dice, answer the question:
 * right = move what the dice says, wrong = one little step anyway (nobody goes back). 🚀 = +3, 🎁 = gift.
 */
import { Dices } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { LinearTransition, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { boardAnswer, boardInit, boardNext, boardRoll, type BoardState } from '../logic/race';
import { pickRun } from '../logic/run';
import { CAST, CritterArt, DiceArt, type CastId } from '../ui/Critters';
import { FxStage, Sunburst, useFx } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, Pill, type OptionState } from '../ui/kit';
import { AskCard, optionLabel } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const PAWNS: { id: CastId; color: string; label: string }[] = [
  { id: 'saltarin', color: palette.mint, label: 'Saltarín' },
  { id: 'michi', color: palette.sunshine, label: 'Michi' },
  { id: 'pompon', color: palette.bubblegum, label: 'Pompón' },
  { id: 'chispa', color: palette.sky, label: 'Chispa' },
];
const SQUARE_EMOJI: Record<string, string> = { start: '🏠', goal: '🏆', rocket: '🚀', gift: '🎁', q: '' };

// snake layout: row r goes left→right when even, right→left when odd
function cellPosOf(i: number, cols: number) {
  const r = Math.floor(i / cols);
  const c = i % cols;
  return { r, c: r % 2 ? cols - 1 - c : c };
}

/** The static squares of the board (own component: rolling or answering doesn't redraw them). */
function BoardSquares({ squares, cols, cell }: { squares: BoardState['squares']; cols: number; cell: number }) {
  return (
    <>
      {squares.map((sq, i) => {
        const { r, c } = cellPosOf(i, cols);
        return (
          <View key={i} style={{ position: 'absolute', left: 4 + c * (cell + 4), top: 4 + r * (cell + 4), width: cell, height: cell, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: sq === 'goal' ? palette.sunshine : sq === 'rocket' ? palette.sky : sq === 'gift' ? palette.bubblegum : i % 2 ? palette.paper : palette.sand, alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="tiny" color={palette.ink} style={{ position: 'absolute', top: 1, left: 4, opacity: 0.5 }}>
              {i}
            </Text>
            {!!SQUARE_EMOJI[sq] && <Text style={{ fontSize: cell * 0.36, lineHeight: cell * 0.46 }}>{SQUARE_EMOJI[sq]}</Text>}
          </View>
        );
      })}
    </>
  );
}

function Dice({ value, rolling }: { value: number; rolling: number }) {
  const reduced = useReducedMotion();
  const r = useSharedValue(0);
  const [face, setFace] = useState(value);
  useEffect(() => {
    if (!rolling) return;
    if (reduced) {
      setFace(value);
      return;
    }
    r.set(withSequence(withTiming(1, { duration: 650 }), withTiming(0, { duration: 0 })));
    let k = 0;
    const t = setInterval(() => {
      k += 1;
      setFace(k >= 7 ? value : ((k * 5 + value) % 6) + 1);
      if (k >= 7) clearInterval(t);
    }, 90);
    return () => clearInterval(t);
  }, [r, reduced, rolling, value]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value * 720}deg` }, { scale: 1 + Math.sin(r.value * Math.PI) * 0.3 }] }));
  return (
    <Animated.View style={style}>
      <DiceArt value={face} size={64} />
    </Animated.View>
  );
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, onFinish } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const items = useMemo(() => pickRun(pack, seed, 60), [pack, seed]);
  const [b, setB] = useState<BoardState | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [chosen, setChosen] = useState<number | null>(null);
  const [rolling, setRolling] = useState(0);
  const [over, setOver] = useState(false);
  const [right, setRight] = useState(0);
  const { width: winW } = useWindowDimensions();
  const [w, setW] = useState(() => Math.min(winW, 720) - 32);

  useFinishWhen(over && !!b, () => {
    const st = b!;
    const p = PAWNS[st.winner ?? 0]!;
    return { score: right * 100, correct: right, total: Math.max(1, st.turns), missedIds: [], stars: 3, local: true, headline: `¡Ganó ${p.label}! 🏆` };
  }, onFinish);

  if (!b) {
    return (
      <View style={{ gap: 14, alignItems: 'center', paddingTop: 8 }}>
        <View style={{ flexDirection: 'row', gap: 4 }}>
          {PAWNS.map((p) => (
            <CritterArt key={p.id} look={CAST[p.id].look} mood="happy" size={64} />
          ))}
        </View>
        <Text variant="h2" center>
          Tablero de dados 🎲
        </Text>
        <Text muted center style={{ maxWidth: 440 }}>
          Se juega pasando el teléfono. Tira el dado y responde: si aciertas avanzas lo que dice el dado y si no, igual das un pasito. ¡Gana quien llegue primero a la 🏆!
        </Text>
        <Text variant="bodyBold">¿Cuántos juegan?</Text>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {[2, 3, 4].map((n) => (
            <Button key={n} label={`${n} jugadores`} size="lg" variant={n === 2 ? 'primary' : 'secondary'} onPress={() => setB(boardInit(n, seed))} />
          ))}
        </View>
      </View>
    );
  }

  const item = items[qIndex % Math.max(1, items.length)];
  const pawn = PAWNS[b.turn]!;
  const cols = w < 420 ? 5 : w < 640 ? 6 : 8;
  const cell = Math.floor((w - 8) / cols) - 4;
  const cellPos = (i: number) => cellPosOf(i, cols);
  const rows = Math.ceil(b.squares.length / cols);

  const roll = () => {
    if (b.phase !== 'roll' || paused) return;
    learnFx.tap();
    setRolling((k) => k + 1);
    setChosen(null);
    setB(boardRoll(b));
  };
  const answer = (i: number) => {
    if (b.phase !== 'question' || !item || paused) return;
    const ok = i === item.answer;
    const next = boardAnswer(b, ok);
    setChosen(i);
    if (ok) setRight((n) => n + 1);
    const pos = cellPos(next.pos[b.turn]!);
    const x = 4 + pos.c * (cell + 4) + cell / 2;
    const y = 50 + pos.r * (cell + 4) + cell / 2;
    if (ok) {
      learnFx.good();
      fx.burst(x, y, { emoji: next.last?.rocket ? '🚀' : '⭐', big: !!next.last?.rocket });
    } else learnFx.bad();
    if (next.last?.gift) setTimeout(() => fx.text(x, y, '🎁 ¡Regalo!', palette.bubblegum), 250);
    if (next.winner !== null) setTimeout(() => learnFx.win(), 400);
    setB(next);
    setQIndex((k) => k + 1);
  };
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);

  return (
    <View key="board" style={{ gap: 12 }} onLayout={onLayout}>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', minHeight: 34 }}>
        {PAWNS.slice(0, b.players).map((p, i) => (
          <Pill key={p.id} color={i === b.turn ? p.color : undefined}>
            <Text variant="small" color={i === b.turn ? palette.ink : undefined}>
              {p.label} {b.gifts[i] ? `🎁${b.gifts[i]}` : ''}
            </Text>
          </Pill>
        ))}
      </View>
      {/* board */}
      <View style={{ height: rows * (cell + 4) + 8, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, padding: 4, overflow: 'hidden' }}>
        {b.winner !== null && <Sunburst size={420} style={{ position: 'absolute', alignSelf: 'center', top: -60 }} />}
        <BoardSquares squares={b.squares} cols={cols} cell={cell} />
        {PAWNS.slice(0, b.players).map((p, k) => {
          const { r, c } = cellPos(b.pos[k]!);
          const off = (k % 2) * (cell * 0.42);
          const offY = Math.floor(k / 2) * (cell * 0.42);
          return (
            <Animated.View key={p.id} layout={reduced ? undefined : LinearTransition.springify().damping(14).stiffness(220).mass(1)} style={{ position: 'absolute', left: 4 + c * (cell + 4) + off, top: 4 + r * (cell + 4) + offY, zIndex: k === b.turn ? 2 : 1 }}>
              <CritterArt look={CAST[p.id].look} mood={b.winner === k ? 'party' : k === b.turn ? 'happy' : 'idle'} size={cell * 0.58} />
            </Animated.View>
          );
        })}
      </View>

      {b.phase === 'done' || b.winner !== null ? (
        <View style={{ alignItems: 'center', gap: 8 }}>
          <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(8).stiffness(220).mass(1)}>
            <CritterArt look={CAST[PAWNS[b.winner ?? 0]!.id].look} mood="party" size={110} />
          </Animated.View>
          <Text variant="h2" center>
            ¡Ganó {PAWNS[b.winner ?? 0]!.label}! 🏆
          </Text>
          <Button label="Ver resultado" size="lg" onPress={() => setOver(true)} />
        </View>
      ) : b.phase === 'roll' || b.phase === 'moved' ? (
        <View style={{ alignItems: 'center', gap: 10 }}>
          {b.last && b.phase === 'moved' && (
            <Text variant="bodyBold" center>
              {b.last.right ? `¡Bien! ${PAWNS[b.last.player]!.label} avanzó ${b.last.steps}` : `${PAWNS[b.last.player]!.label} avanzó un pasito 🐾`}
              {b.last.rocket ? ' ¡y el cohete lo llevó 3 más! 🚀' : ''}
              {b.last.gift ? ' ¡Encontró un regalo! 🎁' : ''}
            </Text>
          )}
          {b.phase === 'moved' ? (
            <Button label={`Turno de ${PAWNS[(b.turn + 1) % b.players]!.label}`} size="lg" onPress={() => setB(boardNext(b))} />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel={`Tirar el dado, turno de ${pawn.label}`} onPress={roll} style={({ pressed }) => ({ alignItems: 'center', gap: 6, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
              <CritterArt look={CAST[pawn.id].look} mood="happy" size={70} />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 10, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: pawn.color, boxShadow: `3px 3px 0px ${theme.colors.shadow}` }}>
                <Dices size={22} color={palette.ink} />
                <Text variant="bodyBold" color={palette.ink}>
                  {pawn.label}: ¡tira el dado!
                </Text>
              </View>
            </Pressable>
          )}
        </View>
      ) : item ? (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, justifyContent: 'center' }}>
            <Dice value={b.dice} rolling={rolling} />
            <Text variant="bodyBold" style={{ flexShrink: 1 }}>
              {pawn.label} sacó {b.dice}. Si aciertas, avanzas {b.dice} 👇
            </Text>
          </View>
          <AskCard item={item} compact color={pawn.color} />
          <View style={{ gap: 8, flexDirection: item.kind === 'tf' ? 'row' : 'column' }}>
            {item.options.map((_, i) => {
              const st: OptionState = chosen === null ? 'idle' : i === item.answer ? 'right' : i === chosen ? 'wrong' : 'dim';
              return (
                <View key={`${qIndex}-${i}`} style={item.kind === 'tf' ? { flex: 1 } : undefined}>
                  <OptionButton compact label={optionLabel(item, i)} index={item.kind === 'tf' ? undefined : i} state={st} onPress={() => answer(i)} />
                </View>
              );
            })}
          </View>
        </View>
      ) : null}
      {b.phase === 'moved' && b.last && !b.last.right && items[(qIndex - 1) % Math.max(1, items.length)] && (
        <Text variant="small" muted center>
          La respuesta era: {optionLabel(items[(qIndex - 1) % items.length]!, items[(qIndex - 1) % items.length]!.answer)}
        </Text>
      )}
    </View>
  );
}

export default function BoardGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
