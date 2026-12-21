import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, Keyframe, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { FxSpot, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef, PlayerProfile } from '../../types';
import { TurnBanner, useStage } from '../../ui/kit';
import { COLS, dropRow, game, ROWS, type CuatroAction, type CuatroState } from './logic';

function Disc({ player, size, win, dropFrom, reducedMotion }: { player: PlayerProfile; size: number; win?: boolean; dropFrom?: number; reducedMotion: boolean }) {
  const entering =
    dropFrom !== undefined && !reducedMotion
      ? new Keyframe({
          0: { transform: [{ translateY: -dropFrom }] },
          100: { transform: [{ translateY: 0 }], easing: Easing.bounce },
        }).duration(260 + dropFrom * 0.6)
      : undefined;
  return (
    <Animated.View
      entering={entering}
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: player.color,
        borderWidth: win ? 4 : 2,
        borderColor: win ? palette.sunshine : palette.ink,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `2px 2px 0px ${palette.ink}`,
      }}
    >
      <FxSpot when={!!win} effect="sparkle" color={player.color} anim="jump" reducedMotion={reducedMotion}>
        <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}>{player.emoji}</Text>
      </FxSpot>
    </Animated.View>
  );
}

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<CuatroState, CuatroAction>) {
  useOnChange(state, (p, s) => {
    if (s.last !== null && s.last !== p.last) {
      fx.play('drop', { pitch: 0.9 + (s.last % COLS) * 0.04 });
      const row = Math.floor(s.last / COLS);
      setTimeout(() => {
        fx.play('bump');
        fx.haptic('light');
        juice.shake(2 + row * 0.6);
        if (s.winner !== null) {
          fx.play('match');
          juice.shake(8);
          juice.flash('#FFF7EC', 0.3);
          juice.banner('¡4 en línea!', { emoji: players[s.winner].emoji, color: players[s.winner].color, at: 'center' });
        }
      }, reducedMotion ? 0 : 200 + row * 70);
    }
  });
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const [hover, setHover] = useState<number | null>(null);
  const gap = 4;
  const cell = Math.max(28, Math.floor(Math.min((Math.min(stage.width, 620) - 28) / COLS, (stage.height - 30) / (ROWS + 1)) - gap));
  const over = state.winner !== null || state.draw;
  const me = players[state.turn];

  const banner =
    state.winner !== null ? (
      <TurnBanner player={players[state.winner]} text={`¡${players[state.winner].name} hizo 4 en línea! 🎉`} />
    ) : state.draw ? (
      <TurnBanner text="¡Empate! 🤝" />
    ) : (
      <TurnBanner player={me} text={me.cpu ? `${me.name} está pensando…` : `Turno de ${me.name}: elige una columna`} />
    );

  return (
    <View style={{ flex: 1, padding: 12, gap: 10 }}>
      {banner}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <View style={{ alignItems: 'center' }}>
            {/* preview row */}
            <View style={{ flexDirection: 'row', gap, height: cell + 4, paddingHorizontal: 8 }}>
              {Array.from({ length: COLS }, (_, col) => (
                <View key={col} style={{ width: cell, alignItems: 'center', justifyContent: 'center', opacity: 0.55 }}>
                  {canAct && !over && hover === col && dropRow(state.board, col) >= 0 && <Disc player={me} size={cell - 6} reducedMotion />}
                </View>
              ))}
            </View>
            <View
              style={{
                flexDirection: 'row',
                gap,
                padding: 8,
                borderRadius: radius.lg,
                borderWidth: 2,
                borderColor: c.border,
                backgroundColor: palette.sky,
                boxShadow: `4px 4px 0px ${c.shadow}`,
              }}
            >
              {Array.from({ length: COLS }, (_, col) => {
                const full = dropRow(state.board, col) < 0;
                return (
                  <Pressable
                    key={col}
                    disabled={!canAct || over || full}
                    onPress={() => dispatch({ col })}
                    onHoverIn={() => setHover(col)}
                    onHoverOut={() => setHover((h) => (h === col ? null : h))}
                    accessibilityRole="button"
                    accessibilityLabel={`Columna ${col + 1}${full ? ', llena' : ''}`}
                    style={({ pressed }) => ({ gap, borderRadius: radius.md, backgroundColor: pressed || hover === col ? 'rgba(255,247,236,0.25)' : 'transparent' })}
                  >
                    {Array.from({ length: ROWS }, (_, row) => {
                      const i = row * COLS + col;
                      const v = state.board[i];
                      return (
                        <View
                          key={row}
                          style={{ width: cell, height: cell, borderRadius: cell / 2, backgroundColor: c.bg, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}
                        >
                          {v >= 0 && (
                            <Disc
                              key={`${i}-${v}`}
                              player={players[v]}
                              size={cell - 4}
                              win={state.winLine?.includes(i)}
                              dropFrom={state.last === i ? (row + 1) * (cell + gap) : undefined}
                              reducedMotion={reducedMotion}
                            />
                          )}
                        </View>
                      );
                    })}
                  </Pressable>
                );
              })}
            </View>
            {over && state.winner !== null && (
              <Animated.View entering={ZoomIn} style={{ marginTop: 10 }}>
                <Text variant="h3">🎉✨🎉</Text>
              </Animated.View>
            )}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'cuatro',
  title: '4 en línea',
  tagline: 'Deja caer fichas y junta cuatro',
  emoji: '🔵',
  color: palette.sunshine,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  rules: [
    'Por turnos, toca una columna para dejar caer tu ficha: cae hasta el fondo.',
    'Gana quien junte 4 fichas seguidas: horizontal, vertical o en diagonal.',
    'Si el tablero se llena sin 4 en línea, es empate.',
    'Tip: las columnas del centro sirven para más líneas.',
  ],
  component: turnBasedComponent(game, Board),
};
