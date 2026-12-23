import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import Svg, { Path, Rect } from 'react-native-svg';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Pandi } from '../../characters';
import { PassDevice } from '../../engine/turn';
import { JuicyPressable, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import type { GameDef, GameProps } from '../../types';
import { PlayerScores, TurnBanner, useStage } from '../../ui/kit';
import { currentWord, drawerOf, DRAW_SECONDS, initPinta, isOver, pathFrom, ranking, resolveRound, shouldAddPoint, THEMES, totalRounds, type PintaState } from './logic';

const INKS = [palette.ink, palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.sunshine, palette.grape, palette.danger];
const SIZES = [4, 8, 14];

interface Stroke {
  color: string;
  width: number;
  d: string;
}

type Phase = 'pass' | 'peek' | 'draw' | 'guess' | 'reveal';

function Canvas({ strokes, live, onStart, onMove, onEnd, enabled }: { strokes: Stroke[]; live: Stroke | null; onStart: (x: number, y: number) => void; onMove: (x: number, y: number) => void; onEnd: () => void; enabled: boolean }) {
  const { theme } = useTheme();
  const stage = useStage();
  const pan = Gesture.Pan()
    .runOnJS(true)
    .enabled(enabled)
    .minDistance(0)
    .maxPointers(1)
    .onBegin((e) => onStart(e.x, e.y))
    .onUpdate((e) => onMove(e.x, e.y))
    .onFinalize(() => onEnd());
  return (
    <GestureDetector gesture={pan}>
      <View
        onLayout={stage.onLayout}
        accessible
        accessibilityLabel="Hoja para dibujar"
        style={{ flex: 1, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.paper, overflow: 'hidden', boxShadow: `4px 4px 0px ${theme.colors.shadow}` }}
      >
        {stage.ready && (
          <Svg width={stage.width} height={stage.height}>
            <Rect x={0} y={0} width={stage.width} height={stage.height} fill={palette.paper} />
            {strokes.map((s, i) => (
              <Path key={i} d={s.d} stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            ))}
            {live && <Path d={live.d} stroke={live.color} strokeWidth={live.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />}
          </Svg>
        )}
      </View>
    </GestureDetector>
  );
}

function PintaGame({ setup, paused, fx, onFinish }: GameProps) {
  const { theme } = useTheme();
  const players = setup.players;
  const [s, setS] = useState<PintaState>(() => initPinta(players.length, setup.seed, setup.variant ?? 'mezcla'));
  const [phase, setPhase] = useState<Phase>('pass');
  const [left, setLeft] = useState(DRAW_SECONDS[setup.difficulty]);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [live, setLive] = useState<Stroke | null>(null);
  const [color, setColor] = useState<string>(palette.ink);
  const [size, setSize] = useState(8);
  const [peeking, setPeeking] = useState(false);
  const [lastGuess, setLastGuess] = useState<number | null>(null);
  const pts = useRef<{ x: number; y: number }[]>([]);
  const raf = useRef(false);
  const finished = useRef(false);

  const drawer = drawerOf(s);
  const word = currentWord(s);

  // timer
  useEffect(() => {
    if (phase !== 'draw' || paused) return;
    if (left <= 0) {
      fx.play('buzz');
      juice.banner('¡Tiempo!', { emoji: '⏰', color: palette.tangerine, at: 'center' });
      setPhase('guess');
      return;
    }
    const t = setTimeout(() => {
      setLeft((l) => l - 1);
      if (left <= 6) fx.play('tick', { pitch: 1 + (6 - left) * 0.06 });
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, left, paused]);

  // finish
  useEffect(() => {
    if (!isOver(s) || phase === 'reveal' || finished.current) return;
    finished.current = true;
    const order = ranking(s);
    const top = s.scores[order[0]];
    const tied = s.scores.filter((v) => v === top).length;
    const t = setTimeout(
      () =>
        onFinish({
          ranking: order,
          won: true,
          draw: tied === players.length,
          summary: tied > 1 ? `¡Empate con ${top} puntos!` : `${players[order[0]].emoji} ${players[order[0]].name} ganó con ${top} ${top === 1 ? 'punto' : 'puntos'}`,
        }),
      1600,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s, phase]);

  const flush = () => {
    if (raf.current) return;
    raf.current = true;
    requestAnimationFrame(() => {
      raf.current = false;
      setLive((l) => (l ? { ...l, d: pathFrom(pts.current) } : l));
    });
  };

  const onStart = (x: number, y: number) => {
    if (phase !== 'draw' || paused) return;
    pts.current = [{ x, y }];
    setLive({ color, width: size, d: pathFrom(pts.current) });
  };
  const onMove = (x: number, y: number) => {
    if (phase !== 'draw' || paused || !pts.current.length) return;
    if (!shouldAddPoint(pts.current[pts.current.length - 1], x, y, 2.5)) return;
    if (pts.current.length > 600) return;
    pts.current.push({ x, y });
    flush();
  };
  const onEnd = () => {
    if (!pts.current.length) return;
    const d = pathFrom(pts.current);
    pts.current = [];
    setLive(null);
    setStrokes((list) => [...list.slice(-80), { color, width: size, d }]);
  };

  const guessed = (g: number) => {
    const next = resolveRound(s, g);
    if (next === s) return;
    setLastGuess(g);
    if (g >= 0) {
      fx.play('match');
      fx.play('coin');
      juice.celebrate();
      juice.banner(`¡${players[g].name} adivinó!`, { emoji: players[g].emoji, color: players[g].color, at: 'center' });
    } else {
      fx.play('lose', { volume: 0.6 });
      juice.banner('¡Nadie adivinó!', { emoji: '🙈', color: palette.sky, at: 'center' });
    }
    setS(next);
    setPhase('reveal');
  };

  const nextRound = () => {
    setStrokes([]);
    setLive(null);
    setLeft(DRAW_SECONDS[setup.difficulty]);
    setLastGuess(null);
    setPhase('pass');
  };

  if (isOver(s) && phase !== 'reveal') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
        <Pandi size={120} mood="love" />
        <Text variant="h2" center>
          ¡Terminó la fiesta!
        </Text>
        <PlayerScores players={players} scores={s.scores} />
      </View>
    );
  }

  if (phase === 'pass') {
    return <PassDevice player={players[drawer]} onReady={() => (fx.play('whoosh'), setPhase('peek'))} />;
  }

  if (phase === 'peek') {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Animated.View entering={ZoomIn.springify().damping(12).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 12, padding: 24, width: '100%', maxWidth: 380, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine, boxShadow: `6px 6px 0px ${theme.colors.shadow}` }}>
          <Text variant="small" color={palette.ink}>
            🤫 SOLO TÚ, {players[drawer].name.toUpperCase()}
          </Text>
          <Text color={palette.ink} center style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 44, lineHeight: 52 }}>
            {word}
          </Text>
          <Text variant="small" color={palette.ink} center>
            Dibújalo sin escribir letras ni números. ¡Los demás tienen que adivinar en voz alta!
          </Text>
          <Button
            label="¡A dibujar!"
            size="lg"
            full
            variant="secondary"
            onPress={() => {
              fx.play('go');
              setPhase('draw');
            }}
          />
        </Animated.View>
      </View>
    );
  }

  const round = s.round + 1;

  return (
    <View style={{ flex: 1, padding: 8, gap: 8 }}>
      <PlayerScores players={players} scores={s.scores} current={drawer} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, flexWrap: 'wrap' }}>
        <TurnBanner player={players[drawer]} text={`Dibuja ${players[drawer].name} · ronda ${round}/${totalRounds(s)}`} />
        {phase === 'draw' && (
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: left <= 10 ? palette.danger : theme.colors.surface }}>
            <Text variant="bodyBold" color={left <= 10 ? '#fff' : theme.colors.text}>
              ⏱ {left}
            </Text>
          </View>
        )}
      </View>

      <View style={{ flex: 1 }}>
        <Canvas strokes={strokes} live={live} onStart={onStart} onMove={onMove} onEnd={onEnd} enabled={phase === 'draw' && !paused} />
        {phase === 'draw' && peeking && (
          <View pointerEvents="none" style={{ position: 'absolute', top: 10, alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine }}>
            <Text variant="h3" color={palette.ink}>
              {word}
            </Text>
          </View>
        )}
        {(phase === 'guess' || phase === 'reveal') && (
          <Animated.View entering={FadeIn.duration(180)} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(30,27,46,0.45)', borderRadius: radius.lg, padding: 14 }}>
            <Animated.View entering={ZoomIn.springify().damping(13).stiffness(220).mass(1)} style={{ width: '100%', maxWidth: 380, gap: 10, padding: 18, borderRadius: radius.xl, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, boxShadow: `5px 5px 0px ${theme.colors.shadow}`, alignItems: 'center' }}>
              {phase === 'guess' ? (
                <>
                  <Text variant="h2" center>
                    ¿Quién adivinó primero?
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                    {players.map((p, i) =>
                      i === drawer ? null : (
                        <JuicyPressable key={i} label={`Adivinó ${p.name}`} bg={p.color} onPress={() => guessed(i)} style={{ paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', gap: 6 }}>
                          <Text style={{ fontSize: 22 }}>{p.emoji}</Text>
                          <Text variant="bodyBold" color={palette.ink}>
                            {p.name}
                          </Text>
                        </JuicyPressable>
                      ),
                    )}
                  </View>
                  <Button label="Nadie adivinó 🙈" variant="secondary" onPress={() => guessed(-1)} />
                </>
              ) : (
                <>
                  <Text variant="small" muted>
                    LA PALABRA ERA
                  </Text>
                  <Text center style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 38, lineHeight: 46 }}>
                    {s.words[s.round - 1]}
                  </Text>
                  <Text center>{lastGuess !== null && lastGuess >= 0 ? `+1 para ${players[lastGuess].name} y +1 para ${players[drawerOf(s, s.round - 1)].name} 🎉` : 'Esta vez nadie suma puntos.'}</Text>
                  <Button label={isOver(s) ? 'Ver resultados' : 'Siguiente ronda ▶'} size="lg" full onPress={nextRound} />
                </>
              )}
            </Animated.View>
          </Animated.View>
        )}
      </View>

      {phase === 'draw' && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 }}>
            {INKS.map((c) => (
              <Pressable
                key={c}
                accessibilityRole="button"
                accessibilityLabel={`Color ${INKS.indexOf(c) + 1}`}
                accessibilityState={{ selected: c === color }}
                onPress={() => {
                  setColor(c);
                  fx.play('click');
                }}
                style={{ width: 34, height: 34, borderRadius: 17, borderWidth: c === color ? 4 : 2, borderColor: c === color ? theme.colors.primary : theme.colors.border, backgroundColor: c, transform: [{ scale: c === color ? 1.12 : 1 }] }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6, alignItems: 'center' }}>
            {SIZES.map((w) => (
              <JuicyPressable key={w} label={`Pincel ${w}`} bg={w === size ? palette.sunshine : undefined} onPress={() => setSize(w)} style={{ width: 44, height: 44 }}>
                <View style={{ width: w + 4, height: w + 4, borderRadius: (w + 4) / 2, backgroundColor: color, borderWidth: 1.5, borderColor: palette.ink }} />
              </JuicyPressable>
            ))}
            <JuicyPressable label="Deshacer" onPress={() => (setStrokes((l) => l.slice(0, -1)), fx.play('drop'))} style={{ paddingHorizontal: 10, height: 44 }}>
              <Text variant="bodyBold">↩️</Text>
            </JuicyPressable>
            <JuicyPressable label="Borrar todo" onPress={() => (setStrokes([]), fx.play('whoosh'))} style={{ paddingHorizontal: 10, height: 44 }}>
              <Text variant="bodyBold">🗑️</Text>
            </JuicyPressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Mantén presionado para ver la palabra"
              onPressIn={() => setPeeking(true)}
              onPressOut={() => setPeeking(false)}
              style={({ pressed }) => ({ paddingHorizontal: 10, height: 44, justifyContent: 'center', borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: pressed ? palette.sunshine : theme.colors.surface })}
            >
              <Text variant="bodyBold">👁️ Palabra</Text>
            </Pressable>
          </View>
          <Button
            label="¡Adivinaron!"
            variant="mint"
            onPress={() => {
              fx.play('good');
              setPhase('guess');
            }}
          />
        </View>
      )}
    </View>
  );
}

function PintaThumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <Animated.View style={[{ alignItems: 'center' }, j.style]}>
      <Pandi size={size} mood="silly" color={palette.sky} />
      <Text style={{ position: 'absolute', right: -size * 0.1, bottom: 0, fontSize: size * 0.4, lineHeight: size * 0.48 }}>🖍️</Text>
    </Animated.View>
  );
}

export const def: GameDef = {
  id: 'pinta-adivina',
  title: 'Pinta y Adivina',
  tagline: 'Dibuja la palabra secreta y que adivinen',
  emoji: '🖍️',
  color: palette.sky,
  category: 'fiesta',
  modes: ['turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  isNew: true,
  juice: 'manual',
  thumb: PintaThumb,
  variants: {
    label: 'Tema',
    default: 'mezcla',
    options: Object.entries(THEMES).map(([value, t]) => ({ value, label: t.label })),
  },
  rules: [
    'Por turnos, cada uno recibe una palabra secreta. ¡Que nadie más la mire!',
    'Dibújala con el dedo. Nada de letras ni números.',
    'Los demás gritan lo que creen que es. Cuando alguien acierta, toca ¡Adivinaron!',
    'Quien adivinó primero gana 1 punto y el que dibujó también.',
    'Cada uno dibuja dos veces. Fácil da 90 segundos por dibujo; Normal, 60.',
    '¿Cada uno en su teléfono? En una videollamada elige ✏️ Dibuja y adivina: escriben la respuesta y gana el primero.',
  ],
  component: PintaGame,
};
