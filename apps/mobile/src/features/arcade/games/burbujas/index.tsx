/**
 * Gotitas: aim and shoot droplet critters; 3 or more of the same color pop, and the ones left
 * hanging fall. The ceiling lowers every few shots without a pop.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Critter, LOOKS } from '../../characters';
import { hideSprite, Sprite, TINTS, useFixedLoop, writeSprite } from '../../engine/arena';
import { useAnchor, useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { cellCenter, clampAim, DANGER_ROW, DIFF, H, initGotitas, placeAt, ROW_H, rowLen, SHOOTER, starsFor, swap, tracePath, W, type GotitasState, type ShotPath } from './logic';

const COLORS = TINTS.slice(0, 6) as unknown as string[];
const NDOTS = 40;
const SLOT_BALL = 0;
const SLOT_DOTS = 1;
const SLOTS = SLOT_DOTS + NDOTS;
const SPEED = 60;

/** Cheap grid droplet (the full SVG critter is only used for the loaded shot). */
function Droplet({ color, size }: { color: string; size: number }) {
  const eye = Math.max(2, size * 0.12);
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `1px 2px 0px ${palette.ink}` }}>
      <View style={{ position: 'absolute', left: size * 0.2, top: size * 0.14, width: size * 0.22, height: size * 0.12, borderRadius: size, backgroundColor: '#FFFFFF', opacity: 0.6 }} />
      <View style={{ flexDirection: 'row', gap: eye * 1.3, marginTop: size * 0.06 }}>
        <View style={{ width: eye, height: eye * 1.3, borderRadius: eye, backgroundColor: palette.ink }} />
        <View style={{ width: eye, height: eye * 1.3, borderRadius: eye, backgroundColor: palette.ink }} />
      </View>
    </View>
  );
}

interface Ghost {
  id: number;
  x: number;
  y: number;
  color: number;
  kind: 'pop' | 'fall';
  delay: number;
}

function GhostBubble({ g, size, onDone }: { g: Ghost; size: number; onDone: (id: number) => void }) {
  const t = useSharedValue(0);
  useEffect(() => {
    const dur = g.kind === 'pop' ? 180 : 700;
    const h = setTimeout(() => {
      t.value = withTiming(1, { duration: dur });
    }, g.delay);
    const d = setTimeout(() => onDone(g.id), g.delay + dur + 20);
    return () => {
      clearTimeout(h);
      clearTimeout(d);
    };
  }, [g, onDone, t]);
  const style = useAnimatedStyle(() =>
    g.kind === 'pop'
      ? { opacity: 1 - t.value, transform: [{ scale: 1 + t.value * 0.6 }] }
      : { opacity: t.value > 0.8 ? (1 - t.value) * 5 : 1, transform: [{ translateY: t.value * t.value * size * 8 }, { rotate: `${t.value * (g.id % 2 ? 90 : -90)}deg` }] },
  );
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: g.x - size / 2, top: g.y - size / 2 }, style]}>
      <Droplet color={COLORS[g.color]} size={size} />
    </Animated.View>
  );
}

function GotitasGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const stage = useStage();
  const scale = worldScale(stage.width - 8, stage.height - 8, W, H);
  const [state, setState] = useState<GotitasState>(() => initGotitas(setup.seed, setup.difficulty));
  const stateRef = useRef(state);
  const aim = useRef(0);
  const aiming = useRef(false);
  const flight = useRef<{ path: ShotPath; d: number; color: number } | null>(null);
  const [flying, setFlying] = useState(false);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const ghostId = useRef(0);
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: anchorRef, ...anchor } = useAnchor();
  const origin = useRef({ x: 0, y: 0 });
  const shooterJ = useJuicy({ idle: 'breathe', reducedMotion });
  const ceiling = useSharedValue(0);
  const [over, setOver] = useState(false);
  const preview = DIFF[setup.difficulty].preview;

  const measure = () => anchor.at((cx, cy, w, h) => (origin.current = { x: cx - w / 2, y: cy - h / 2 }));
  const toLayer = (wx: number, wy: number) => ({ x: origin.current.x + 2 + wx * scale, y: origin.current.y + 2 + wy * scale });

  useEffect(() => {
    ceiling.value = reducedMotion ? state.drop : withSpring(state.drop, { damping: 9, stiffness: 140, mass: 1 });
  }, [state.drop, reducedMotion, ceiling]);

  const packAim = () => {
    if (flight.current) {
      for (let i = 0; i < NDOTS; i++) hideSprite(buf, SLOT_DOTS + i);
      return;
    }
    const path = tracePath(stateRef.current, aim.current);
    const max = Math.min(path.length, preview);
    let seg = 0;
    let acc = 0;
    let dot = 0;
    const pts = path.points;
    for (let dist = 1.4; dist < max && dot < NDOTS; dist += 0.8) {
      while (seg < pts.length - 1) {
        const l = Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].y - pts[seg].y);
        if (acc + l >= dist) break;
        acc += l;
        seg++;
      }
      if (seg >= pts.length - 1) break;
      const a = pts[seg];
      const b = pts[seg + 1];
      const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      const k = (dist - acc) / l;
      writeSprite(buf, SLOT_DOTS + dot, a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, 1 - (dist / max) * 0.5, 0, stateRef.current.current);
      dot++;
    }
    while (dot < NDOTS) { hideSprite(buf, SLOT_DOTS + dot); dot += 1; }
  };

  const packAll = () => {
    const f = flight.current;
    if (f) {
      const p = pointAt(f.path, f.d);
      writeSprite(buf, SLOT_BALL, p.x, p.y, 1, 0, f.color);
    } else hideSprite(buf, SLOT_BALL);
    packAim();
    push();
  };

  useEffect(() => {
    packAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.current, state.drop, state.grid]);

  const addGhosts = (list: Omit<Ghost, 'id'>[]) => {
    if (!list.length) return;
    setGhosts((g) => [...g, ...list.map((x) => ({ ...x, id: ++ghostId.current }))].slice(-40));
  };
  const removeGhost = (id: number) => setGhosts((g) => g.filter((x) => x.id !== id));

  const land = () => {
    const f = flight.current!;
    flight.current = null;
    setFlying(false);
    const r = placeAt(stateRef.current, f.path.cell);
    setState(r.state);
    stateRef.current = r.state;
    fx.play('drop', { volume: 0.6 });
    if (r.popped.length) {
      const now = r.state.drop;
      r.popped.forEach((b, i) => {
        const p = cellCenter(b.r, b.c, now);
        if (i < 10) {
          setTimeout(() => {
            fx.play('pop', { pitch: 1 + i * 0.09 });
            emitter.burst(p.x * scale, p.y * scale, { count: 7, colors: [COLORS[b.color], '#FFF7EC'], speed: 200, size: 7 });
          }, i * 45);
        }
      });
      addGhosts(r.popped.map((b, i) => ({ ...xy(cellCenter(b.r, b.c, now)), color: b.color, kind: 'pop' as const, delay: i * 45 })));
      addGhosts(r.dropped.map((b, i) => ({ ...xy(cellCenter(b.r, b.c, now)), color: b.color, kind: 'fall' as const, delay: 120 + i * 20 })));
      if (r.dropped.length) {
        setTimeout(() => fx.play('whoosh'), 150);
        r.dropped.slice(0, 8).forEach((b) => {
          const p = cellCenter(b.r, b.c, now);
          emitter.burst(p.x * scale, p.y * scale, { kind: 'confetti', count: 4, colors: [COLORS[b.color]], speed: 150, gravity: 500 });
        });
      }
      const first = cellCenter(r.popped[0].r, r.popped[0].c, now);
      const lp = toLayer(first.x, first.y);
      juice.popup(`+${r.points}`, lp.x, lp.y, { big: r.points >= 80, color: palette.sunshine });
      const n = juice.comboHit();
      fx.haptic(r.popped.length + r.dropped.length >= 6 ? 'heavy' : 'light');
      if (r.popped.length + r.dropped.length >= 6) {
        juice.banner(r.dropped.length >= 4 ? '¡Lluvia de gotitas!' : '¡Genial!', { emoji: '💧', color: palette.sky });
        juice.shake(4);
      } else if (n >= 3) juice.banner(`¡COMBO x${n}!`, { emoji: '⚡' });
    } else {
      juice.comboReset();
      if (r.placed) shooterJ.squash(0.2);
    }
    if (r.lowered && !r.state.over) {
      fx.play('hit');
      fx.haptic('medium');
      juice.shake(7);
      juice.banner('¡El techo baja!', { emoji: '☁️', color: palette.cream });
    }
    if (r.state.over) {
      setOver(true);
      if (r.state.won) juice.celebrate();
      else {
        juice.flash('#F2384B', 0.2);
        juice.slowMo(600);
      }
    }
  };

  useFixedLoop(flying && !paused, (dt) => {
    const f = flight.current;
    if (!f) return;
    f.d += SPEED * dt;
    if (Math.floor(f.d * 2) % 3 === 0) {
      const p = pointAt(f.path, f.d);
      emitter.trail(p.x * scale, p.y * scale, COLORS[f.color], 7);
    }
    if (f.d >= f.path.length) {
      land();
      packAll();
      return;
    }
    packAll();
  });

  const fire = () => {
    const s = stateRef.current;
    if (flying || over || paused || s.over) return;
    const path = tracePath(s, aim.current);
    flight.current = { path, d: 0, color: s.current };
    setFlying(true);
    fx.play('whoosh', { volume: 0.6, pitch: 1.3 });
    shooterJ.stretch(0.3);
  };

  const doSwap = () => {
    if (flying || over) return;
    fx.play('boing', { volume: 0.6 });
    const n = swap(stateRef.current);
    stateRef.current = n;
    setState(n);
  };

  useEffect(() => {
    if (!over) return;
    const s = stateRef.current;
    const t = setTimeout(() => {
      const stars = starsFor(s);
      onFinish({ score: s.score, won: s.won, stars, summary: s.won ? `¡Limpiaste todo en ${fmt(s.shots)} tiros!` : `Reventaste ${fmt(s.popped)} gotitas. ¡Casi!` });
    }, 1200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const setAimFrom = (x: number, y: number) => {
    if (!scale) return false;
    const wx = x / scale;
    const wy = y / scale;
    if (wy > SHOOTER.y - 0.5) return false;
    aim.current = clampAim(Math.atan2(wx - SHOOTER.x, SHOOTER.y - wy));
    packAim();
    push();
    return true;
  };

  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    onBegin: (e) => {
      aiming.current = setAimFrom(e.x, e.y);
    },
    onUpdate: (e) => {
      if (aiming.current) setAimFrom(e.x, e.y);
    },
    onDeactivate: () => {
      if (aiming.current) fire();
      aiming.current = false;
    },
    onFinalize: () => {
      aiming.current = false;
    },
  });

  useWebKeys((code) => {
    if (LEFT_KEYS.includes(code) || RIGHT_KEYS.includes(code)) {
      aim.current = clampAim(aim.current + (LEFT_KEYS.includes(code) ? -0.06 : 0.06));
      packAim();
      push();
      return true;
    }
    if (code === 'Space' || code === 'ArrowUp') {
      fire();
      return true;
    }
    if (code === 'KeyX' || code === 'ShiftLeft') {
      doSwap();
      return true;
    }
    return false;
  });

  const px = (u: number) => u * scale;
  const bubble = px(2) - 1;
  const ceilingStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (ceiling.value * ROW_H - H) * scale }] }));
  const gridStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (ceiling.value - state.drop) * ROW_H * scale }] }));
  const cfg = DIFF[setup.difficulty];

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 6 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(state.score)} icon="💧" color={palette.sunshine} />
        <StatPill label="Techo" value={`${cfg.every - state.dry} tiros`} icon="☁️" color={cfg.every - state.dry <= 2 ? palette.bubblegum : undefined} />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={anchorRef} collapsable={false} onLayout={measure}>
            <GestureDetector gesture={pan}>
              <View accessible accessibilityLabel="Tablero de gotitas: arrastra para apuntar y suelta para disparar">
                <PlayField W={W} H={H} scale={scale} frame={frame} bg={palette.cream}>
                  {/* danger line */}
                  <View style={{ position: 'absolute', left: 0, right: 0, top: px(1 + DANGER_ROW * ROW_H - 1), borderTopWidth: 2, borderStyle: 'dashed', borderColor: palette.danger, opacity: 0.5 }} />
                  {/* ceiling */}
                  <Animated.View style={[{ position: 'absolute', left: 0, right: 0, top: 0, height: px(H), backgroundColor: palette.grape, borderBottomWidth: 2, borderColor: palette.ink }, ceilingStyle]} />
                  <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: px(W), height: px(H) }, gridStyle]}>
                    {state.grid.map((row, r) =>
                      row.map((v, c) => {
                        if (v < 0 || c >= rowLen(r)) return null;
                        const p = cellCenter(r, c, state.drop);
                        return (
                          <Animated.View key={`${r}-${c}-${v}`} entering={reducedMotion ? undefined : ZoomIn.springify().damping(9).stiffness(220).mass(1)} style={{ position: 'absolute', left: px(p.x) - bubble / 2, top: px(p.y) - bubble / 2 }}>
                            <Droplet color={COLORS[v]} size={bubble} />
                          </Animated.View>
                        );
                      }),
                    )}
                  </Animated.View>
                  {ghosts.map((g) => (
                    <GhostBubble key={g.id} g={{ ...g, x: px(g.x), y: px(g.y) }} size={bubble} onDone={removeGhost} />
                  ))}
                  {Array.from({ length: NDOTS }, (_, i) => (
                    <Sprite key={i} frame={frame} slot={SLOT_DOTS + i} size={0.55} scale={scale} tinted style={{ borderRadius: px(0.3), borderWidth: 1, borderColor: palette.ink }} />
                  ))}
                  <Sprite frame={frame} slot={SLOT_BALL} size={2} scale={scale} tinted style={{ borderRadius: px(1), borderWidth: 2, borderColor: palette.ink }} />
                  {/* shooter */}
                  <View style={{ position: 'absolute', left: px(SHOOTER.x - 1.6), top: px(SHOOTER.y - 1.9), width: px(3.2), height: px(3.2), alignItems: 'center', justifyContent: 'center', opacity: flying ? 0.35 : 1 }}>
                    <Animated.View style={shooterJ.style}>
                      <Critter look={LOOKS.gotita(COLORS[state.current])} size={px(3.4)} mood={over && !state.won ? 'sad' : 'happy'} shadow={false} />
                    </Animated.View>
                  </View>
                  {/* next (tap to swap) */}
                  <Pressable onPress={doSwap} accessibilityRole="button" accessibilityLabel="Cambiar gotita" style={{ position: 'absolute', left: px(SHOOTER.x + 3), top: px(SHOOTER.y - 1.2), alignItems: 'center' }}>
                    <Droplet color={COLORS[state.next]} size={px(1.6)} />
                    <Text variant="tiny">🔄</Text>
                  </Pressable>
                  <ParticleLayer emitter={emitter} disabled={reducedMotion} />
                </PlayField>
              </View>
            </GestureDetector>
            {over && <FieldMessage emoji={state.won ? '🎉' : '💦'} text={state.won ? '¡Limpiaste todo!' : '¡Llegaron abajo!'} />}
          </View>
        )}
      </View>
    </View>
  );
}

