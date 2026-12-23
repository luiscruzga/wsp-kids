/**
 * Pesca feliz: Pandi fishes from a little boat. Touch to move the boat and hold to drop
 * the hook; let go to reel in. Solo (90 s) or by turns (45 s each, highest catch wins).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Face, Fishy, Pandi, type Mood } from '../../characters';
import { BUFFER_HEADER, hideSprite, Sprite, SPRITE_STRIDE, useFixedLoop, writeSprite } from '../../engine/arena';
import { PassDevice } from '../../engine/turn';
import { useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps, PlayerProfile } from '../../types';
import { fmt, HudRow, PlayerScores, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { BIG, BOAT_Y, BOOT, GOLD, H, initPesca, JELLY, KINDS, MEDIUM, RADIUS, SMALL, starsFor, stepPesca, W, WATER, type PescaInput } from './logic';

const PER_KIND = 4;
const SLOT_BOAT = 0;
const SLOT_HOOK = 1;
const SLOT_THINGS = 2;
const SLOTS = SLOT_THINGS + KINDS * PER_KIND;

/* ───────────── art ───────────── */

function Medusin({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {[22, 38, 54, 70].map((x, i) => (
        <Path key={x} d={`M${x + 4} 58 q${i % 2 ? 6 : -6} 14 0 24 q${i % 2 ? -6 : 6} 8 0 14`} stroke={palette.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
      ))}
      <Path d="M10 60 C10 20 90 20 90 60 Q50 70 10 60 Z" fill={palette.bubblegum} stroke={palette.ink} strokeWidth={4} strokeLinejoin="round" />
      <Ellipse cx={34} cy={34} rx={8} ry={4} fill="#FFFFFF" opacity={0.6} />
      <Face cx={50} cy={46} mood="silly" k={0.8} cheek={palette.grape} />
    </Svg>
  );
}

function Boat({ size, mood }: { size: number; mood: Mood }) {
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ position: 'absolute', bottom: size * 0.22 }}>
        <Pandi size={size * 0.62} mood={mood} />
      </View>
      <Svg width={size} height={size * 0.38} viewBox="0 0 100 38">
        <Path d="M4 6 L96 6 Q90 34 70 34 L30 34 Q10 34 4 6 Z" fill={palette.tangerine} stroke={palette.ink} strokeWidth={3.5} strokeLinejoin="round" />
        <Path d="M10 14 L90 14" stroke={palette.cream} strokeWidth={4} />
      </Svg>
      {/* fishing rod */}
      <View style={{ position: 'absolute', right: size * 0.12, top: size * 0.12, width: 3, height: size * 0.5, backgroundColor: palette.ink, transform: [{ rotate: '25deg' }] }} />
    </View>
  );
}

const FISH_LOOK: Record<number, { color: string; size: number }> = {
  [SMALL]: { color: palette.sky, size: 10 },
  [MEDIUM]: { color: palette.mint, size: 12 },
  [BIG]: { color: palette.grape, size: 16 },
  [GOLD]: { color: palette.sunshine, size: 10 },
};

/** Sprite that can face left/right (tint slot = 1 → mirrored). */
function FlipSprite({ frame, slot, size, scale, children }: { frame: SharedValue<number[]>; slot: number; size: number; scale: number; children: ReactNode }) {
  const px = size * scale;
  const style = useAnimatedStyle(() => {
    const b = frame.value;
    const k = BUFFER_HEADER + slot * SPRITE_STRIDE;
    const s = b[k + 2] ?? 0;
    if (s <= 0) return { opacity: 0 };
    return {
      opacity: 1,
      transform: [{ translateX: (b[k] ?? 0) * scale - px / 2 }, { translateY: (b[k + 1] ?? 0) * scale - px / 2 }, { rotate: `${b[k + 3] ?? 0}rad` }, { scaleX: b[k + 4] === 1 ? -s : s }, { scaleY: s }],
    };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: px, height: px, alignItems: 'center', justifyContent: 'center' }, style]}>{children}</Animated.View>;
}

