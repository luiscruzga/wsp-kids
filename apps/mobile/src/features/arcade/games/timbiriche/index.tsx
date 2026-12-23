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
import { game, hCount, type TimbiricheAction, type TimbiricheState } from './logic';

export function Board({ state, dispatch, players, canAct, reducedMotion, fx }: TurnBoardProps<TimbiricheState, TimbiricheAction>) {
  useOnChange(state, (p, s) => {
    const made = s.boxes.filter((o) => o >= 0).length - p.boxes.filter((o) => o >= 0).length;
    if (made > 0) {
      fx.play('coin', { pitch: made > 1 ? 1.2 : 1 });
      fx.haptic('medium');
      if (made > 1) juice.banner('¡Doble cuadrito!', { emoji: '✨', color: players[p.turn].color });
    } else if (s.last !== p.last) fx.play('click', { pitch: 0.9 + (s.turn % 4) * 0.1 });
  });
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const n = state.n;
  const pad = 18;
  const side = Math.max(160, Math.min(stage.width - 16, stage.height - 16, 560));
  const sp = (side - pad * 2) / n;
  const dot = Math.max(10, Math.min(16, sp * 0.18));
  const hit = Math.min(sp * 0.5, 44);
  const bar = Math.max(5, Math.min(8, sp * 0.1));
  const H = hCount(n);
  const over = !!game.outcome(state);
  const cur = players[state.turn];

  const line = (i: number) => {
    const horizontal = i < H;
    let r: number;
    let col: number;
    if (horizontal) {
      r = Math.floor(i / n);
      col = i % n;
    } else {
      const k = i - H;
      r = Math.floor(k / (n + 1));
      col = k % (n + 1);
    }
    const x = pad + col * sp;
    const y = pad + r * sp;
    const owner = state.lines[i];
    const drawn = owner >= 0;
    const style = horizontal
      ? { left: x + dot / 2, top: y - hit / 2, width: sp - dot, height: hit }
      : { left: x - hit / 2, top: y + dot / 2, width: hit, height: sp - dot };
    return (
      <Pressable
        key={`l${i}`}
        disabled={!canAct || drawn || over}
        onPress={() => dispatch({ line: i })}
        accessibilityRole="button"
        accessibilityLabel={`Línea ${horizontal ? 'horizontal' : 'vertical'} fila ${r + 1} columna ${col + 1}${drawn ? `, de ${players[owner].name}` : ', libre'}`}
        style={[{ position: 'absolute', alignItems: 'center', justifyContent: 'center' }, style]}
      >
        {({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => (
          <Animated.View
            key={drawn ? 'on' : 'off'}
            entering={drawn && !reducedMotion ? ZoomIn.duration(180) : undefined}
            style={{
              width: horizontal ? '100%' : drawn ? bar : bar - 2,
              height: horizontal ? (drawn ? bar : bar - 2) : '100%',
              borderRadius: bar,
              backgroundColor: drawn ? players[owner].color : pressed || hovered ? cur.color : c.borderSoft,
              borderWidth: drawn ? 1.5 : 0,
              borderColor: palette.ink,
              opacity: drawn ? 1 : pressed || hovered ? 0.8 : 0.6,
              transform: state.last === i ? [{ scale: 1.08 }] : undefined,
            }}
          />
        )}
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1, padding: 12, gap: 10 }}>
      <PlayerScores players={players} scores={state.scores} current={over ? undefined : state.turn} />
      {!over && <TurnBanner player={cur} text={cur.cpu ? `${cur.name} está pensando…` : `Turno de ${cur.name}: une dos puntitos`} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {stage.ready && (
          <View
            style={{
              width: side,
              height: side,
              borderRadius: radius.lg,
              borderWidth: 2,
              borderColor: c.border,
              backgroundColor: c.surface,
              boxShadow: `4px 4px 0px ${c.shadow}`,
            }}
          >
            {state.boxes.map((o, b) => {
              if (o < 0) return null;
              const r = Math.floor(b / n);
              const col = b % n;
              return (
                <Animated.View
                  key={`b${b}`}
                  entering={reducedMotion ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)}
                  accessibilityLabel={`Cuadrito de ${players[o].name}`}
                  style={{
                    position: 'absolute',
                    left: pad + col * sp + 4,
                    top: pad + r * sp + 4,
                    width: sp - 8,
                    height: sp - 8,
                    borderRadius: radius.sm,
                    backgroundColor: players[o].color,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <FxSpot trigger="made" effect="sparkle" color={players[o].color} popup="+1" reducedMotion={reducedMotion}>
                    <Text style={{ fontSize: sp * 0.42, lineHeight: sp * 0.55 }}>{players[o].emoji}</Text>
                  </FxSpot>
                </Animated.View>
              );
            })}
            {state.lines.map((_, i) => line(i))}
            {Array.from({ length: (n + 1) * (n + 1) }, (_, d) => (
              <View
                key={`d${d}`}
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  left: pad + (d % (n + 1)) * sp - dot / 2,
                  top: pad + Math.floor(d / (n + 1)) * sp - dot / 2,
                  width: dot,
                  height: dot,
                  borderRadius: dot / 2,
                  backgroundColor: palette.ink,
                  borderWidth: 2,
                  borderColor: c.surface,
                }}
              />
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'timbiriche',
  title: 'Timbiriche',
  tagline: 'Une puntitos y cierra cuadritos',
  emoji: '🔲',
  color: palette.mint,
  category: 'tablero',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  variants: {
    label: 'Tamaño',
    options: [
      { value: '3', label: '3×3' },
      { value: '4', label: '4×4' },
      { value: '5', label: '5×5' },
    ],
    default: '4',
  },
  rules: [
    'Por turnos, toca entre dos puntitos para dibujar una línea.',
    'Si cierras el cuarto lado de un cuadrito, ¡es tuyo! Ganas un punto y juegas otra vez.',
    'Cuidado con dibujar el tercer lado: el siguiente jugador podría cerrarlo.',
    'Cuando no quedan cuadritos, gana quien tenga más.',
  ],
  component: turnBasedComponent(game, Board),
};
