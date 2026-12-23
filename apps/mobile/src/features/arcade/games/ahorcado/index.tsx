import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, ZoomOut } from 'react-native-reanimated';

import { Button, Text, TextField } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import type { GameDef } from '../../types';
import { PlayerScores, TurnBanner, useStage } from '../../ui/kit';
import { ALPHABET, game, normalizeWord, validateWord, type AhorcadoAction, type AhorcadoState } from './logic';
import { THEME_IDS, THEMES } from './words';

/** Friendly "lives": a flower that loses one petal per wrong letter. */
function Flower({ petals, left, mood, size }: { petals: number; left: number; mood: string; size: number }) {
  const r = size * 0.27;
  const p = size * 0.26;
  const cx = size / 2;
  const cy = size * 0.4;
  return (
    <View accessible accessibilityLabel={`A la flor le quedan ${left} pétalos`} style={{ width: size, height: size * 1.05 }}>
      {/* stem + leaves */}
      <View style={{ position: 'absolute', left: cx - 4, top: cy, width: 8, height: size * 0.62, borderRadius: 4, backgroundColor: palette.mint, borderWidth: 2, borderColor: palette.ink }} />
      <View style={{ position: 'absolute', left: cx + 2, top: cy + size * 0.32, width: size * 0.2, height: size * 0.1, borderRadius: size, backgroundColor: palette.lime, borderWidth: 2, borderColor: palette.ink, transform: [{ rotate: '-25deg' }] }} />
      <View style={{ position: 'absolute', left: cx - 2 - size * 0.2, top: cy + size * 0.42, width: size * 0.2, height: size * 0.1, borderRadius: size, backgroundColor: palette.lime, borderWidth: 2, borderColor: palette.ink, transform: [{ rotate: '25deg' }] }} />
      {Array.from({ length: petals }, (_, i) => {
        const a = (i / petals) * Math.PI * 2 - Math.PI / 2;
        if (i >= left) return null;
        return (
          <Animated.View
            key={i}
            exiting={ZoomOut.duration(260)}
            style={{
              position: 'absolute',
              left: cx + Math.cos(a) * r - p / 2,
              top: cy + Math.sin(a) * r - p / 2,
              width: p,
              height: p,
              borderRadius: p / 2,
              backgroundColor: i % 2 ? palette.bubblegum : palette.tangerine,
              borderWidth: 2,
              borderColor: palette.ink,
            }}
          />
        );
      })}
      <View style={{ position: 'absolute', left: cx - p * 0.62, top: cy - p * 0.62, width: p * 1.24, height: p * 1.24, borderRadius: p, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: p * 0.62, lineHeight: p * 0.8 }}>{mood}</Text>
      </View>
    </View>
  );
}

function PickWord({ name, onPick, onRandom, theme }: { name: string; onPick: (w: string) => void; onRandom: () => void; theme: string }) {
  const [word, setWord] = useState('');
  const [touched, setTouched] = useState(false);
  const error = validateWord(word);
  return (
    <Animated.View entering={FadeIn} style={{ gap: 12, width: '100%', maxWidth: 420, alignSelf: 'center' }}>
      <Text variant="h2" center>
        🤫 {name}, elige una palabra secreta
      </Text>
      <Text muted center>
        ¡Que nadie más mire la pantalla!
      </Text>
      <TextField
        label="Palabra secreta"
        placeholder="Ej: dinosaurio"
        value={word}
        onChangeText={(t) => {
          setWord(t);
          setTouched(true);
        }}
        secureTextEntry
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        maxLength={16}
        error={touched && word ? (error ?? undefined) : undefined}
        hint="Solo letras, de 3 a 14"
        onSubmitEditing={() => !error && onPick(word)}
      />
      <Button label="Usar mi palabra" onPress={() => onPick(word)} disabled={!!error} full />
      <Button label={`🎲 Palabra al azar (${theme})`} variant="secondary" onPress={onRandom} full />
    </Animated.View>
  );
}

