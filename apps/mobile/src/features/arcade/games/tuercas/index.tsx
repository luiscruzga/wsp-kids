import { Lightbulb, RotateCcw, Undo2 } from 'lucide-react-native';
import { memo, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInUp, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { HudRow, leaderOf, PlayerScores, StatPill, useStage } from '../../ui/kit';
import { canMove, CAP, complete, game, topRun, type TuercasAction, type TuercasState } from './logic';

const COLORS = [palette.tangerine, palette.sky, palette.sunshine, palette.mint, palette.bubblegum, palette.grape, palette.lime, palette.cream, palette.danger, palette.ink2];
/** A mark per color, so color isn't the only clue. */
const MARKS = ['●', '▲', '■', '★', '♥', '◆', '✚', '☾', '✖', '♣'];

const Nut = memo(function Nut({ color, w, h }: { color: number; w: number; h: number }) {
  return (
    <View style={{ width: w, height: h, borderRadius: h * 0.32, borderWidth: 2, borderColor: palette.ink, backgroundColor: COLORS[color], alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {/* the faces of the nut */}
      <View style={{ position: 'absolute', left: '26%', top: 0, bottom: 0, width: 2, backgroundColor: palette.ink, opacity: 0.25 }} />
      <View style={{ position: 'absolute', right: '26%', top: 0, bottom: 0, width: 2, backgroundColor: palette.ink, opacity: 0.25 }} />
      <Text style={{ fontSize: h * 0.44, lineHeight: h * 0.62, color: color === 9 ? palette.cream : palette.ink }}>{MARKS[color]}</Text>
    </View>
  );
});

/** The nuts on top that would move float while selected. */
function Lift({ up, h, children }: { up: boolean; h: number; children: React.ReactNode }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.set(withSpring(up ? -h * 0.55 : 0, { damping: 14, stiffness: 320, mass: 1 }));
  }, [up, h, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

function Bolt({ nuts, w, h, selected, hinted, onPress, label, reduced }: { nuts: number[]; w: number; h: number; selected: boolean; hinted: boolean; onPress?: () => void; label: string; reduced: boolean }) {
  const { theme } = useTheme();
  const done = complete(nuts);
  const run = topRun(nuts);
  const rod = Math.max(8, w * 0.24);
  const H = CAP * h + h * 0.7;
  return (
    <Pressable onPress={onPress} disabled={!onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected }} style={{ width: w + 8, height: H + 14, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', bottom: 8, width: rod, height: H, borderRadius: rod / 2, borderWidth: 2, borderColor: palette.ink, backgroundColor: done ? palette.sunshine : theme.colors.surfaceAlt }} />
      <View style={{ position: 'absolute', bottom: 0, width: w + 6, height: 12, borderRadius: 6, borderWidth: 2, borderColor: palette.ink, backgroundColor: hinted ? palette.sunshine : done ? palette.mint : theme.colors.surface }} />
      <View style={{ marginBottom: 11, flexDirection: 'column-reverse' }}>
        {nuts.map((n, i) => (
          <Animated.View key={`${i}-${n}`} entering={reduced ? undefined : FadeInUp.duration(170)}>
            <Lift up={selected && i >= nuts.length - run} h={h}>
              <Nut color={n} w={w} h={h} />
            </Lift>
          </Animated.View>
        ))}
      </View>
    </Pressable>
  );
}

export function Board({ state, dispatch, players, myPlayerIndex, canAct, reducedMotion, fx }: TurnBoardProps<TuercasState, TuercasAction>) {
  const { theme } = useTheme();
  const stage = useStage();
  const race = state.n > 1;
  const done = state.boards.map((b) => b.bolts.filter(complete).length);
  const me = myPlayerIndex !== undefined && state.boards[myPlayerIndex] ? myPlayerIndex : leaderOf(done);
  const b = state.boards[me];
  const [sel, setSel] = useState<number | null>(null);

  useOnChange(b, (p, s) => {
    if (p.bolts === s.bolts) return;
    const more = s.bolts.filter(complete).length > p.bolts.filter(complete).length;
    fx.play(more ? 'match' : 'click', { pitch: 1.1 });
    if (more) {
      fx.haptic('success');
      juice.banner('¡Bien apretado!', { emoji: '🔩', color: palette.mint });
    }
  });

  const tap = (i: number) => {
    if (sel === null) {
      if (b.bolts[i].length && !complete(b.bolts[i])) {
        setSel(i);
        fx.tap();
      }
      return;
    }
    if (sel !== i && canMove(b.bolts, sel, i)) {
      dispatch({ t: 'mv', from: sel, to: i });
      setSel(null);
    } else setSel(sel === i || !b.bolts[i].length || complete(b.bolts[i]) ? null : i);
  };

  const count = b.bolts.length;
  const rows = count > 5 ? 2 : 1;
  const perRow = Math.ceil(count / rows);
  const w = Math.max(26, Math.min(64, (stage.width - 8) / perRow - 14));
  const h = Math.max(16, Math.min(w * 0.72, (stage.height - 10) / rows / (CAP + 1.6) - 3));
  const stuck = b.hint?.[0] === -1;

  return (
    <View style={{ flex: 1, padding: 8, gap: 10 }}>
      {race && <PlayerScores players={players} scores={done.map((d) => `${d}/${b.colors}`)} current={me} />}
      <HudRow>
        <StatPill label="Movidas" value={b.moves} icon="👣" />
        <Button icon={Undo2} label="Deshacer" size="sm" variant="secondary" disabled={!canAct || !b.hist.length} onPress={() => { setSel(null); dispatch({ t: 'undo' }); }} />
        <Button icon={RotateCcw} label="De nuevo" size="sm" variant="secondary" disabled={!canAct || !b.hist.length} onPress={() => { setSel(null); dispatch({ t: 'reset' }); }} />
        {!race && <Button icon={Lightbulb} label="Pista" size="sm" variant="sunshine" disabled={!canAct} onPress={() => { setSel(null); dispatch({ t: 'hint' }); }} />}
      </HudRow>
      <Text variant="small" muted center>
        {stuck ? 'Por aquí no hay salida 😅 Deshaz unas movidas.' : sel !== null ? 'Ahora toca dónde ponerla 👇' : 'Toca un tornillo para tomar su tuerca de arriba'}
      </Text>
      <View style={{ flex: 1, justifyContent: 'space-evenly' }} onLayout={stage.onLayout}>
        {stage.ready &&
          Array.from({ length: rows }, (_, r) => (
            <View key={r} style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
              {b.bolts.slice(r * perRow, (r + 1) * perRow).map((nuts, k) => {
                const i = r * perRow + k;
                return <Bolt key={i} nuts={nuts} w={w} h={h} selected={sel === i} hinted={!stuck && !!b.hint?.includes(i)} onPress={canAct ? () => tap(i) : undefined} label={`Tornillo ${i + 1}, ${nuts.length} tuercas`} reduced={reducedMotion} />;
              })}
            </View>
          ))}
      </View>
      {b.hint && !stuck && (
        <Text variant="small" color={theme.colors.primary} center>
          💡 Mueve del tornillo {b.hint[0] + 1} al {b.hint[1] + 1}
        </Text>
      )}
    </View>
  );
}

export const def: GameDef = {
  id: 'tuercas',
  title: 'Tuercas locas',
  tagline: 'Ordena cada color en su tornillo',
  emoji: '🔩',
  color: palette.mint,
  category: 'puzzle',
  modes: ['solo', 'vs-cpu'],
  minPlayers: 1,
  maxPlayers: 4,
  difficulty: 'bots',
  scoring: 'score',
  savable: true,
  networkable: 'turn',
  isNew: true,
  variants: {
    label: 'Colores',
    options: [
      { value: '4', label: '4 · Fácil' },
      { value: '6', label: '6 · Normal' },
      { value: '8', label: '8 · Difícil' },
      { value: '10', label: '10 · Experto' },
    ],
    default: '4',
  },
  rules: [
    'Toca un tornillo para tomar las tuercas de arriba y toca otro para enroscarlas.',
    'Solo puedes ponerlas sobre el mismo color o en un tornillo vacío. Caben 4 por tornillo.',
    'Ganas cuando cada color queda completo en su tornillo.',
    'En carrera todos tienen el mismo puzzle: ¡gana quien lo ordena primero!',
  ],
  component: turnBasedComponent(game, Board, { savable: true }),
};
