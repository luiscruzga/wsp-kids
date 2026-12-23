import { Undo2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { AppModal, Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { juice } from '../../fx/juice';
import { CHAIN, creature, isFusionState, move, newGame, starsFor, undo, type Dir, type FusionState, type FusionTile } from './logic';

const LEVEL_COLORS = [palette.cream, palette.sunshine, palette.tangerine, palette.bubblegum, palette.sky, palette.mint, palette.grape, palette.lime] as const;
const levelColor = (v: number) => LEVEL_COLORS[(v - 1) % LEVEL_COLORS.length];

function TileView({ tile, r, c, cell, gap, reducedMotion }: { tile: FusionTile; r: number; c: number; cell: number; gap: number; reducedMotion: boolean }) {
  const x = useSharedValue(c * (cell + gap));
  const y = useSharedValue(r * (cell + gap));
  const s = useSharedValue(1);
  useEffect(() => {
    const d = reducedMotion ? 0 : 110;
    x.value = withTiming(c * (cell + gap), { duration: d });
    y.value = withTiming(r * (cell + gap), { duration: d });
  }, [r, c, cell, gap, reducedMotion, x, y]);
  useEffect(() => {
    if (tile.merged && !reducedMotion) s.value = withSequence(withTiming(1, { duration: 90 }), withTiming(1.18, { duration: 90 }), withSpring(1, { damping: 12, stiffness: 200, mass: 1 }));
  }, [tile.v, tile.merged, reducedMotion, s]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }, { translateY: y.value }, { scale: s.value }] }));
  const info = creature(tile.v);
  return (
    <Animated.View
      entering={tile.fresh && !reducedMotion ? ZoomIn.delay(90).springify().damping(14).stiffness(220).mass(1) : undefined}
      accessible
      accessibilityLabel={`${info.name}, nivel ${tile.v}`}
      style={[
        {
          position: 'absolute',
          left: 0,
          top: 0,
          width: cell,
          height: cell,
          borderRadius: radius.md,
          borderWidth: 2,
          borderColor: palette.ink,
          backgroundColor: levelColor(tile.v),
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: `3px 3px 0px ${palette.ink}`,
        },
        style,
      ]}
    >
      <Text style={{ fontSize: Math.round(cell * 0.46), lineHeight: Math.round(cell * 0.58) }}>{info.emoji}</Text>
      {cell >= 58 && (
        <Text variant="tiny" color={palette.ink} numberOfLines={1} style={{ maxWidth: cell - 6 }}>
          {info.name}
        </Text>
      )}
    </Animated.View>
  );
}

