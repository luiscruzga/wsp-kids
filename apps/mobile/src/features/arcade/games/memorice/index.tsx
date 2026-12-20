import { useEffect } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import type { GameDef } from '../../types';
import { formatClock, HudRow, PlayerScores, StatPill, TurnBanner, useGameClock, useStage } from '../../ui/kit';
import { columnsFor, EMOJI_SETS, game, type MemoAction, type MemoState } from './logic';

function MemoCard({ emoji, up, ownerColor, size, onPress, disabled, reducedMotion, label }: { emoji: string; up: boolean; ownerColor?: string; size: number; onPress: () => void; disabled: boolean; reducedMotion: boolean; label: string }) {
  const { theme } = useTheme();
  const flip = useSharedValue(up ? 1 : 0);
  useEffect(() => {
    flip.value = reducedMotion ? withTiming(up ? 1 : 0, { duration: 0 }) : withSpring(up ? 1 : 0, { damping: 16, stiffness: 200 });
  }, [up, reducedMotion, flip]);
  const back = useAnimatedStyle(() => ({ opacity: flip.value < 0.5 ? 1 : 0, transform: [{ perspective: 600 }, { rotateY: `${interpolate(flip.value, [0, 1], [0, 180])}deg` }] }));
  const front = useAnimatedStyle(() => ({ opacity: flip.value >= 0.5 ? 1 : 0, transform: [{ perspective: 600 }, { rotateY: `${interpolate(flip.value, [0, 1], [-180, 0])}deg` }] }));
  const face = {
    position: 'absolute' as const,
    left: 0,
    top: 0,
    width: size,
    height: size * 1.2,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: theme.colors.border,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    boxShadow: `3px 3px 0px ${theme.colors.shadow}`,
  };
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => ({ width: size, height: size * 1.2, transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      <Animated.View style={[face, { backgroundColor: palette.grape }, back]}>
        <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size * 0.31, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: size * 0.3, lineHeight: size * 0.4 }}>❓</Text>
        </View>
      </Animated.View>
      <Animated.View style={[face, { backgroundColor: ownerColor ?? palette.cream }, front]}>
        <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.64 }}>{emoji}</Text>
      </Animated.View>
    </Pressable>
  );
}

export function Board({ state, dispatch, players, canAct, paused, reducedMotion }: TurnBoardProps<MemoState, MemoAction>) {
  const stage = useStage();
  const over = state.owner.every((o) => o >= 0);
  const [secs] = useGameClock(paused, state.players === 1 && !over && state.flips > 0);
  const cols = columnsFor(state.cards.length);
  const rows = Math.ceil(state.cards.length / cols);
  const gap = 8;
  const size = stage.ready ? Math.max(36, Math.min(110, Math.floor(Math.min((stage.width - gap * (cols - 1) - 8) / cols, (stage.height - gap * (rows - 1) - 8) / rows / 1.2)))) : 0;
  const emojis = EMOJI_SETS[state.set]?.emojis ?? EMOJI_SETS[0].emojis;
  const cur = state.current;
  const pairs = state.cards.length / 2;
  const found = state.owner.filter((o) => o >= 0).length / 2;

  return (
    <View style={{ flex: 1, gap: 10, padding: 8 }}>
      {state.players === 1 ? (
        <HudRow>
          <StatPill icon="🃏" label="Pares" value={`${found}/${pairs}`} color={palette.sunshine} />
          <StatPill icon="👆" label="Intentos" value={state.moves} />
          <StatPill icon="⏱" label="Tiempo" value={formatClock(secs)} />
        </HudRow>
      ) : (
        <>
          <PlayerScores players={players} scores={state.scores} current={over ? undefined : cur} />
          {!over && <TurnBanner player={players[cur]} text={players[cur]?.cpu ? `${players[cur].name} está pensando…` : undefined} />}
        </>
      )}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {size > 0 && (
          <View style={{ width: cols * size + (cols - 1) * gap, flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {state.cards.map((sym, i) => {
              const owner = state.owner[i];
              const up = owner >= 0 || state.flipped.includes(i);
              return (
                <MemoCard
                  key={i}
                  emoji={emojis[sym]}
                  up={up}
                  ownerColor={owner >= 0 && state.players > 1 ? players[owner]?.color : owner >= 0 ? palette.mint : undefined}
                  size={size}
                  disabled={!canAct || up}
                  reducedMotion={reducedMotion}
                  onPress={() => dispatch({ type: 'flip', i })}
                  label={up ? `Carta ${emojis[sym]}` : `Carta escondida ${i + 1}`}
                />
              );
            })}
          </View>
        )}
      </View>
      <Text variant="small" muted center>
        {state.flipped.length === 2 ? (state.cards[state.flipped[0]] === state.cards[state.flipped[1]] ? '¡Par!' : 'No son iguales… 🙈') : 'Da vuelta dos cartas y encuentra los pares.'}
      </Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'memorice',
  title: 'Memorice',
  tagline: 'Encuentra los pares escondidos',
  emoji: '🃏',
  color: palette.grape,
  category: 'puzzle',
  modes: ['solo', 'turnos', 'vs-cpu'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Da vuelta dos cartas. Si son iguales, ¡son tuyas y juegas otra vez!',
    'Si no son iguales, se esconden y le toca al siguiente.',
    'Solo: encuentra todos los pares con la menor cantidad de intentos.',
    'Por turnos o contra Pandi Bot: gana quien junte más pares.',
  ],
  component: turnBasedComponent(game, Board),
  difficulty: true,
  variants: {
    label: 'Cartas',
    default: '16',
    options: [
      { value: '12', label: '12 cartas' },
      { value: '16', label: '16 cartas' },
      { value: '20', label: '20 cartas' },
      { value: '24', label: '24 cartas' },
    ],
  },
  scoring: 'score',
  networkable: 'turn',
};
