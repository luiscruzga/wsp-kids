import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { FxSpot, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { PlayerScores, TurnBanner, useStage } from '../../ui/kit';
import { countPieces, game, isKing, movesFor, owner, type DamasAction, type DamasState } from './logic';

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<DamasState, DamasAction>) {
  useOnChange(state, (p, s) => {
    if (!s.last || s.moves === p.moves) return;
    const crowned = isKing(s.board[s.last.to]) && !isKing(p.board[s.last.from]);
    if (s.last.captured !== null) {
      fx.play('hit');
      fx.haptic('heavy');
      juice.shake(7);
      juice.flash('#FFFFFF', 0.2);
    } else fx.play('click');
    if (crowned) {
      fx.play('levelup');
      juice.banner('¡Coronada!', { emoji: '👑', color: players[owner(s.board[s.last.to])]?.color });
    }
  });
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const [picked, setPicked] = useState<number | null>(null);
  const over = !!game.outcome(state);
  const moves = over ? [] : movesFor(state);
  const movable = new Set(moves.map((m) => m.from));
  const sel = state.chain ?? (picked !== null && movable.has(picked) ? picked : null);
  const targets = new Set(moves.filter((m) => m.from === sel).map((m) => m.to));
  const forced = moves.some((m) => m.captured !== null);
  const side = Math.max(220, Math.min(stage.width - 16, stage.height - 16, 600));
  const cell = Math.floor((side - 12) / 8);
  const cur = players[state.turn];

  const press = (i: number) => {
    if (!canAct) return;
    if (sel !== null && targets.has(i)) {
      dispatch({ from: sel, to: i });
      setPicked(null);
      return;
    }
    if (movable.has(i)) setPicked(i);
  };

  const status = over ? null : cur.cpu ? `${cur.name} está pensando…` : state.chain !== null ? '¡Sigue comiendo con la misma ficha!' : forced ? `${cur.name}: ¡tienes que comer!` : `Turno de ${cur.name}`;

  return (
    <View style={{ flex: 1, padding: 12, gap: 10 }}>
      <PlayerScores players={players} scores={[countPieces(state.board, 0), countPieces(state.board, 1)]} current={over ? undefined : state.turn} />
      {status && <TurnBanner player={cur} text={status} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <View
            style={{
              padding: 4,
              borderRadius: radius.md,
              borderWidth: 2,
              borderColor: c.border,
              backgroundColor: palette.ink,
              boxShadow: `4px 4px 0px ${c.shadow}`,
            }}
          >
            <View style={{ width: cell * 8, flexDirection: 'row', flexWrap: 'wrap', borderRadius: radius.sm, overflow: 'hidden' }}>
              {state.board.map((p, i) => {
                const r = i >> 3;
                const col = i & 7;
                const dark = (r + col) % 2 === 1;
                const who = owner(p);
                const isSel = sel === i;
                const isTarget = targets.has(i);
                const canMove = canAct && movable.has(i);
                const wasLast = state.last?.from === i || state.last?.to === i;
                const label = `Casilla fila ${r + 1} columna ${col + 1}${who >= 0 ? `, ficha de ${players[who].name}${isKing(p) ? ' (dama)' : ''}` : ''}${isTarget ? ', puedes mover aquí' : ''}`;
                return (
                  <Pressable
                    key={i}
                    onPress={() => press(i)}
                    disabled={!dark || !canAct}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: isSel }}
                    style={{
                      width: cell,
                      height: cell,
                      backgroundColor: dark ? (wasLast ? palette.grape : palette.ink2) : palette.sand,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {isTarget && <View style={{ width: cell * 0.36, height: cell * 0.36, borderRadius: cell, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />}
                    {who >= 0 && (
                      <Animated.View
                        key={`${i}-${p}-${state.moves}`}
                        entering={state.last?.to === i && !reducedMotion ? ZoomIn.springify().damping(13).stiffness(220).mass(1) : undefined}
                        style={{
                          width: cell * 0.8,
                          height: cell * 0.8,
                          borderRadius: cell,
                          backgroundColor: players[who].color,
                          borderWidth: isSel ? 4 : 2,
                          borderColor: isSel ? palette.sunshine : canMove && forced ? palette.cream : palette.ink,
                          alignItems: 'center',
                          justifyContent: 'center',
                          boxShadow: `0px 3px 0px ${palette.ink}`,
                          transform: [{ translateY: isSel ? -3 : 0 }],
                        }}
                      >
                        <FxSpot immediate when={state.last?.to === i && state.last.captured !== null} effect="burst" color={players[who].color} anim="squash" reducedMotion={reducedMotion}>
                          <Text style={{ fontSize: cell * 0.36, lineHeight: cell * 0.46 }}>{isKing(p) ? '👑' : players[who].emoji}</Text>
                        </FxSpot>
                      </Animated.View>
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'damas',
  title: 'Damas',
  tagline: 'Salta y come las fichas rivales',
  emoji: '👑',
  color: palette.bubblegum,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 2,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  rules: [
    'Las fichas avanzan en diagonal, una casilla, siempre hacia adelante.',
    'Para comer, salta sobre una ficha rival a la casilla vacía de atrás (solo hacia adelante).',
    '¡Comer es obligatorio! Si después puedes seguir comiendo, sigues saltando con la misma ficha.',
    'Si llegas al otro lado, tu ficha se corona y se vuelve dama 👑: mueve y come una casilla en cualquier diagonal.',
    'Gana quien deje al rival sin fichas o sin movimientos. Si pasan 40 jugadas cada uno sin comer, es empate.',
  ],
  component: turnBasedComponent(game, Board),
};
