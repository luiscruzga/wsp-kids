import { View } from 'react-native';
import Animated, { FlipInEasyX, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { FxSpot, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { TurnBanner, useStage } from '../../ui/kit';
import { CARD_RATIO, CardView } from '../cartas/CardView';
import { game, type GuerraAction, type GuerraState } from './logic';

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<GuerraState, GuerraAction>) {
  useOnChange(state, (p, s) => {
    const flipped = s.table.filter((x) => x !== null).length > p.table.filter((x) => x !== null).length;
    if (flipped) fx.play('flip');
    if (s.battles > p.battles) {
      if (s.last === -1) {
        fx.play('hit');
        juice.shake(9);
        juice.flash('#F2384B', 0.18);
        juice.banner('¡GUERRA!', { emoji: '⚔️', color: palette.tangerine });
      } else if (s.last !== null) {
        fx.play(s.pot > 2 ? 'levelup' : 'coin');
        if (s.pot > 2) juice.banner(`¡+${s.pot} cartas!`, { emoji: players[s.last].emoji, color: players[s.last].color });
      }
    }
  });
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const cw = Math.round(Math.max(70, Math.min(120, (stage.width || 360) / 4)));

  const side = (i: 0 | 1) => {
    const p = players[i];
    const active = state.phase === 'flip' && state.turn === i;
    const canFlip = canAct && active;
    return (
      <View style={{ alignItems: 'center', gap: 8, flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: active ? p.color : c.surface }}>
          <Text style={{ fontSize: 20 }}>{p.emoji}</Text>
          <Text variant="bodyBold" color={active ? palette.ink : c.text} numberOfLines={1} style={{ maxWidth: 110 }}>
            {p.name}
          </Text>
        </View>
        <Text variant="small" muted>
          Ganadas: {state.won[i]} · Quedan: {state.piles[i].length}
        </Text>
        {state.piles[i].length ? (
          <CardView card={-1} width={cw * 0.8} lifted={canFlip} onPress={canFlip ? () => dispatch({ t: 'flip' }) : undefined} label={`Mazo de ${p.name}: ${state.piles[i].length} cartas${canFlip ? '. Toca para voltear' : ''}`} />
        ) : (
          <View style={{ width: cw * 0.8, height: cw * 0.8 * CARD_RATIO }} />
        )}
        {canFlip && <Button label="¡Voltear!" variant="sunshine" onPress={() => dispatch({ t: 'flip' })} />}
      </View>
    );
  };

  const msg =
    state.phase === 'reveal'
      ? '¿Quién gana?'
      : state.last === -1
        ? `¡Empate! Las cartas quedan en juego (${state.pot}) ⚔️`
        : state.last !== null
          ? `¡${players[state.last].name} se lleva las cartas!`
          : 'Voltea una carta: ¡gana la más alta! (la A es la mayor)';

  return (
    <View style={{ flex: 1, gap: 12, paddingVertical: 10, justifyContent: 'space-around' }} onLayout={stage.onLayout}>
      {state.phase === 'flip' && <TurnBanner player={players[state.turn]} />}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, minHeight: cw * CARD_RATIO + 10 }}>
        {[0, 1].map((i) => {
          const fresh = state.table[i];
          const card = fresh ?? (state.table[0] === null && state.table[1] === null ? state.prev[i] : null);
          const winner = fresh === null && state.last === i;
          return (
            <View key={i} style={{ alignItems: 'center', gap: 4 }}>
              {card !== null ? (
                <Animated.View key={`${card}-${state.battles}`} entering={reducedMotion || !fresh ? undefined : FlipInEasyX.springify().damping(14).stiffness(220).mass(1)}>
                  <FxSpot when={winner} effect="sparkle" color={players[i].color} anim="jump" reducedMotion={reducedMotion}>
                    <CardView card={card} width={cw} selected={winner} dim={fresh === null && !winner} />
                  </FxSpot>
                </Animated.View>
              ) : (
                <View style={{ width: cw, height: cw * CARD_RATIO, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: c.textMuted }} />
              )}
              <Text variant="tiny" muted>
                {players[i].emoji} {players[i].name.toUpperCase()}
              </Text>
            </View>
          );
        })}
      </View>
      <Animated.View key={`${state.battles}-${state.phase}`} entering={reducedMotion ? undefined : ZoomIn.springify().damping(14).stiffness(220).mass(1)}>
        <Text variant="h3" center>
          {msg}
        </Text>
      </Animated.View>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {side(0)}
        {side(1)}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'guerra',
  title: 'Carta mayor',
  tagline: 'Voltea y que gane la carta más alta',
  emoji: '⚔️',
  color: palette.sky,
  category: 'cartas',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 2,
  rules: [
    'Cada uno tiene la mitad del mazo, boca abajo.',
    'Por turnos, cada uno voltea su carta de arriba.',
    'La carta más alta se lleva las dos. La A es la mayor, después K, Q, J, 10…',
    'Si empatan, las cartas quedan en juego y se las lleva quien gane la siguiente.',
    'Cuando se acaban las cartas, ¡gana quien juntó más!',
  ],
  component: turnBasedComponent(game, Board),
  difficulty: false,
  scoring: 'wins',
  networkable: 'turn',
};
