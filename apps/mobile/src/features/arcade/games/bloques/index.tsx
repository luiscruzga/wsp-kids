/** Bloques: drag pieces to the board. The piece follows the finger with shared values; React only updates when the target cell changes. */
import { memo, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { raceSecondsLeft } from '../../engine/race';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useFieldMap, useOnChange } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { fmt, formatClock, HudRow, leaderOf, PlayerScores, StatPill, useStage } from '../../ui/kit';
import { colorOf, fitsAnywhere, fitsAt, game, LIMIT, N, PIECES, sizeOf, TICK_MS, type BloquesAction, type BloquesState } from './logic';

const COLORS = ['transparent', palette.tangerine, palette.sky, palette.sunshine, palette.mint, palette.bubblegum, palette.grape];
/** How far above the finger the piece floats. */
const FLOAT = 46;

const Cell = memo(function Cell({ v, size, bg, border }: { v: number; size: number; bg: string; border: string }) {
  return <View style={{ width: size, height: size, borderRadius: size * 0.2, borderWidth: v ? 2 : 1, borderColor: v ? palette.ink : border, backgroundColor: v ? COLORS[v] : bg }} />;
});

const Piece = memo(function Piece({ p, cell, dim }: { p: number; cell: number; dim?: boolean }) {
  const { w, h } = sizeOf(p);
  return (
    <View style={{ width: w * cell, height: h * cell, opacity: dim ? 0.35 : 1 }}>
      {PIECES[p].map(([r, c]) => (
        <View key={`${r}-${c}`} style={{ position: 'absolute', left: c * cell, top: r * cell, width: cell, height: cell, padding: 1 }}>
          <Cell v={colorOf(p)} size={cell - 2} bg="transparent" border="transparent" />
        </View>
      ))}
    </View>
  );
});

