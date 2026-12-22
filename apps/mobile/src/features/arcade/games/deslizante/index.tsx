import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
// Tap targets that move with animations use gesture-handler's Pressable: it hit-tests the real native view,
// so taps still land with Reanimated's synchronous UI-prop updates on Android (see docs/performance.md).
import { Pressable } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { BoardFrame, formatClock, HudRow, StatPill, useGameClock, useStage } from '../../ui/kit';
import { juice } from '../../fx/juice';
import { isSolved, parseVariant, shuffled, slide, slideCount, starsFor, type SlideState } from './logic';

const ROW_COLORS = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum];
const PICS = ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐮', '🐷', '🐸', '🐵'];

function SlideTile({ value, x, y, cell, gap, pic, n, onPress, reducedMotion }: { value: number; x: number; y: number; cell: number; gap: number; pic: boolean; n: number; onPress: () => void; reducedMotion: boolean }) {
  const { theme } = useTheme();
  const tx = useSharedValue(x * (cell + gap));
  const ty = useSharedValue(y * (cell + gap));
  useEffect(() => {
    const to = (v: number) => (reducedMotion ? withTiming(v, { duration: 0 }) : withSpring(v, { damping: 18, stiffness: 260, mass: 0.6 }));
    tx.value = to(x * (cell + gap));
    ty.value = to(y * (cell + gap));
  }, [x, y, cell, gap, reducedMotion, tx, ty]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }, { translateY: ty.value }] }));
  const row = Math.floor((value - 1) / n);
  const bg = pic ? ROW_COLORS[row % ROW_COLORS.length] : (value % 2 ? palette.sunshine : palette.cream);
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: cell, height: cell }, style]}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`Ficha ${value}`}
        style={({ pressed }) => ({
          flex: 1,
          borderRadius: radius.md,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }],
          boxShadow: pressed ? undefined : `3px 3px 0px ${palette.ink}`,
        })}
      >
        {pic ? (
          <>
            <Text style={{ fontSize: cell * 0.5, lineHeight: cell * 0.62 }}>{PICS[value - 1]}</Text>
            <Text variant="tiny" color={palette.ink} style={{ position: 'absolute', top: 3, left: 6 }}>
              {value}
            </Text>
          </>
        ) : (
          <Text color={palette.ink} style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: cell * 0.42, lineHeight: cell * 0.52 }}>
            {value}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

function Deslizante({ setup, resume, onSave, onFinish, paused, fx, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const v = parseVariant(setup.variant);
  const [st, setSt] = useState<SlideState>(() => (resume as SlideState | undefined) ?? { n: v.n, pic: v.pic, tiles: shuffled(v.n, setup.seed), moves: 0, time: 0 });
  const won = isSolved(st.tiles);
  const [secs] = useGameClock(paused, !won && st.moves > 0, st.time);
  const stage = useStage();
  const done = useRef(false);
  const n = st.n;

  useEffect(() => {
    if (won && !done.current) {
      done.current = true;
      onSave(null);
      fx.win();
      const t = setTimeout(() => onFinish({ won: true, time: secs, stars: starsFor(n, st.moves), score: st.moves, summary: `¡Lo armaste en ${st.moves} movimientos y ${formatClock(secs)}! 🧩` }), 800);
      return () => clearTimeout(t);
    }
    if (!won && st.moves > 0) onSave({ ...st, time: secs });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st]);

  const press = (i: number) => {
    if (paused || won) return;
    const next = slide(st.tiles, n, i);
    if (!next) return fx.bad();
    fx.play('whoosh', { volume: 0.7, pitch: 1.2 });
    fx.haptic('light');
    setSt({ ...st, tiles: next, moves: st.moves + slideCount(st.tiles, n, i) });
  };

  const gap = 6;
  const side = stage.ready ? Math.min(stage.width - 24, stage.height - 24, 460) : 0;
  const cell = side > 0 ? Math.floor((side - gap * (n - 1)) / n) : 0;
  const boardPx = cell * n + gap * (n - 1);

  return (
    <View style={{ flex: 1, gap: 10, padding: 8 }}>
      <HudRow>
        <StatPill icon="👣" label="Movidas" value={st.moves} color={palette.sunshine} />
        <StatPill icon="⏱" label="Tiempo" value={formatClock(secs)} />
      </HudRow>
      {st.pic && (
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Text variant="tiny" muted>
            ASÍ DEBE QUEDAR
          </Text>
          <View accessible accessibilityLabel="Modelo del puzzle armado" style={{ padding: 3, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
            {Array.from({ length: n }, (_, y) => (
              <View key={y} style={{ flexDirection: 'row' }}>
                {Array.from({ length: n }, (_, x) => {
                  const val = y * n + x + 1;
                  return (
                    <View key={x} style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: val < n * n ? ROW_COLORS[y % ROW_COLORS.length] : 'transparent' }}>
                      <Text style={{ fontSize: 13, lineHeight: 16 }}>{val < n * n ? PICS[val - 1] : ''}</Text>
                    </View>
                  );
                })}
              </View>
            ))}
          </View>
        </View>
      )}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {cell > 0 && (
          <BoardFrame padding={8} style={won ? { backgroundColor: palette.mint } : undefined}>
            <View style={{ width: boardPx, height: boardPx }}>
              {st.tiles.map((val, i) =>
                val === 0 ? null : <SlideTile key={val} value={val} x={i % n} y={Math.floor(i / n)} cell={cell} gap={gap} pic={st.pic} n={n} onPress={() => press(i)} reducedMotion={reducedMotion} />,
              )}
            </View>
          </BoardFrame>
        )}
      </View>
      <Text variant="small" muted center>
        {won ? '¡Perfecto! 🎉' : 'Toca una ficha junto al espacio vacío (o en su misma fila o columna).'}
      </Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'deslizante',
  title: 'Puzzle deslizante',
  tagline: 'Desliza las fichas hasta ordenarlas',
  emoji: '🧩',
  color: palette.sky,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Hay un espacio vacío: toca una ficha que esté en su misma fila o columna para deslizarla.',
    'Ordena los números del 1 al último, de izquierda a derecha y de arriba abajo.',
    'En modo dibujitos, cada fila tiene su color: guíate por el modelo de arriba.',
    'Mientras menos movidas uses, ¡más estrellas ganas!',
  ],
  component: Deslizante,
  variants: {
    label: 'Puzzle',
    default: '3-num',
    options: [
      { value: '3-num', label: '3×3 números' },
      { value: '3-emoji', label: '3×3 dibujitos' },
      { value: '4-num', label: '4×4 números' },
      { value: '4-emoji', label: '4×4 dibujitos' },
    ],
  },
  scoring: 'time',
  savable: true,
};
