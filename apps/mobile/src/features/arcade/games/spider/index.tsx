/** Spider: same tap-to-move as Solitario. One touch area per column and memoized cards, so a move only paints what changed. */
import { Layers, RefreshCw, Undo2 } from 'lucide-react-native';
import { memo, useState } from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { HudRow, leaderOf, PlayerScores, StatPill, useStage } from '../../ui/kit';
import { CARD_RATIO, CardSlot, CardView } from '../cartas/CardView';
import { cardName } from '../cartas/deck';
import { autoTarget, canPlace, faceOf, game, hasMoves, movable, type SpiderAction, type SpiderCol, type SpiderState } from './logic';

const Card = memo(function Card({ card, width, top, selected }: { card: number; width: number; top: number; selected: boolean }) {
  return (
    <View style={{ position: 'absolute', top }}>
      <CardView card={card} width={width} compact selected={selected} />
    </View>
  );
});

function Column({ col, index, suits, width, height, selFrom, highlight, onTap, onHold }: { col: SpiderCol; index: number; suits: number; width: number; height: number; selFrom: number; highlight: boolean; onTap: (idx: number) => void; onHold: (idx: number) => void }) {
  const ch = Math.round(width * CARD_RATIO);
  const down = Math.max(4, Math.round(width * 0.14));
  const base = col.d.length * down;
  const up = col.u.length > 1 ? Math.max(9, Math.min(Math.round(width * 0.5), (height - ch - base) / (col.u.length - 1))) : 0;
  const idxAt = (e: GestureResponderEvent) => {
    // web gives `offsetY`; children ignore touches, so both are relative to the column
    const ne = e.nativeEvent as unknown as { locationY?: number; offsetY?: number };
    const y = (ne.locationY ?? ne.offsetY ?? height) - base;
    return up ? Math.max(0, Math.min(col.u.length - 1, Math.floor(y / up))) : 0;
  };
  const last = col.u[col.u.length - 1];
  return (
    <Pressable
      onPress={(e) => onTap(idxAt(e))}
      onLongPress={(e) => onHold(idxAt(e))}
      accessibilityRole="button"
      accessibilityLabel={`Columna ${index + 1}${last === undefined ? ', vacía' : `: ${cardName(faceOf(last, suits))}`}`}
      style={{ width, height: Math.max(ch, base + up * Math.max(0, col.u.length - 1) + ch) }}
    >
      <View pointerEvents="none" style={{ flex: 1 }}>
        {last === undefined && <CardSlot width={width} label="" highlight={highlight} />}
        {col.d.map((_, k) => (
          <Card key={`d${k}`} card={-1} width={width} top={k * down} selected={false} />
        ))}
        {col.u.map((card, k) => (
          <Card key={card} card={faceOf(card, suits)} width={width} top={base + k * up} selected={selFrom >= 0 && k >= selFrom} />
        ))}
      </View>
    </Pressable>
  );
}

