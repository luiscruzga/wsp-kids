import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { FxSpot, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { TurnBanner, useStage } from '../../ui/kit';
import { CARD_RATIO, CardView, SUIT_COLORS, SuitGlyph } from '../cartas/CardView';
import { cardName, rankOf, SUIT_NAMES, SUIT_SYMBOLS } from '../cartas/deck';
import { canDraw, canPass, game, playable, type OchoAction, type OchoState } from './logic';

function lastText(s: OchoState, names: string[]): string {
  const l = s.last;
  if (!l) return '¡Que empiece la partida!';
  const who = names[l.by];
  switch (l.kind) {
    case 'play':
      return rankOf(l.card!) === 8 ? `${who} jugó un 8 loco ✨` : `${who} jugó ${cardName(l.card!)}`;
    case 'draw':
      return `${who} robó una carta`;
    case 'pass':
      return `${who} pasó`;
    case 'suit':
      return `${who} eligió ${SUIT_NAMES[l.suit!]} ${SUIT_SYMBOLS[l.suit!]}`;
  }
}

export function Board({ state, dispatch, players, myPlayerIndex, canAct, reducedMotion, fx }: TurnBoardProps<OchoState, OchoAction>) {
  useOnChange(state, (p, s) => {
    if (!s.last || s.last === p.last) return;
    if (s.last.kind === 'play') {
      fx.play('whoosh');
      if (s.last.card !== undefined && s.last.card % 13 === 7) {
        fx.play('power');
        juice.banner('¡Ocho loco!', { emoji: '🌀', color: palette.grape });
      }
      const left = s.hands[s.last.by]?.length ?? 0;
      if (left === 1) juice.banner('¡Última carta!', { emoji: players[s.last.by]?.emoji, color: players[s.last.by]?.color });
    } else if (s.last.kind === 'draw') fx.play('flip');
    else if (s.last.kind === 'suit') fx.play('sparkle');
    else fx.play('tick');
  });
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const me = myPlayerIndex ?? 0;
  const myTurn = canAct && state.turn === me;
  const hand = state.hands[me] ?? [];
  const okCards = myTurn ? playable(state, me) : [];
  const W = stage.width || 360;
  const cw = Math.round(Math.max(52, Math.min(84, W / 5.6)));
  const pileW = Math.round(Math.max(64, Math.min(96, W / 4.4)));
  const spacing = hand.length > 1 ? Math.max(cw * 0.42, Math.min(cw + 6, (W - 24 - cw) / (hand.length - 1))) : cw;
  const handWidth = cw + spacing * Math.max(0, hand.length - 1);
  const topCard = state.discard[state.discard.length - 1];
  const others = players.map((_, i) => i).filter((i) => i !== me);
  const sorted = hand.slice().sort((a, b) => a - b);

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }} onLayout={stage.onLayout}>
      {/* Opponents */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {others.map((i) => {
          const p = players[i];
          const active = state.turn === i && state.phase !== 'over';
          return (
            <View
              key={i}
              accessible
              accessibilityLabel={`${p.name} tiene ${state.hands[i].length} cartas`}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: c.border,
                backgroundColor: active ? p.color : c.surface,
                boxShadow: active ? `3px 3px 0px ${c.shadow}` : undefined,
              }}
            >
              <Text style={{ fontSize: 22 }}>{p.emoji}</Text>
              <View>
                <Text variant="small" color={active ? palette.ink : c.text} numberOfLines={1} style={{ maxWidth: 90 }}>
                  {p.name}
                </Text>
                <Text variant="tiny" color={active ? palette.ink : c.textMuted}>
                  {state.hands[i].length === 1 ? '¡1 carta!' : `${state.hands[i].length} cartas`}
                </Text>
              </View>
              <View style={{ flexDirection: 'row' }}>
                {state.hands[i].slice(0, 5).map((_, k) => (
                  <View key={k} style={{ marginLeft: k ? -14 : 0 }}>
                    <CardView card={-1} width={22} />
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </View>

      {/* Table */}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22 }}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <View>
              {state.deck.length > 1 && <CardView card={-1} width={pileW} style={{ position: 'absolute', left: 4, top: 4 }} />}
              {state.deck.length > 0 || state.discard.length > 1 ? (
                <CardView
                  card={-1}
                  width={pileW}
                  lifted={myTurn && canDraw(state)}
                  onPress={myTurn && canDraw(state) ? () => dispatch({ t: 'draw' }) : undefined}
                  label={`Mazo: ${state.deck.length} cartas. Toca para robar`}
                />
              ) : (
                <View style={{ width: pileW, height: pileW * CARD_RATIO, borderRadius: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: c.textMuted }} />
              )}
            </View>
            <Text variant="tiny" muted>
              MAZO · {state.deck.length}
            </Text>
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Animated.View key={topCard} entering={reducedMotion ? undefined : ZoomIn.springify().damping(14).stiffness(220).mass(1)}>
              <FxSpot immediate when={state.last?.kind === 'play'} effect={topCard % 13 === 7 ? 'confetti' : 'ring'} color={players[state.last?.by ?? 0]?.color} anim="squash" reducedMotion={reducedMotion}>
                <CardView card={topCard} width={pileW} />
              </FxSpot>
            </Animated.View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: palette.cream }}>
              <Text variant="tiny" color={palette.ink}>
                PINTA
              </Text>
              <SuitGlyph suit={state.suit} size={16} />
            </View>
          </View>
        </View>
        <Text variant="small" muted center accessibilityLiveRegion="polite">
          {lastText(state, players.map((p) => p.name))}
        </Text>
        {state.phase !== 'over' && <TurnBanner player={players[state.turn]} text={state.turn === me && canAct ? (state.phase === 'suit' ? '¡Elige una pinta!' : `¡Te toca, ${players[me].name}!`) : `Turno de ${players[state.turn].name}`} />}
      </View>

      {/* My area */}
      {myTurn && state.phase === 'suit' ? (
        <Animated.View entering={FadeInDown} style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, flexWrap: 'wrap', paddingBottom: 8 }}>
          {[0, 1, 2, 3].map((s) => (
            <Button key={s} variant="secondary" size="lg" accessibilityLabel={`Elegir ${SUIT_NAMES[s]}`} onPress={() => dispatch({ t: 'suit', suit: s })}>
              <Text style={{ fontSize: 30, lineHeight: 36, color: SUIT_COLORS[s] }}>{SUIT_SYMBOLS[s]}</Text>
            </Button>
          ))}
        </Animated.View>
      ) : (
        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, minHeight: 40 }}>
            {myTurn && canDraw(state) && (
              <Text variant="small" color={c.primary}>
                No tienes cartas que sirvan: ¡roba una del mazo! 👆
              </Text>
            )}
            {myTurn && canPass(state) && <Button label={state.drawn !== null ? 'Pasar turno' : 'Pasar'} size="sm" variant="sunshine" onPress={() => dispatch({ t: 'pass' })} />}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: cw * 0.2, paddingHorizontal: 12, paddingBottom: 6 }}>
            <View style={{ width: handWidth, height: cw * CARD_RATIO }}>
              {sorted.map((card, k) => {
                const ok = okCards.includes(card);
                return (
                  <View key={card < 0 ? `hidden-${k}` : card} style={{ position: 'absolute', left: k * spacing, top: 0 }}>
                    <CardView card={card} width={cw} lifted={ok} dim={myTurn && !ok} onPress={ok ? () => dispatch({ t: 'play', card }) : undefined} label={`${cardName(card)}${ok ? ', se puede jugar' : ''}`} />
                  </View>
                );
              })}
            </View>
          </ScrollView>
          <Text variant="tiny" muted center>
            {players[me].emoji} TUS CARTAS · {hand.length}
          </Text>
        </View>
      )}
    </View>
  );
}

export const def: GameDef = {
  id: 'ocholocos',
  title: 'Ocho locos',
  tagline: 'Junta pinta o número… ¡y el 8 cambia todo!',
  emoji: '🃏',
  color: palette.bubblegum,
  category: 'cartas',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  rules: [
    'Cada uno parte con 7 cartas (5 si juegan 4).',
    'En tu turno juega una carta de la misma pinta (♥ ♦ ♣ ♠) o del mismo número que la de arriba.',
    'El 8 es loco: lo puedes jugar siempre y eliges la pinta que sigue.',
    'Si no tienes ninguna que sirva, roba una del mazo. Si sirve, la juegas; si no, pasas.',
    '¡Gana quien se queda primero sin cartas!',
  ],
  component: turnBasedComponent(game, Board),
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
};
