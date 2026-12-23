/** "Mi mascota sabia": every right answer feeds Bolita, who grows from an egg to a wise pet (saved on the device). */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeOut, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { PET_STAGES, petProgress, petStage } from '../logic/race';
import { pickRun } from '../logic/run';
import { getPet, PET_EMPTY, setPet, type PetData } from '../store';
import { PetArt } from '../ui/Critters';
import { FxStage, Sunburst, useFx, usePop } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, ProgressBar, type OptionState } from '../ui/kit';
import { AskCard, cheer, GameHud, OopsCard, optionLabel, runOutcome, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const SNACKS = ['🍎', '🍓', '🥕', '🍪', '🍌', '🫐', '🍉', '🧁'];
const PET_COLORS = [palette.bubblegum, palette.sky, palette.mint, palette.grape, palette.tangerine, palette.lime];
const petKey = ['learn', 'pet'] as const;

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, ids, onFinish, pace } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const qc = useQueryClient();
  const bank = useCoinBank();
  const petQ = useQuery({ queryKey: petKey, queryFn: getPet, staleTime: Infinity, networkMode: 'always' });
  const pet: PetData = petQ.data ?? PET_EMPTY;
  const items = useMemo(() => pickRun(pack, seed, ids?.length ?? 10, { missed, ids }), [pack, seed, missed, ids]);
  const { s, dispatch, item, mood, last } = useRun(items, pace, paused);
  const [gained, setGained] = useState(0);
  const [levelUp, setLevelUp] = useState<string | null>(null);
  const [petY, setPetY] = useState(80);
  const [w, setW] = useState(320);
  const [startXp, setStartXp] = useState<number | null>(null);
  useEffect(() => {
    if (petQ.data && startXp === null) setStartXp(petQ.data.xp);
  }, [petQ.data, startXp]);
  const base = startXp ?? pet.xp;
  const xp = base + gained;
  const stage = petStage(xp);
  const color = pet.color ?? PET_COLORS[Math.abs(seed) % PET_COLORS.length]!;
  const pop = usePop(gained);

  useEffect(() => {
    if (!levelUp) return;
    const t = setTimeout(() => setLevelUp(null), 2600);
    return () => clearTimeout(t);
  }, [levelUp]);

  const save = (extra: number) => {
    const next: PetData = { ...pet, color, xp: base + extra, fed: pet.fed + 1 };
    qc.setQueryData(petKey, next);
    setPet(next).catch(() => {});
  };

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins);
    save(gained);
    return runOutcome(s, { headline: `${pet.name} ahora es ${PET_STAGES[stage]!.label} 💖` });
  }, onFinish);

  if (!item) return null;

  const answer = (i: number) => {
    if (s.phase !== 'ask' || paused) return;
    if (i === item.answer) {
      const streak = s.streak + 1;
      const add = streak >= 3 ? 3 : 2;
      const before = petStage(xp);
      const after = petStage(xp + add);
      setGained((g) => g + add);
      if (after > before) {
        learnFx.level();
        setLevelUp(`¡${pet.name} creció! Ahora es ${PET_STAGES[after]!.label}`);
        fx.burst(w / 2, petY, { emoji: '🌟', big: true });
      } else {
        if (streak >= 3) learnFx.streak();
        else learnFx.good();
        fx.burst(w / 2, petY, { emoji: SNACKS[s.index % SNACKS.length]!, big: streak >= 3 });
      }
      fx.text(w / 2, petY - 60, `+${add} 💖`, palette.bubblegum);
      fx.coins(w / 2, petY, streak >= 3 ? 2 : 1);
    } else {
      learnFx.bad();
    }
    dispatch({ type: 'answer', choice: i });
  };
  const stateFor = (i: number): OptionState => (s.phase === 'ask' ? 'idle' : i === item.answer ? 'right' : i === s.chosen ? 'wrong' : 'dim');
  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setPetY(e.nativeEvent.layout.y + 100);
  };

  return (
    <View style={{ gap: 12 }}>
      <GameHud index={s.index} total={s.items.length} streak={s.streak} coins={s.coins} />
      <View onLayout={onLayout} style={{ height: 230, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.cream, overflow: 'hidden', alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 26 }}>
        {levelUp && <Sunburst size={360} style={{ position: 'absolute', top: -70 }} />}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 34, backgroundColor: palette.lime, borderTopWidth: 2, borderColor: palette.ink }} />
        <Animated.View style={pop}>
          <PetArt stage={stage} color={color} mood={levelUp ? 'party' : mood} size={150} />
        </Animated.View>
        <View style={{ position: 'absolute', top: 8, left: 10, right: 10, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text variant="bodyBold" color={palette.ink}>
              {pet.name} · {PET_STAGES[stage]!.label}
            </Text>
            <View style={{ flex: 1 }} />
            <Text variant="tiny" color={palette.ink}>
              {stage < PET_STAGES.length - 1 ? `Falta ${PET_STAGES[stage + 1]!.xp - xp} 💖 para crecer` : '¡Máximo nivel! 👑'}
            </Text>
          </View>
          <ProgressBar value={petProgress(xp)} color={palette.bubblegum} height={12} />
        </View>
      </View>
      {levelUp && (
        <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(9).stiffness(220).mass(1)} exiting={reduced ? undefined : FadeOut}>
          <YayBanner text={levelUp} sub="¡Sigue respondiendo para que aprenda más!" />
        </Animated.View>
      )}
      <AskCard item={item} compact />
      <View style={{ gap: 8, flexDirection: item.kind === 'tf' ? 'row' : 'column' }}>
        {item.options.map((_, i) => (
          <View key={`${s.index}-${i}`} style={item.kind === 'tf' ? { flex: 1 } : undefined}>
            <OptionButton label={optionLabel(item, i)} index={item.kind === 'tf' ? undefined : i} state={stateFor(i)} disabled={s.phase !== 'ask'} onPress={() => answer(i)} />
          </View>
        ))}
      </View>
      {s.phase === 'right' && !levelUp && <YayBanner text={`${cheer(s.index)} ${SNACKS[s.index % SNACKS.length]}`} sub={`¡Ñam! ${pet.name} está feliz`} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="bolita" onNext={() => dispatch({ type: 'next' })} />}
    </View>
  );
}

export default function PetGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
