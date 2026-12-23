/** "Carrera de caracoles": answer right to move your snail. Against Caracolín (CPU) or a friend on the same device. */
import { Bot, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, withSpring } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { snailAnswer, snailInit, type SnailState } from '../logic/race';
import { pickRun } from '../logic/run';
import { Critter, SnailArt } from '../ui/Critters';
import { CoinCounter, FxStage, Sunburst, useFx } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, Pill, type OptionState } from '../ui/kit';
import { AskCard, cheer, OopsCard, optionLabel, useCoinBank, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const GOAL = 8;
const SHELLS = [palette.tangerine, palette.sky];

function Lane({ pos, goal, shell, name, w, mood, active }: { pos: number; goal: number; shell: string; name: string; w: number; mood: 'idle' | 'happy' | 'party'; active: boolean }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const snailW = 70;
  const track = Math.max(0, w - snailW - 44);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: reduced ? (pos / goal) * track : withSpring((pos / goal) * track, { damping: 12, stiffness: 90, mass: 1 }) }] }));
  return (
    <View style={{ height: 76, borderBottomWidth: 2, borderColor: theme.colors.border, borderStyle: 'dashed', justifyContent: 'center', backgroundColor: active ? 'rgba(255,200,61,0.25)' : undefined }}>
      <Text variant="tiny" color={palette.ink} style={{ position: 'absolute', left: 8, top: 4 }}>
        {name} · {pos}/{goal}
      </Text>
      <Animated.View style={[{ position: 'absolute', left: 6, top: 18 }, style]}>
        <SnailArt shell={shell} size={snailW} mood={mood} />
      </Animated.View>
      <Text style={{ position: 'absolute', right: 8, top: 22, fontSize: 26, lineHeight: 32 }}>🏁</Text>
    </View>
  );
}

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, onFinish, pace } = props;
  const { theme } = useTheme();
  const fx = useFx();
  const bank = useCoinBank();
  const items = useMemo(() => pickRun(pack, seed, 40, { missed }), [pack, seed, missed]);
  const [race, setRace] = useState<SnailState | null>(null);
  const [index, setIndex] = useState(0);
  const [phase, setPhase] = useState<'ask' | 'right' | 'wrong'>('ask');
  const [chosen, setChosen] = useState<number | null>(null);
  const [stats, setStats] = useState({ correct: [0, 0], answered: [0, 0], missed: [] as string[], coins: 0 });
  const { width: winW } = useWindowDimensions();
  const [w, setW] = useState(() => Math.min(winW, 720) - 32);
  const [offY, setOffY] = useState(0);
  const item = items[index % Math.max(1, items.length)];

  const [over, setOver] = useState(false);
  useFinishWhen(
    over && !!race,
    () => {
      const r = race!;
      const friend = r.mode === 'friend';
      if (!friend) bank(stats.coins);
      const won = r.winner === 0;
      return {
        score: stats.correct[0]! * 100 + (won ? 200 : 0),
        correct: friend ? stats.correct[0]! + stats.correct[1]! : stats.correct[0]!,
        total: Math.max(1, friend ? stats.answered[0]! + stats.answered[1]! : stats.answered[0]!),
        missedIds: friend ? [] : stats.missed,
        coins: friend ? undefined : stats.coins || undefined,
        stars: friend ? 3 : won ? (stats.correct[0]! >= stats.answered[0]! - 1 ? 3 : 2) : 1,
        local: friend,
        headline: friend ? `¡Ganó el caracol ${r.winner === 0 ? 'naranjo 🟠' : 'azul 🔵'}!` : won ? '¡Tu caracol ganó la carrera! 🐌🏆' : 'Caracolín ganó por un pelito. ¡Revancha! 🐌',
      };
    },
    onFinish,
  );

  if (!race) {
    return (
      <View style={{ gap: 14, alignItems: 'center', paddingTop: 8 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-end' }}>
          <SnailArt shell={SHELLS[0]!} size={110} mood="happy" />
          <SnailArt shell={SHELLS[1]!} size={90} />
        </View>
        <Text variant="h2" center>
          ¡Carrera de caracoles!
        </Text>
        <Text muted center style={{ maxWidth: 420 }}>
          Cada respuesta correcta hace avanzar a tu caracol. ¡Tres seguidas activan el turbo! 🚀 Sin reloj: piensa con calma.
        </Text>
        <View style={{ gap: 10, width: '100%', maxWidth: 380 }}>
          <Button label="Contra Caracolín" icon={Bot} size="lg" onPress={() => setRace(snailInit('cpu', seed, GOAL))} />
          <Button label="Con un amigo (por turnos)" icon={Users} size="lg" variant="sunshine" onPress={() => setRace(snailInit('friend', seed, GOAL))} />
        </View>
      </View>
    );
  }
  if (!item) return null;
  const friend = race.mode === 'friend';
  const who = race.turn;
  const names = friend ? ['Jugador naranjo', 'Jugador azul'] : ['Tú', 'Caracolín'];

  const answer = (i: number) => {
    if (phase !== 'ask' || paused || race.winner !== null) return;
    const right = i === item.answer;
    const next = snailAnswer(race, right, pace.cpuSkill);
    const laneY = offY + 18 + who * 76 + 30;
    const x = 40 + (next.pos[who]! / GOAL) * (w - 120);
    if (right) {
      if (next.last?.turbo) learnFx.streak();
      else learnFx.good();
      fx.burst(x, laneY, { emoji: next.last?.turbo ? '🚀' : '✨', big: !!next.last?.turbo });
      if (!friend) fx.coins(x, laneY, next.last?.turbo ? 2 : 1);
      if (next.winner !== null) setTimeout(() => learnFx.win(), 300);
    } else learnFx.bad();
    setStats((st) => {
      const correct = st.correct.slice();
      const answered = st.answered.slice();
      answered[who] = answered[who]! + 1;
      if (right) correct[who] = correct[who]! + 1;
      return { correct, answered, missed: right || friend || st.missed.includes(item.id) ? st.missed : [...st.missed, item.id], coins: st.coins + (right && !friend ? (next.last?.turbo ? 2 : 1) : 0) };
    });
    setRace(next);
    setChosen(i);
    setPhase(right ? 'right' : 'wrong');
    if (right && next.winner === null) {
      setTimeout(() => {
        setIndex((k) => k + 1);
        setPhase('ask');
        setChosen(null);
      }, pace.advanceMs);
    }
  };
  const goNext = () => {
    setIndex((k) => k + 1);
    setPhase('ask');
    setChosen(null);
  };
  const stateFor = (i: number): OptionState => (phase === 'ask' ? 'idle' : i === item.answer ? 'right' : i === chosen ? 'wrong' : 'dim');
  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setOffY(e.nativeEvent.layout.y);
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
        {friend ? (
          <Pill color={SHELLS[who]}>
            <Text variant="bodyBold" color={palette.ink}>
              Turno: {who === 0 ? '🟠' : '🔵'} {names[who]}
            </Text>
          </Pill>
        ) : (
          <Pill>
            <Text variant="small">Meta: {GOAL} pasos</Text>
          </Pill>
        )}
        <View style={{ flex: 1 }} />
        {!friend && <CoinCounter value={stats.coins} />}
      </View>
      <View key="track" onLayout={onLayout} style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.lime, overflow: 'hidden' }}>
        {race.winner !== null && <Sunburst size={420} style={{ position: 'absolute', alignSelf: 'center', top: -120 }} />}
        <Lane pos={race.pos[0]} goal={GOAL} shell={SHELLS[0]!} name={names[0]!} w={w} active={friend && who === 0} mood={race.winner === 0 ? 'party' : race.last?.who === 0 && race.last.moved ? 'happy' : 'idle'} />
        <Lane pos={race.pos[1]} goal={GOAL} shell={SHELLS[1]!} name={names[1]!} w={w} active={friend && who === 1} mood={race.winner === 1 ? 'party' : (friend ? race.last?.who === 1 && race.last.moved : race.last?.cpuMoved) ? 'happy' : 'idle'} />
      </View>
      {race.last?.turbo && phase === 'right' && (
        <Text variant="h3" center color={palette.tangerine}>
          ¡TURBO! 🚀
        </Text>
      )}
      {!friend && race.last && phase !== 'ask' && race.winner === null && (
        <Text variant="small" muted center>
          {race.last.cpuMoved ? 'Caracolín avanzó un pasito 🐌' : 'Caracolín se quedó comiendo una hoja 🍃'}
        </Text>
      )}
      {race.winner !== null ? (
        <View style={{ alignItems: 'center', gap: 6 }}>
          <Critter id="saltarin" mood="party" size={70} react={race.winner + 1} />
          <YayBanner text={friend ? `¡Ganó ${names[race.winner]}!` : race.winner === 0 ? '¡Ganaste! 🏆' : '¡Ganó Caracolín!'} />
          <Button label="Ver resultado" onPress={() => setOver(true)} />
        </View>
      ) : (
        <>
          <AskCard item={item} compact />
          <View style={{ gap: 8, flexDirection: item.kind === 'tf' ? 'row' : 'column' }}>
            {item.options.map((_, i) => (
              <View key={`${index}-${i}`} style={item.kind === 'tf' ? { flex: 1 } : undefined}>
                <OptionButton compact label={optionLabel(item, i)} index={item.kind === 'tf' ? undefined : i} state={stateFor(i)} disabled={phase !== 'ask'} onPress={() => answer(i)} />
              </View>
            ))}
          </View>
          {phase === 'right' && <YayBanner text={cheer(index)} />}
          {phase === 'wrong' && <OopsCard item={item} onNext={goNext} who="dado" />}
        </>
      )}
    </View>
  );
}

export default function SnailRaceGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
