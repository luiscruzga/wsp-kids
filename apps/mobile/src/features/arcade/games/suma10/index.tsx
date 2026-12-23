import { Lightbulb, Plus } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';

import { Button, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { juice } from '../../fx/juice';
import { addNumbers, canRemove, COLS, findPair, isSuma10State, newGame, remove, starsFor, takeHint, type Suma10State } from './logic';

/** Pair families share a color on "Fácil" so peques learn the pairs that add up to 10. */
const FAMILY: Record<number, string> = { 1: palette.tangerine, 9: palette.tangerine, 2: palette.sky, 8: palette.sky, 3: palette.mint, 7: palette.mint, 4: palette.bubblegum, 6: palette.bubblegum, 5: palette.sunshine };

function Suma10Game({ setup, resume, onSave, onFinish, paused, fx, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const stage = useStage();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [state, setState] = useState<Suma10State>(() => (isSuma10State(resume) ? resume : newGame(setup.difficulty, setup.seed)));
  const [sel, setSel] = useState<number | null>(null);
  const [hintPair, setHintPair] = useState<[number, number] | null>(null);
  const [bad, setBad] = useState<number | null>(null);
  const [pop, setPop] = useState<{ key: number; text: string } | null>(null);
  const finished = useRef(false);
  const colorful = state.difficulty === 'facil';
  const stuck = state.status === 'playing' && !findPair(state.cells);

  useEffect(() => {
    if (state.status === 'playing') onSave(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useEffect(() => {
    if (state.status !== 'over' || finished.current) return;
    finished.current = true;
    onSave(null);
    const won = state.stage > 1;
    if (won) fx.win();
    else fx.bad();
    const t = setTimeout(
      () =>
        onFinish({
          won,
          score: state.score,
          stars: starsFor(state),
          summary: `Llegaste a la etapa ${state.stage} con ${fmt(state.score)} puntos y ${state.pairs} parejas.`,
        }),
      800,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  useEffect(() => {
    if (!pop) return;
    const t = setTimeout(() => setPop(null), 900);
    return () => clearTimeout(t);
  }, [pop]);

  const apply = (next: Suma10State) => {
    if (next.stage > state.stage) {
      fx.win();
      toast.success(`¡Etapa ${next.stage}! 🎉`, 'Limpiaste el tablero. ¡Vienen más números!');
      scroll.current?.scrollTo({ y: 0, animated: !reducedMotion });
    }
    setState(next);
  };

  const tap = (i: number) => {
    if (paused || state.status !== 'playing' || !state.cells[i]) return;
    if (sel === null) {
      fx.tap();
      setSel(i);
      return;
    }
    if (sel === i) {
      setSel(null);
      return;
    }
    if (canRemove(state, sel, i)) {
      const next = remove(state, sel, i);
      fx.good();
      juice.popup('= 10 ✨', undefined, undefined, { color: '#2EC4A6' });
      setPop({ key: Date.now(), text: `+${next.lastGain}${next.lastRows ? ` · ¡Fila${next.lastRows > 1 ? 's' : ''}!` : ''}` });
      setSel(null);
      setHintPair(null);
      apply(next);
    } else {
      fx.bad();
      setBad(i);
      setTimeout(() => setBad(null), 350);
      setSel(i);
    }
  };

  const add = () => {
    if (paused) return;
    const next = addNumbers(state);
    if (next === state) {
      fx.bad();
      return;
    }
    fx.good();
    setSel(null);
    setHintPair(null);
    apply(next);
    setTimeout(() => scroll.current?.scrollToEnd({ animated: !reducedMotion }), 60);
  };

  const askHint = () => {
    if (paused) return;
    const r = takeHint(state);
    if (!r.pair) {
      fx.bad();
      toast.show({ title: 'No hay parejas 👀', message: 'Toca "Agregar números" para seguir.' });
      return;
    }
    fx.tap();
    setHintPair(r.pair);
    setSel(null);
    setState(r.state);
  };

  const maxW = Math.min(stage.width - 16, 560);
  const gap = 4;
  const cell = Math.max(26, Math.min(54, Math.floor((maxW - gap * (COLS - 1)) / COLS)));
  const rows = Math.ceil(state.cells.length / COLS);

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <HudRow>
        <StatPill label="Etapa" value={state.stage} icon="🏁" color={palette.sunshine} />
        <StatPill label="Puntos" value={fmt(state.score)} icon="⭐" />
        <StatPill label="Agregar" value={state.addsLeft} icon="➕" />
        <StatPill label="Pistas" value={state.hintsLeft} icon="💡" />
      </HudRow>
      <View style={{ flex: 1 }} onLayout={stage.onLayout}>
        {stage.ready && (
          <ScrollView ref={scroll} contentContainerStyle={{ alignItems: 'center', paddingVertical: 8, paddingBottom: 24 }}>
            <View accessibilityLabel="Tablero de números" style={{ gap }}>
              {Array.from({ length: rows }, (_, r) => (
                <View key={r} style={{ flexDirection: 'row', gap }}>
                  {Array.from({ length: COLS }, (_, col) => {
                    const i = r * COLS + col;
                    if (i >= state.cells.length) return <View key={col} style={{ width: cell, height: cell }} />;
                    const v = state.cells[i];
                    if (!v)
                      return (
                        <View key={col} style={{ width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}>
                          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c.borderSoft }} />
                        </View>
                      );
                    const isSel = sel === i;
                    const isHint = !!hintPair && (hintPair[0] === i || hintPair[1] === i);
                    const bg = isSel ? palette.sunshine : bad === i ? c.danger : isHint ? palette.mint : colorful ? FAMILY[v] : c.surface;
                    return (
                      <Pressable
                        key={col}
                        onPress={() => tap(i)}
                        accessibilityRole="button"
                        accessibilityLabel={`Número ${v}, fila ${r + 1}, columna ${col + 1}`}
                        accessibilityState={{ selected: isSel }}
                        style={({ pressed }) => ({
                          width: cell,
                          height: cell,
                          borderRadius: radius.sm,
                          borderWidth: isSel || isHint ? 3 : 2,
                          borderColor: c.border,
                          backgroundColor: bg,
                          alignItems: 'center',
                          justifyContent: 'center',
                          transform: [{ translateX: pressed || isSel ? 2 : 0 }, { translateY: pressed || isSel ? 2 : 0 }, { scale: isHint && !reducedMotion ? 1.06 : 1 }],
                          boxShadow: pressed || isSel ? undefined : `2px 2px 0px ${c.shadow}`,
                        })}
                      >
                        <Text variant="h2" color={isSel || isHint || colorful || bad === i ? palette.ink : c.text} style={{ fontSize: Math.round(cell * 0.5), lineHeight: Math.round(cell * 0.64) }}>
                          {v}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          </ScrollView>
        )}
        {pop && (
          <Animated.View
            key={pop.key}
            entering={reducedMotion ? FadeIn : ZoomIn.springify().damping(12).stiffness(220).mass(1)}
            exiting={FadeOut.duration(200)}
            pointerEvents="none"
            style={{ position: 'absolute', top: 12, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, backgroundColor: palette.mint, boxShadow: `3px 3px 0px ${c.shadow}` }}
          >
            <Text variant="h3" color={palette.ink}>
              {pop.text}
            </Text>
          </Animated.View>
        )}
      </View>
      {stuck && state.addsLeft > 0 && (
        <Animated.View entering={FadeIn} style={{ alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: c.notice }}>
          <Text variant="small" center>
            No quedan parejas 👀 ¡Agrega números!
          </Text>
        </Animated.View>
      )}
      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', flexWrap: 'wrap', paddingBottom: 4 }}>
        <Button icon={Plus} label={`Agregar números (${state.addsLeft})`} variant={stuck ? 'primary' : 'secondary'} disabled={state.addsLeft <= 0 || state.status !== 'playing'} onPress={add} />
        <Button icon={Lightbulb} label={`Pista (${state.hintsLeft})`} variant="mint" disabled={state.hintsLeft <= 0 || state.status !== 'playing'} onPress={askHint} />
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'suma10',
  title: 'Suma 10',
  tagline: 'Junta parejas iguales o que sumen 10',
  emoji: '🔟',
  color: palette.mint,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  rules: [
    'Toca dos números que sean iguales (4 y 4) o que sumen 10 (3 y 7).',
    'Tienen que estar al lado: arriba, abajo, a los costados o en diagonal. Los espacios vacíos no estorban.',
    'También vale el último de una fila con el primero de la siguiente.',
    'Si una fila queda vacía, desaparece y ganas puntos extra.',
    '¿Sin parejas? Toca "Agregar números" y se copian los que quedan al final.',
    'Limpia todo el tablero para pasar de etapa. En Fácil, las parejas que suman 10 tienen el mismo color.',
  ],
  component: Suma10Game,
  difficulty: true,
  scoring: 'score',
  savable: true,
};