export function Board({ state, dispatch, players, myPlayerIndex, canAct, fx }: TurnBoardProps<SpiderState, SpiderAction>) {
  const { theme } = useTheme();
  const stage = useStage();
  const race = state.n > 1;
  const done = state.boards.map((b) => b.done);
  const me = myPlayerIndex !== undefined && state.boards[myPlayerIndex] ? myPlayerIndex : leaderOf(done);
  const b = state.boards[me];
  const [sel, setSel] = useState<{ i: number; idx: number } | null>(null);

  useOnChange(b.done, (p, d) => {
    if (d <= p) return;
    fx.play('levelup');
    fx.haptic('success');
    juice.banner('¡Escalera completa!', { emoji: '🕷️', color: palette.mint });
  });

  const act = (a: SpiderAction) => {
    setSel(null);
    dispatch(a);
  };
  const tap = (i: number, idx: number) => {
    if (!canAct) return;
    if (sel) {
      if (sel.i === i) return setSel(null);
      if (canPlace(b, b.cols[sel.i].u[sel.idx], i)) return act({ t: 'mv', from: sel.i, idx: sel.idx, to: i });
    }
    if (!movable(b, i, idx)) {
      setSel(null);
      if (b.cols[i].u.length) fx.bad();
      return;
    }
    const to = autoTarget(b, i, idx);
    if (to >= 0) return act({ t: 'mv', from: i, idx, to });
    setSel({ i, idx });
  };
  const hold = (i: number, idx: number) => {
    if (canAct && movable(b, i, idx)) setSel({ i, idx });
  };

  const gap = stage.width < 420 ? 2 : 6;
  const width = Math.floor(Math.max(24, Math.min(76, (stage.width - 9 * gap) / 10)));
  const deals = b.stock.length / 10;
  const stuck = b.cols.length > 0 && !hasMoves(b);

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 6 }}>
      {race && <PlayerScores players={players} scores={done.map((d) => `${d}/${b.goal}`)} current={me} />}
      <HudRow>
        {!race && <StatPill label="Escaleras" value={`${b.done}/${b.goal}`} icon="🕸️" />}
        <StatPill label="Movidas" value={b.moves} icon="👣" />
        <Button icon={Undo2} label="Deshacer" size="sm" variant="secondary" disabled={!canAct || !b.hist.length} onPress={() => act({ t: 'undo' })} />
        <Button icon={Layers} label={`Repartir · ${deals}`} size="sm" variant="sunshine" disabled={!canAct || !deals} onPress={() => act({ t: 'deal' })} />
        {race && stuck && <Button icon={RefreshCw} label="Cartas nuevas" size="sm" variant="primary" disabled={!canAct} onPress={() => act({ t: 'new' })} />}
      </HudRow>
      {/* always there, so the cards don't jump when the text appears */}
      <Text variant="small" color={sel ? theme.colors.primary : theme.colors.textMuted} center numberOfLines={1}>
        {sel ? 'Toca dónde quieres dejar la carta 👇' : stuck ? 'No quedan movidas 😅 Prueba deshacer.' : ' '}
      </Text>
      <View style={{ flex: 1 }} onLayout={stage.onLayout}>
        {!b.cols.length && (
          <Text muted center>
            👀 Cada uno arma sus escaleras en su teléfono
          </Text>
        )}
        {stage.ready && (
          <View style={{ flexDirection: 'row', gap, alignSelf: 'center' }}>
            {b.cols.map((col, i) => (
              <Column key={i} col={col} index={i} suits={b.suits} width={width} height={stage.height - 6} selFrom={sel?.i === i ? sel.idx : -1} highlight={!!sel} onTap={(idx) => tap(i, idx)} onHold={(idx) => hold(i, idx)} />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'spider',
  title: 'Solitario Spider',
  tagline: 'Arma escaleras de la K a la A',
  emoji: '🕷️',
  color: palette.grape,
  category: 'cartas',
  modes: ['solo', 'vs-cpu'],
  minPlayers: 1,
  maxPlayers: 4,
  difficulty: 'bots',
  scoring: 'score',
  savable: true,
  networkable: 'turn',
  isNew: true,
  variants: {
    label: 'Pintas',
    options: [
      { value: '1', label: '1 · Fácil' },
      { value: '2', label: '2 · Normal' },
      { value: '4', label: '4 · Difícil' },
    ],
    default: '1',
  },
  rules: [
    'Apila cartas en orden hacia abajo: K, Q, J, 10… hasta la A.',
    'Toca una carta y se mueve sola al mejor lugar. Si quieres elegir tú, mantenla presionada y toca dónde dejarla.',
    'Puedes mover varias juntas si están en orden y son de la misma pinta.',
    'Una escalera completa de la misma pinta sale de la mesa. Solo, completa 8.',
    '¿Sin movidas? Toca “Repartir” y cae una carta en cada columna.',
    'En carrera todos parten con las mismas cartas: ¡gana quien arma 3 escaleras primero!',
  ],
  component: turnBasedComponent(game, Board, { savable: true }),
};