const xy = (p: { x: number; y: number }) => ({ x: p.x, y: p.y });

function pointAt(path: ShotPath, d: number): { x: number; y: number } {
  const pts = path.points;
  let acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const l = Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
    if (acc + l >= d) {
      const k = l ? (d - acc) / l : 0;
      return { x: pts[i].x + (pts[i + 1].x - pts[i].x) * k, y: pts[i].y + (pts[i + 1].y - pts[i].y) * k };
    }
    acc += l;
  }
  return pts[pts.length - 1];
}

/* ───────────── hub thumbnail ───────────── */

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ position: 'absolute', top: 0, left: 0, flexDirection: 'row', gap: 2 }}>
        <Droplet color={palette.sky} size={size * 0.24} />
        <Droplet color={palette.bubblegum} size={size * 0.24} />
      </View>
      <Animated.View style={j.style}>
        <Critter look={LOOKS.gotita(palette.mint)} size={size * 0.85} mood="silly" />
      </Animated.View>
    </View>
  );
}

export const def: GameDef = {
  id: 'burbujas',
  title: 'Gotitas',
  tagline: 'Junta 3 gotitas del mismo color y ¡plop!',
  emoji: '💧',
  color: palette.sky,
  category: 'puzzle',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Arrastra el dedo para apuntar y suéltalo para lanzar la gotita.',
    'Si juntas 3 o más del mismo color, ¡revientan! Las que quedan colgando se caen y valen doble.',
    'Puedes rebotar en las paredes. Toca la gotita chica 🔄 para cambiarla.',
    'Cada algunos tiros sin reventar nada, el techo baja. ¡No dejes que lleguen a la línea roja!',
    'En Fácil ves todo el camino del tiro y hay menos colores.',
  ],
  component: GotitasGame,
};

