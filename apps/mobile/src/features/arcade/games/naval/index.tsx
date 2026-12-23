import { memo } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useFieldMap, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { HudRow, TurnBanner, useStage } from '../../ui/kit';
import { fleetSeenBy, FLEET, game, isSunk, SEA, type NavalAction, type NavalState } from './logic';

const Ship = memo(function Ship({ cells, cell, sunk }: { cells: number[]; cell: number; sunk: boolean }) {
  const across = cells[1] === cells[0] + 1;
  const len = cells.length * cell - 6;
  const thick = cell - 8;
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: (cells[0] % SEA) * cell + (across ? 3 : 4),
        top: Math.floor(cells[0] / SEA) * cell + (across ? 4 : 3),
        width: across ? len : thick,
        height: across ? thick : len,
        borderRadius: thick / 2,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: sunk ? palette.ink2 : palette.sunshine,
      }}
    />
  );
});

const Shot = memo(function Shot({ i, v, cell, reduced }: { i: number; v: number; cell: number; reduced: boolean }) {
  const s = v === 2 ? cell * 0.62 : cell * 0.34;
  return (
    <Animated.View
      pointerEvents="none"
      entering={reduced ? undefined : ZoomIn.duration(180)}
      style={{ position: 'absolute', left: ((i % SEA) + 0.5) * cell - s / 2, top: (Math.floor(i / SEA) + 0.5) * cell - s / 2, width: s, height: s, borderRadius: s / 2, borderWidth: 2, borderColor: palette.ink, backgroundColor: v === 2 ? palette.danger : palette.paper }}
    />
  );
});

const Grid = memo(function Grid({ cell }: { cell: number }) {
  return (
    <>
      {Array.from({ length: SEA - 1 }, (_, k) => (
        <View key={k} pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: (k + 1) * cell, height: 1, backgroundColor: palette.ink, opacity: 0.25 }} />
      ))}
      {Array.from({ length: SEA - 1 }, (_, k) => (
        <View key={`v${k}`} pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, left: (k + 1) * cell, width: 1, backgroundColor: palette.ink, opacity: 0.25 }} />
      ))}
    </>
  );
});

function Sea({ cell, fleet, shots, onShoot, reduced }: { cell: number; fleet: number[][]; shots: number[]; onShoot?: (c: number) => void; reduced: boolean }) {
  return (
    <View style={{ width: cell * SEA + 4, height: cell * SEA + 4, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sky, boxShadow: `3px 3px 0px ${palette.ink}` }}>
      <Grid cell={cell} />
      {fleet.map((s) => (s.length ? <Ship key={s.join()} cells={s} cell={cell} sunk={isSunk(s, shots)} /> : null))}
      {shots.map((v, i) => (v ? <Shot key={i} i={i} v={v} cell={cell} reduced={reduced} /> : null))}
      {onShoot &&
        shots.map((v, i) =>
          v ? null : (
            <Pressable
              key={`p${i}`}
              onPress={() => onShoot(i)}
              accessibilityRole="button"
              accessibilityLabel={`Disparar a fila ${Math.floor(i / SEA) + 1}, columna ${(i % SEA) + 1}`}
              style={({ pressed }) => ({ position: 'absolute', left: (i % SEA) * cell, top: Math.floor(i / SEA) * cell, width: cell, height: cell, backgroundColor: pressed ? palette.sunshine : 'transparent' })}
            />
          ),
        )}
    </View>
  );
}

export function Board({ state, dispatch, players, myPlayerIndex, canAct, reducedMotion, fx }: TurnBoardProps<NavalState, NavalAction>) {
  const stage = useStage();
  const { ref, onLayout, map } = useFieldMap();
  const me = myPlayerIndex === 1 ? 1 : 0;
  const foe = 1 - me;
  const myTurn = canAct && state.turn === me;
  const setup = state.phase === 'setup';
  // in a call there is less room: my own sea shrinks so the one to tap stays big
  const mini = stage.height < 520 ? 0.36 : 0.56;
  const big = Math.floor(Math.max(18, Math.min((stage.width - 12) / SEA, (stage.height - 70) / (setup ? SEA : SEA * (1 + mini)), 54)));
  const small = Math.floor(big * mini);

  useOnChange(state, (p, s) => {
    const l = s.last;
    if (!l || l === p.last) return;
    fx.play(l.hit ? 'hit' : 'splash');
    fx.haptic(l.hit ? 'medium' : 'light');
    if (l.by === me) {
      const at = map(((l.cell % SEA) + 0.5) * big, (Math.floor(l.cell / SEA) + 0.5) * big);
      if (l.hit) juice.burst(at[0], at[1], { colors: [palette.danger, palette.sunshine], count: 14, speed: 300 });
      else juice.ring(at[0], at[1], palette.paper, big * 1.8);
    }
    if (l.sunk) juice.banner(`¡${players[l.by].name} hundió un barco de ${l.sunk}!`, { emoji: '🚢', color: players[l.by].color });
  });

  const left = state.fleets[foe].filter((s) => !isSunk(s, state.shots[foe])).length;
  return (
    <View style={{ flex: 1, padding: 6, gap: 8 }}>
      {state.phase !== 'over' && (
        <TurnBanner player={players[state.turn]} text={setup ? (myTurn ? 'Esconde tu flota' : `${players[state.turn].name} esconde su flota…`) : myTurn ? '¡Dispara!' : `${players[state.turn].name} está apuntando…`} />
      )}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 }} onLayout={stage.onLayout}>
        {stage.ready && setup && (
          <>
            <Sea cell={big} fleet={state.fleets[me]} shots={state.shots[me]} reduced={reducedMotion} />
            {myTurn && (
              <HudRow>
                <Button label="🎲 Mezclar" variant="secondary" onPress={() => dispatch({ t: 'shuffle' })} />
                <Button label="¡Listo! ⚓" variant="primary" onPress={() => dispatch({ t: 'ready' })} />
              </HudRow>
            )}
          </>
        )}
        {stage.ready && !setup && (
          <>
            <Text variant="small">
              {players[foe].emoji} Mar de {players[foe].name} · quedan {left} de {FLEET.length}
            </Text>
            <View ref={ref} onLayout={onLayout} collapsable={false}>
              <Sea cell={big} fleet={fleetSeenBy(state, foe, me)} shots={state.shots[foe]} onShoot={myTurn ? (cell) => dispatch({ t: 'shoot', cell }) : undefined} reduced={reducedMotion} />
            </View>
            <Text variant="small">
              {players[me].emoji} Flota de {players[me].name}
            </Text>
            <Sea cell={small} fleet={state.fleets[me]} shots={state.shots[me]} reduced={reducedMotion} />
          </>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'naval',
  title: 'Batalla naval',
  tagline: 'Encuentra la flota escondida',
  emoji: '🚢',
  color: palette.sky,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  isNew: true,
  rules: [
    'Cada uno esconde 5 barcos: uno de 4, dos de 3 y dos de 2. Toca “Mezclar” hasta que te guste.',
    'Toca una casilla del mar rival para disparar. Rojo es ¡le diste! y blanco es agua.',
    'Si le das, disparas otra vez.',
    'Los barcos nunca se tocan entre ellos. ¡Usa esa pista!',
    'Gana quien hunde primero toda la flota.',
  ],
  component: turnBasedComponent(game, Board),
};