/** Fishing line from the boat to the hook (reads the hook slot). */
function Line({ frame, scale }: { frame: SharedValue<number[]>; scale: number }) {
  const full = H * scale;
  const style = useAnimatedStyle(() => {
    const b = frame.value;
    const k = BUFFER_HEADER + SLOT_HOOK * SPRITE_STRIDE;
    const top = BOAT_Y * scale;
    const h = Math.max(0, (b[k + 1] ?? 0) * scale - top - 1.5 * scale);
    // stretched with scaleY (from its center): animating `height` would relayout the tree every frame
    return { transform: [{ translateX: (b[k] ?? 0) * scale - 1 }, { translateY: top + (h - full) / 2 }, { scaleY: Math.max(0.001, h / full) }] };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 2, height: full, backgroundColor: palette.ink }, style]} />;
}

/* ───────────── one round ───────────── */

function Round({ setup, paused, fx, reducedMotion, seconds, player, onDone }: Pick<GameProps, 'setup' | 'paused' | 'fx' | 'reducedMotion'> & { seconds: number; player?: PlayerProfile; onDone: (score: number, caught: number) => void }) {
  const stage = useStage();
  const scale = worldScale(stage.width - 8, stage.height - 8, W, H);
  const sim = useRef(initPesca(setup.seed, setup.difficulty, seconds));
  const input = useRef<PescaInput>({ down: false, targetX: null, dir: 0 });
  const keys = useRef({ l: false, r: false, down: false });
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: anchorRef, ...anchor } = useAnchor();
  const origin = useRef({ x: 0, y: 0 });
  const ticks = useRef(0);
  const [mood, setMood] = useState<Mood>('happy');
  const moodTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [started, setStarted] = useState(false);
  const [over, setOver] = useState(false);
  const [hud, setHud] = useState({ score: 0, time: seconds, caught: 0 });
  const hudKey = useRef('');

  const measure = () => anchor.at((cx, cy, w, h) => (origin.current = { x: cx - w / 2, y: cy - h / 2 }));
  const toLayer = (wx: number, wy: number) => ({ x: origin.current.x + 2 + wx * scale, y: origin.current.y + 2 + wy * scale });
  const moodFor = (m: Mood, ms = 900) => {
    setMood(m);
    clearTimeout(moodTimer.current);
    moodTimer.current = setTimeout(() => setMood('happy'), ms);
  };
  useEffect(() => () => clearTimeout(moodTimer.current), []);

  const pack = () => {
    const s = sim.current;
    writeSprite(buf, SLOT_BOAT, s.boatX, BOAT_Y - 6, 1, Math.sin(ticks.current / 30) * 0.05);
    writeSprite(buf, SLOT_HOOK, s.hookX, s.hookY, 1, s.phase === 'stunned' ? Math.sin(ticks.current) * 0.5 : 0);
    const used = new Array(KINDS).fill(0);
    s.things.forEach((t) => {
      if (!t.active || used[t.kind] >= PER_KIND) return;
      const wob = t.kind === JELLY ? Math.sin(t.ph) * 0.08 : Math.sin(t.ph) * 0.12;
      writeSprite(buf, SLOT_THINGS + t.kind * PER_KIND + used[t.kind], t.x, t.y + Math.sin(t.ph * 0.5) * 0.8, 1, wob, t.vx > 0 ? 1 : 0);
      used[t.kind] += 1;
    });
    for (let k = 0; k < KINDS; k++) for (let j = used[k]; j < PER_KIND; j++) hideSprite(buf, SLOT_THINGS + k * PER_KIND + j);
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFixedLoop(started && !paused && !over, (dt) => {
    ticks.current += 1;
    const inp = input.current;
    if (inp.targetX === null) {
      inp.dir = (keys.current.r ? 1 : 0) - (keys.current.l ? 1 : 0);
      if (keys.current.down) inp.down = true;
    }
    const s = stepPesca(sim.current, inp, dt);
    // bubbles behind the hook
    if ((s.phase === 'down' || s.phase === 'up') && s.hookY > WATER && ticks.current % 7 === 0) {
      emitter.burst(s.hookX * scale, s.hookY * scale, { count: 1, colors: ['#FFF7EC'], angle: -Math.PI / 2, spread: 0.8, speed: 40, gravity: -60, size: 6, life: 0.7 });
    }
    for (const e of s.events) {
      if (e === 'splash') {
        fx.play('splash', { volume: 0.7 });
        emitter.burst(s.hookX * scale, WATER * scale, { count: 12, colors: ['#4DA8FF', '#FFF7EC'], angle: -Math.PI / 2, spread: 1.6, speed: 170, gravity: 420, size: 8 });
      } else if (e === 'hook') {
        fx.play('pop');
        fx.haptic('light');
        emitter.ring(s.hookX * scale, s.hookY * scale, '#FFC83D', 40);
        moodFor('wow', 700);
      } else if (e === 'catch' && s.lastCatch) {
        const p = toLayer(s.boatX, BOAT_Y - 14);
        const v = s.lastCatch.value;
        const gold = s.lastCatch.kind === GOLD;
        const big = s.lastCatch.kind === BIG;
        fx.play(gold ? 'levelup' : 'coin');
        fx.haptic(gold || big ? 'heavy' : 'medium');
        juice.sparkle(p.x, p.y, gold ? ['#FFC83D', '#FF6B3D'] : undefined);
        juice.popup(`+${v}`, p.x, p.y, { big: gold || big, color: gold ? palette.sunshine : palette.mint });
        juice.comboHit();
        if (gold) {
          juice.banner('¡Pez dorado!', { emoji: '✨' });
          juice.burst(p.x, p.y, { kind: 'star', count: 10, colors: ['#FFC83D'], speed: 320 });
        } else if (big) juice.banner('¡Pez gigante!', { emoji: '🐟', color: palette.grape });
        moodFor('love', 1000);
      } else if (e === 'boot') {
        const p = toLayer(s.boatX, BOAT_Y - 14);
        fx.play('boing');
        juice.popup('¡Una bota! 👢', p.x, p.y, { color: palette.cream });
        juice.comboReset();
        moodFor('silly', 1100);
      } else if (e === 'zap') {
        const p = toLayer(s.hookX, s.hookY);
        fx.play('buzz');
        fx.haptic('warning');
        juice.shake(8);
        juice.flash('#FFC83D', 0.25);
        juice.popup('-10', p.x, p.y, { color: palette.danger });
        emitter.burst(s.hookX * scale, s.hookY * scale, { count: 10, colors: ['#FFC83D', '#FF7AA8'], speed: 200, gravity: 0 });
        juice.comboReset();
        moodFor('dizzy', 1000);
      } else if (e === 'over') {
        setOver(true);
      }
    }
    s.events.length = 0;
    pack();
    const t = Math.ceil(s.time);
    const k = `${s.score}|${t}|${s.caught}`;
    if (k !== hudKey.current) {
      if (t <= 5 && t > 0 && !hudKey.current.includes(`|${t}|`)) fx.play('tick', { pitch: 1.2 });
      hudKey.current = k;
      setHud({ score: s.score, time: t, caught: s.caught });
    }
  });

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const t = setTimeout(() => onDone(s.score, s.caught), 1100);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const start = () => {
    measure();
    setStarted(true);
    fx.play('go');
  };

  useWebKeys(
    (code) => {
      if (LEFT_KEYS.includes(code)) keys.current.l = true;
      else if (RIGHT_KEYS.includes(code)) keys.current.r = true;
      else if (code === 'Space' || code === 'ArrowDown' || code === 'KeyS') {
        if (!started) start();
        keys.current.down = true;
      } else return false;
      input.current.targetX = null;
      return true;
    },
    (code) => {
      if (LEFT_KEYS.includes(code)) keys.current.l = false;
      if (RIGHT_KEYS.includes(code)) keys.current.r = false;
      if (code === 'Space' || code === 'ArrowDown' || code === 'KeyS') {
        keys.current.down = false;
        input.current.down = false;
      }
    },
  );

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      if (!scale) return;
      input.current.targetX = e.x / scale;
      input.current.down = true;
    },
    onUpdate: (e) => {
      if (scale && sim.current.phase === 'idle') input.current.targetX = e.x / scale;
    },
    onFinalize: () => {
      input.current.down = false;
      input.current.targetX = null;
    },
  });

  const px = (u: number) => u * scale;

  return (
    <View style={{ flex: 1, gap: 8 }}>
      <HudRow>
        {player && (
          <StatPill label="Pesca" value={player.name} icon={player.emoji} color={player.color} />
        )}
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🐟" color={palette.sunshine} />
        <StatPill label="Tiempo" value={`${hud.time}s`} icon="⏱" color={hud.time <= 10 ? palette.bubblegum : undefined} />
        <StatPill label="Peces" value={hud.caught} icon="🎣" />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={anchorRef} collapsable={false} onLayout={measure}>
            <GestureDetector gesture={pan}>
              <View accessible accessibilityLabel="Mar: toca para mover el bote y mantén apretado para bajar el anzuelo">
                <PlayField W={W} H={H} scale={scale} frame={frame} bg="#BFE6FF">
                  {/* sun & clouds */}
                  <View style={{ position: 'absolute', right: px(8), top: px(3), width: px(12), height: px(12), borderRadius: px(6), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />
                  <Text style={{ position: 'absolute', left: px(6), top: px(2), fontSize: px(8) }}>☁️</Text>
                  {/* water bands */}
                  <View style={{ position: 'absolute', left: 0, right: 0, top: px(WATER), bottom: 0, backgroundColor: palette.sky, borderTopWidth: 2, borderColor: palette.ink }} />
                  <View style={{ position: 'absolute', left: 0, right: 0, top: px(70), bottom: 0, backgroundColor: '#3C8FE0', opacity: 0.6 }} />
                  <View style={{ position: 'absolute', left: 0, right: 0, top: px(105), bottom: 0, backgroundColor: '#2A6FC0', opacity: 0.7 }} />
                  {/* sea bed */}
                  <View style={{ position: 'absolute', left: -px(4), right: -px(4), bottom: -px(4), height: px(10), borderTopLeftRadius: px(30), borderTopRightRadius: px(20), backgroundColor: '#F4D9A6', borderWidth: 2, borderColor: palette.ink }} />
                  <Text style={{ position: 'absolute', left: px(10), bottom: px(3), fontSize: px(9) }}>🌿</Text>
                  <Text style={{ position: 'absolute', left: px(64), bottom: px(3), fontSize: px(8) }}>🪸</Text>
                  <Text style={{ position: 'absolute', left: px(84), bottom: px(4), fontSize: px(6) }}>🐚</Text>
                  <Line frame={frame} scale={scale} />
                  {Array.from({ length: KINDS * PER_KIND }, (_, i) => {
                    const kind = Math.floor(i / PER_KIND);
                    const size = kind <= GOLD ? FISH_LOOK[kind].size : RADIUS[kind] * 2.4;
                    return (
                      <FlipSprite key={i} frame={frame} slot={SLOT_THINGS + i} size={size} scale={scale}>
                        {kind <= GOLD ? (
                          <View>
                            <Fishy size={px(size)} color={FISH_LOOK[kind].color} mood={kind === GOLD ? 'love' : kind === BIG ? 'brave' : 'happy'} />
                            {kind === GOLD && <Text style={{ position: 'absolute', right: -px(1), top: -px(2), fontSize: px(4) }}>✨</Text>}
                          </View>
                        ) : kind === BOOT ? (
                          <Text style={{ fontSize: px(size * 0.75), lineHeight: px(size) }}>👢</Text>
                        ) : (
                          <Medusin size={px(size)} />
                        )}
                      </FlipSprite>
                    );
                  })}
                  <Sprite frame={frame} slot={SLOT_HOOK} size={6} scale={scale}>
                    <Text style={{ fontSize: px(5), lineHeight: px(6) }}>🪝</Text>
                  </Sprite>
                  <Sprite frame={frame} slot={SLOT_BOAT} size={26} scale={scale}>
                    <Boat size={px(26)} mood={mood} />
                  </Sprite>
                  <ParticleLayer emitter={emitter} disabled={reducedMotion} />
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji="🎣" title={player ? `¡Turno de ${player.name}!` : 'Pesca feliz'} hint="Toca el mar para mover el bote y mantén apretado para bajar el anzuelo. ¡Suelta para recoger! Cuidado con las medusas." onStart={start} />}
            {over && <FieldMessage emoji="🐟" text="¡Se acabó el tiempo!" />}
          </View>
        )}
      </View>
    </View>
  );
}

