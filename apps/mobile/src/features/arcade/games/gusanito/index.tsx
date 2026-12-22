import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';

import { IconButton, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useFixedLoop } from '../../engine/arena';
import { statKey, useArcade } from '../../store';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { useFieldMap } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { DOWN_KEYS, FieldMessage, LEFT_KEYS, RIGHT_KEYS, StartOverlay, starsFor, UP_KEYS, useWebKeys } from '../atrapa/ui';
import { FOOD_EMOJI, initSnake, stepSnake, turn, type Dir, type SnakeState } from './logic';

const SWIPE = 22;

/** Checkered grass: n×n views that never change while playing (own component, so moves don't re-render it). */
function Grass({ n, cell }: { n: number; cell: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, y) => (
        <View key={y} style={{ flexDirection: 'row' }}>
          {Array.from({ length: n }, (_, x) => (
            <View key={x} style={{ width: cell, height: cell, backgroundColor: (x + y) % 2 ? 'rgba(255,255,255,0.12)' : 'transparent' }} />
          ))}
        </View>
      ))}
    </>
  );
}

function Gusanito({ setup, paused, fx, onFinish }: GameProps) {
  const { theme } = useTheme();
  const arcade = useArcade();
  const stage = useStage();
  const [initial] = useState(() => initSnake(setup.seed, setup.difficulty));
  const sim = useRef<SnakeState>(initial);
  const [view, setView] = useState<SnakeState>(initial);
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const swipeBase = useRef({ x: 0, y: 0 });
  const { ref: fieldRef, onLayout: onFieldLayout, map: mapToFx } = useFieldMap();
  const cellRef = useRef(0);

  const best = arcade.stats.gusanito?.best[statKey(setup.difficulty, setup.variant)] ?? 0;

  const press = (d: Dir) => {
    if (over) return;
    if (!started) setStarted(true);
    sim.current = turn(sim.current, d);
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const prev = sim.current;
    let s = stepSnake(prev, dt);
    if (s.moves !== prev.moves || s.alive !== prev.alive) {
      if (s.events.length) {
        const head = s.body[0];
        const [hx, hy] = mapToFx(2 + (head.x + 0.5) * cellRef.current, 2 + (head.y + 0.5) * cellRef.current);
        if (s.events.includes('eat')) {
          fx.good();
          fx.play('chomp');
          const n = juice.comboHit();
          juice.sparkle(hx, hy, ['#FF6B3D', '#FFC83D', '#A6E22E']);
          juice.popup(`+${s.score - prev.score}`, hx, hy - 10);
          if (n > 0 && n % 5 === 0) juice.banner(`¡x${n}!`, { emoji: '🐛' });
        }
        if (s.events.includes('die')) {
          fx.bad();
          fx.play('hit');
          juice.comboReset();
          juice.smoke(hx, hy);
          juice.shake(10);
          juice.flash('#F2384B', 0.25);
        }
        if (!s.alive) setOver(true);
        s = { ...s, events: [] };
      }
      setView(s);
    }
    sim.current = s;
  });

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const full = !s.alive && s.body.length >= s.n * s.n;
    const t = setTimeout(
      () =>
        onFinish({
          score: s.score,
          won: full || s.score > 0,
          stars: starsFor(s.eaten, 5, 15, 30),
          summary: full ? '¡Llenaste todo el tablero! 🏆' : `Tu gusanito comió ${fmt(s.eaten)} ${s.eaten === 1 ? 'fruta' : 'frutas'} y midió ${s.body.length}`,
        }),
      1000,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useWebKeys((code) => {
    if (UP_KEYS.includes(code)) press('up');
    else if (DOWN_KEYS.includes(code)) press('down');
    else if (LEFT_KEYS.includes(code)) press('left');
    else if (RIGHT_KEYS.includes(code)) press('right');
    else if (code === 'Space' && !started) setStarted(true);
    else return false;
    return true;
  });

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    onActivate: () => {
      swipeBase.current = { x: 0, y: 0 };
    },
    onUpdate: (e) => {
      const dx = e.translationX - swipeBase.current.x;
      const dy = e.translationY - swipeBase.current.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE) return;
      press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up');
      swipeBase.current = { x: e.translationX, y: e.translationY };
    },
  });

  const n = view.n;
  const side = stage.ready ? Math.min(stage.width, stage.height) - 8 : 0;
  const cell = Math.floor(side / n);
  const boardPx = cell * n;
  useEffect(() => {
    cellRef.current = cell;
  });
  const eyesRot = { up: '-90deg', down: '90deg', left: '180deg', right: '0deg' }[view.dir];

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(view.score)} icon="🍎" color={palette.sunshine} />
        <StatPill label="Largo" value={view.body.length} icon="🐛" />
        <StatPill label="Récord" value={fmt(Math.max(best, view.score))} icon="🏆" />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {cell > 0 && (
          <View>
            <GestureDetector gesture={pan}>
              <View
                ref={fieldRef}
                collapsable={false}
                onLayout={onFieldLayout}
                accessible
                accessibilityLabel="Tablero del gusanito: desliza para cambiar de dirección"
                style={{
                  width: boardPx + 4,
                  height: boardPx + 4,
                  borderRadius: radius.lg,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: palette.mint,
                  overflow: 'hidden',
                  boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
                }}
              >
                <Grass n={n} cell={cell} />
                {!view.wrap && <View pointerEvents="none" style={{ position: 'absolute', inset: 0, borderWidth: 3, borderColor: palette.tangerine, borderRadius: radius.md }} />}
                <View style={{ position: 'absolute', left: view.food.x * cell, top: view.food.y * cell, width: cell, height: cell, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: cell * 0.78, lineHeight: cell }}>{FOOD_EMOJI[view.food.kind]}</Text>
                </View>
                {view.body.map((c, i) => {
                  const head = i === 0;
                  const shrink = head ? 0 : Math.min(cell * 0.2, (i / view.body.length) * cell * 0.22);
                  return (
                    <View
                      key={i}
                      style={{
                        position: 'absolute',
                        left: c.x * cell + 1 + shrink / 2,
                        top: c.y * cell + 1 + shrink / 2,
                        width: cell - 2 - shrink,
                        height: cell - 2 - shrink,
                        borderRadius: head ? cell * 0.42 : cell * 0.32,
                        backgroundColor: head ? palette.sunshine : i % 2 ? palette.lime : palette.bubblegum,
                        borderWidth: 2,
                        borderColor: palette.ink,
                        alignItems: 'center',
                        justifyContent: 'center',
                        zIndex: head ? 2 : 1,
                      }}
                    >
                      {head && (
                        <View style={{ flexDirection: 'column', gap: cell * 0.08, transform: [{ rotate: eyesRot }] }}>
                          {[0, 1].map((k) => (
                            <View key={k} style={{ width: cell * 0.26, height: cell * 0.26, borderRadius: cell, backgroundColor: '#fff', borderWidth: 1, borderColor: palette.ink, alignItems: 'flex-end', justifyContent: 'center' }}>
                              <View style={{ width: cell * 0.12, height: cell * 0.12, borderRadius: cell, backgroundColor: palette.ink }} />
                            </View>
                          ))}
                        </View>
                      )}
                    </View>
                  );
                })}
              </View>
            </GestureDetector>
            {!started && !over && <StartOverlay emoji="🐛" title="Gusanito glotón" hint={`Desliza o usa las flechas. ${view.wrap ? 'Puedes cruzar los bordes.' : '¡No choques con los bordes!'} No te muerdas la cola.`} onStart={() => setStarted(true)} />}
            {over && <FieldMessage emoji="💫" text="¡Ups, chocaste!" />}
          </View>
        )}
      </View>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <IconButton icon={ArrowUp} label="Arriba" size={52} onPress={() => press('up')} />
        <View style={{ flexDirection: 'row', gap: 58 }}>
          <IconButton icon={ArrowLeft} label="Izquierda" size={52} onPress={() => press('left')} />
          <IconButton icon={ArrowRight} label="Derecha" size={52} onPress={() => press('right')} />
        </View>
        <IconButton icon={ArrowDown} label="Abajo" size={52} onPress={() => press('down')} />
      </View>
    </View>
  );
}

export const def: GameDef = {
  id: 'gusanito',
  title: 'Gusanito glotón',
  tagline: 'Come fruta y crece sin morderte',
  emoji: '🐛',
  color: palette.mint,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  juice: 'manual',
  scoring: 'score',
  rules: [
    'Desliza el dedo sobre el tablero, usa los botones de flechas o el teclado para girar.',
    'Cada fruta que comes te hace más largo y suma puntos.',
    'No puedes darte vuelta de golpe ni morderte la cola.',
    'En Fácil cruzas los bordes y apareces al otro lado. En Normal y Difícil, ¡los bordes chocan!',
    'Mientras más comes, más rápido avanza el gusanito.',
  ],
  component: Gusanito,
};
