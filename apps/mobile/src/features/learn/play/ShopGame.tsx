/** "La tiendita de Don Queque": sums, change and "¿me alcanza?" with Chilean pesos. Change is built with real coins. */
import { ArrowRight, RotateCcw } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { formatCLP } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { fewestCoins, gradeOf, shopRounds, sum, type ShopRound } from '../logic/shop';
import { Critter } from '../ui/Critters';
import { CoinCounter, FxStage, StreakFlame, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, Pill, ProgressBar, QuestionCard, type OptionState } from '../ui/kit';
import { SpeakButton, useCoinBank, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

function Money({ value, onPress, small }: { value: number; onPress?: () => void; small?: boolean }) {
  const bill = value >= 1000;
  const color = value >= 10000 ? palette.sky : value >= 5000 ? palette.bubblegum : value >= 2000 ? palette.grape : value >= 1000 ? palette.mint : value >= 500 ? palette.sunshine : value >= 100 ? palette.sand : palette.tangerine;
  const size = small ? 0.75 : 1;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={formatCLP(value)} disabled={!onPress} onPress={onPress} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.92 : 1 }] })}>
      <View style={{ width: (bill ? 84 : 54) * size, height: (bill ? 46 : 54) * size, borderRadius: bill ? 8 : 27 * size, borderWidth: 2, borderColor: palette.ink, backgroundColor: color, alignItems: 'center', justifyContent: 'center', boxShadow: onPress ? `2px 2px 0px ${palette.ink}` : undefined }}>
        <Text variant={small ? 'tiny' : 'small'} color={palette.ink}>
          {formatCLP(value)}
        </Text>
      </View>
    </Pressable>
  );
}

