/** Rompe el hielo: tap a block to break it, whoever drops the penguin loses a life. Falls run on the UI thread. */
import { memo, useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useFieldMap, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { PlayerScores, TurnBanner, useStage } from '../../ui/kit';
import { Penguin } from './art';
import { game, supports, type HieloAction, type HieloState } from './logic';

const WAVE_MS = 130;
const SPRING = { damping: 13, stiffness: 240, mass: 1 };

/** Falls into the water when `alive` turns false (after `delay`), pops back on a new round. */
function useFall(alive: boolean, delay: number, reduced: boolean) {
  const v = useSharedValue(alive ? 1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (reduced) v.set(alive ? 1 : 0);
    else v.set(alive ? withSpring(1, SPRING) : withDelay(delay, withTiming(0, { duration: 320, easing: Easing.in(Easing.quad) })));
  }, [alive, delay, reduced, v]);
  return useAnimatedStyle(() => ({ opacity: Math.min(1, Math.max(0, v.value * 1.6)), transform: [{ translateY: (1 - v.value) * 14 }, { rotate: `${(1 - v.value) * 24}deg` }, { scale: 0.35 + v.value * 0.65 }] }));
}

const Block = memo(function Block({ ice, size, delay, shaky, reduced }: { ice: number; size: number; delay: number; shaky: boolean; reduced: boolean }) {
  const style = useFall(ice > 0, delay, reduced);
  const thick = ice > 1;
  return (
    <Animated.View pointerEvents="none" style={[{ width: size, height: size, borderRadius: 9, borderWidth: 2, borderBottomWidth: 5, borderColor: palette.ink, backgroundColor: palette.paper, overflow: 'hidden' }, style]}>
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: palette.sky, opacity: thick ? 0.85 : 0.32 }} />
      <View style={{ position: 'absolute', left: '12%', top: '12%', width: '42%', height: '14%', borderRadius: 6, backgroundColor: palette.paper }} />
      {thick && <Text style={{ position: 'absolute', right: 2, bottom: 0, fontSize: size * 0.34, lineHeight: size * 0.44 }}>❄️</Text>}
      {shaky && (
        <>
          <View style={{ position: 'absolute', left: '46%', top: '34%', width: 2, height: '40%', backgroundColor: palette.ink2, transform: [{ rotate: '28deg' }] }} />
          <View style={{ position: 'absolute', left: '58%', top: '30%', width: 2, height: '28%', backgroundColor: palette.ink2, transform: [{ rotate: '-38deg' }] }} />
        </>
      )}
    </Animated.View>
  );
});