export function Board({ state, dispatch, players, canAct, fx }: TurnBoardProps<AhorcadoState, AhorcadoAction>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const W = stage.width || 360;
  const reveal = state.phase === 'roundOver' || state.phase === 'over';
  const solved = state.solvedBy !== null && state.solvedBy >= 0;
  const left = state.maxWrong - state.wrong;
  const mood = reveal ? (solved ? '😄' : '😢') : left <= 2 ? '😟' : '😊';
  const letters = state.word.split('');
  const slot = Math.max(22, Math.min(44, (W - 24) / Math.max(letters.length, 1) - 6));
  const keyW = Math.max(28, Math.min(46, (W - 16) / 9 - 6));

  // Physical keyboard on web
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || !canAct || state.phase !== 'guess') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const l = normalizeWord(e.key);
      if (l.length === 1 && !state.guessed.includes(l)) dispatch({ t: 'guess', letter: l });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [canAct, state.phase, state.guessed, dispatch]);

  // Feedback on each guess
  const lastGuess = state.guessed[state.guessed.length - 1];
  useEffect(() => {
    if (!lastGuess) return;
    if (state.word.includes(lastGuess)) fx.good();
    else fx.bad();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.guessed.length]);

  const chooser = state.chooser >= 0 ? players[state.chooser] : undefined;

  return (
    <View style={{ flex: 1, gap: 12, paddingVertical: 8 }} onLayout={stage.onLayout}>
      {!state.solo && <PlayerScores players={players} scores={state.scores} current={state.phase === 'guess' ? state.turn : undefined} />}
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
        {!state.solo && (
          <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface }}>
            <Text variant="small">
              Ronda {state.round} de {state.rounds}
            </Text>
          </View>
        )}
        <View style={{ paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: palette.sunshine }}>
          <Text variant="small" color={palette.ink}>
            {state.hint === 'Palabra secreta' && chooser ? `Palabra de ${chooser.emoji} ${chooser.name}` : state.hint}
          </Text>
        </View>
      </View>

      {state.phase === 'pick' ? (
        canAct && chooser ? (
          <PickWord name={chooser.name} theme={THEMES[state.theme].label} onPick={(w) => dispatch({ t: 'pick', word: w })} onRandom={() => dispatch({ t: 'random' })} />
        ) : (
          <View style={{ alignItems: 'center', gap: 8, padding: 20 }}>
            <Text style={{ fontSize: 48, lineHeight: 58 }}>🤔</Text>
            <Text variant="h3" center>
              {chooser?.name} está pensando una palabra…
            </Text>
          </View>
        )
      ) : (
        <>
          <View style={{ alignItems: 'center' }}>
            <Flower petals={state.maxWrong} left={left} mood={mood} size={Math.min(170, Math.max(120, (stage.height || 600) * 0.22))} />
          </View>

          <View accessible accessibilityLabel={`Palabra: ${letters.map((l) => (reveal || state.guessed.includes(l) ? l : 'espacio')).join(', ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
            {letters.map((l, i) => {
              const shown = state.guessed.includes(l);
              const missed = reveal && !shown;
              return (
                <View key={i} style={{ width: slot, height: slot * 1.25, borderBottomWidth: 4, borderColor: c.border, alignItems: 'center', justifyContent: 'flex-end' }}>
                  {(shown || reveal) && l !== '?' && (
                    <Animated.View entering={ZoomIn.springify().damping(12).stiffness(220).mass(1)}>
                      <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: slot * 0.8, lineHeight: slot, color: missed ? palette.danger : c.text }}>{l}</Text>
                    </Animated.View>
                  )}
                </View>
              );
            })}
          </View>

          {reveal ? (
            <Animated.View entering={ZoomIn.springify().damping(14).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 4 }}>
              <Text variant="h2" center>
                {solved ? `¡${state.solo ? 'Lo lograste' : `${players[state.solvedBy!].name} adivinó`}! 🎉` : '¡La flor se quedó sin pétalos! 🥀'}
              </Text>
              <Text muted center>
                La palabra era {state.display}
                {!state.solo && !solved && chooser ? ` · +3 para ${chooser.name}` : ''}
              </Text>
            </Animated.View>
          ) : (
            <>
              <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                {!state.solo && <TurnBanner player={players[state.turn]} text={canAct ? `¡Adivina, ${players[state.turn].name}!` : `Turno de ${players[state.turn].name}`} />}
                {!state.hintUsed && <Button label="💡 Pista" size="sm" variant="sunshine" disabled={!canAct} onPress={() => dispatch({ t: 'hint' })} />}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, maxWidth: (keyW + 6) * 9 + 4, alignSelf: 'center' }}>
                {ALPHABET.map((l) => {
                  const used = state.guessed.includes(l);
                  const hit = used && state.word.includes(l);
                  return (
                    <Pressable
                      key={l}
                      disabled={!canAct || used}
                      onPress={() => dispatch({ t: 'guess', letter: l })}
                      accessibilityRole="button"
                      accessibilityLabel={`Letra ${l}${used ? (hit ? ', acertada' : ', no está') : ''}`}
                      accessibilityState={{ disabled: !canAct || used }}
                      style={({ pressed }) => ({
                        width: keyW,
                        height: keyW * 1.15,
                        borderRadius: radius.sm,
                        borderWidth: 2,
                        borderColor: c.border,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: hit ? palette.mint : used ? c.bgAlt : c.surface,
                        opacity: used && !hit ? 0.45 : canAct ? 1 : 0.7,
                        transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }],
                        boxShadow: used || pressed ? undefined : `2px 2px 0px ${c.shadow}`,
                      })}
                    >
                      <Text variant="bodyBold" color={hit ? palette.ink : c.text}>
                        {l}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </>
      )}
    </View>
  );
}

export const def: GameDef = {
  id: 'ahorcado',
  title: 'Adivina la palabra',
  tagline: '¡Salva los pétalos de la flor adivinando letras!',
  emoji: '🌼',
  color: palette.lime,
  category: 'tablero',
  modes: ['solo', 'turnos'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Hay una palabra escondida: adivínala letra por letra.',
    'Cada letra que no está le quita un pétalo a la flor. ¡Adivina antes de que se quede sin pétalos!',
    'Tienes una 💡 pista por palabra.',
    'Por turnos: cada ronda alguien elige una palabra secreta (o una al azar) y los demás adivinan.',
    'Ganas 1 punto por cada letra que aparece y 3 por completar la palabra. Si nadie la adivina, ¡3 puntos para quien la eligió!',
  ],
  component: turnBasedComponent(game, Board),
  difficulty: true,
  variants: { label: 'Tema', options: THEME_IDS.map((id) => ({ value: id, label: THEMES[id].label })), default: 'animales' },
  scoring: 'score',
  networkable: 'turn',
};