function FusionGame({ setup, resume, onSave, onFinish, paused, fx, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const [state, setState] = useState<FusionState>(() => (isFusionState(resume) ? resume : newGame(setup.variant === '5' ? 5 : 4, setup.seed)));
  const [celebrate, setCelebrate] = useState(false);
  const finished = useRef(false);
  const { n } = state;

  const finish = (s: FusionState) => {
    if (finished.current) return;
    finished.current = true;
    onSave(null);
    const top = creature(s.best);
    if (s.reachedTarget) fx.win();
    else fx.bad();
    setTimeout(
      () =>
        onFinish({
          won: s.reachedTarget,
          score: s.score,
          stars: starsFor(s),
          summary: `Llegaste hasta ${top.emoji} ${top.name} con ${fmt(s.score)} puntos.`,
        }),
      700,
    );
  };

  useEffect(() => {
    if (state.status === 'playing') onSave(state);
    else finish(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const doMove = (dir: Dir) => {
    if (paused || celebrate || state.status !== 'playing') return;
    const next = move(state, dir);
    if (next === state) {
      fx.bump();
      return;
    }
    fx.play('whoosh', { volume: 0.6 });
    if (next.lastGain > 0) {
      fx.good();
      juice.popup(`+${next.lastGain}`, undefined, undefined, { color: next.lastGain >= 64 ? '#FF7AA8' : '#FFC83D', big: next.lastGain >= 64 });
      if (next.lastGain >= 64) juice.shake(4);
    } else fx.tap();
    if (next.reachedTarget && !state.reachedTarget && !state.keepPlaying) setCelebrate(true);
    setState(next);
  };

  const doUndo = () => {
    if (paused) return;
    const next = undo(state);
    if (next === state) return fx.bad();
    fx.tap();
    setState(next);
  };

  // Keyboard (web): arrows + WASD
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const keys: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right', W: 'up', S: 'down', A: 'left', D: 'right' };
    const onKey = (e: KeyboardEvent) => {
      const dir = keys[e.key];
      if (!dir) return;
      e.preventDefault();
      doMove(dir);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const swipe = Gesture.Pan()
    .runOnJS(true)
    .minDistance(12)
    .onEnd((e) => {
      const { translationX: dx, translationY: dy } = e;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      doMove(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
    });

  const gap = n === 5 ? 6 : 8;
  const padding = 8;
  const side = Math.max(200, Math.floor(Math.min(stage.width - 16, stage.height - 70, 520)));
  const cell = Math.floor((side - padding * 2 - gap * (n - 1)) / n);
  const boardPx = cell * n + gap * (n - 1) + padding * 2 + 4;
  const best = creature(state.best);
  const target = creature(state.target);

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(state.score)} icon="⭐" color={palette.sunshine} />
        <StatPill label="Mejor" value={best.name} icon={best.emoji} />
        <StatPill label="Meta" value={target.name} icon={target.emoji} />
        <Button size="sm" variant="secondary" icon={Undo2} label={`Deshacer (${state.undosLeft})`} disabled={state.undosLeft <= 0 || !state.history.length || state.status !== 'playing'} onPress={doUndo} />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }} onLayout={stage.onLayout}>
        {stage.ready && (
          <>
            <GestureDetector gesture={swipe}>
              <View
                accessibilityLabel="Tablero de Fusión. Desliza para mover las fichas."
                style={{ width: boardPx, height: boardPx, padding, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceAlt, boxShadow: `4px 4px 0px ${c.shadow}` }}
              >
                {Array.from({ length: n * n }, (_, i) => (
                  <View
                    key={`bg${i}`}
                    style={{ position: 'absolute', left: padding + (i % n) * (cell + gap), top: padding + Math.floor(i / n) * (cell + gap), width: cell, height: cell, borderRadius: radius.md, backgroundColor: c.borderSoft }}
                  />
                ))}
                <View style={{ position: 'absolute', left: padding, top: padding, width: cell * n + gap * (n - 1), height: cell * n + gap * (n - 1) }}>
                  {state.grid.map((t, i) => (t ? <TileView key={t.id} tile={t} r={Math.floor(i / n)} c={i % n} cell={cell} gap={gap} reducedMotion={reducedMotion} /> : null))}
                </View>
              </View>
            </GestureDetector>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 4, maxWidth: boardPx }} accessibilityLabel="Cadena de evolución">
              {CHAIN.slice(0, Math.max(state.target, state.best + 1)).map((k, i) => (
                <Text key={k.name} style={{ fontSize: 18, opacity: i < state.best ? 1 : 0.35 }}>
                  {i < state.best ? k.emoji : '❔'}
                </Text>
              ))}
            </View>
          </>
        )}
      </View>
      <AppModal
        visible={celebrate}
        onClose={() => {
          setCelebrate(false);
          setState((s) => ({ ...s, keepPlaying: true }));
        }}
        title={`¡Llegaste a ${target.emoji} ${target.name}!`}
        subtitle="¡Bacán! ¿Sigues fusionando o terminas aquí?"
        maxWidth={420}
      >
        <Text style={{ fontSize: 72, lineHeight: 84, textAlign: 'center' }}>{target.emoji}</Text>
        <Button
          label="Seguir jugando"
          variant="mint"
          full
          onPress={() => {
            setCelebrate(false);
            setState((s) => ({ ...s, keepPlaying: true }));
          }}
        />
        <Button
          label="Terminar aquí"
          variant="secondary"
          full
          onPress={() => {
            setCelebrate(false);
            finish(state);
          }}
        />
      </AppModal>
    </View>
  );
}

export const def: GameDef = {
  id: 'fusion',
  title: 'Fusión',
  tagline: 'Junta bichitos iguales y míralos crecer',
  emoji: '🐣',
  color: palette.sunshine,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Desliza (o usa las flechas) para mover todas las fichas hacia un lado.',
    'Cuando chocan dos iguales, se fusionan en el siguiente: 🥚 → 🐣 → 🐥 → 🐔 → …',
    'Después de cada movida aparece un huevito nuevo.',
    'Llega a la meta para ganar. ¡Puedes seguir jugando después!',
    'Tienes 3 "Deshacer" por partida. Si el tablero se llena y no hay fusiones, se acaba.',
  ],
  component: FusionGame,
  variants: {
    label: 'Tablero',
    options: [
      { value: '4', label: '4×4' },
      { value: '5', label: '5×5' },
    ],
    default: '4',
  },
  scoring: 'score',
  savable: true,
};
