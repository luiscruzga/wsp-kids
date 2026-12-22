import { memo, useEffect, useRef, useState, type ReactElement } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Critter, LOOKS, Pandi, type Mood } from '../../characters';
import { hideSprite, Sprite, useFixedLoop, writeSprite } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { DOWN_KEYS, FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, starsFor, UP_KEYS, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { DPad, ThumbBob, useFieldOrigin } from '../char-common';
import { COLS, initMaze, MAZES, posOf, ROWS, setWant, stepMaze, type Dir } from './logic';

const NUBI_COLORS = [palette.sky, palette.bubblegum, palette.mint, palette.grape];
const SLOT_PANDI = 0;
const slotNubi = (i: number, sleepy: boolean) => 1 + i * 2 + (sleepy ? 1 : 0);
const SLOTS = 9;

const Walls = memo(function Walls({ maze, scale }: { maze: number; scale: number }) {
  const cells: ReactElement[] = [];
  MAZES[maze].forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c === '#')
        cells.push(<View key={`${x}-${y}`} style={{ position: 'absolute', left: x * scale + 1, top: y * scale + 1, width: scale - 2, height: scale - 2, borderRadius: scale * 0.22, backgroundColor: palette.grape, borderWidth: 1.5, borderColor: palette.ink }} />);
      else if (c === 'N' && MAZES[maze][y - 1]?.[x] !== 'N')
        cells.push(<View key={`${x}-${y}`} style={{ position: 'absolute', left: x * scale, top: y * scale, width: scale, height: scale * 0.18, backgroundColor: palette.bubblegum, opacity: 0.6 }} />);
    }),
  );
  return <>{cells}</>;
});

/** One star or rainbow; memoized so eating one item doesn't redraw the rest. */
const Item = memo(function Item({ v, k, scale }: { v: number; k: number; scale: number }) {
  const x = k % COLS;
  const y = Math.floor(k / COLS);
  return v === 1 ? (
    <Text style={{ position: 'absolute', left: x * scale, top: y * scale, width: scale, textAlign: 'center', fontSize: scale * 0.42, lineHeight: scale, color: palette.sunshine }}>★</Text>
  ) : (
    <View style={{ position: 'absolute', left: x * scale + scale * 0.12, top: y * scale + scale * 0.12, width: scale * 0.76, height: scale * 0.76, borderRadius: scale * 0.38, backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: scale * 0.45, lineHeight: scale * 0.6 }}>🌈</Text>
    </View>
  );
});

/** Items come from an immutable snapshot (published only when one is eaten or the level changes). */
const Items = memo(function Items({ items, scale }: { items: readonly number[]; scale: number }) {
  return <>{items.map((v, k) => (v ? <Item key={k} v={v} k={k} scale={scale} /> : null))}</>;
});

function packMaze(s: ReturnType<typeof initMaze>, buf: number[]) {
  const p = posOf(s.pandi);
  const tilt = s.pandi.dir === 1 ? 0.12 : s.pandi.dir === 3 ? -0.12 : 0;
  writeSprite(buf, SLOT_PANDI, p.x + 0.5, p.y + 0.5, 1, tilt);
  for (let i = 0; i < 4; i++) {
    const n = s.nubis[i];
    if (!n) {
      hideSprite(buf, slotNubi(i, false));
      hideSprite(buf, slotNubi(i, true));
      continue;
    }
    const np = posOf(n);
    const bob = Math.sin(s.t * 5 + i) * 0.06;
    const flicker = n.state === 'sleepy' && s.sleepy < 2 && Math.floor(s.t * 8) % 2 === 0;
    const sleepy = n.state === 'sleepy' && !flicker;
    const homeScale = n.state === 'home' ? 0.8 : 1;
    writeSprite(buf, slotNubi(i, sleepy), np.x + 0.5, np.y + 0.5 + bob, homeScale, bob);
    hideSprite(buf, slotNubi(i, !sleepy));
  }
}

function LaberintoGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const { width: winW } = useWindowDimensions();
  const [init] = useState(() => initMaze(setup.seed, setup.difficulty));
  const sim = useRef(init);
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const pandiAnim = useJuicy({ reducedMotion });
  const lastHud = useRef('');
  const ticks = useRef(0);
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [over, setOver] = useState(false);
  const [mood, setMood] = useState<Mood>('happy');
  const [maze, setMaze] = useState(init.maze);
  const [items, setItems] = useState<readonly number[]>(() => init.items.slice());
  const [hud, setHud] = useState({ score: 0, lives: 3, level: 1, stars: init.starsLeft });

  const side = winW >= 820;
  const pad = side ? 0 : 160;
  const scale = worldScale(stage.width - 8 - (side ? 190 : 0), stage.height - pad - 8, COLS, ROWS);

  const pack = () => {
    packMaze(sim.current, buf);
    push();
  };

  useEffect(() => {
    packMaze(sim.current, buf);
    push();
  }, [buf, push]);


  const want = (d: Dir) => {
    if (!started) {
      setStarted(true);
      fx.play('go');
    }
    if (paused) return;
    setWant(sim.current, d);
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    ticks.current += 1;
    if (s.over) {
      pack();
      return;
    }
    stepMaze(s, dt);
    if (ticks.current % 5 === 0 && s.pandi.dir !== -1) {
      const p = posOf(s.pandi);
      emitter.trail((p.x + 0.5) * scale, (p.y + 0.8) * scale, palette.tangerine, scale * 0.18);
    }
    if (s.events.length) {
      let itemsChanged = false;
      for (const e of s.events) {
        const ex = (e.x + 0.5) * scale;
        const ey = (e.y + 0.5) * scale;
        switch (e.type) {
          case 'star':
            itemsChanged = true;
            fx.play('pop', { volume: 0.45, pitch: 1 + ((ticks.current / 8) % 6) * 0.04 });
            emitter.burst(ex, ey, { count: 4, colors: [palette.sunshine], speed: scale * 2.5, gravity: 0, size: scale * 0.18, life: 0.35 });
            break;
          case 'fruit': {
            itemsChanged = true;
            fx.play('power');
            fx.haptic('medium');
            juice.flash(palette.sunshine, 0.25);
            juice.banner('¡A hacer cosquillas!', { emoji: '🌈', color: palette.bubblegum });
            emitter.ring(ex, ey, palette.bubblegum, scale * 3);
            emitter.burst(ex, ey, { kind: 'star', count: 8, speed: scale * 4 });
            break;
          }
          case 'tickle': {
            fx.play('boing', { pitch: 1 + Math.min(0.6, s.chain * 0.15) });
            fx.haptic('light');
            juice.punch(0.03);
            emitter.sparkle(ex, ey, [palette.bubblegum, palette.sunshine]);
            const p = field.toLayer(ex, ey);
            juice.popup(`+${e.value}`, p.x, p.y, { color: palette.bubblegum, big: (e.value ?? 0) >= 400 });
            break;
          }
          case 'caught':
            fx.play('hit');
            fx.haptic('heavy');
            juice.shake(9);
            juice.flash(palette.danger, 0.22);
            juice.hitStop(150);
            pandiAnim.hit(1);
            emitter.burst(ex, ey, { kind: 'star', count: 6, colors: [palette.sunshine, palette.cream], speed: scale * 3 });
            setMood('dizzy');
            setTimeout(() => setMood('happy'), 1300);
            break;
          case 'wake':
            fx.play('tick');
            break;
          case 'clear':
            itemsChanged = true;
            fx.play('levelup');
            juice.confetti(26);
            juice.banner(`¡Nivel ${e.value}!`, { emoji: '⭐' });
            setMaze(s.maze);
            break;
          case 'over':
            juice.slowMo(1000, 0.3);
            fx.play('lose');
            setMood('dizzy');
            setEnding(true);
            break;
        }
      }
      s.events.length = 0;
      if (itemsChanged) setItems(s.items.slice());
    }
    pack();
    const key = `${s.score}|${s.lives}|${s.level}|${s.starsLeft}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud({ score: s.score, lives: s.lives, level: s.level, stars: s.starsLeft });
    }
  });

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => setOver(true), 1200);
    return () => clearTimeout(t);
  }, [ending]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(() => onFinish({ score: s.score, won: s.score > 0, stars: starsFor(s.score, 300, 900, 2000), summary: `Llegaste al nivel ${s.level} con ${fmt(s.score)} puntos` }), 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  useWebKeys((code) => {
    if (UP_KEYS.includes(code)) want(0);
    else if (RIGHT_KEYS.includes(code)) want(1);
    else if (DOWN_KEYS.includes(code)) want(2);
    else if (LEFT_KEYS.includes(code)) want(3);
    else if (code === 'Space' && !started) setStarted(true);
    else return false;
    return true;
  });

  const swiped = useRef(false);
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 8,
    onActivate: () => {
      swiped.current = false;
    },
    onUpdate: (e) => {
      if (swiped.current) return;
      const { translationX: x, translationY: y } = e;
      if (Math.max(Math.abs(x), Math.abs(y)) < 16) return;
      swiped.current = true;
      want(Math.abs(x) > Math.abs(y) ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0);
    },
  });

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="⭐" color={palette.sunshine} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        <StatPill label="Nivel" value={hud.level} icon="🌀" />
        <StatPill label="Faltan" value={hud.stars} icon="★" />
      </HudRow>
      <View style={{ flex: 1, flexDirection: side ? 'row' : 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout}>
            <GestureDetector gesture={pan}>
              <View accessible accessibilityLabel="Laberinto: desliza el dedo o usa las flechas para mover a Pandi">
                <PlayField W={COLS} H={ROWS} scale={scale} frame={frame} bg={palette.night3}>
                  <Walls maze={maze} scale={scale} />
                  <Items items={items} scale={scale} />
                  {[0, 1, 2, 3].map((i) => (
                    <Sprite key={`n${i}`} frame={frame} slot={slotNubi(i, false)} size={1.1} scale={scale}>
                      <Critter size={scale * 1.25} look={{ ...LOOKS.nubi, color: NUBI_COLORS[i], accent: palette.cream }} mood="silly" shadow={false} />
                    </Sprite>
                  ))}
                  {[0, 1, 2, 3].map((i) => (
                    <Sprite key={`z${i}`} frame={frame} slot={slotNubi(i, true)} size={1.1} scale={scale}>
                      <Critter size={scale * 1.25} look={{ ...LOOKS.nubi, color: palette.cream, accent: NUBI_COLORS[i] }} mood="sleepy" shadow={false} />
                    </Sprite>
                  ))}
                  <Sprite frame={frame} slot={SLOT_PANDI} size={1.1} scale={scale}>
                    <Animated.View style={pandiAnim.style}>
                      <Pandi size={scale * 1.2} mood={mood} />
                    </Animated.View>
                  </Sprite>
                  <ParticleLayer emitter={emitter} />
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji="☁️" title="Laberinto de Nubis" hint="Desliza el dedo, usa las flechas o los botones para juntar todas las estrellas. ¡Que no te pillen las Nubis!" onStart={() => setStarted(true)} />}
            {over && <FieldMessage emoji="☁️" text="¡Te pillaron las Nubis!" />}
          </View>
        )}
        {scale > 0 && <DPad onDir={want} size={side ? 56 : 46} />}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end' }}>
      <ThumbBob reducedMotion={reducedMotion}>
        <Pandi size={size * 0.75} />
      </ThumbBob>
      <Critter size={size * 0.6} look={{ ...LOOKS.nubi, color: palette.sky, accent: palette.cream }} mood="silly" />
    </View>
  );
}

export const def: GameDef = {
  id: 'laberinto',
  title: 'Laberinto de Nubis',
  tagline: 'Junta estrellas y escapa de las nubes juguetonas',
  emoji: '☁️',
  color: palette.grape,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Mueve a Pandi deslizando el dedo, con los botones o con las flechas.',
    'Junta todas las estrellas ★ del laberinto para pasar de nivel.',
    'Las Nubis quieren jugar a la pinta: si te tocan, pierdes una vida. ¡Tienes 3!',
    'Come el arcoíris 🌈 y las Nubis se ponen dormilonas: tócalas para hacerles cosquillas y ganar puntos extra.',
    'En Fácil hay solo 2 Nubis y son más lentas.',
  ],
  component: LaberintoGame,
};
