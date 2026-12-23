import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { type Mood } from '../../characters';
import { BUFFER_HEADER, hideSprite, Sprite, SPRITE_STRIDE, useFixedLoop, writeSprite } from '../../engine/arena';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';
import { ParticleLayer, useEmitter } from '../../fx/ParticleLayer';
import { comboName } from '../../fx/recipes';
import type { GameDef, GameProps } from '../../types';
import { fmt, HudRow, StatPill, useStage } from '../../ui/kit';
import { DOWN_KEYS, FieldMessage, PlayField, StartOverlay, starsFor, UP_KEYS, useFrameBuffer, useWebKeys, worldScale } from '../atrapa/ui';
import { ThumbBob, useFieldOrigin } from '../char-common';
import { CH, chunkContent, DIFF, finalScore, groundY, H, initSled, meters, nextFlagX, OBS, PANDI_SX, skyPhase, speedOf, step, stormGap, stormSpeed, W } from './logic';
import { Bob, ChunkView, FarRange, FlakeArt, Forest, GoldArt, MidRange, PineArt, Rider, RockArt, Sky, SnowmanArt, StormArt, Strip, Tint, trendY } from './scenery';

/* ───────────── buffer slots ───────────── */
const SLOT_CAM = 0; // camX, camY, -, parallax rel, storm gap ratio
const SLOT_STORM = 1;
const SLOT_PANDI = 2;
const PER_OBS = 3;
const SLOT_OBS = 3;
const FLAKES = 12;
const SLOT_FLAKE = SLOT_OBS + 3 * PER_OBS;
const GOLDS = 2;
const SLOT_GOLD = SLOT_FLAKE + FLAKES;
const SNOW_MAX = 22;
const SLOT_SNOW = SLOT_GOLD + GOLDS;
const SLOTS = SLOT_SNOW + SNOW_MAX;
const CAM_K = BUFFER_HEADER + SLOT_CAM * SPRITE_STRIDE;
const RIDER = 26;
const OBS_BOX = [12, 14, 18] as const;
const STORM_UW = 90;

