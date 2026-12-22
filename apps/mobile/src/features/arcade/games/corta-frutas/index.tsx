import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { PanResponder, Platform, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, ZoomIn, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Line, Path } from 'react-native-svg';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import type { Mood } from '../../characters';
import { BUFFER_HEADER, hideSprite, SPRITE_STRIDE, useFixedLoop, writeSprite } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import { comboName } from '../../fx/recipes';
import type { GameDef, GameProps } from '../../types';
import { fmt, formatClock, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, PlayField, StartOverlay, starsFor, useFrameBuffer, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { Board, Bubble, ChefPandi, FruitArt, HalfArt, LOOK, spriteSize, StainArt } from './art';
import { endSwipe, finalScore, FRENZY_TIME, FRUIT_R, H, HALF_LIFE, initCut, K, MAX_FRUITS, MAX_HALVES, MAX_STAINS, slice, STAIN_LIFE, stepCut, timeLeft, W, type Mode } from './logic';

const SLOT_STAIN = 0;
const SLOT_HALF = SLOT_STAIN + MAX_STAINS;
const SLOT_FRUIT = SLOT_HALF + MAX_HALVES;
const SLOTS = SLOT_FRUIT + MAX_FRUITS;
/** Biggest sprite box (world units): every slot can hold any fruit kind. */
const BOX = spriteSize(Math.max(...FRUIT_R));
const STAIN_BOX = BOX * 1.1;
const TRAIL_MS = 150;
const TRAIL_MAX = 14;

type Kinds = { f: number[]; h: number[]; st: number[] };
const zeroKinds = (): Kinds => ({ f: new Array(MAX_FRUITS).fill(0), h: new Array(MAX_HALVES).fill(0), st: new Array(MAX_STAINS).fill(0) });

/** Pooled sprite that also reads an opacity from the buffer's 5th field (≥ 0). */
function Slot({ frame, slot, size, scale, children }: { frame: SharedValue<number[]>; slot: number; size: number; scale: number; children?: ReactNode }) {
  const pxs = size * scale;
  const style = useAnimatedStyle(() => {
    const b = frame.value;
    const k = BUFFER_HEADER + slot * SPRITE_STRIDE;
    const s = b[k + 2] ?? 0;
    const a = b[k + 4] ?? 1;
    return {
      opacity: s > 0 ? (a < 0 ? 1 : Math.min(1, a)) : 0,
      transform: [{ translateX: (b[k] ?? 0) * scale - pxs / 2 }, { translateY: (b[k + 1] ?? 0) * scale - pxs / 2 }, { scale: s > 0 ? s : 0.001 }, { rotate: `${b[k + 3] ?? 0}rad` }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: pxs, height: pxs, alignItems: 'center', justifyContent: 'center' }, style]}>
      {children}
    </Animated.View>
  );
}

const FruitSlot = memo(function FruitSlot({ frame, slot, scale, kind }: { frame: SharedValue<number[]>; slot: number; scale: number; kind: number }) {
  return (
    <Slot frame={frame} slot={slot} size={BOX} scale={scale}>
      <FruitArt kind={kind} size={spriteSize(FRUIT_R[kind]) * scale} />
    </Slot>
  );
});
const HalfSlot = memo(function HalfSlot({ frame, slot, scale, kind }: { frame: SharedValue<number[]>; slot: number; scale: number; kind: number }) {
  return (
    <Slot frame={frame} slot={slot} size={BOX} scale={scale}>
      <HalfArt kind={kind} size={spriteSize(FRUIT_R[kind]) * scale} />
    </Slot>
  );
});
const StainSlot = memo(function StainSlot({ frame, slot, scale, kind }: { frame: SharedValue<number[]>; slot: number; scale: number; kind: number }) {
  return (
    <Slot frame={frame} slot={slot} size={STAIN_BOX} scale={scale}>
      <StainArt kind={kind} size={STAIN_BOX * scale} />
    </Slot>
  );
});

type TrailDraw = { core: string; glow: string; tip: { x: number; y: number } | null };
const EMPTY_TRAIL: TrailDraw = { core: '', glow: '', tip: null };

/** Tapered ribbon through `pts` (oldest first): width grows from 0 to `maxW`. */
function ribbon(pts: { x: number; y: number }[], maxW: number): string {
  const n = pts.length;
  if (n < 2) return '';
  const left: string[] = [];
  const right: string[] = [];
  for (let i = 0; i < n; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(n - 1, i + 1)];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = -dy / l;
    const ny = dx / l;
    const w = maxW * (i / (n - 1));
    left.push(`${(pts[i].x + nx * w).toFixed(1)} ${(pts[i].y + ny * w).toFixed(1)}`);
    right.push(`${(pts[i].x - nx * w).toFixed(1)} ${(pts[i].y - ny * w).toFixed(1)}`);
  }
  return `M${left.join(' L')} L${right.reverse().join(' L')} Z`;
}