function PenguinSpot({ up, delay, size, mood, hop, reduced }: { up: boolean; delay: number; size: number; mood: 'happy' | 'wow'; hop: number; reduced: boolean }) {
  const fall = useFall(up, delay, reduced);
  const y = useSharedValue(0);
  useEffect(() => {
    if (!hop || reduced) return;
    y.set(withSequence(withTiming(-7, { duration: 90 }), withSpring(0, SPRING)));
  }, [hop, reduced, y]);
  const jump = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View pointerEvents="none" style={fall}>
      <Animated.View style={jump}>
        <Penguin size={size} mood={mood} />
      </Animated.View>
    </Animated.View>
  );
}

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<HieloState, HieloAction>) {
  const stage = useStage();
  const { ref, onLayout, map } = useFieldMap();
  const n = state.size;
  const side = Math.max(200, Math.min(stage.width - 12, stage.height - 8, 560));
  const pad = 10;
  const cell = (side - pad * 2 - 4) / n;
  const waves = new Map((state.last?.fell ?? []).map((f) => [f.c, f.w]));

  useOnChange(state, (p, s) => {
    const l = s.last;
    if (!l || l === p.last) return;
    const at = map(pad + ((l.cell % n) + 0.5) * cell, pad + (Math.floor(l.cell / n) + 0.5) * cell);
    fx.play(l.fell.length ? 'hit' : 'click', { pitch: 1.2 });
    fx.haptic(l.fell.length > 1 ? 'medium' : 'light');
    juice.burst(at[0], at[1], { colors: [palette.paper, palette.sky], count: 10, speed: 260 });
    if (l.fell.length > 3) juice.banner(`¡Cayeron ${l.fell.length}!`, { emoji: '🧊', color: palette.sky });
    if (l.peng) {
      const who = players[l.by];
      fx.play('splash');
      fx.haptic('heavy');
      juice.banner(`¡Al agua! ${who.name} pierde una vida`, { emoji: '🐧', color: who.color });
    }
  });

  const over = state.phase === 'over';
  const cur = players[state.turn];
  const scared = supports(state.ice, n, state.peng) < 4;
  const px = pad + (state.peng % n) * cell;
  const py = pad + Math.floor(state.peng / n) * cell;
  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <PlayerScores players={players} scores={state.lives.map((l) => (l > 0 ? '❤️'.repeat(l) : '💤'))} current={over ? undefined : state.turn} />
      {!over && <TurnBanner player={cur} text={state.phase === 'fall' ? '¡Pobre pingüino!' : canAct ? '¡Te toca! Rompe un hielo' : `Turno de ${cur.name}`} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <View ref={ref} onLayout={onLayout} collapsable={false} style={{ width: side, height: side, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sky, boxShadow: `4px 4px 0px ${palette.ink}` }}>
            {state.ice.map((v, c) => (
              <Pressable
                key={c}
                disabled={!canAct || v === 0 || c === state.peng}
                onPress={() => dispatch({ t: 'hit', cell: c })}
                accessibilityRole="button"
                accessibilityLabel={c === state.peng ? 'Pingüino' : v === 0 ? 'Agua' : `Hielo${v > 1 ? ' grueso' : ''}, fila ${Math.floor(c / n) + 1}, columna ${(c % n) + 1}`}
                style={{ position: 'absolute', left: pad + (c % n) * cell, top: pad + Math.floor(c / n) * cell, width: cell, height: cell, padding: 1.5 }}
              >
                <Block ice={v} size={cell - 3} delay={(waves.get(c) ?? 0) * WAVE_MS} shaky={v > 0 && c !== state.peng && supports(state.ice, n, c) === 3} reduced={reducedMotion} />
              </Pressable>
            ))}
            <View pointerEvents="none" style={{ position: 'absolute', left: px - cell * 0.12, top: py - cell * 0.35 }}>
              <PenguinSpot up={state.ice[state.peng] > 0} delay={(waves.get(state.peng) ?? 0) * WAVE_MS + 60} size={cell * 1.24} mood={scared ? 'wow' : 'happy'} hop={state.last?.k ?? 0} reduced={reducedMotion} />
            </View>
          </View>
        )}
      </View>
      <Text variant="tiny" muted center>
        Los hielos con grietas están por caer 👀
      </Text>
    </View>
  );
}

function Thumb({ size }: { size: number; reducedMotion: boolean }) {
  return <Penguin size={size} />;
}

export const def: GameDef = {
  id: 'rompehielos',
  title: 'Rompe el hielo',
  tagline: '¡Que no se caiga el pingüino!',
  emoji: '🐧',
  color: palette.sky,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  isNew: true,
  thumb: Thumb,
  variants: {
    label: 'Vidas',
    options: [
      { value: '1', label: '❤️ 1' },
      { value: '2', label: '❤️ 2' },
      { value: '3', label: '❤️ 3' },
    ],
    default: '2',
  },
  rules: [
    'Por turnos, cada uno rompe un hielo. ¡No puedes pasar!',
    'Los hielos se afirman entre ellos: cada uno necesita apoyo en 3 de sus 4 lados. El del pingüino aguanta con 2.',
    'Si un hielo queda sin apoyo se cae, y puede botar a los de al lado.',
    'Los hielos con copo ❄️ son gruesos: necesitan dos golpes.',
    'Si botas al pingüino pierdes una vida. ¡Gana el último que quede con vidas!',
  ],
  component: turnBasedComponent(game, Board),
};