function Shelf({ round }: { round: ShopRound }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
      {round.items.map((it, i) => (
        <View key={i} style={{ alignItems: 'center', gap: 4, padding: 10, minWidth: 110, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
          <Text style={{ fontSize: 44, lineHeight: 54 }}>{it.product.emoji}</Text>
          <Text variant="small">{it.product.name}</Text>
          <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, transform: [{ rotate: '-4deg' }] }}>
            <Text variant="bodyBold" color={palette.ink}>
              {formatCLP(it.price)}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

function promptOf(r: ShopRound): string {
  if (r.kind === 'total') return `¿Cuánto cuestan las dos cosas juntas?`;
  if (r.kind === 'change') return `Un cliente compra ${r.items[0]!.product.name.toLowerCase()} y paga con ${formatCLP(r.paid)}. ¡Dale el vuelto!`;
  return `Tienes ${formatCLP(r.have)}. ¿Te alcanza para comprar las dos cosas?`;
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, onFinish, pace } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const bank = useCoinBank();
  const grade = gradeOf(pack);
  const rounds = useMemo(() => shopRounds(grade, seed, 9), [grade, seed]);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'ask' | 'right' | 'wrong' | 'retry'>('ask');
  const [chosen, setChosen] = useState<number | null>(null);
  const [tray, setTray] = useState<number[]>([]);
  const [tries, setTries] = useState(0);
  const [streak, setStreak] = useState(0);
  const [stats, setStats] = useState({ score: 0, correct: 0, coins: 0, best: 0 });
  const [done, setDone] = useState(false);
  const [w, setW] = useState(320);
  const wobble = useWobble(phase === 'wrong' || phase === 'retry' ? `${index}-${tries}` : 0);
  const r = rounds[index];

  useFinishWhen(done, () => {
    bank(stats.coins);
    return { score: stats.score, correct: stats.correct, total: rounds.length, missedIds: [], coins: stats.coins || undefined, headline: stats.correct >= rounds.length - 1 ? '¡Eres el mejor ayudante de la tienda! 🏪' : undefined };
  }, onFinish);
  if (!r) return null;

  const win = () => {
    const first = tries === 0;
    const st = first ? streak + 1 : 0;
    setStreak(st);
    if (st >= 3) learnFx.streak();
    else learnFx.good();
    fx.burst(w / 2, 220, { emoji: '💰', big: st >= 3 });
    if (first) fx.coins(w / 2, 220, st >= 3 ? 2 : 1);
    setStats((s) => ({ score: s.score + (first ? 100 + Math.min(st - 1, 5) * 10 : 40), correct: s.correct + (first ? 1 : 0), coins: s.coins + (first ? (st >= 3 ? 2 : 1) : 0), best: Math.max(s.best, st) }));
    setPhase('right');
    setTimeout(() => next(), pace.advanceMs + 300);
  };
  const lose = () => {
    learnFx.bad();
    setStreak(0);
    if (tries === 0 && r.kind === 'change') {
      setTries(1);
      setPhase('retry');
    } else setPhase('wrong');
  };
  const next = () => {
    if (index + 1 >= rounds.length) setDone(true);
    else {
      setIndex((k) => k + 1);
      setPhase('ask');
      setChosen(null);
      setTray([]);
      setTries(0);
    }
  };
  const choose = (i: number) => {
    if (phase !== 'ask' || paused) return;
    setChosen(i);
    const right = r.kind === 'total' ? i === r.answer : r.kind === 'afford' ? (i === 0) === r.answer : false;
    if (right) win();
    else lose();
  };
  const give = () => {
    if (r.kind !== 'change' || (phase !== 'ask' && phase !== 'retry') || paused) return;
    if (sum(tray) === r.change) win();
    else lose();
  };
  const stateFor = (i: number, right: boolean): OptionState => (phase === 'ask' ? 'idle' : right ? 'right' : i === chosen ? 'wrong' : 'dim');
  const onLayout = (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width);
  const traySum = sum(tray);

  return (
    <View style={{ gap: 12 }} onLayout={onLayout}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
        <Pill>
          <Text variant="small">
            {index + 1}/{rounds.length}
          </Text>
        </Pill>
        <ProgressBar value={index / rounds.length} style={{ flex: 1 }} />
        <StreakFlame streak={streak} />
        <CoinCounter value={stats.coins} />
      </View>
      <View style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, padding: 12, gap: 10 }}>
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, height: 18, flexDirection: 'row', overflow: 'hidden', borderTopLeftRadius: radius.lg - 2, borderTopRightRadius: radius.lg - 2 }}>
          {Array.from({ length: 24 }, (_, k) => (
            <View key={k} style={{ flex: 1, backgroundColor: k % 2 ? palette.tangerine : palette.paper }} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10, marginTop: 14 }}>
          <Critter id="queque" mood={phase === 'right' ? (streak >= 3 ? 'party' : 'happy') : phase === 'wrong' || phase === 'retry' ? 'oops' : 'idle'} size={76} react={`${index}-${phase}`} />
          <View style={{ flex: 1 }}>
            <Animated.View key={index} entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)}>
              <Shelf round={r} />
            </Animated.View>
          </View>
        </View>
      </View>
      <QuestionCard>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
          <Text variant="h3" style={{ flex: 1 }}>
            {promptOf(r)}
          </Text>
          <SpeakButton text={promptOf(r)} />
        </View>
      </QuestionCard>
      <Animated.View style={[{ gap: 8 }, wobble]}>
        {r.kind === 'total' &&
          r.options.map((v, i) => <OptionButton key={`${index}-${i}`} index={i} label={formatCLP(v)} state={stateFor(i, i === r.answer)} disabled={phase !== 'ask'} onPress={() => choose(i)} />)}
        {r.kind === 'afford' && (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {['👍 Sí, me alcanza', '👎 No me alcanza'].map((l, i) => (
              <View key={i} style={{ flex: 1 }}>
                <OptionButton label={l} state={stateFor(i, (i === 0) === r.answer)} disabled={phase !== 'ask'} onPress={() => choose(i)} />
              </View>
            ))}
          </View>
        )}
        {r.kind === 'change' && (
          <View style={{ gap: 10 }}>
            <View style={{ minHeight: 70, padding: 10, borderRadius: radius.md, borderWidth: 2, borderStyle: 'dashed', borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {!tray.length && <Text muted>Toca monedas y billetes para armar el vuelto 👇</Text>}
              {tray.map((v, k) => (
                <Animated.View key={`${k}-${v}`} entering={reduced ? undefined : ZoomIn.springify()}>
                  <Money value={v} small onPress={phase === 'ask' || phase === 'retry' ? () => setTray(tray.filter((_, j) => j !== k)) : undefined} />
                </Animated.View>
              ))}
            </View>
            <Text variant="bodyBold" center>
              Vuelto armado: {formatCLP(traySum)}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {r.coins.map((c) => (
                <Money key={c} value={c} onPress={phase === 'ask' || phase === 'retry' ? () => (learnFx.tap(), setTray([...tray, c])) : undefined} />
              ))}
            </View>
            {(phase === 'ask' || phase === 'retry') && (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button label="Entregar vuelto" iconRight={ArrowRight} onPress={give} disabled={!tray.length} style={{ flexGrow: 1 }} />
                <Button label="Borrar" icon={RotateCcw} variant="ghost" onPress={() => setTray([])} disabled={!tray.length} />
              </View>
            )}
            {phase === 'retry' && (
              <Text variant="bodyBold" center>
                {traySum > r.change ? `¡Ups! Diste ${formatCLP(traySum - r.change)} de más.` : `Te faltan ${formatCLP(r.change - traySum)}.`} Pista: {formatCLP(r.paid)} − {formatCLP(r.items[0]!.price)}. ¡Prueba otra vez!
              </Text>
            )}
          </View>
        )}
      </Animated.View>
      {phase === 'right' && <YayBanner text="¡Correcto! 💰" sub={r.kind === 'change' ? `${formatCLP(r.paid)} − ${formatCLP(r.items[0]!.price)} = ${formatCLP(r.change)}` : null} />}
      {phase === 'wrong' && (
        <View style={{ gap: 10, padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.notice }}>
          <Text variant="bodyBold" color={palette.ink}>
            {r.kind === 'total'
              ? `Casi: ${formatCLP(r.items[0]!.price)} + ${formatCLP(r.items[1]!.price)} = ${formatCLP(r.options[r.answer]!)}`
              : r.kind === 'afford'
                ? `Las dos cosas cuestan ${formatCLP(r.items[0]!.price + r.items[1]!.price)}, ${r.answer ? 'sí' : 'no'} te alcanza con ${formatCLP(r.have)}.`
                : `El vuelto era ${formatCLP(r.change)}. Por ejemplo:`}
          </Text>
          {r.kind === 'change' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {fewestCoins(r.change, r.coins).map((v, k) => (
                <Money key={k} value={v} small />
              ))}
            </View>
          )}
          <Button label={index + 1 >= rounds.length ? 'Ver resultado' : 'Siguiente cliente'} iconRight={ArrowRight} onPress={next} />
        </View>
      )}
    </View>
  );
}

export default function ShopGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
