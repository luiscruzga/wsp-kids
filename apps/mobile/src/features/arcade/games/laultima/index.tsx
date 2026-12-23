import { useState } from 'react';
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
import { cartaName, CartaView, COLOR_NAMES, COLORS, RATIO, SHAPES } from './Carta';
import { canDraw, canPass, game, kindOf, playable, SKIP, type UltimaAction, type UltimaState } from './logic';

function lastText(s: UltimaState, names: string[]): string {
  const l = s.last;
  if (!l) return '¡Que empiece la partida!';
  const hit = l.hit !== undefined ? ` · ${names[l.hit]} ${l.count ? `saca ${l.count} y ` : ''}pierde el turno` : '';
  if (l.kind === 'play') return `${names[l.by]} jugó ${cartaName(l.card!)}${l.forgot ? ' y olvidó gritar: +2 cartas' : ''}${hit}`;
  if (l.kind === 'color') return `${names[l.by]} eligió ${COLOR_NAMES[s.color]}${hit}`;
  return `${names[l.by]} ${l.kind === 'draw' ? 'sacó una carta' : 'pasó'}`;
}

export function Board({ state, dispatch, players, myPlayerIndex, canAct, reducedMotion, fx }: TurnBoardProps<UltimaState, UltimaAction>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  /** Hand size when the kid shouted: it only counts for that play. */
  const [shoutAt, setShoutAt] = useState(-1);

  useOnChange(state, (p, s) => {
    const l = s.last;
    if (!l || l === p.last) return;
    fx.play(l.kind === 'play' ? 'whoosh' : l.kind === 'draw' ? 'flip' : l.kind === 'color' ? 'sparkle' : 'tick');
    const who = players[l.by];
    if (l.shout) juice.banner(`¡${who.name} grita ÚLTIMA!`, { emoji: '📣', color: who.color });
    else if (l.forgot) juice.banner('¡Olvidó gritar! +2', { emoji: '🙊', color: who.color });
    else if (l.hit !== undefined && l.count) {
      fx.play('power');
      juice.banner(`+${l.count} para ${players[l.hit].name}`, { emoji: '🎁', color: players[l.hit].color });
    }
  });

  const me = myPlayerIndex !== undefined && state.hands[myPlayerIndex] ? myPlayerIndex : 0;
  const myTurn = canAct && state.turn === me;
  const hand = state.hands[me];
  const ok = myTurn ? playable(state, me) : [];
  const W = stage.width || 360;
  const cw = Math.round(Math.max(50, Math.min(80, W / 6)));
  const pileW = Math.round(Math.max(62, Math.min(92, W / 4.6)));
  const gap = hand.length > 1 ? Math.max(cw * 0.5, Math.min(cw + 6, (W - 24 - cw) / (hand.length - 1))) : cw;
  const top = state.discard[state.discard.length - 1];
  const sorted = hand.slice().sort((a, b) => a - b);
  const needShout = myTurn && hand.length === 2 && ok.length > 0;
  const shouted = shoutAt === state.last?.k;

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 8 }} onLayout={stage.onLayout}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {players.map((p, i) => {
          if (i === me) return null;
          const active = state.turn === i && state.phase !== 'over';
          const count = state.hands[i].length;
          return (
            <View
              key={i}
              accessible
              accessibilityLabel={`${p.name} tiene ${count} cartas`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: active ? p.color : c.surface }}
            >
              <Text style={{ fontSize: 22, lineHeight: 28 }}>{p.emoji}</Text>
              <View>
                <Text variant="small" color={active ? palette.ink : c.text} numberOfLines={1} style={{ maxWidth: 90 }}>
                  {p.name}
                </Text>
                <Text variant="tiny" color={active ? palette.ink : c.textMuted}>
                  {count === 1 ? '¡1 carta!' : `${count} cartas`}
                </Text>
              </View>
              <CartaView card={-1} width={20} />
            </View>
          );
        })}
      </View>

      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 22 }}>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <CartaView card={-1} width={pileW} lifted={myTurn && canDraw(state)} onPress={myTurn && canDraw(state) ? () => dispatch({ t: 'draw' }) : undefined} label={`Mazo: ${state.deck.length} cartas`} />
            <Text variant="tiny" muted>
              MAZO · {state.deck.length}
            </Text>
          </View>
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Animated.View key={top} entering={reducedMotion ? undefined : ZoomIn.springify().damping(14).stiffness(220).mass(1)}>
              <FxSpot immediate when={state.last?.kind === 'play'} effect={kindOf(top) >= SKIP ? 'confetti' : 'ring'} color={COLORS[state.color]} anim="squash" reducedMotion={reducedMotion}>
                <CartaView card={top} width={pileW} />
              </FxSpot>
            </Animated.View>
            <View accessible accessibilityLabel={`Color: ${COLOR_NAMES[state.color]}`} style={{ paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: COLORS[state.color] }}>
              <Text variant="small" color={palette.ink}>
                {SHAPES[state.color]} {COLOR_NAMES[state.color]}
              </Text>
            </View>
          </View>
        </View>
        {state.n > 2 && (
          <Text variant="tiny" muted>
            {state.dir === 1 ? '➡️ Hacia la derecha' : '⬅️ Hacia la izquierda'}
          </Text>
        )}
        <Text variant="small" muted center accessibilityLiveRegion="polite" style={{ paddingHorizontal: 12 }}>
          {lastText(state, players.map((p) => p.name))}
        </Text>
        {state.phase !== 'over' && <TurnBanner player={players[state.turn]} text={myTurn ? (state.phase === 'color' ? '¡Elige un color!' : '¡Te toca!') : `Turno de ${players[state.turn].name}`} />}
      </View>

      {myTurn && state.phase === 'color' ? (
        <Animated.View entering={FadeInDown} style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, paddingBottom: 12 }}>
          {COLORS.map((color, i) => (
            <Button key={color} variant="secondary" size="lg" accessibilityLabel={`Elegir ${COLOR_NAMES[i]}`} onPress={() => dispatch({ t: 'color', color: i })} style={{ backgroundColor: color }}>
              <Text style={{ fontSize: 26, lineHeight: 32, color: palette.ink }}>{SHAPES[i]}</Text>
            </Button>
          ))}
        </Animated.View>
      ) : (
        <View style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, minHeight: 42 }}>
            {needShout && <Button label={shouted ? '¡Gritaste! Juega tu carta' : '📣 ¡Última!'} size="sm" variant={shouted ? 'mint' : 'primary'} onPress={() => setShoutAt(state.last?.k ?? -1)} />}
            {myTurn && canDraw(state) && (
              <Text variant="small" color={c.primary}>
                No tienes cartas que sirvan: ¡saca una del mazo! 👆
              </Text>
            )}
            {myTurn && canPass(state) && <Button label="Pasar" size="sm" variant="sunshine" onPress={() => dispatch({ t: 'pass' })} />}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingTop: cw * 0.2, paddingHorizontal: 12, paddingBottom: 6 }}>
            <View style={{ width: cw + gap * Math.max(0, hand.length - 1), height: cw * RATIO }}>
              {sorted.map((card, k) => {
                const can = ok.includes(card);
                return (
                  <View key={card < 0 ? `h${k}` : card} style={{ position: 'absolute', left: k * gap }}>
                    <CartaView card={card} width={cw} lifted={can} dim={myTurn && !can} onPress={can ? () => dispatch({ t: 'play', card, shout: shouted }) : undefined} />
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
  id: 'laultima',
  title: '¡La Última!',
  tagline: 'Colores, sorpresas y un grito antes de ganar',
  emoji: '📣',
  color: palette.tangerine,
  category: 'cartas',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  isNew: true,
  rules: [
    'Juega una carta del mismo color o del mismo número que la de arriba.',
    '✋ salta al siguiente, 🔄 cambia el sentido y +2 le regala dos cartas.',
    '🌈 sirve siempre y eliges el color. La +4 además le regala cuatro cartas al siguiente.',
    'Cuando te queden 2 cartas, toca “¡Última!” antes de jugar. Si lo olvidas, sacas 2.',
    '¡Gana quien se queda primero sin cartas!',
  ],
  component: turnBasedComponent(game, Board),
};
