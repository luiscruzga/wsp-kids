import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useFrameCallback, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Critter, type Mood } from '../../characters';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, PlayerScores, StatPill, TurnBanner, useStage } from '../../ui/kit';
import { StartOverlay, starsFor, UP_KEYS, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { BH, drop, floors, initTower, SLIDE_PAST, slideSpeed, topOf, towerRanking, TW, type Block, type TowerState } from './logic';

const VH = 130;
const GROUND = 12;
const LOW_RISE = 16;
// no sky blue here: the stage background is the sky and a blue block would disappear
const COLORS = [palette.tangerine, palette.sunshine, palette.mint, palette.cream, palette.bubblegum, palette.grape];

/** Screen y (world units, from the top of the world column) of the TOP edge of a floor. */
const floorTop = (k: number) => VH - GROUND - (k + 1) * BH;

function BlockView({ b, k, scale, land }: { b: Block; k: number; scale: number; land: boolean }) {
  // the newest block lands with a little squash (mounts once per floor)
  const t = useSharedValue(land ? 0 : 1);
  useEffect(() => {
    if (land) t.set(withSpring(1, { damping: 9, stiffness: 320, mass: 1 }));
  }, [land, t]);
  const landing = useAnimatedStyle(() => ({ transform: [{ translateY: (t.value - 1) * BH * scale * 0.5 }, { scaleX: 1 + (1 - t.value) * 0.12 }, { scaleY: 0.7 + t.value * 0.3 }] }));
  return (
    <Animated.View
      style={[{
        position: 'absolute',
        left: (b.x - b.w / 2) * scale,
        top: floorTop(k) * scale,
        width: b.w * scale,
        height: BH * scale,
        borderRadius: radius.sm * 0.6,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: COLORS[b.color % COLORS.length],
        boxShadow: `2px 2px 0px ${palette.ink}`,
      }, landing]}
    >
      <View style={{ position: 'absolute', left: 3, top: 2, right: '45%', height: 2, borderRadius: 1, backgroundColor: palette.paper, opacity: 0.55 }} />
    </Animated.View>
  );
}

function FallingPiece({ id, x, w, k, color, scale, dir, onDone }: Piece & { scale: number; onDone: (id: number) => void }) {
  const t = useSharedValue(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });
  useEffect(() => {
    t.set(withTiming(1, { duration: 900, easing: Easing.in(Easing.quad) }));
    const h = setTimeout(() => done.current(id), 950);
    return () => clearTimeout(h);
  }, [t, id]);
  const style = useAnimatedStyle(() => ({ opacity: 1 - t.value * 0.6, transform: [{ translateX: dir * t.value * 18 * scale }, { translateY: t.value * 90 * scale }, { rotate: `${dir * t.value * 120}deg` }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', left: (x - w / 2) * scale, top: floorTop(k) * scale, width: w * scale, height: BH * scale, borderRadius: radius.sm * 0.6, borderWidth: 2, borderColor: palette.ink, backgroundColor: COLORS[color % COLORS.length] }, style]}
    />
  );
}

interface Piece {
  id: number;
  x: number;
  w: number;
  k: number;
  color: number;
  dir: number;
}

/** What the screen shows of a tower. `blocks` is a copy (the sim pushes into its own array), its items are shared and never mutated. */
interface TowerView {
  blocks: Block[];
  out: boolean;
  score: number;
  combo: number;
}
/** Small snapshot published to React after every drop; the sliding position lives in a shared value. */
interface TorreView {
  current: number;
  over: boolean;
  mw: number;
  towers: TowerView[];
  /** `${player}-${floor}` of the block that just landed (gets the squash). */
  landed: string;
}

function snapshot(s: TowerState, landed: string): TorreView {
  return {
    current: s.current,
    over: s.over,
    mw: s.mw,
    towers: s.towers.map((t) => ({ blocks: t.blocks.slice(), out: t.out, score: t.score, combo: t.combo })),
    landed,
  };
}

const camFor = (k: number) => Math.max(0, (k + 3) * BH - (VH - GROUND) * 0.6);

/** Sun fixed in the sky (does not follow the camera). */
function Sun({ scale }: { scale: number }) {
  return <View style={{ position: 'absolute', left: 70 * scale, top: 10 * scale, width: 16 * scale, height: 16 * scale, borderRadius: 8 * scale, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />;
}

/** Clouds and ground: static scenery inside the camera layer. */
function Scenery({ scale }: { scale: number }) {
  return (
    <>
      {/* clouds high up give a sense of height */}
      {[1, 2, 3, 4].map((i) => (
        <View key={i} style={{ position: 'absolute', left: ((i * 37) % 80) * scale, top: (VH - 60 - i * 70) * scale, width: 22 * scale, height: 8 * scale, borderRadius: 4 * scale, backgroundColor: palette.cream, borderWidth: 2, borderColor: palette.ink, opacity: 0.9 }} />
      ))}
      <View style={{ position: 'absolute', left: -4, right: -4, top: (VH - GROUND) * scale, height: (GROUND + 200) * scale, backgroundColor: palette.lime, borderTopWidth: 2, borderColor: palette.ink }} />
    </>
  );
}

function TowerBlocks({ blocks, owner, landed, scale, reducedMotion }: { blocks: Block[]; owner: number; landed: string; scale: number; reducedMotion: boolean }) {
  return (
    <>
      {blocks.map((b, k) => (
        <BlockView key={`${owner}-${k}`} b={b} k={k} scale={scale} land={!reducedMotion && landed === `${owner}-${k}`} />
      ))}
    </>
  );
}

function RiderCritter({ size, color, mood, style }: { size: number; color: string; mood: Mood; style: ReturnType<typeof useJuicy>['style'] }) {
  return (
    <Animated.View style={style}>
      <Critter size={size} look={{ body: 'round', color, ears: 'cat', pattern: 'belly', accent: palette.cream }} mood={mood} shadow={false} />
    </Animated.View>
  );
}

function TorreGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const stage = useStage();
  const players = setup.players;
  const turnos = players.length > 1;
  const [init] = useState(() => initTower(players.length, setup.seed, setup.difficulty));
  const sim = useRef(init);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const rider = useJuicy({ idle: 'breathe', reducedMotion });
  // The sliding block moves on the UI thread (useFrameCallback below): a busy JS thread (sounds, popups,
  // a new floor) can no longer freeze or stutter it. JS only reads its position when the player drops.
  const mx = useSharedValue(init.mx);
  const mdir = useSharedValue<number>(init.dir);
  const mspeed = useSharedValue(slideSpeed(init));
  const mlo = useSharedValue(init.mw / 2 - SLIDE_PAST);
  const mhi = useSharedValue(TW - init.mw / 2 + SLIDE_PAST);
  const cam = useSharedValue(0);
  const pieceId = useRef(0);
  const landed = useRef('');
  const finish = useRef(onFinish);
  const [view, setView] = useState<TorreView>(() => snapshot(init, ''));
  const [started, setStarted] = useState(false);
  const [pieces, setPieces] = useState<Piece[]>([]);
  const [mood, setMood] = useState<Mood>('happy');
  const [ending, setEnding] = useState(false);

  useEffect(() => {
    finish.current = onFinish;
  });

  const tower = view.towers[view.current];
  const top = tower.blocks.length - 1;
  const scale = worldScale(stage.width - 8, stage.height - 8, TW, VH);
  const px = (u: number) => u * scale;

  const camTarget = camFor(top);
  useEffect(() => {
    cam.set(reducedMotion ? camTarget : withSpring(camTarget, { damping: 16, stiffness: 120, mass: 1 }));
  }, [camTarget, view, reducedMotion, cam]);

  const camStyle = useAnimatedStyle(() => ({ transform: [{ translateY: cam.value * scale }] }));
  const moving = useAnimatedStyle(() => ({ transform: [{ translateX: mx.value * scale }] }));

  const slideOn = started && !paused && !view.over && !ending;
  const slide = useFrameCallback((info) => {
    'worklet';
    const dt = Math.min(0.05, (info.timeSincePreviousFrame ?? 16) / 1000);
    const x = mx.get() + mdir.get() * mspeed.get() * dt;
    if (x > mhi.get()) {
      mx.set(mhi.get());
      mdir.set(-1);
    } else if (x < mlo.get()) {
      mx.set(mlo.get());
      mdir.set(1);
    } else mx.set(x);
  }, false);
  // only while the block slides: a frame callback left on redraws the screen forever
  useEffect(() => {
    slide.setActive(slideOn);
    return () => slide.setActive(false);
  }, [slideOn, slide]);

  /** Hands the new sliding block (after a drop or a turn change) to the UI thread. */
  const syncSlide = (s: TowerState) => {
    mx.set(s.mx);
    mdir.set(s.dir);
    mspeed.set(slideSpeed(s));
    mlo.set(s.mw / 2 - SLIDE_PAST);
    mhi.set(TW - s.mw / 2 + SLIDE_PAST);
  };

  /** Popups start under the block that just landed and barely rise: the row where the next block slides stays clear. */
  const below = (x: number, y: number) => field.toLayer(x, y + px(BH * 2) + 24);

  const addPiece = (p: Omit<Piece, 'id'>) => {
    pieceId.current += 1;
    const id = pieceId.current;
    setPieces((ps) => [...ps.slice(-4), { id, ...p }]);
  };

  const handle = (s: TowerState) => {
    for (const e of s.events) {
      const k = e.floor;
      if (e.type === 'perfect' || e.type === 'trim') landed.current = `${e.player}-${k}`;
      const ex = px(e.x);
      const ey = px(floorTop(k) + BH / 2) + cam.get() * scale;
      switch (e.type) {
        case 'perfect': {
          const t = s.towers[e.player];
          fx.play('match', { pitch: 1 + Math.min(0.6, (t.combo - 1) * 0.1) });
          fx.haptic('medium');
          rider.squash();
          emitter.ring(ex, ey, palette.sunshine, px(e.w * 1.2));
          emitter.burst(ex, ey, { kind: 'star', count: 5 + Math.min(6, t.combo), colors: [palette.sunshine, palette.cream], speed: px(60) });
          juice.comboSet(t.combo);
          if (t.combo >= 3) juice.banner(`¡PERFECTO x${t.combo}!`, { emoji: '✨', color: palette.sunshine });
          const p = below(ex, ey);
          juice.popup(t.combo >= 3 ? `+${e.value}` : `¡Perfecto! +${e.value}`, p.x, p.y, { color: palette.sunshine, rise: LOW_RISE });
          setMood('love');
          break;
        }
        case 'grow': {
          fx.play('levelup');
          juice.banner('¡Bloque más ancho!', { emoji: '💪', color: palette.mint });
          break;
        }
        case 'trim': {
          const tb = topOf(s.towers[e.player]);
          fx.play('drop');
          fx.play('bump', { volume: 0.6 });
          rider.wobble();
          juice.shake(3);
          juice.comboReset();
          emitter.burst(ex, ey, { count: 8, colors: [COLORS[tb.color % COLORS.length], palette.cream], speed: px(50), gravity: px(160), size: px(2) });
          addPiece({ x: e.x, w: e.w, k, color: tb.color, dir: e.x > tb.x ? 1 : -1 });
          setMood('wow');
          const p = below(px(tb.x), ey);
          juice.popup('+10', p.x, p.y, { color: palette.cream, rise: LOW_RISE });
          break;
        }
        case 'miss': {
          fx.play('lose');
          fx.haptic('heavy');
          juice.shake(9);
          juice.flash(palette.danger, 0.2);
          rider.hit(1);
          addPiece({ x: e.x, w: e.w, k, color: 0, dir: e.x > TW / 2 ? 1 : -1 });
          emitter.smoke(ex, ey);
          setMood('dizzy');
          break;
        }
        case 'milestone':
          fx.play('levelup');
          juice.confetti(28);
          juice.banner(`¡${k} pisos!`, { emoji: '🏙️', color: palette.mint });
          break;
        case 'turn':
          setMood('happy');
          fx.play('tick');
          break;
        case 'over':
          if (!turnos) juice.slowMo(800, 0.3);
          setEnding(true);
          break;
      }
    }
    s.events.length = 0;
  };

  const doDrop = () => {
    if (!started) {
      setStarted(true);
      fx.play('go');
      return;
    }
    const s = sim.current;
    if (paused || s.over || ending) return;
    // where the player sees it right now
    s.mx = mx.get();
    s.dir = mdir.get() < 0 ? -1 : 1;
    drop(s);
    syncSlide(s);
    handle(s);
    setView(snapshot(s, landed.current));
  };

  const removePiece = (id: number) => setPieces((ps) => ps.filter((x) => x.id !== id));

  useEffect(() => {
    if (mood === 'happy' || mood === 'dizzy') return;
    const t = setTimeout(() => setMood('happy'), 700);
    return () => clearTimeout(t);
  }, [mood, view]);

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => {
      const s = sim.current;
      if (!turnos) {
        const tw = s.towers[0];
        const f = floors(tw);
        finish.current({ score: tw.score, won: f > 0, stars: starsFor(f, 8, 18, 30), summary: `¡Tu torre llegó a ${f} ${f === 1 ? 'piso' : 'pisos'}! Mejor racha perfecta: x${tw.bestCombo}` });
      } else {
        const ranking = towerRanking(s);
        const w = ranking[0];
        const tie = ranking.length > 1 && floors(s.towers[ranking[1]]) === floors(s.towers[w]) && s.towers[ranking[1]].score === s.towers[w].score;
        finish.current({ ranking, draw: tie, won: true, summary: tie ? '¡Empate de torres!' : `${players[w].emoji} ${players[w].name} construyó ${floors(s.towers[w])} pisos` });
      }
    }, 1400);
    return () => clearTimeout(t);
  }, [ending, turnos, players]);

  useWebKeys((code) => {
    if (code === 'Space' || code === 'Enter' || UP_KEYS.includes(code)) {
      doDrop();
      return true;
    }
    return false;
  });

  const player = players[view.current];
  const topBlock = tower.blocks[top];
  const riderColor = player?.color ?? palette.tangerine;
  const scores = view.towers.map((t) => (t.out ? `${t.blocks.length - 1} 🏁` : t.blocks.length - 1));

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 8 }}>
      {turnos ? (
        <>
          <PlayerScores players={players} scores={scores} current={view.over ? undefined : view.current} />
          {!view.over && <TurnBanner player={player} text={`Turno de ${player.name} · ¡toca para soltar!`} />}
        </>
      ) : (
        <HudRow>
          <StatPill label="Pisos" value={top} icon="🏙️" color={palette.sunshine} />
          <StatPill label="Puntos" value={fmt(tower.score)} icon="⭐" />
          {tower.combo >= 2 && <StatPill label="Perfectos" value={`x${tower.combo}`} icon="✨" color={palette.bubblegum} />}
        </HudRow>
      )}
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout}>
            <Pressable onPressIn={doDrop} accessibilityRole="button" accessibilityLabel="Toca para soltar el bloque">
              <View style={{ width: px(TW) + 4, height: px(VH) + 4, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sky, overflow: 'hidden', boxShadow: `4px 4px 0px ${theme.colors.shadow}` }}>
                {/* sky decoration */}
                <Sun scale={scale} />
                <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: px(TW), height: px(VH) }, camStyle]}>
                  <Scenery scale={scale} />
                  <TowerBlocks blocks={tower.blocks} owner={view.current} landed={view.landed} scale={scale} reducedMotion={reducedMotion} />
                  {pieces.map((p) => (
                    <FallingPiece key={p.id} {...p} scale={scale} onDone={removePiece} />
                  ))}
                  {!view.over && !tower.out && started && (
                    <Animated.View style={[{ position: 'absolute', left: -px(view.mw / 2), top: px(floorTop(top + 1)), width: px(view.mw), height: px(BH), borderRadius: radius.sm * 0.6, borderWidth: 2, borderColor: palette.ink, backgroundColor: COLORS[(top + 1) % COLORS.length] }, moving]}>
                      {/* the rider travels on the sliding block, so the landing spot is always in view */}
                      <View pointerEvents="none" style={{ position: 'absolute', left: px(view.mw / 2 - 8) - 2, top: -px(15) - 2 }}>
                        <RiderCritter size={px(16)} color={riderColor} mood={mood} style={rider.style} />
                      </View>
                    </Animated.View>
                  )}
                  {(view.over || tower.out || !started) && (
                    <View pointerEvents="none" style={{ position: 'absolute', left: px(topBlock.x - 8), top: px(floorTop(top) - 15) }}>
                      <RiderCritter size={px(16)} color={riderColor} mood={mood} style={rider.style} />
                    </View>
                  )}
                </Animated.View>
                <ParticleLayer emitter={emitter} />
              </View>
            </Pressable>
            {!started && <StartOverlay emoji="🏗️" title="Torre Altísima" hint={turnos ? 'Se turnan: cada uno suelta un bloque en su torre. ¡Gana la torre más alta!' : 'Toca para soltar el bloque justo encima de la torre. ¡Si calzas perfecto no se achica!'} onStart={doDrop} />}
          </View>
        )}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const w = size * 0.8;
  return (
    <View style={{ alignItems: 'center' }}>
      <ThumbBob reducedMotion={reducedMotion}>
        <Critter size={size * 0.55} look={{ body: 'round', color: palette.tangerine, ears: 'cat', pattern: 'belly', accent: palette.cream }} shadow={false} />
      </ThumbBob>
      {[0.6, 0.75, 0.9].map((k, i) => (
        <View key={i} style={{ width: w * k, height: size * 0.12, marginTop: -2, borderRadius: 4, borderWidth: 2, borderColor: palette.ink, backgroundColor: COLORS[i + 1] }} />
      ))}
    </View>
  );
}

export const def: GameDef = {
  id: 'torre',
  title: 'Torre Altísima',
  tagline: 'Apila bloques y llega hasta las nubes',
  emoji: '🏗️',
  color: palette.sunshine,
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
    'Un bloque se mueve de lado a lado. Toca la pantalla (o Espacio) para soltarlo.',
    'Lo que quede afuera de la torre se cae y tu bloque se achica.',
    '¡Si lo calzas perfecto no se achica! Tres perfectos seguidos y el bloque crece.',
    'Si fallas por completo, se termina tu torre.',
    'Por turnos: cada uno suelta un bloque en su torre. Gana la torre más alta.',
  ],
  component: TorreGame,
};