/* ───────────── tiny external stores (so the 60 fps loop never re-renders the whole game) ───────────── */
interface Store<T> {
  get: () => T;
  set: (v: T) => void;
  subscribe: (f: () => void) => () => void;
}
function createStore<T>(init: T): Store<T> {
  let val = init;
  const subs = new Set<() => void>();
  return {
    get: () => val,
    set(v) {
      if (Object.is(v, val)) return;
      val = v;
      subs.forEach((f) => f());
    },
    subscribe(f) {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
  };
}
function useStore<T>(s: Store<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

interface HudData {
  score: number;
  meters: number;
  storm: number;
  flag: number;
}
interface RiderData {
  mood: Mood;
  speedy: boolean;
}

/* ───────────── layers ───────────── */

function WorldLayer({ frame, scale, chunk, seed, difficulty }: { frame: SharedValue<number[]>; scale: number; chunk: Store<number>; seed: number; difficulty: GameProps['setup']['difficulty'] }) {
  const c = useStore(chunk);
  const style = useAnimatedStyle(() => {
    const b = frame.value;
    return { transform: [{ translateX: -(b[CAM_K] ?? 0) * scale }, { translateY: -(b[CAM_K + 1] ?? 0) * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" collapsable={false} style={[{ position: 'absolute', left: 0, top: 0, width: 1, height: 1 }, style]}>
      {[c - 1, c, c + 1, c + 2].map((k) => (
        <ChunkView key={k} c={k} seed={seed} difficulty={difficulty} scale={scale} />
      ))}
    </Animated.View>
  );
}

function SkyLayer({ phase, scale }: { phase: Store<number>; scale: number }) {
  return <Sky phase={useStore(phase)} scale={scale} />;
}
function TintLayer({ phase, scale }: { phase: Store<number>; scale: number }) {
  return <Tint phase={useStore(phase)} scale={scale} />;
}

function StormWall({ frame, scale, reducedMotion }: { frame: SharedValue<number[]>; scale: number; reducedMotion: boolean }) {
  const k = BUFFER_HEADER + SLOT_STORM * SPRITE_STRIDE;
  const style = useAnimatedStyle(() => {
    const front = frame.value[k] ?? -200;
    // the soft fog at the right of the art rolls a little ahead of the front
    return { transform: [{ translateX: (Math.min(front, W + 10) - STORM_UW * 0.86) * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: -12 * scale }, style]}>
      <Bob reducedMotion={reducedMotion} amp={scale * 1.5} ms={1100}>
        <StormArt w={STORM_UW * scale} h={(H + 24) * scale} />
      </Bob>
    </Animated.View>
  );
}

function StormMeter({ frame, flag }: { frame: SharedValue<number[]>; flag: Store<HudData> }) {
  const h = useStore(flag);
  const bar = useAnimatedStyle(() => {
    const r = Math.max(0, Math.min(1, frame.value[CAM_K + 4] ?? 1));
    return { transform: [{ translateX: `${Math.max(4, r * 100) - 100}%` }], backgroundColor: r < 0.22 ? palette.danger : r < 0.45 ? palette.sunshine : palette.mint };
  });
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, top: 8, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
        <Text style={{ fontSize: 14 }}>🌨️</Text>
        <View style={{ width: 70, height: 10, borderRadius: 5, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.paper, overflow: 'hidden' }}>
          <Animated.View style={[{ height: '100%' }, bar]} />
        </View>
        <Text style={{ fontSize: 14 }}>🐼</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
        <Text style={{ fontSize: 14 }}>🚩</Text>
        <Text variant="small" color={palette.ink}>
          {fmt(h.flag)} m
        </Text>
      </View>
    </View>
  );
}

function Hud({ store }: { store: Store<HudData> }) {
  const h = useStore(store);
  const stormColor = h.storm < 8 ? palette.danger : h.storm < 16 ? palette.sunshine : palette.mint;
  return (
    <HudRow>
      <StatPill label="Puntos" value={fmt(h.score)} icon="⭐" color={palette.sunshine} />
      <StatPill label="Metros" value={fmt(h.meters)} icon="🛷" />
      <StatPill label="Tormenta" value={`a ${fmt(h.storm)} m`} icon="🌨️" color={stormColor} />
    </HudRow>
  );
}

function RiderSprite({ store, px, body }: { store: Store<RiderData>; px: (u: number) => number; body: ReturnType<typeof useJuicy> }) {
  const r = useStore(store);
  return (
    <Animated.View style={body.style}>
      <Rider px={px} mood={r.mood} speedy={r.speedy} />
    </Animated.View>
  );
}

/* ───────────── falling snow (visual only) ───────────── */
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function makeSnow() {
  return Array.from({ length: SNOW_MAX }, (_, i) => ({ x: hash(i * 3 + 1) * W, y: hash(i * 5 + 2) * H, vy: 6 + hash(i * 7) * 10, depth: 0.25 + hash(i * 11) * 0.6, size: 0.55 + hash(i * 13) * 0.75, ph: hash(i * 17) * 6 }));
}

/* ───────────── the game ───────────── */

function TrineoGame({ setup, paused, fx, onFinish, reducedMotion }: GameProps) {
  const { theme } = useTheme();
  const stage = useStage();
  const scale = worldScale(stage.width, stage.height, W, H);
  const px = (u: number) => u * scale;
  const [init] = useState(() => {
    const s = initSled(setup.seed, setup.difficulty);
    return {
      sim: s,
      stores: {
        hud: createStore<HudData>({ score: 0, meters: 0, storm: Math.floor(stormGap(s) / 10), flag: Math.ceil((nextFlagX(s) - s.x) / 10) }),
        rider: createStore<RiderData>({ mood: 'happy', speedy: false }),
        chunk: createStore(Math.floor((s.x - PANDI_SX) / CH)),
        phase: createStore(0),
      },
      cam: { x: s.x - PANDI_SX, y: groundY(s.terrain, s.x + 30) - H * 0.62 },
      snow: makeSnow(),
    };
  });
  const stores = init.stores;
  const sim = useRef(init.sim);
  const { buf, frame, push } = useFrameBuffer(SLOTS);
  const emitter = useEmitter();
  const { ref: fieldRef, ...field } = useFieldOrigin();
  const body = useJuicy({ reducedMotion });
  const cam = useRef(init.cam);
  const snow = useRef(init.snow);
  const hold = useRef(false);
  const latch = useRef(false);
  const ticks = useRef(0);
  const spin = useRef(0);
  const moodTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hudKey = useRef('');
  const [started, setStarted] = useState(false);
  const [ending, setEnding] = useState(false);
  const [over, setOver] = useState(false);
  const snowCount = reducedMotion ? 8 : SNOW_MAX;

  const setMood = (mood: Mood, ms = 0) => {
    stores.rider.set({ ...stores.rider.get(), mood });
    if (moodTimer.current) clearTimeout(moodTimer.current);
    moodTimer.current = ms ? setTimeout(() => stores.rider.set({ ...stores.rider.get(), mood: 'happy' }), ms) : null;
  };
  useEffect(
    () => () => {
      if (moodTimer.current) clearTimeout(moodTimer.current);
    },
    [],
  );

  const pack = (dt: number) => {
    const s = sim.current;
    const c = cam.current;
    // camera: Pandi at a fixed x, ground ahead ~62% down the view, rises for big jumps
    const prevX = c.x;
    c.x = s.x - PANDI_SX;
    let ty = groundY(s.terrain, s.x + 30) - H * 0.62;
    ty = Math.min(ty, s.y - 22);
    ty = Math.max(ty, s.y - H * 0.84);
    c.y += (ty - c.y) * Math.min(1, dt * 5);
    const dX = c.x - prevX;
    const rel = c.y - (trendY(c.x + PANDI_SX + 30) - H * 0.62);
    const maxGap = DIFF[s.difficulty].maxGap;
    writeSprite(buf, SLOT_CAM, c.x, c.y, 1, rel, stormGap(s) / (maxGap * 0.75));
    writeSprite(buf, SLOT_STORM, s.stormX - c.x, 0, 1);

    // Pandi + sled, rotated around the middle of the sprite box
    const a = s.over ? s.ang + spin.current : s.ang + s.flipRot;
    const half = RIDER / 2 - 0.6;
    writeSprite(buf, SLOT_PANDI, s.x + Math.sin(a) * half - c.x, s.y - Math.cos(a) * half - c.y, 1, a);

    // obstacles and pickups near the view
    const used = [0, 0, 0];
    let flake = 0;
    let gold = 0;
    const c0 = Math.floor(c.x / CH);
    for (let k = c0 - 1; k <= c0 + 2; k++) {
      const ch = chunkContent(s.seed, s.difficulty, k, s.terrain);
      for (const o of ch.obstacles) {
        const sx = o.x - c.x;
        if (sx < -14 || sx > W + 14 || used[o.kind] >= PER_OBS || s.gone.includes(o.id)) continue;
        const box = OBS_BOX[o.kind];
        const wob = o.kind === 1 && !reducedMotion ? Math.sin(s.t * 3 + o.x) * 0.05 : 0;
        writeSprite(buf, SLOT_OBS + o.kind * PER_OBS + used[o.kind], sx, o.y - box / 2 + 0.8 - c.y, 1, wob);
        used[o.kind] += 1;
      }
      for (const p of ch.picks) {
        const sx = p.x - c.x;
        if (sx < -6 || sx > W + 6 || s.gone.includes(p.id)) continue;
        const tw = reducedMotion ? 0 : Math.sin(s.t * 4 + p.x * 0.3);
        if (p.gold && gold < GOLDS) {
          writeSprite(buf, SLOT_GOLD + gold, sx, p.y - c.y, 1 + tw * 0.08, tw * 0.15);
          gold += 1;
        } else if (!p.gold && flake < FLAKES) {
          writeSprite(buf, SLOT_FLAKE + flake, sx, p.y - c.y + tw * 0.6, 1, s.t * 1.2 + p.x);
          flake += 1;
        }
      }
    }
    for (let k = 0; k < 3; k++) for (let j = used[k]; j < PER_OBS; j++) hideSprite(buf, SLOT_OBS + k * PER_OBS + j);
    while (flake < FLAKES) { hideSprite(buf, SLOT_FLAKE + flake); flake += 1; }
    while (gold < GOLDS) { hideSprite(buf, SLOT_GOLD + gold); gold += 1; }

    // falling snow (drifts with the camera, a bit of wind)
    const sn = snow.current;
    for (let i = 0; i < SNOW_MAX; i++) {
      if (i >= snowCount) {
        hideSprite(buf, SLOT_SNOW + i);
        continue;
      }
      const f = sn[i];
      f.y += f.vy * dt * (reducedMotion ? 0.5 : 1);
      f.x += (-6 * f.depth + Math.sin(s.t * 1.3 + f.ph) * 3) * dt - dX * f.depth;
      if (f.y > H + 3) f.y = -3;
      if (f.x < -4) f.x += W + 8;
      if (f.x > W + 4) f.x -= W + 8;
      writeSprite(buf, SLOT_SNOW + i, f.x, f.y, f.size);
    }
    push();
  };

  useEffect(() => {
    pack(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (paused) hold.current = false;
  }, [paused]);

  const start = () => {
    if (started) return;
    setStarted(true);
    fx.play('go');
    juice.banner('¡A deslizarse! 🛷', { color: palette.sky });
  };
  const press = () => {
    if (!started) {
      start();
      return;
    }
    if (paused || sim.current.over) return;
    hold.current = true;
    latch.current = true;
  };
  const release = () => {
    hold.current = false;
  };

  /** World → juice layer coordinates (for popups). */
  const layer = (wx: number, wy: number) => field.toLayer(px(wx - cam.current.x), px(wy - cam.current.y));
  const fieldPx = (wx: number, wy: number) => ({ x: px(wx - cam.current.x), y: px(wy - cam.current.y) });

  useFixedLoop(started && !paused && !over, (dt) => {
    const s = sim.current;
    ticks.current += 1;
    if (s.over) {
      // the storm rolls over Pandi, who spins away in the snow
      s.stormX += stormSpeed(s) * 1.6 * dt;
      spin.current += dt * 7;
      pack(dt);
      return;
    }
    const holding = hold.current || latch.current;
    latch.current = false;
    step(s, dt, holding);

    if (s.events.length) {
      for (const e of s.events) {
        const p = fieldPx(e.x, e.y);
        switch (e.type) {
          case 'launch':
            fx.play('whoosh', { pitch: 0.85 + Math.min(0.5, (e.value ?? 0) / 400) });
            body.stretch(0.16);
            emitter.burst(p.x, p.y, { count: 7, colors: [palette.cream], speed: px(28), gravity: px(70), size: px(1.8), angle: -Math.PI * 0.75, spread: 1.1, life: 0.45 });
            break;
          case 'flipStart':
            fx.play('flip', { pitch: 1.2 });
            break;
          case 'land':
            fx.play('bump');
            body.squash(0.22);
            juice.comboReset();
            emitter.burst(p.x, p.y, { count: 8, colors: [palette.cream], speed: px(34), gravity: px(90), size: px(2), angle: -Math.PI / 2, spread: 2.4, life: 0.4 });
            break;
          case 'perfect': {
            const n = e.value ?? 1;
            fx.play(comboName(Math.min(5, n)));
            body.squash(0.14);
            juice.comboSet(n);
            emitter.ring(p.x, p.y - px(4), palette.sunshine, px(22));
            emitter.burst(p.x, p.y, { count: 10, colors: [palette.cream, palette.sunshine], speed: px(40), gravity: px(80), size: px(1.8), angle: -Math.PI / 2, spread: 2.6, life: 0.45 });
            const q = layer(e.x, e.y - 18);
            juice.popup(n > 1 ? `¡Perfecto x${n}!` : '¡Perfecto!', q.x, q.y, { color: palette.sunshine, big: n > 2, rise: 30 });
            if (n === 3 || n === 6 || n === 10) juice.banner(`¡${n} perfectos seguidos!`, { emoji: '🔥', color: palette.tangerine });
            setMood('love', 900);
            break;
          }
          case 'flip': {
            const n = e.value ?? 1;
            fx.play('levelup');
            fx.haptic('success');
            juice.banner(n > 1 ? `¡Voltereta x${n}! +${fmt(100 * n)}` : '¡Voltereta! +100', { emoji: '🤸', color: palette.bubblegum });
            emitter.sparkle(p.x, p.y - px(8), [palette.bubblegum, palette.sunshine]);
            juice.punch(0.03);
            break;
          }
          case 'bad': {
            fx.play('bad');
            fx.haptic('medium');
            juice.shake(8);
            juice.comboReset();
            body.hit(-1);
            emitter.burst(p.x, p.y, { count: 14, colors: [palette.cream], speed: px(50), gravity: px(110), size: px(2.4), angle: -Math.PI / 2, spread: 3, life: 0.5 });
            const q = layer(e.x, e.y - 16);
            juice.popup('¡Uy! Aterriza derechito', q.x, q.y, { color: palette.cream, rise: 24 });
            setMood('dizzy', 1100);
            break;
          }
          case 'star':
          case 'gold': {
            const gold = e.type === 'gold';
            const n = juice.comboHit();
            fx.play(gold ? 'star' : 'coin', { pitch: 1 + Math.min(0.5, n * 0.04) });
            emitter.sparkle(p.x, p.y, gold ? [palette.sunshine, palette.tangerine] : [palette.sky, palette.cream]);
            const q = layer(e.x, e.y);
            juice.popup(`+${e.value}`, q.x, q.y, { color: gold ? palette.sunshine : palette.sky, big: gold, rise: 26 });
            if (gold) setMood('wow', 700);
            break;
          }
          case 'bigair': {
            fx.play('whoosh', { pitch: 1.4 });
            const q = layer(e.x, e.y - 12);
            juice.popup('¡Vuelo alto! +50', q.x, q.y, { color: palette.cream, rise: 20 });
            setMood('wow', 900);
            break;
          }
          case 'ice': {
            fx.play('sparkle');
            emitter.burst(p.x, p.y, { count: 6, colors: [palette.sky, palette.cream], speed: px(30), gravity: 0, size: px(1.6), angle: Math.PI, spread: 1, life: 0.4 });
            const q = layer(e.x, e.y - 14);
            juice.popup('¡Hielo! 💨', q.x, q.y, { color: palette.sky, rise: 18 });
            break;
          }
          case 'crash': {
            fx.play('hit');
            fx.haptic('heavy');
            juice.shake(10);
            juice.hitStop(90);
            juice.comboReset();
            body.hit(-1);
            const colors = e.value === 0 ? [palette.grape, palette.cream] : e.value === 2 ? [palette.mint, palette.cream] : [palette.cream, palette.tangerine];
            emitter.burst(p.x, p.y, { count: 16, colors, speed: px(60), gravity: px(140), size: px(2.4), life: 0.6 });
            emitter.smoke(p.x, p.y);
            const q = layer(e.x, e.y - 10);
            juice.popup(e.value === 1 ? '¡Plaf! ⛄' : e.value === 2 ? '¡Ay, un pino! 🌲' : '¡Toc! 🪨', q.x, q.y, { color: palette.cream, rise: 22 });
            setMood('dizzy', 1000);
            break;
          }
          case 'checkpoint': {
            fx.play('levelup');
            fx.haptic('success');
            juice.punch(0.04);
            juice.banner(`¡Bandera! La tormenta se aleja +${String(e.value ?? 0).replace('.', ',')} s`, { emoji: '🚩', color: palette.mint });
            emitter.burst(p.x, p.y - px(20), { kind: 'confetti', count: 16, speed: px(50), gravity: px(80), life: 1 });
            setMood('brave', 900);
            break;
          }
          case 'near':
            fx.play('buzz');
            juice.banner('¡Ojo! Viene la tormenta, ¡más rápido!', { emoji: '🌨️', color: palette.sky });
            setMood('wow', 900);
            break;
          case 'over':
            fx.play('lose');
            fx.haptic('warning');
            juice.slowMo(1100, 0.35);
            juice.flash(palette.paper, 0.5);
            juice.comboReset();
            setMood('dizzy');
            setEnding(true);
            break;
        }
      }
      s.events.length = 0;
    }

    // snow spray behind the sled
    const sp = speedOf(s);
    const every = reducedMotion ? 8 : 3;
    if (s.onGround && sp > 45 && ticks.current % every === 0) {
      const p = fieldPx(s.x - 9 * Math.cos(s.ang), s.y - 9 * Math.sin(s.ang));
      emitter.burst(p.x, p.y, { count: 2, colors: s.onIce ? [palette.sky] : [palette.cream], speed: px(18 + sp * 0.12), gravity: px(70), size: px(1.5 + Math.min(1, sp / 200)), angle: Math.PI + s.ang - 0.55, spread: 0.7, life: 0.4 });
    }

    pack(dt);

    if (ticks.current % 6 === 0) {
      const hud: HudData = { score: finalScore(s), meters: meters(s), storm: Math.max(0, Math.floor(stormGap(s) / 10)), flag: Math.max(0, Math.ceil((nextFlagX(s) - s.x) / 10)) };
      const key = `${hud.score}|${hud.meters}|${hud.storm}|${hud.flag}`;
      if (key !== hudKey.current) {
        hudKey.current = key;
        stores.hud.set(hud);
      }
      stores.chunk.set(Math.floor(cam.current.x / CH));
      stores.phase.set(Math.round(skyPhase(s) * 20) / 20);
      const speedy = sp > 95;
      if (speedy !== stores.rider.get().speedy) stores.rider.set({ ...stores.rider.get(), speedy });
    }
  });

  useEffect(() => {
    if (!ending) return;
    const t = setTimeout(() => setOver(true), 1400);
    return () => clearTimeout(t);
  }, [ending]);

  useEffect(() => {
    if (!over) return;
    const s = sim.current;
    const score = finalScore(s);
    const stars = starsFor(score, 800, 2500, 6000);
    const picks = s.flakes + s.golds;
    const parts = [`Recorriste ${fmt(meters(s))} m`];
    if (s.flips) parts.push(`${fmt(s.flips)} ${s.flips === 1 ? 'voltereta' : 'volteretas'}`);
    if (s.perfects) parts.push(`${fmt(s.perfects)} ${s.perfects === 1 ? 'aterrizaje perfecto' : 'aterrizajes perfectos'}`);
    parts.push(`${fmt(picks)} ${picks === 1 ? 'copito' : 'copitos'}`);
    const summary = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}` : parts[0];
    const t = setTimeout(() => onFinish({ score, won: stars > 0, stars, summary }), 900);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over]);

  const isKey = (code: string) => code === 'Space' || UP_KEYS.includes(code) || DOWN_KEYS.includes(code);
  useWebKeys(
    (code) => {
      if (!isKey(code)) return false;
      press();
      return true;
    },
    (code) => {
      if (isKey(code)) release();
    },
  );

  return (
    <View style={{ flex: 1, gap: 10, paddingVertical: 8 }}>
      <Hud store={stores.hud} />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }} onLayout={stage.onLayout}>
        {scale > 0 && (
          <View ref={fieldRef} collapsable={false} onLayout={field.onLayout}>
            <Pressable onPressIn={press} onPressOut={release} accessibilityRole="button" accessibilityLabel="Mantén apretado para bajar con fuerza, suelta para saltar">
              <PlayField W={W} H={H} scale={scale} frame={frame} bg={theme.colors.surfaceAlt}>
                <SkyLayer phase={stores.phase} scale={scale} />
                <Strip frame={frame} scale={scale} factor={0.08} vfactor={0.15} top={-8} height={130}>
                  <FarRange scale={scale} />
                </Strip>
                <Strip frame={frame} scale={scale} factor={0.18} vfactor={0.25} top={-8} height={130}>
                  <MidRange scale={scale} />
                </Strip>
                <Strip frame={frame} scale={scale} factor={0.4} vfactor={0.4} top={-6} height={130}>
                  <Forest scale={scale} />
                </Strip>
                <WorldLayer frame={frame} scale={scale} chunk={stores.chunk} seed={setup.seed} difficulty={setup.difficulty} />
                {OBS_BOX.map((box, kind) =>
                  Array.from({ length: PER_OBS }, (_, i) => (
                    <Sprite key={`o${kind}-${i}`} frame={frame} slot={SLOT_OBS + kind * PER_OBS + i} size={box} scale={scale}>
                      {kind === 0 ? <RockArt size={px(box)} /> : kind === 1 ? <SnowmanArt size={px(box)} /> : <PineArt size={px(box)} />}
                    </Sprite>
                  )),
                )}
                <TintLayer phase={stores.phase} scale={scale} />
                {Array.from({ length: FLAKES }, (_, i) => (
                  <Sprite key={`f${i}`} frame={frame} slot={SLOT_FLAKE + i} size={6} scale={scale}>
                    <FlakeArt size={px(6)} />
                  </Sprite>
                ))}
                {Array.from({ length: GOLDS }, (_, i) => (
                  <Sprite key={`g${i}`} frame={frame} slot={SLOT_GOLD + i} size={9} scale={scale}>
                    <GoldArt size={px(9)} />
                  </Sprite>
                ))}
                <Sprite frame={frame} slot={SLOT_PANDI} size={RIDER} scale={scale}>
                  <RiderSprite store={stores.rider} px={px} body={body} />
                </Sprite>
                <ParticleLayer emitter={emitter} />
                <StormWall frame={frame} scale={scale} reducedMotion={reducedMotion} />
                {Array.from({ length: SNOW_MAX }, (_, i) => (
                  <Sprite key={`s${i}`} frame={frame} slot={SLOT_SNOW + i} size={2} scale={scale}>
                    <View style={{ width: px(1.3), height: px(1.3), borderRadius: px(1), backgroundColor: palette.paper, opacity: 0.85 }} />
                  </Sprite>
                ))}
                {started && <StormMeter frame={frame} flag={stores.hud} />}
              </PlayField>
            </Pressable>
            {!started && (
              <StartOverlay
                emoji="🛷"
                title="Trineo Loco"
                hint="Mantén apretado (o Espacio) en las bajadas y suelta en las subidas para volar. En el aire, toca rápido para dar una voltereta. ¡Que no te alcance la tormenta!"
                onStart={start}
              />
            )}
            {over && <FieldMessage emoji="🌨️" text="¡La tormenta alcanzó a Pandi!" />}
          </View>
        )}
      </View>
    </View>
  );
}

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  const k = size / RIDER;
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '14deg' }] }}>
        <Rider px={(u) => u * k} mood="happy" speedy />
      </View>
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'trineo',
  title: 'Trineo Loco',
  tagline: 'Vuela por los cerros nevados y escapa de la tormenta',
  emoji: '🛷',
  color: palette.sky,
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
    'Pandi baja solito en su trineo por cerros nevados sin fin.',
    'Mantén apretada la pantalla (o Espacio) en las bajadas: Pandi pesa más y agarra velocidad.',
    'Suelta en las subidas: con buena velocidad, ¡Pandi sale volando desde la cima! 🚀',
    'Aterriza en una bajada, derechito, para un aterrizaje perfecto ✨ que te da más velocidad.',
    'En el aire, toca rápido para dar una voltereta 🤸 (¡termínala antes de tocar la nieve!). Si mantienes apretado, bajas más rápido.',
    'Junta copitos ❄️ y estrellas ⭐. Los monos de nieve, las rocas y los pinos te frenan; el hielo te hace ir más rápido.',
    'La tormenta de nieve 🌨️ te sigue: pasa por las banderas 🚩 para alejarla. En Fácil va más lenta.',
  ],
  component: TrineoGame,
};