export function Board({ state, dispatch, players, myPlayerIndex, canAct, reducedMotion, fx }: TurnBoardProps<BloquesState, BloquesAction>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const { ref, onLayout, map } = useFieldMap();
  const race = state.n > 1;
  const scores = state.boards.map((b) => b.score);
  const me = myPlayerIndex !== undefined && state.boards[myPlayerIndex] ? myPlayerIndex : leaderOf(scores);
  const b = state.boards[me];

  const side = Math.floor(Math.max(180, Math.min(stage.width - 12, stage.height / 1.36, 520)));
  const cell = (side - 12) / N;
  const slotW = side / 3;
  const trayY = side + 12;
  const trayCell = Math.min(cell * 0.56, slotW / 5.4);

  const [drag, setDrag] = useState<{ slot: number; p: number } | null>(null);
  const [ghost, setGhost] = useState<{ r: number; c: number } | null>(null);
  const live = useRef<{ slot: number; p: number; at: { r: number; c: number } | null } | null>(null);
  const x = useSharedValue(0);
  const y = useSharedValue(0);
  const follow = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }] }));

  useOnChange(b.last, (_p, l) => {
    if (!l) return;
    if (!l.lines) return fx.play('drop');
    fx.play('match', { pitch: Math.min(1.6, 0.95 + b.combo * 0.08) });
    fx.haptic('medium');
    for (const i of l.cleared.slice(0, 24)) juice.sparkle(...map(6 + ((i % N) + 0.5) * cell, 6 + (Math.floor(i / N) + 0.5) * cell));
    juice.popup(`+${l.gained}`, ...map(side / 2, side / 2), { big: true });
    if (b.combo > 1) juice.banner(`¡Combo x${b.combo}!`, { emoji: '🔥', color: palette.sunshine });
  });

  const move = (ex: number, ey: number) => {
    const d = live.current;
    if (!d) return;
    const { w, h } = sizeOf(d.p);
    const left = ex - (w * cell) / 2;
    const top = ey - h * cell - FLOAT;
    x.set(left);
    y.set(top);
    const r = Math.round((top - 6) / cell);
    const col = Math.round((left - 6) / cell);
    const at = fitsAt(b.cells, d.p, r, col) ? { r, c: col } : null;
    const was = d.at;
    if (at === was || (at && was && at.r === was.r && at.c === was.c)) return;
    d.at = at;
    setGhost(at);
  };
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    enabled: canAct,
    onBegin: (e) => {
      const slot = Math.floor(e.x / slotW);
      const p = b.tray[slot] ?? -1;
      if (e.y < trayY - 8 || p < 0) return;
      live.current = { slot, p, at: null };
      move(e.x, e.y);
      setDrag({ slot, p });
      fx.play('pop');
    },
    onUpdate: (e) => move(e.x, e.y),
    onFinalize: () => {
      const d = live.current;
      live.current = null;
      setDrag(null);
      setGhost(null);
      if (d?.at) dispatch({ t: 'put', slot: d.slot, r: d.at.r, c: d.at.c });
    },
  });

  return (
    <View style={{ flex: 1, padding: 6, gap: 10 }}>
      {race ? (
        <>
          <PlayerScores players={players} scores={scores} current={me} />
          <HudRow>
            <StatPill label="Quedan" value={formatClock(raceSecondsLeft(state, TICK_MS, LIMIT))} icon="⏱" color={LIMIT - state.tick < 8 ? palette.sunshine : undefined} />
            {b.out && <Text variant="bodyBold">¡Sin espacio! Espera a los demás…</Text>}
          </HudRow>
        </>
      ) : (
        <HudRow>
          <StatPill label="Puntos" value={fmt(b.score)} icon="⭐" color={palette.sunshine} />
          <StatPill label="Líneas" value={b.lines} icon="🧱" />
          {b.combo > 1 && <StatPill label="Combo" value={`x${b.combo}`} icon="🔥" />}
        </HudRow>
      )}
      <View style={{ flex: 1, alignItems: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <GestureDetector gesture={pan}>
            <View ref={ref} onLayout={onLayout} collapsable={false} accessibilityLabel="Tablero: arrastra una pieza de abajo" style={{ width: side, height: side * 1.36 }}>
              <View style={{ width: side, height: side, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceAlt, boxShadow: `4px 4px 0px ${c.shadow}` }}>
                {b.cells.map((v, i) => (
                  <View key={i} style={{ position: 'absolute', left: 4 + (i % N) * cell + 1, top: 4 + Math.floor(i / N) * cell + 1 }}>
                    <Cell v={v} size={cell - 2} bg={c.surface} border={c.borderSoft} />
                  </View>
                ))}
                {drag && ghost && (
                  <View pointerEvents="none" style={{ position: 'absolute', left: 4 + ghost.c * cell, top: 4 + ghost.r * cell }}>
                    <Piece p={drag.p} cell={cell} dim />
                  </View>
                )}
              </View>
              {b.tray.map((p, i) =>
                p < 0 || drag?.slot === i ? null : (
                  <Animated.View key={`${i}-${p}`} entering={reducedMotion ? undefined : ZoomIn.duration(160)} style={{ position: 'absolute', left: i * slotW, top: trayY, width: slotW, height: side * 0.32, alignItems: 'center', justifyContent: 'center' }}>
                    <Piece p={p} cell={trayCell} dim={!fitsAnywhere(b.cells, p)} />
                  </Animated.View>
                ),
              )}
              {drag && (
                <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, follow]}>
                  <Piece p={drag.p} cell={cell} />
                </Animated.View>
              )}
            </View>
          </GestureDetector>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'bloques',
  title: 'Bloques',
  tagline: 'Encaja piezas y borra líneas',
  emoji: '🧱',
  color: palette.sunshine,
  category: 'puzzle',
  modes: ['solo', 'vs-cpu'],
  minPlayers: 1,
  maxPlayers: 4,
  difficulty: 'bots',
  scoring: 'score',
  savable: true,
  networkable: 'turn',
  isNew: true,
  rules: [
    'Arrastra las piezas de abajo hasta el tablero.',
    'Cuando completas una fila o una columna, desaparece y ganas puntos.',
    'Borra varias a la vez, o en jugadas seguidas, para hacer combo.',
    'Se acaba cuando ninguna pieza cabe. ¡Deja espacio!',
    'En carrera hay 2 minutos y medio, y todos parten con las mismas piezas: gana quien junta más puntos.',
  ],
  component: turnBasedComponent(game, Board, { savable: true }),
};