/* ───────────── game (solo / turnos) ───────────── */

function PescaGame(props: GameProps) {
  const { setup, onFinish } = props;
  const players = setup.players;
  const multi = setup.mode === 'turnos' && players.length > 1;
  const seconds = multi ? 45 : 90;
  const [turn, setTurn] = useState(0);
  const [scores, setScores] = useState<number[]>(() => players.map(() => 0));
  const [passing, setPassing] = useState(false);
  const caught = useRef(0);

  const done = (score: number, c: number) => {
    caught.current += c;
    const next = scores.map((v, i) => (i === turn ? score : v));
    setScores(next);
    if (!multi) {
      const stars = starsFor(score, seconds);
      onFinish({ score, won: stars >= 1, stars, summary: `¡Pescaste ${fmt(c)} ${c === 1 ? 'pez' : 'peces'}!` });
      return;
    }
    if (turn + 1 < players.length) {
      setTurn(turn + 1);
      setPassing(true);
      return;
    }
    const ranking = players.map((_, i) => i).sort((a, b) => next[b] - next[a]);
    const best = next[ranking[0]];
    const draw = next.filter((v) => v === best).length > 1;
    onFinish({
      ranking: draw ? undefined : ranking,
      draw,
      won: true,
      summary: draw ? `¡Empate con ${fmt(best)} puntos!` : `${players[ranking[0]].emoji} ${players[ranking[0]].name} pescó ${fmt(best)} puntos`,
    });
  };

  if (multi && passing) return <PassDevice player={players[turn]} onReady={() => setPassing(false)} />;

  return (
    <View style={{ flex: 1, gap: 6, padding: 6 }}>
      {multi && <PlayerScores players={players} scores={scores} current={turn} />}
      <Round
        key={turn}
        setup={{ ...setup, seed: setup.seed }}
        paused={props.paused}
        fx={props.fx}
        reducedMotion={props.reducedMotion}
        seconds={seconds}
        player={multi ? players[turn] : undefined}
        onDone={done}
      />
    </View>
  );
}

/* ───────────── hub thumbnail ───────────── */

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={j.style}>
        <Fishy size={size * 0.9} color={palette.sunshine} mood="love" />
      </Animated.View>
      <Text style={{ position: 'absolute', left: 0, top: 0, fontSize: size * 0.26 }}>🎣</Text>
    </View>
  );
}

export const def: GameDef = {
  id: 'pesca',
  title: 'Pesca feliz',
  tagline: 'Pesca con Pandi y esquiva las medusas',
  emoji: '🎣',
  color: palette.sky,
  category: 'arcade',
  modes: ['solo', 'turnos'],
  minPlayers: 1,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Toca el mar para mover el bote y mantén el dedo apretado para bajar el anzuelo 🪝.',
    'Suelta para recoger. El primer bicho que toque el anzuelo sube contigo.',
    'Los peces grandes y el dorado ✨ viven más abajo y valen más.',
    'La bota 👢 no vale nada y pesa. ¡La medusa te da un toque y te quita 10 puntos!',
    'Por turnos: cada uno pesca 45 segundos. Gana quien junte más puntos.',
  ],
  component: PescaGame,
};

