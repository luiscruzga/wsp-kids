import { View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { FxSpot, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { BoardFrame, TurnBanner, Tile, useStage } from '../../ui/kit';
import { game, type GatoAction, type GatoState } from './logic';

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<GatoState, GatoAction>) {
  const stage = useStage();
  useOnChange(state, (p, s) => {
    const placed = s.board.filter((v) => v !== null).length > p.board.filter((v) => v !== null).length;
    if (placed) fx.play('pop', { pitch: p.turn === 0 ? 1 : 1.25 });
    if (s.winner !== null && p.winner === null) {
      fx.play('match');
      juice.shake(6);
      juice.banner('¡Tres en línea!', { emoji: players[s.winner].emoji, color: players[s.winner].color, at: 'center' });
    } else if (s.draw && !p.draw) fx.play('boing');
  });
  const side = Math.max(150, Math.min(stage.width - 24, stage.height - 24, 420));
  const gap = 8;
  const cell = Math.floor((side - 16 - gap * 2) / 3);
  const over = state.winner !== null || state.draw;
  const banner =
    state.winner !== null ? (
      <TurnBanner player={players[state.winner]} text={`¡Ganó ${players[state.winner].name}! 🎉`} />
    ) : state.draw ? (
      <TurnBanner text="¡Empate! 🤝" />
    ) : (
      <TurnBanner player={players[state.turn]} text={players[state.turn].cpu ? `${players[state.turn].name} está pensando…` : undefined} />
    );

  return (
    <View style={{ flex: 1, padding: 12, gap: 12 }}>
      {banner}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <BoardFrame>
            <View style={{ width: cell * 3 + gap * 2, flexDirection: 'row', flexWrap: 'wrap', gap }}>
              {state.board.map((v, i) => {
                const win = state.winLine?.includes(i);
                const p = v !== null ? players[v] : undefined;
                return (
                  <Tile
                    key={i}
                    size={cell}
                    radius={14}
                    lift={v === null ? 3 : 0}
                    bg={p ? (win ? palette.sunshine : p.color) : undefined}
                    selected={win}
                    disabled={!canAct || v !== null || over}
                    onPress={() => dispatch({ cell: i })}
                    label={`Casilla ${Math.floor(i / 3) + 1}-${(i % 3) + 1}${p ? `, de ${p.name}` : ', libre'}`}
                  >
                    {p && (
                      <Animated.View entering={reducedMotion ? undefined : ZoomIn.springify().damping(11).stiffness(220).mass(1)}>
                        <FxSpot trigger={win ? 'win' : 'placed'} effect={win ? 'sparkle' : 'burst'} color={p.color} anim={win ? 'jump' : 'squash'} reducedMotion={reducedMotion}>
                          <Text style={{ fontSize: cell * 0.55, lineHeight: cell * 0.7 }}>{p.emoji}</Text>
                        </FxSpot>
                      </Animated.View>
                    )}
                  </Tile>
                );
              })}
            </View>
          </BoardFrame>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'gato',
  title: 'Gato',
  tagline: 'Tres en línea y ganas',
  emoji: '❌',
  color: palette.sky,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  rules: [
    'Por turnos, cada jugador pone su ficha en una casilla libre.',
    'Gana quien haga tres en línea: horizontal, vertical o en diagonal.',
    'Si se llenan las 9 casillas sin línea, es empate.',
    'En Difícil, Pandi Bot no pierde nunca… ¿puedes empatarle?',
  ],
  component: turnBasedComponent(game, Board),
};
