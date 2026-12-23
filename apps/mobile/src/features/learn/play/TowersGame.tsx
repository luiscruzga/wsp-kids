/**
 * "Torres guardianas": gooey slimes walk to Tomi's castle one step per question (never by the clock).
 * Right answers build towers that turn the slimes into friends 💖.
 */
import { useMemo, useReducer, useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeOut, LinearTransition, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { towersInit, towersTurn, type TowerState } from '../logic/race';
import { pickRun } from '../logic/run';
import { Critter, SlimeArt, TowerArt } from '../ui/Critters';
import { FxStage, useFx, useWobble } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { OptionButton, type OptionState } from '../ui/kit';
import { AskCard, cheer, GameHud, OopsCard, optionLabel, runOutcome, useCoinBank, useRun, YayBanner } from './parts';
import type { GameProps } from './types';
import { useFinishWhen } from './useFinish';

const SLIME_COLORS = [palette.lime, palette.bubblegum, palette.sky, palette.grape];
const TOWER_COLORS = [palette.tangerine, palette.sunshine, palette.sky, palette.mint, palette.bubblegum];
const ROUNDS = 10;

function Scene({ props }: { props: GameProps }) {
  const { pack, seed, paused, missed, ids, onFinish, pace } = props;
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const fx = useFx();
  const bank = useCoinBank();
  const items = useMemo(() => pickRun(pack, seed, ids?.length ?? ROUNDS, { missed, ids }), [pack, seed, missed, ids]);
  const { s, dispatch, item, mood, last } = useRun(items, pace, paused);
  const [t, turn] = useReducer((st: TowerState, right: boolean) => towersTurn(st, right), items.length, towersInit);
  const [w, setW] = useState(320);
  const [offY, setOffY] = useState(0);
  const castleHit = useWobble(t.last?.reached ? t.spawned : 0);

  useFinishWhen(s.phase === 'done', () => {
    bank(s.coins + t.shields);
    return runOutcome(s, { headline: t.shields === 3 ? '¡Castillo intacto! 🏰✨' : `¡${t.friends} slimes se hicieron tus amigos! 💖` });
  }, onFinish);

  if (!item) return null;
  const pathW = w - 70;
  const stepW = pathW / t.pathLen;

  const answer = (i: number) => {
    if (s.phase !== 'ask' || paused) return;
    const right = i === item.answer;
    const front = [...t.slimes].sort((a, b) => b.step - a.step)[0];
    if (right) {
      const streak = s.streak + 1;
      if (streak >= 3) learnFx.streak();
      else learnFx.zap();
      const x = front ? 10 + front.step * stepW + stepW / 2 : w / 2;
      fx.burst(x, offY + 60, { emoji: '💖', big: streak >= 3 });
      fx.coins(x, offY + 60, streak >= 3 ? 2 : 1);
    } else {
      learnFx.bad();
    }
    turn(right);
    dispatch({ type: 'answer', choice: i });
  };
  const stateFor = (i: number): OptionState => (s.phase === 'ask' ? 'idle' : i === item.answer ? 'right' : i === s.chosen ? 'wrong' : 'dim');
  const onLayout = (e: LayoutChangeEvent) => {
    setW(e.nativeEvent.layout.width);
    setOffY(e.nativeEvent.layout.y);
  };

  return (
    <View style={{ gap: 12 }}>
      <GameHud index={s.index} total={s.items.length} streak={s.streak} coins={s.coins}>
        <Text accessibilityLabel={`${t.shields} escudos`}>{'🛡️'.repeat(t.shields) || '🫠'}</Text>
      </GameHud>
      <View onLayout={onLayout} style={{ height: 190, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.mint, overflow: 'hidden' }}>
        {/* path */}
        <View style={{ position: 'absolute', left: 6, top: 52, width: pathW + 10, height: 40, backgroundColor: palette.sand, borderRadius: 20, borderWidth: 2, borderColor: palette.ink }} />
        {Array.from({ length: t.pathLen }, (_, k) => (
          <View key={k} style={{ position: 'absolute', left: 10 + k * stepW + stepW / 2 - 3, top: 69, width: 6, height: 6, borderRadius: 3, backgroundColor: palette.ink, opacity: 0.25 }} />
        ))}
        {/* slimes */}
        {t.slimes.map((m) => (
          <Animated.View key={m.id} entering={reduced ? undefined : ZoomIn.springify()} exiting={reduced ? undefined : FadeOut.duration(400)} layout={reduced ? undefined : LinearTransition.springify().damping(14).stiffness(220).mass(1)} style={{ position: 'absolute', left: 10 + m.step * stepW + stepW / 2 - 22, top: 34 }}>
            <SlimeArt color={SLIME_COLORS[m.color]!} size={44} happy={s.phase === 'right'} />
          </Animated.View>
        ))}
        {/* castle */}
        <Animated.View style={[{ position: 'absolute', right: 4, top: 22, alignItems: 'center' }, castleHit]}>
          <Text style={{ fontSize: 50, lineHeight: 60 }}>🏰</Text>
        </Animated.View>
        {/* towers */}
        <View style={{ position: 'absolute', left: 10, right: 70, bottom: 6, flexDirection: 'row', justifyContent: 'space-around', alignItems: 'flex-end' }}>
          {Array.from({ length: 5 }, (_, k) =>
            k < t.towers ? (
              <Animated.View key={k} entering={reduced ? undefined : ZoomIn.springify().damping(8).stiffness(220).mass(1)}>
                <TowerArt color={TOWER_COLORS[k]!} size={40} level={t.towers >= 5 ? 2 : 1} />
              </Animated.View>
            ) : (
              <View key={k} style={{ width: 40, height: 14, borderRadius: 7, borderWidth: 2, borderStyle: 'dashed', borderColor: palette.ink, opacity: 0.35 }} />
            ),
          )}
        </View>
        <View style={{ position: 'absolute', right: 6, bottom: 4 }}>
          <Critter id="tomi" mood={mood} size={52} react={`${s.index}-${s.phase}`} />
        </View>
      </View>
      <AskCard item={item} compact />
      <View style={{ gap: 8, flexDirection: item.kind === 'tf' ? 'row' : 'column' }}>
        {item.options.map((_, i) => (
          <View key={`${s.index}-${i}`} style={item.kind === 'tf' ? { flex: 1 } : undefined}>
            <OptionButton compact label={optionLabel(item, i)} index={item.kind === 'tf' ? undefined : i} state={stateFor(i)} disabled={s.phase !== 'ask'} onPress={() => answer(i)} />
          </View>
        ))}
      </View>
      {s.phase === 'right' && <YayBanner text={`${cheer(s.index)} 🏰`} sub={t.towers >= 5 ? '¡Todas las torres listas!' : '¡Torre construida! Los slimes se hicieron amigos 💖'} />}
      {s.phase === 'wrong' && <OopsCard item={item} last={last} who="tomi" onNext={() => dispatch({ type: 'next' })} />}
      {t.last?.reached ? (
        <Text variant="small" muted center>
          Un slime llegó al castillo y lo dejó pegajoso 🫠 ¡No pasa nada, sigue!
        </Text>
      ) : null}
    </View>
  );
}

export default function TowersGame(props: GameProps) {
  return (
    <FxStage>
      <Scene props={props} />
    </FxStage>
  );
}
