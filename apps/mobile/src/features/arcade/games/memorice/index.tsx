import { useEffect, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Button } from '@/components/ui';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef } from '../../types';
import { formatClock, HudRow, PlayerScores, StatPill, TurnBanner, useGameClock, useStage } from '../../ui/kit';
import { columnsFor, EMOJI_SETS, game, isFaceUp, type MemoAction, type MemoState } from './logic';

function MemoCard({ emoji, up, matched, wrong, hinted, ownerColor, size, onPress, disabled, reducedMotion, label }: { emoji: string; up: boolean; matched: boolean; wrong: boolean; hinted: boolean; ownerColor?: string; size: number; onPress: () => void; disabled: boolean; reducedMotion: boolean; label: string }) {
  const { theme } = useTheme();
  const flip = useSharedValue(up ? 1 : 0);
  const j = useJuicy({ reducedMotion });
  const { ref: anchorRef, ...anchor } = useAnchor();
  const first = useRef(true);
  useEffect(() => {
    flip.value = reducedMotion ? withTiming(up ? 1 : 0, { duration: 0 }) : withSpring(up ? 1 : 0, { damping: 16, stiffness: 200, mass: 1 });
  }, [up, reducedMotion, flip]);
  useEffect(() => {
    if (first.current) return;
    if (matched) {
      j.pop(0.3);
      anchor.sparkle([ownerColor ?? palette.mint, palette.sunshine]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matched]);
  useEffect(() => {
    if (!first.current && wrong) j.wobble();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wrong]);
  useEffect(() => {
    if (!first.current && hinted) {
      j.jump(14);
      anchor.ring(palette.sunshine);
    }
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hinted]);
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
      <Animated.View ref={anchorRef} collapsable={false} style={[{ width: size, height: size * 1.2 }, j.style]}>
      <Animated.View style={[face, { backgroundColor: palette.grape }, back]}>
        <View style={{ width: size * 0.62, height: size * 0.62, borderRadius: size * 0.31, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: size * 0.3, lineHeight: size * 0.4 }}>❓</Text>
        </View>
      </Animated.View>
      <Animated.View style={[face, { backgroundColor: ownerColor ?? palette.cream }, front]}>
        <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.64 }}>{emoji}</Text>
        {hinted && <View pointerEvents="none" style={{ position: 'absolute', inset: -2, borderRadius: radius.md, borderWidth: 4, borderColor: palette.sunshine }} />}
      </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

function PreviewBar({ ms, reducedMotion }: { ms: number; reducedMotion: boolean }) {
  const { theme } = useTheme();
  const w = useSharedValue(1);
  useEffect(() => {
    w.value = withTiming(0, { duration: ms, easing: Easing.linear });
  }, [ms, w]);
  const bar = useAnimatedStyle(() => ({ transform: [{ translateX: `${(w.value - 1) * 100}%` }] }));
  return (
    <Animated.View entering={reducedMotion ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)} style={{ alignSelf: 'center', width: '100%', maxWidth: 360, gap: 4, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine, boxShadow: `3px 3px 0px ${theme.colors.shadow}` }}>
      <Text variant="bodyBold" center color={palette.ink}>
        👀 ¡Mira bien y memoriza!
      </Text>
      <View style={{ height: 10, borderRadius: 5, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
        <Animated.View style={[{ height: '100%', backgroundColor: palette.tangerine }, bar]} />
      </View>
    </Animated.View>
  );
}

export function Board({ state, dispatch, players, canAct, paused, reducedMotion, fx }: TurnBoardProps<MemoState, MemoAction>) {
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
  const wrongPair = state.flipped.length === 2 && state.cards[state.flipped[0]] !== state.cards[state.flipped[1]];

  // Sounds + juice on state transitions (works for humans and CPU turns alike).
  const prev = useRef(state);
  useEffect(() => {
    const p = prev.current;
    prev.current = state;
    if (p === state) return;
    if (p.peek && !state.peek) {
      fx.play('go');
      juice.banner('¡A jugar!', { emoji: '🃏', at: 'center' });
      return;
    }
    if (state.flips > p.flips) fx.play('flip', { pitch: 0.9 + (state.flips % 3) * 0.08 });
    const pf = p.owner.filter((o) => o >= 0).length;
    const nf = state.owner.filter((o) => o >= 0).length;
    if (nf > pf) {
      const byCpu = players[p.current]?.cpu;
      fx.play('match');
      if (!byCpu) {
        fx.good();
        if (state.players === 1) juice.popup('+100', undefined, undefined, { color: palette.sunshine });
      }
    } else if (state.flipped.length === 2 && p.flipped.length === 1) {
      fx.play('boing', { volume: 0.7 });
      fx.haptic('light');
      juice.comboReset();
    }
    if ((state.hint?.length ?? 0) > 0 && !(p.hint?.length ?? 0)) fx.play('sparkle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const canHint = canAct && !state.peek && !state.flipped.length && (state.hintsLeft ?? 0) > 0 && !over;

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
          {!over && !state.peek && <TurnBanner player={players[cur]} text={players[cur]?.cpu ? `${players[cur].name} está pensando…` : undefined} />}
        </>
      )}
      {state.peek && !paused && <PreviewBar ms={state.previewMs ?? 4000} reducedMotion={reducedMotion} />}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {size > 0 && (
          <View style={{ width: cols * size + (cols - 1) * gap, flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {state.cards.map((sym, i) => {
              const owner = state.owner[i];
              const up = isFaceUp(state, i);
              return (
                <MemoCard
                  key={i}
                  emoji={emojis[sym]}
                  up={up}
                  matched={owner >= 0}
                  wrong={wrongPair && state.flipped.includes(i)}
                  hinted={!!state.hint?.includes(i)}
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
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Text variant="small" muted center>
          {state.peek
            ? 'Recuerda dónde está cada dibujo…'
            : state.flipped.length === 2
              ? wrongPair
                ? 'No son iguales… ¡mira bien dónde están! 🙈'
                : '¡Par!'
              : 'Da vuelta dos cartas y encuentra los pares.'}
        </Text>
        {!state.peek && (state.hintsLeft ?? 0) > 0 && !over && !players[cur]?.cpu && (
          <Button label={`Pista 💡 ×${state.hintsLeft}`} size="sm" variant="sunshine" disabled={!canHint} onPress={() => dispatch({ type: 'hint' })} />
        )}
      </View>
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
    'Al empezar verás todas las cartas unos segundos: ¡memoriza dónde está cada una!',
    'Si no son iguales, se quedan a la vista un ratito y luego se esconden. Le toca al siguiente.',
    '¿Te perdiste? Toca "Pista 💡" y se iluminará un par por un momento.',
    'En Fácil tienes más tiempo para mirar y más pistas.',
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