/** The glowing blade trail. Re-renders only itself (the game loop calls `draw`). */
function Trail({ w, h, onReady }: { w: number; h: number; onReady: (fn: ((t: TrailDraw) => void) | null) => void }) {
  const [t, setT] = useState<TrailDraw>(EMPTY_TRAIL);
  useEffect(() => {
    onReady(setT);
    return () => onReady(null);
  }, [onReady]);
  if (!t.core) return null;
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Path d={t.glow} fill={palette.sunshine} opacity={0.4} />
      <Path d={t.core} fill="#FFFFFF" opacity={0.95} />
      {t.tip && <Circle cx={t.tip.x} cy={t.tip.y} r={w * 0.008 + 2} fill="#FFFFFF" />}
    </Svg>
  );
}

const SAY_SLICE = ['¡Rico! 😋', '¡Qué jugoso!', '¡Bien cortado!', '¡Mmm, fruta! 🍓', '¡Eso!'];

function CortaFrutasGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const mode: Mode = setup.variant === 'contrarreloj' ? 'contrarreloj' : 'clasico';
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const px = (u: number) => u * scale;
  const sim = useRef(initCut(setup.seed, setup.difficulty, mode));
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const body = useJuicy({ reducedMotion, idle: 'breathe' });
  const origin = useRef({ x: 0, y: 0 });
  const stroke = useRef({ on: false, x: 0, y: 0, len: 0, whoosh: 0 });
  const points = useRef<{ x: number; y: number; t: number }[]>([]);
  const trailDraw = useRef<((t: TrailDraw) => void) | null>(null);
  const trailKey = useRef('');
  const asked = useRef<Kinds>(zeroKinds());
  const shown = useRef<Kinds>(zeroKinds());
  const sayTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frenzyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHud = useRef('');
  const [kinds, setKinds] = useState<Kinds>(zeroKinds);
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState<null | 'lives' | 'bomb' | 'time'>(null);
  const [over, setOver] = useState(false);
  const [mood, setMood] = useState<Mood>('happy');
  const [say, setSay] = useState<string | null>(null);
  const [frozen, setFrozen] = useState(false);
  const [frenzy, setFrenzy] = useState(false);
  const [hud, setHud] = useState({ score: 0, lives: sim.current.lives, level: 1, time: Math.ceil(timeLeft(sim.current)), best: 0 });

  useEffect(() => {
    shown.current = kinds;
  }, [kinds]);
  useEffect(
    () => () => {
      if (sayTimer.current) clearTimeout(sayTimer.current);
      if (frenzyTimer.current) clearTimeout(frenzyTimer.current);
    },
    [],
  );

  const react = (m: Mood, text: string | null, ms = 900) => {
    setMood(m);
    setSay(text);
    if (sayTimer.current) clearTimeout(sayTimer.current);
    sayTimer.current = setTimeout(() => {
      setMood('happy');
      setSay(null);
    }, ms);
  };

  const pack = () => {
    const s = sim.current;
    // ask React for the art of slots whose kind changed (low rate: only on spawns and cuts)
    let dirty = false;
    const ask = asked.current;
    s.fruits.forEach((o, i) => {
      if (o.active && ask.f[i] !== o.kind) {
        ask.f[i] = o.kind;
        dirty = true;
      }
    });
    s.halves.forEach((o, i) => {
      if (o.active && ask.h[i] !== o.kind) {
        ask.h[i] = o.kind;
        dirty = true;
      }
    });
    s.stains.forEach((o, i) => {
      if (o.active && ask.st[i] !== o.kind) {
        ask.st[i] = o.kind;
        dirty = true;
      }
    });
    if (dirty) setKinds({ f: ask.f.slice(), h: ask.h.slice(), st: ask.st.slice() });
    const sh = shown.current;
    s.stains.forEach((o, i) => {
      if (!o.active || sh.st[i] !== o.kind) hideSprite(buf, SLOT_STAIN + i);
      else writeSprite(buf, SLOT_STAIN + i, o.x, o.y, (o.size * FRUIT_R[o.kind]) / 8, o.rot, 0.62 * (1 - o.age / STAIN_LIFE));
    });
    s.halves.forEach((o, i) => {
      if (!o.active || sh.h[i] !== o.kind) hideSprite(buf, SLOT_HALF + i);
      else writeSprite(buf, SLOT_HALF + i, o.x, o.y, 1, o.rot, Math.min(1, o.life / (HALF_LIFE * 0.3)));
    });
    s.fruits.forEach((o, i) => {
      if (!o.active || o.wait > 0 || sh.f[i] !== o.kind) hideSprite(buf, SLOT_FRUIT + i);
      else {
        // pepper bombs pulse a little so they are easy to spot
        const pulse = o.kind === K.bomba && !reducedMotion ? 1 + Math.sin(s.t * 14) * 0.05 : 1;
        writeSprite(buf, SLOT_FRUIT + i, o.x, o.y, pulse, o.rot, 1);
      }
    });
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawTrail = () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const pts = points.current;
    while (pts.length && now - pts[0].t > TRAIL_MS) pts.shift();
    while (pts.length > TRAIL_MAX) pts.shift();
    const inPx = pts.map((p) => ({ x: p.x * scale, y: p.y * scale }));
    const core = ribbon(inPx, Math.max(2, scale * 1.4));
    const key = core;
    if (key === trailKey.current) return;
    trailKey.current = key;
    const last = inPx[inPx.length - 1];
    trailDraw.current?.(core ? { core, glow: ribbon(inPx, Math.max(5, scale * 3.4)), tip: stroke.current.on && last ? last : null } : EMPTY_TRAIL);
  };

  const layer = (x: number, y: number) => field.toLayer(px(x), px(y));

  const start = () => {
    if (started) return;
    setStarted(true);
    fx.play('go');
    juice.banner(mode === 'contrarreloj' ? '¡60 segundos! ¡A cortar! ⏱️' : '¡A cortar fruta! 🔪', { color: palette.sunshine });
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    stepCut(s, dt);
    if (s.events.length) {
      let slices = 0;
      for (const e of s.events) {
        switch (e.type) {
          case 'slice': {
            slices++;
            const look = LOOK[e.kind ?? 0];
            fx.play('splash', { pitch: 0.85 + ((e.kind ?? 0) % 4) * 0.12, volume: 0.8 });
            const a = e.angle ?? 0;
            emitter.burst(px(e.x), px(e.y), { count: reducedMotion ? 5 : 12, colors: look.drops, speed: px(55), gravity: px(160), size: px(1.8), angle: a + Math.PI / 2, spread: 2.4, life: 0.6 });
            if (!reducedMotion) emitter.burst(px(e.x), px(e.y), { count: 5, colors: look.drops, speed: px(70), gravity: px(160), size: px(1.2), angle: a - Math.PI / 2, spread: 1.6, life: 0.5 });
            const p = layer(e.x, e.y);
            juice.popup(`+${e.value ?? 10}`, p.x, p.y, { color: palette.sunshine, rise: 26 });
            break;
          }
          case 'golden': {
            fx.play('coin');
            fx.play('sparkle');
            emitter.sparkle(px(e.x), px(e.y), [palette.sunshine, palette.cream, palette.tangerine]);
            juice.banner('¡Manzana dorada! +50 ✨', { color: palette.sunshine });
            react('love', '¡Brilla! ✨', 1100);
            break;
          }
          case 'freeze':
            fx.play('power');
            fx.haptic('medium');
            setFrozen(true);
            emitter.ring(px(e.x), px(e.y), palette.sky, px(60));
            juice.banner('¡Todo se congela! 🧊 Cámara lenta', { color: palette.sky });
            react('wow', '¡Brrr! 🥶', 1200);
            break;
          case 'thaw':
            setFrozen(false);
            break;
          case 'frenzy':
            fx.play('levelup');
            fx.haptic('success');
            juice.punch(0.04);
            juice.banner('¡Lluvia de frutas! 🌈', { color: palette.bubblegum });
            setFrenzy(true);
            if (frenzyTimer.current) clearTimeout(frenzyTimer.current);
            frenzyTimer.current = setTimeout(() => setFrenzy(false), FRENZY_TIME * 1000 + 800);
            react('love', '¡Wiii! 🌈', 1500);
            break;
          case 'combo': {
            const n = e.n ?? 3;
            fx.play(comboName(n - 2));
            fx.haptic('success');
            juice.comboSet(n);
            juice.banner(`¡Combo x${n}! +${e.value}`, { color: palette.tangerine, emoji: '⚡' });
            const p = layer(e.x, e.y);
            juice.popup(`x${n}`, p.x, p.y - 20, { color: palette.tangerine, big: true });
            emitter.burst(px(e.x), px(e.y), { kind: 'star', count: reducedMotion ? 3 : 8, colors: [palette.sunshine, palette.cream], speed: px(60), gravity: px(40), size: px(4) });
            react('wow', n >= 5 ? '¡Increíble! 🤩' : '¡Wow, combo!', 1100);
            break;
          }
          case 'bomb': {
            fx.play('hit');
            fx.play('buzz', { volume: 0.6 });
            fx.haptic('heavy');
            juice.shake(14);
            juice.flash(palette.danger, 0.3);
            juice.hitStop(140);
            juice.comboReset();
            emitter.burst(px(e.x), px(e.y), { count: reducedMotion ? 6 : 16, colors: [palette.danger, palette.tangerine, palette.ink], speed: px(80), gravity: px(60), size: px(2.4) });
            emitter.smoke(px(e.x), px(e.y));
            if (!reducedMotion) emitter.ring(px(e.x), px(e.y), palette.danger, px(50));
            const p = layer(e.x, e.y);
            juice.popup(e.value ? `${e.value}` : '-❤️', p.x, p.y, { color: palette.danger, big: true });
            react('dizzy', '¡Achís! 🤧 ¡Pica!', 1300);
            break;
          }
          case 'miss': {
            fx.play('drop', { volume: 0.7 });
            fx.haptic('warning');
            const p = layer(e.x, e.y);
            juice.popup('¡Se cayó! ❌', p.x, p.y - 10, { color: palette.danger, rise: 16 });
            react('sad', '¡Ups! 🙈', 900);
            break;
          }
          case 'levelup':
            juice.banner(`¡Nivel ${e.n}! Más rápido 🚀`, { color: palette.sky });
            fx.play('levelup', { volume: 0.7 });
            break;
          case 'over': {
            const reason = s.overReason ?? 'lives';
            if (reason === 'time') {
              fx.play(finalScore(s) > 0 ? 'win' : 'lose');
              react('love', '¡Qué rica ensalada! 🥗', 3000);
            } else {
              juice.slowMo(900, 0.35);
              fx.play('lose');
              react('dizzy', reason === 'bomb' ? '¡Achís! 🤧' : '¡Ay, se cayeron!', 3000);
            }
            setEnding(reason);
            break;
          }
        }
      }
      if (slices > 0 && !s.over) {
        fx.haptic('light');
        if (slices >= 2 || Math.floor(s.t * 10) % 4 === 0) setMood((m) => (m === 'dizzy' || m === 'sad' ? m : 'happy'));
        if (s.sliced % 15 === 0) react('happy', SAY_SLICE[(s.sliced / 15) % SAY_SLICE.length], 900);
      }
      s.events.length = 0;
    }
    pack();
    drawTrail();
    const time = Math.ceil(timeLeft(s));
    const key = `${finalScore(s)}|${s.lives}|${s.level}|${time}|${s.bestCombo}`;
    if (key !== lastHud.current) {
      if (mode === 'contrarreloj' && time !== hud.time && time <= 5 && time > 0) fx.play('tick', { pitch: 1 + (5 - time) * 0.08 });
      lastHud.current = key;
      setHud({ score: finalScore(s), lives: s.lives, level: s.level, time, best: s.bestCombo });
    }
  });

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => setOver(true), 1300);
    return () => clearTimeout(t);
  }, [ending]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const score = finalScore(s);
    const stars = mode === 'contrarreloj' ? starsFor(score, 200, 500, 900) : starsFor(score, 150, 400, 800);
    const t = setTimeout(
      () =>
        onFinish({
          score,
          won: score > 0,
          stars,
          summary: `Cortaste ${fmt(s.sliced)} ${s.sliced === 1 ? 'fruta' : 'frutas'}${s.bestCombo >= 3 ? ` y tu mejor combo fue x${s.bestCombo}` : ''} 🍉`,
        }),
      700,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  /* ───────── swipe input ───────── */
  const measure = () => {
    field.measure();
    fieldRef.current?.measureInWindow((x: number, y: number) => {
      origin.current = { x, y };
    });
  };
  const toWorld = (e: GestureResponderEvent) => ({
    x: (e.nativeEvent.pageX - origin.current.x - 2) / (scale || 1),
    y: (e.nativeEvent.pageY - origin.current.y - 2) / (scale || 1),
  });
  const nowMs = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
  const playing = started && !paused && !ending && !over;
  const down = (e: GestureResponderEvent) => {
    measure();
    if (!playing) return;
    const p = toWorld(e);
    stroke.current = { on: true, x: p.x, y: p.y, len: 0, whoosh: 0 };
    points.current = [{ x: p.x, y: p.y, t: nowMs() }];
  };
  const move = (e: GestureResponderEvent) => {
    const st = stroke.current;
    if (!st.on || !playing) return;
    const p = toWorld(e);
    const d = Math.hypot(p.x - st.x, p.y - st.y);
    if (d < 0.5) return;
    slice(sim.current, st.x, st.y, p.x, p.y);
    st.len += d;
    if (st.len - st.whoosh > 30) {
      st.whoosh = st.len;
      fx.play('whoosh', { volume: 0.5, pitch: 0.9 + Math.min(0.5, d / 20) });
    }
    st.x = p.x;
    st.y = p.y;
    points.current.push({ x: p.x, y: p.y, t: nowMs() });
  };
  const up = () => {
    if (!stroke.current.on) return;
    stroke.current.on = false;
    endSwipe(sim.current);
  };
  const live = useRef({ playing, down, move, up });
  useEffect(() => {
    live.current = { playing, down, move, up };
  });
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => live.current.playing,
        onMoveShouldSetPanResponder: () => live.current.playing,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => live.current.down(e),
        onPanResponderMove: (e) => live.current.move(e),
        onPanResponderRelease: () => live.current.up(),
        onPanResponderTerminate: () => live.current.up(),
      }),
    [],
  );
  // a pause in the middle of a swipe ends it
  useEffect(() => {
    if (paused) up();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  const onTrailReady = useMemo(
    () => (fn: ((t: TrailDraw) => void) | null) => {
      trailDraw.current = fn;
    },
    [],
  );

  const webStyle = Platform.OS === 'web' ? ({ userSelect: 'none', touchAction: 'none', cursor: 'crosshair' } as unknown as ViewStyle) : null;
  const lowTime = mode === 'contrarreloj' && hud.time <= 10;
  const endText = ending === 'time' ? '¡Se acabó el tiempo!' : ending === 'bomb' ? '¡Achís! Cortaste una bomba de pimienta' : '¡Se acabaron las vidas!';

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="🍉" color={palette.sunshine} />
        {mode === 'clasico' ? (
          <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        ) : (
          <StatPill label="Tiempo" value={formatClock(hud.time)} icon="⏱️" color={lowTime ? palette.danger : palette.sky} />
        )}
        <StatPill label="Nivel" value={hud.level} icon="🚀" />
        {hud.best >= 3 && <StatPill label="Mejor combo" value={`x${hud.best}`} icon="⚡" color={palette.tangerine} />}
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={measure} style={webStyle} {...pan.panHandlers} accessibilityLabel="Tabla de picar: desliza el dedo para cortar las frutas">
            <PlayField W={W} H={H} scale={scale} frame={frame} bg="#D9A066">
              <Board w={px(W)} h={px(H)} />
              {Array.from({ length: MAX_STAINS }, (_, i) => (
                <StainSlot key={`st${i}`} frame={frame} slot={SLOT_STAIN + i} scale={scale} kind={kinds.st[i]} />
              ))}
              <View pointerEvents="none" style={{ position: 'absolute', left: px(3), bottom: px(1), alignItems: 'flex-start' }}>
                {say && (
                  <Animated.View entering={reducedMotion ? FadeIn : ZoomIn.springify().damping(12)} exiting={FadeOut.duration(150)} style={{ marginLeft: px(10), marginBottom: 2 }}>
                    <Bubble>
                      <Text variant="tiny" color={palette.ink}>
                        {say}
                      </Text>
                    </Bubble>
                  </Animated.View>
                )}
                <Animated.View style={body.style}>
                  <ChefPandi size={px(24)} mood={mood} />
                </Animated.View>
              </View>
              {Array.from({ length: MAX_HALVES }, (_, i) => (
                <HalfSlot key={`h${i}`} frame={frame} slot={SLOT_HALF + i} scale={scale} kind={kinds.h[i]} />
              ))}
              {Array.from({ length: MAX_FRUITS }, (_, i) => (
                <FruitSlot key={`f${i}`} frame={frame} slot={SLOT_FRUIT + i} scale={scale} kind={kinds.f[i]} />
              ))}
              <Trail w={px(W)} h={px(H)} onReady={onTrailReady} />
              <ParticleLayer emitter={emitter} />
              {frozen && (
                <Animated.View entering={FadeIn.duration(250)} exiting={FadeOut.duration(400)} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, backgroundColor: 'rgba(77,168,255,0.2)', borderWidth: px(1.6), borderColor: 'rgba(255,255,255,0.7)' }}>
                  <Text style={{ position: 'absolute', left: px(3), top: px(2), fontSize: px(7) }}>❄️</Text>
                  <Text style={{ position: 'absolute', right: px(3), top: px(2), fontSize: px(6) }}>❄️</Text>
                  <Text style={{ position: 'absolute', right: px(4), bottom: px(3), fontSize: px(7) }}>❄️</Text>
                </Animated.View>
              )}
              {frenzy && (
                <Animated.View entering={FadeIn.duration(200)} exiting={FadeOut.duration(400)} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0, borderWidth: px(1.4), borderColor: palette.bubblegum, borderStyle: 'dashed' }} />
              )}
            </PlayField>
            {!started && (
              <StartOverlay
                emoji="🍉"
                title="Chef Corta Frutas"
                hint={
                  mode === 'contrarreloj'
                    ? 'Desliza el dedo para cortar todas las frutas que puedas en 60 segundos. ¡Las bombas de pimienta 🌶️ te quitan puntos!'
                    : 'Desliza el dedo para cortar las frutas. ¡No dejes que se caigan y no cortes las bombas de pimienta 🌶️!'
                }
                onStart={start}
              />
            )}
            {over && <FieldMessage emoji={ending === 'time' ? '🥗' : '🤧'} text={endText} />}
          </View>
        )}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const half = size * 0.72;
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <View style={{ width: size, height: size }}>
        <View style={{ position: 'absolute', left: -size * 0.04, top: size * 0.02, transform: [{ rotate: '-28deg' }] }}>
          <HalfArt kind={K.sandia} size={half} />
        </View>
        <View style={{ position: 'absolute', right: -size * 0.04, bottom: size * 0.02, transform: [{ rotate: '152deg' }] }}>
          <HalfArt kind={K.sandia} size={half} />
        </View>
        <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }}>
          <Line x1={size * 0.08} y1={size * 0.86} x2={size * 0.92} y2={size * 0.14} stroke={palette.sunshine} strokeWidth={size * 0.07} strokeLinecap="round" opacity={0.5} />
          <Line x1={size * 0.1} y1={size * 0.84} x2={size * 0.9} y2={size * 0.16} stroke="#FFFFFF" strokeWidth={size * 0.03} strokeLinecap="round" />
        </Svg>
      </View>
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'corta-frutas',
  title: 'Chef Corta Frutas',
  tagline: 'Desliza el dedo y corta fruta con el chef Pandi',
  emoji: '🍉',
  color: palette.bubblegum,
  category: 'arcade',
  modes: ['solo'],
  minPlayers: 1,
  maxPlayers: 1,
  difficulty: true,
  variants: {
    label: 'Modo',
    options: [
      { value: 'clasico', label: 'Clásico ❤️' },
      { value: 'contrarreloj', label: 'Contrarreloj 60 s ⏱️' },
    ],
    default: 'clasico',
  },
  scoring: 'score',
  isNew: true,
  juice: 'manual',
  thumb: Thumb,
  rules: [
    'Las frutas saltan desde abajo. Desliza el dedo (o arrastra el mouse) para cortarlas. 🔪',
    'Si cortas 3 o más de un solo tirón, ¡haces combo y ganas puntos extra!',
    'No cortes las bombas de pimienta 🌶️: hacen estornudar a Pandi y te quitan una vida (o puntos).',
    'Manzana dorada ✨ = 50 puntos. Fruta de hielo 🧊 = todo va en cámara lenta. Pitahaya arcoíris 🌈 = ¡lluvia de frutas!',
    'Clásico: si se te cae una fruta pierdes una vida. Contrarreloj: corta todo lo que puedas en 60 segundos.',
    'En Fácil las frutas van más lento y hay menos bombas. ¡Cada vez van más rápido!',
  ],
  component: CortaFrutasGame,
};
