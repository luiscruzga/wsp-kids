import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { Mood } from '../../characters';
import { BUFFER_HEADER, hideSprite, Sprite, SPRITE_STRIDE, useFixedLoop, writeSprite } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { FieldMessage, LEFT_KEYS, PlayField, RIGHT_KEYS, StartOverlay, starsFor, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { BallArt, buildView, DecoTile, Sky, themeFor, ThumbArt, TowerSvg, visibleRange, type TowerView } from './art';
import { BALL_R, CX, finalScore, H, initTower, K, R_BALL_PATH, rotate, segUnderBall, setSpin, step, TILT, W, type TowerState } from './logic';

const SLOT_BALL = 0;
const SLOT_SHADOW = 1;
const SLOT_CAM = 2;
const SLOTS = 3;
/** Radians per pixel of drag, relative to the field width. */
const DRAG_TURNS = 3.6;

/** Tower-space layer: everything inside moves up as the camera goes down. */
function CameraLayer({ frame, scale, children }: { frame: SharedValue<number[]>; scale: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: -(frame.value[BUFFER_HEADER + SLOT_CAM * SPRITE_STRIDE] ?? 0) * scale }] }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: W * scale, height: H * scale }, style]}>{children}</Animated.View>;
}

/** Decorations that scroll slower than the tower (two stacked tiles). */
function Parallax({ frame, scale, children, still }: { frame: SharedValue<number[]>; scale: number; children: ReactNode; still: boolean }) {
  const style = useAnimatedStyle(() => {
    if (still) return { transform: [{ translateY: 0 }] };
    const cam = frame.value[BUFFER_HEADER + SLOT_CAM * SPRITE_STRIDE] ?? 0;
    const off = (((cam * 0.3) % H) + H) % H;
    return { transform: [{ translateY: -off * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: W * scale, height: H * 2 * scale }, style]}>
      <View style={{ height: H * scale }}>{children}</View>
      <View style={{ height: H * scale }}>{children}</View>
    </Animated.View>
  );
}

function HoldButton({ label, arrow, onHold }: { label: string; arrow: string; onHold: (down: boolean) => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPressIn={() => onHold(true)}
      onPressOut={() => onHold(false)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: 64,
        height: 52,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: palette.sunshine,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }],
        boxShadow: pressed ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
      })}
    >
      <Text style={{ fontSize: 24, lineHeight: 30 }} color={palette.ink}>
        {arrow}
      </Text>
    </Pressable>
  );
}

function TorreReboteGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme: appTheme } = useTheme();
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const px = (u: number) => u * scale;
  const [initial] = useState(() => initTower(setup.seed, setup.difficulty));
  const sim = useRef<TowerState>(initial);
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const body = useJuicy({ reducedMotion });
  const ticks = useRef(0);
  const drawn = useRef({ rot: Number.NaN, ver: -1, i0: -1, i1: -1 });
  const held = useRef(new Set<string>());
  const buttons = useRef(0);
  const lastHud = useRef('');
  const [view, setView] = useState<TowerView>(() => buildView(initial));
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [over, setOver] = useState(false);
  const [mood, setMood] = useState<Mood>('happy');
  const [superOn, setSuperOn] = useState(false);
  const [hud, setHud] = useState({ score: 0, lives: initial.lives, level: 1, floor: 0, floors: initial.floors.length - 1, stars: 0 });
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const level = themeFor(view.theme + 1);

  const flashMood = (m: Mood, ms: number) => {
    setMood(m);
    if (moodTimer.current) clearTimeout(moodTimer.current);
    moodTimer.current = setTimeout(() => setMood(sim.current.superBall ? 'brave' : 'happy'), ms);
  };
  useEffect(() => () => {
    if (moodTimer.current) clearTimeout(moodTimer.current);
  }, []);

  const pack = () => {
    const s = sim.current;
    const blink = s.invuln > 0 && Math.floor(s.t * 12) % 2 === 0;
    const ballY = s.y + R_BALL_PATH * TILT - BALL_R;
    if (blink) hideSprite(buf, SLOT_BALL);
    else writeSprite(buf, SLOT_BALL, CX, ballY, 1, 0);
    // shadow on the first solid platform below the ball
    let shadow = false;
    for (let i = s.next; i < Math.min(s.floors.length, s.next + 3); i++) {
      const f = s.floors[i];
      const k = segUnderBall(s, f);
      if (k === K.GAP || k === K.BROKEN) continue;
      const dist = f.y - s.y;
      const sc = Math.max(0.3, Math.min(1, 1 - dist / 70));
      writeSprite(buf, SLOT_SHADOW, CX, f.y + R_BALL_PATH * TILT, sc, 0);
      shadow = true;
      break;
    }
    if (!shadow) hideSprite(buf, SLOT_SHADOW);
    writeSprite(buf, SLOT_CAM, s.cam, 0, 0);
    push();
  };

  useEffect(() => {
    pack();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Re-draws the tower SVG at most every other tick (~30 fps) and only when it changed. */
  const redraw = (force: boolean) => {
    const s = sim.current;
    const [i0, i1] = visibleRange(s);
    const d = drawn.current;
    let moving = false;
    for (let i = i0; i <= i1 && !moving; i++) {
      const f = s.floors[i];
      if (f && (f.spin || f.movers.length)) moving = true;
    }
    const changed = s.ver !== d.ver || i0 !== d.i0 || i1 !== d.i1 || Math.abs(s.rot - d.rot) > 0.003 || moving;
    if (!changed || (!force && ticks.current % 2 !== 0 && s.ver === d.ver)) return;
    drawn.current = { rot: s.rot, ver: s.ver, i0, i1 };
    setView(buildView(s));
  };

  const fieldPt = (x: number, y: number) => ({ x: px(x), y: px(y - sim.current.cam) });
  const layer = (x: number, y: number) => {
    const p = fieldPt(x, y);
    return field.toLayer(p.x, p.y);
  };

  const start = () => {
    if (started) return;
    setStarted(true);
    fx.play('go');
  };

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    ticks.current++;
    if (s.over) {
      pack();
      return;
    }
    step(s, dt);
    if (s.superBall && !reducedMotion && ticks.current % 2 === 0) {
      const p = fieldPt(CX, s.y + R_BALL_PATH * TILT - BALL_R);
      emitter.trail(p.x, p.y - px(2), ticks.current % 4 ? palette.sunshine : palette.tangerine, px(7));
    }
    if (s.events.length) {
      const th = themeFor(s.built);
      for (const e of s.events) {
        const p = fieldPt(e.x, e.y);
        switch (e.type) {
          case 'bounce':
            fx.play('pop', { pitch: 0.8, volume: 0.45 });
            body.squash(0.3);
            emitter.burst(p.x, p.y, { count: 5, colors: [th.ring, palette.cream], speed: px(28), gravity: px(60), size: px(1.8), angle: -Math.PI / 2, spread: 2.4, life: 0.35 });
            juice.comboReset();
            break;
          case 'tramp':
            fx.play('boing');
            body.stretch(0.35);
            emitter.ring(p.x, p.y, palette.bubblegum, px(18));
            emitter.burst(p.x, p.y, { count: 8, colors: [palette.sunshine, palette.bubblegum], speed: px(45), gravity: px(80), size: px(2), angle: -Math.PI / 2, spread: 1.6, life: 0.45 });
            juice.comboReset();
            break;
          case 'pass': {
            const fall = s.fall;
            fx.play('whoosh', { pitch: 1 + Math.min(0.6, fall * 0.08), volume: 0.6 });
            const q = layer(e.x + 14, e.y - 6);
            juice.popup(`+${fmt(e.value ?? 10)}`, q.x, q.y, { color: fall >= 3 ? palette.sunshine : palette.cream, big: fall >= 3, rise: 30 });
            if (fall >= 2) juice.comboSet(fall);
            break;
          }
          case 'glass':
            fx.play('sparkle');
            fx.play('hit', { pitch: 1.8, volume: 0.5 });
            fx.haptic('light');
            emitter.burst(p.x, p.y, { kind: 'confetti', count: 14, colors: [palette.sky, palette.cream, palette.paper], speed: px(60), gravity: px(220), size: px(2.2), life: 0.9 });
            emitter.ring(p.x, p.y, palette.sky, px(22));
            juice.popup('¡Crash! 💎', layer(e.x - 16, e.y - 4).x, layer(e.x - 16, e.y - 4).y, { color: palette.sky, rise: 24 });
            break;
          case 'spike':
            fx.play('hit');
            fx.haptic('heavy');
            juice.shake(10);
            juice.flash(palette.danger, 0.22);
            juice.hitStop(110);
            juice.comboReset();
            body.hit(1);
            emitter.burst(p.x, p.y, { count: 12, colors: [palette.danger, palette.cream, palette.ink], speed: px(55), gravity: px(140), size: px(2.2) });
            flashMood('dizzy', 900);
            break;
          case 'smash':
            fx.play('power');
            fx.haptic('medium');
            juice.shake(7);
            juice.punch(0.03);
            emitter.burst(p.x, p.y, { kind: 'confetti', count: 22, colors: [th.ring, palette.sunshine, palette.tangerine, palette.cream], speed: px(85), gravity: px(200), size: px(2.6), life: 1 });
            emitter.ring(p.x, p.y, palette.sunshine, px(40));
            juice.popup('¡PUM! 💥', layer(e.x, e.y - 10).x, layer(e.x, e.y - 10).y, { color: palette.tangerine, big: true, rise: 30 });
            setSuperOn(false);
            flashMood('silly', 700);
            break;
          case 'super':
            fx.play('power', { pitch: 1.3 });
            juice.banner('¡SÚPER BOLA!', { emoji: '🔥', color: palette.tangerine });
            emitter.ring(p.x, p.y - px(8), palette.sunshine, px(26));
            setSuperOn(true);
            setMood('brave');
            break;
          case 'star': {
            fx.play('star');
            emitter.sparkle(p.x, p.y, [palette.sunshine, palette.cream]);
            const q = layer(e.x, e.y - 6);
            juice.popup(`+${fmt(e.value ?? 25)} ⭐`, q.x, q.y, { color: palette.sunshine, rise: 26 });
            break;
          }
          case 'level':
            fx.play('levelup');
            fx.haptic('success');
            juice.confetti(30);
            juice.banner(`¡Nivel ${fmt(e.value ?? 2)}! ${themeFor(e.value ?? 2).emoji}`, { color: palette.mint });
            setSuperOn(false);
            flashMood('love', 1500);
            break;
          case 'life':
            juice.popup('+1 ❤️', layer(e.x, e.y - 20).x, layer(e.x, e.y - 20).y, { color: palette.bubblegum, rise: 30 });
            break;
          case 'over':
            juice.slowMo(1000, 0.3);
            fx.play('lose');
            setSuperOn(false);
            setMood('dizzy');
            setEnding(true);
            break;
        }
      }
      s.events.length = 0;
    }
    pack();
    redraw(false);
    const n = s.floors.length - 1;
    const h = { score: finalScore(s), lives: s.lives, level: s.level, floor: Math.min(s.next, n), floors: n, stars: s.stars };
    const key = `${h.score}|${h.lives}|${h.level}|${h.floor}|${h.floors}|${h.stars}`;
    if (key !== lastHud.current) {
      lastHud.current = key;
      setHud(h);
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
    const t = setTimeout(
      () =>
        onFinish({
          score,
          won: s.level > 1,
          stars: starsFor(score, 300, 1200, 3000),
          summary: `Llegaste al nivel ${fmt(s.level)}, bajaste ${fmt(s.passed)} ${s.passed === 1 ? 'piso' : 'pisos'} y juntaste ${fmt(s.stars)} ${s.stars === 1 ? 'estrella' : 'estrellas'}`,
        }),
      700,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  // keyboard (web): hold ←/→ or A/D to turn
  const applyKeys = () => {
    const k = held.current;
    const dir = (LEFT_KEYS.some((c) => k.has(c)) ? 1 : 0) - (RIGHT_KEYS.some((c) => k.has(c)) ? 1 : 0) + buttons.current;
    setSpin(sim.current, dir);
  };
  useWebKeys(
    (code) => {
      if (!started && (code === 'Space' || code === 'Enter')) {
        start();
        return true;
      }
      if (LEFT_KEYS.includes(code) || RIGHT_KEYS.includes(code)) {
        held.current.add(code);
        applyKeys();
        return true;
      }
      return false;
    },
    (code) => {
      held.current.delete(code);
      applyKeys();
    },
  );
  const hold = (dir: number) => (down: boolean) => {
    buttons.current = down ? dir : 0;
    applyKeys();
  };

  const drag = usePanGesture({
    runOnJS: true,
    minDistance: 1,
    onUpdate: (e) => {
      if (!started || paused || sim.current.over) return;
      rotate(sim.current, (-e.changeX / Math.max(1, W * scale)) * DRAG_TURNS);
    },
  });

  // the art's circle fills 92 of its 120-unit box: size it so the drawn ball is BALL_R wide
  const ballSize = px((BALL_R * 2 * 120) / 92);

  return (
    <View style={{ flex: 1, gap: 8, paddingVertical: 8 }}>
      <HudRow>
        <StatPill label="Puntos" value={fmt(hud.score)} icon="⭐" color={palette.sunshine} />
        <StatPill label="Vidas" value={'❤️'.repeat(Math.max(0, hud.lives)) || '—'} />
        <StatPill label="Nivel" value={fmt(hud.level)} icon={themeFor(hud.level).emoji} />
        <StatPill label="Piso" value={`${fmt(hud.floor)}/${fmt(hud.floors)}`} icon="🌀" />
      </HudRow>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout}>
            <GestureDetector gesture={drag}>
              <View accessible accessibilityLabel="Torre. Arrastra a los lados para girarla." collapsable={false}>
                <PlayField W={W} H={H} scale={scale} frame={frame} bg={level.bg[1]}>
                  <Sky theme={level} scale={scale} />
                  <Parallax frame={frame} scale={scale} still={reducedMotion}>
                    <DecoTile theme={level} scale={scale} />
                  </Parallax>
                  <CameraLayer frame={frame} scale={scale}>
                    <TowerSvg view={view} scale={scale} />
                    <Sprite frame={frame} slot={SLOT_SHADOW} size={12} scale={scale}>
                      <View style={{ width: px(10), height: px(3.2), borderRadius: px(5), backgroundColor: palette.ink, opacity: 0.28 }} />
                    </Sprite>
                    <Sprite frame={frame} slot={SLOT_BALL} size={16} scale={scale}>
                      <Animated.View style={[{ transformOrigin: 'bottom' }, body.style]}>
                        <BallArt size={ballSize} superOn={superOn} mood={mood} />
                      </Animated.View>
                    </Sprite>
                  </CameraLayer>
                  <ParticleLayer emitter={emitter} />
                  <View pointerEvents="none" style={{ position: 'absolute', left: px(3), top: px(3), paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
                    <Text variant="tiny" color={palette.ink}>
                      {level.emoji} {level.name}
                    </Text>
                  </View>
                </PlayField>
              </View>
            </GestureDetector>
            {!started && <StartOverlay emoji="🌀" title="Torre Rebote" hint="Arrastra a los lados (o usa ← →) para girar la torre. ¡Haz que la bolita caiga por los huecos y esquiva los pinchos!" onStart={start} />}
            {over && <FieldMessage emoji="💫" text="¡Uy, se acabaron las vidas!" />}
          </View>
        )}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 16 }}>
        <HoldButton label="Girar a la izquierda" arrow="◀" onHold={hold(1)} />
        <Text variant="small" color={appTheme.colors.textMuted}>
          Arrastra o mantén
        </Text>
        <HoldButton label="Girar a la derecha" arrow="▶" onHold={hold(-1)} />
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <ThumbArt size={size} />
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'torre-rebote',
  title: 'Torre Rebote',
  tagline: 'Gira la torre y baja rebotando sin tocar los pinchos',
  emoji: '🌀',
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
    'La bolita rebota solita. Arrastra a los lados (o usa ← → / A D) para girar la torre.',
    'Haz que caiga por los huecos: cada piso que bajas da puntos, y si bajas varios seguidos haces combo.',
    'Los pinchos rojos te quitan una vida. El vidrio 💎 se rompe cuando caes encima.',
    'Los trampolines amarillos te hacen saltar más alto. Junta las estrellas ⭐ (25 puntos).',
    'Si bajas 3 pisos sin tocar nada te vuelves ¡Súper bola! 🔥 y rompes la próxima plataforma, ¡hasta los pinchos!',
    'Algunos pisos giran solos o al revés, y hay pinchos que se mueven. Llega a la meta de colores para pasar de nivel (y ganas una vida).',
  ],
  component: TorreReboteGame,
};

