/**
 * The "Batalla de Bichos" stage: plays back each shot's animation script (`state.show`), the camera,
 * explosions, bubbles and the world drawing.
 *
 * Performance: what moves every frame (camera, critters, shots, crates, plane, waves) is written by the loop to one
 * shared value (`WorldFrame`) and applied as transforms on the UI thread. React only renders when something appears,
 * disappears or changes its look (`ArenaView`, compared by `key`), explosions and pops are one-shot animations, and
 * the loop stops when nothing moves: thinking about a shot costs no battery.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, ZoomIn, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { Mood } from '../../characters';
import { juice } from '../../fx/juice';
import type { SfxName } from '../../fx/recipes';
import type { Fx, PlayerProfile } from '../../types';
import { BichoArt } from './bicho-art';
import { carve, FPS, groundAt, H, muzzle, OBJ_DEF, planeAltitude, teamHat, W, WEAPONS, type BatallaState, type Bicho, type BoomKind, type MapTheme, type Obj, type WeaponId } from './logic';
import { Backdrop, Deco, ObjSprite, Terrain, Water, WAVE_PX, type WorldFrame } from './scenery';
import { sayFunny } from './voice';

type S = BatallaState;

/** Critter size in world units. */
const SIZE = 32;
/** Web only: dragging the slingshot must not select text (not part of RN's ViewStyle types). */
const NO_SELECT = Platform.OS === 'web' ? ({ userSelect: 'none' } as unknown as ViewStyle) : null;

const BOOM_STYLE: Record<BoomKind, { color: string; bits: string[]; sfx: SfxName }> = {
  globo: { color: palette.sky, bits: ['💧', '💦'], sfx: 'splash' },
  sandia: { color: palette.bubblegum, bits: ['🍉', '🟢', '⚫'], sfx: 'chomp' },
  pastel: { color: palette.cream, bits: ['🍰', '☁️'], sfx: 'pop' },
  pelota: { color: palette.sunshine, bits: ['⭐', '✨'], sfx: 'hit' },
  cohete: { color: palette.grape, bits: ['🎉', '🎊', '✨'], sfx: 'power' },
  calcetines: { color: palette.mint, bits: ['🧦', '💨'], sfx: 'pop' },
  martillo: { color: palette.sunshine, bits: ['💥', '⭐'], sfx: 'bump' },
  puerta: { color: palette.grape, bits: ['✨', '🌀'], sfx: 'sparkle' },
  tablon: { color: palette.sunshine, bits: ['✨', '🔨'], sfx: 'bump' },
  pico: { color: '#C98B5B', bits: ['🪨', '💨'], sfx: 'bump' },
  tambor: { color: palette.tangerine, bits: ['💥', '🔥', '⭐'], sfx: 'hit' },
  mortero: { color: palette.bubblegum, bits: ['🍬', '🎊', '✨'], sfx: 'pop' },
  racimo: { color: palette.grape, bits: ['🍇', '💜'], sfx: 'chomp' },
  santa: { color: palette.sunshine, bits: ['🍍', '✨', '🌟', '🎶'], sfx: 'power' },
  vaca: { color: palette.cream, bits: ['🥛', '💥', '🐮'], sfx: 'hit' },
  puno: { color: palette.danger, bits: ['💥', '⭐'], sfx: 'bump' },
  bate: { color: palette.sunshine, bits: ['⚾', '💥'], sfx: 'bump' },
  banana: { color: palette.sunshine, bits: ['🍌', '💥', '⭐'], sfx: 'power' },
  oveja: { color: palette.cream, bits: ['🐑', '☁️', '💥'], sfx: 'hit' },
  superoveja: { color: palette.sky, bits: ['🐑', '⭐', '💥'], sfx: 'power' },
  abuelita: { color: palette.bubblegum, bits: ['👵', '💐', '💥'], sfx: 'hit' },
  burro: { color: '#A69B8F', bits: ['🪨', '💥', '🫏'], sfx: 'hit' },
  avion: { color: palette.tangerine, bits: ['💣', '💥'], sfx: 'hit' },
  terremoto: { color: '#C98B5B', bits: ['🪨', '💨'], sfx: 'bump' },
};
/** Booms that don't dig the ground. */
const NO_CARVE = new Set<BoomKind>(['martillo', 'puerta', 'tablon', 'puno', 'bate', 'terremoto']);
/** Shots drawn upright, facing where they go (walkers, planes, flying animals). */
const UPRIGHT = new Set(['🐄', '🐑', '👵', '✈️', '🫏']);
const WALKERS = new Set(['🐄', '🐑', '👵']);
/** The supply plane takes this long to cross the map. */
const PLANE_MS = 3200;
/** What the active critter holds for close-range gadgets. */
const HELD: Partial<Record<WeaponId, string>> = { pico: '⛏️', martillo: '🔨', puno: '🥊', bate: '🏏', vaca: '🐄', oveja: '🐑', abuelita: '👵', terremoto: '🫨' };

interface Play {
  key: number;
  start: number;
  prev: Bicho[];
  prevObjs: Obj[];
  booms: number;
  says: number;
  dmg: number;
  splash: number;
  done: boolean;
}
interface Fxs {
  booms: { at: number; x: number; y: number; r: number; k: BoomKind }[];
  pops: { at: number; id: number; v: number }[];
  bubbles: { at: number; id: number; s: string }[];
  splashes: { at: number; x: number }[];
  hurtAt: Record<number, number>;
  /** Emote hops (critter id → time). */
  hops: Record<number, number>;
}
type Pos = { b: Bicho; x: number; y: number; air: boolean };
/** A shot on screen: `i` is its index in the script. */
type Shot = { i: number; e: string; left: boolean; high: boolean };
/** How a critter looks right now. */
type Look = { hidden: boolean; napping: boolean; mood: Mood };

/** Mutable playback memory: touched only by effects and the loop, never read while rendering. */
interface Memory {
  state: S;
  stateKey: number | null;
  play: Play | null;
  /** Terrain being carved during a shot. */
  top: number[];
  /** Immutable copy of `top` handed to rendering (a new array whenever it changes). */
  topSnap: number[];
  topDirty: boolean;
  /** Grows with every new `topSnap`. */
  topVer: number;
  fx: Fxs;
  plane: { key: number; at: number } | null;
  disp: Record<number, { x: number; y: number }>;
  camX: number;
  moving: boolean;
  /** Last computed frame (smoothing depends on the elapsed time). */
  at: number;
}

/** Inputs from the latest render that the loop needs. */
interface Live {
  k: number;
  viewW: number;
  viewH: number;
  panX: number | null;
  fx: Fx;
  reducedMotion: boolean;
  voices: boolean;
  canAct: boolean;
}

/** What is on stage. Positions are not here: they travel in `WorldFrame`. */
interface ArenaView {
  /** Changes only when React has something new to draw. */
  key: string;
  playing: boolean;
  state: S;
  top: number[];
  looks: Look[];
  objs: Obj[];
  shots: Shot[];
  /** Per crate: not dropped yet, falling with its parachute, or on the ground. */
  crates: ('hidden' | 'air' | 'ground')[];
  plane: boolean;
  booms: Fxs['booms'];
  pops: Fxs['pops'];
  bubbles: Fxs['bubbles'];
  splashes: Fxs['splashes'];
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function pathPoint(pts: number[], f: number): [number, number] {
  const n = pts.length / 2;
  if (n === 0) return [0, 0];
  if (f <= 0) return [pts[0], pts[1]];
  if (f >= n - 1) return [pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]];
  const i = Math.floor(f);
  const t = f - i;
  return [lerp(pts[i * 2], pts[i * 2 + 2], t), lerp(pts[i * 2 + 1], pts[i * 2 + 3], t)];
}

function makeMemory(state: S): Memory {
  const top = state.top.slice();
  return { state, stateKey: null, play: null, top, topSnap: top.slice(), topDirty: false, topVer: 0, fx: { booms: [], pops: [], bubbles: [], splashes: [], hurtAt: {}, hops: {} }, plane: null, disp: {}, camX: 0, moving: false, at: 0 };
}

/** A new state arrived: start its shot playback, bubbles, plane, banners and sounds. */
function onState(m: Memory, state: S, live: Live) {
  if (m.stateKey === state.key) {
    m.state = state;
    return;
  }
  const first = m.stateKey === null;
  m.stateKey = state.key;
  const prev = first ? state : m.state;
  m.state = state;
  const fx = live.fx;
  const show = state.show;
  if (show && show.key !== m.play?.key) {
    m.play = { key: show.key, start: Date.now(), prev: prev === state ? state.bichos : prev.bichos, prevObjs: prev === state ? state.objs : prev.objs, booms: 0, says: 0, dmg: 0, splash: 0, done: false };
    m.top = (prev === state ? state.top : prev.top).slice();
    m.topDirty = true;
    if (show.shots.length) fx.play('whoosh', { pitch: 0.9 });
  } else if (!show || m.play?.done) {
    m.top = state.top.slice();
    m.topDirty = true;
  }
  // turn line
  const say = state.say;
  if (say && say.key !== prev.say?.key) {
    m.fx.bubbles = m.fx.bubbles.filter((x) => x.id !== say.id);
    m.fx.bubbles.push({ at: Date.now(), id: say.id, s: say.s });
    const b = state.bichos.find((x) => x.id === say.id);
    if (/[a-záéíóúñ]/i.test(say.s)) sayFunny(say.s, b?.team ?? 0, live.voices);
    if (say.emo) {
      m.fx.hops[say.id] = Date.now();
      fx.play('pop');
    }
  }
  if (state.plane && state.plane.key !== m.plane?.key) {
    m.plane = { key: state.plane.key, at: Date.now() };
    fx.play('whoosh', { pitch: 0.7 });
  }
  if (state.log && state.log !== prev.log) juice.banner(state.log, { color: palette.sunshine, at: 'top' });
  if (state.phase === 'aim' && prev.turnTeam !== state.turnTeam && live.canAct) fx.play('go');
}

/** Fires the script's events whose time has come and drops old effects. */
function step(m: Memory, t: number, live: Live) {
  const p = m.play;
  const st = m.state;
  const F = m.fx;
  const fx = live.fx;
  F.booms = F.booms.filter((b) => t - b.at < 900);
  F.pops = F.pops.filter((b) => t - b.at < 1300);
  F.bubbles = F.bubbles.filter((b) => t - b.at < 2200);
  F.splashes = F.splashes.filter((b) => t - b.at < 900);
  if (!p || p.done || !st.show || st.show.key !== p.key) return;
  const show = st.show;
  const f = ((t - p.start) / 1000) * FPS;
  while (p.booms < show.booms.length && show.booms[p.booms].t <= f) {
    const b = show.booms[p.booms];
    p.booms += 1;
    if (!NO_CARVE.has(b.k)) {
      carve(m.top, b.x, b.y, b.r);
      m.topDirty = true;
    }
    F.booms.push({ at: t, x: b.x, y: b.y, r: b.r, k: b.k });
    fx.play(BOOM_STYLE[b.k].sfx, { pitch: 0.9 + Math.random() * 0.25 });
    if (!live.reducedMotion && b.r > 14) juice.shake(Math.min(14, b.r / 3));
    fx.haptic(b.r > 25 ? 'heavy' : 'medium');
  }
  while (p.dmg < show.dmg.length && show.dmg[p.dmg].t <= f) {
    const d = show.dmg[p.dmg];
    p.dmg += 1;
    F.pops.push({ at: t, id: d.id, v: d.v });
    F.hurtAt[d.id] = t;
  }
  while (p.says < show.says.length && show.says[p.says].t <= f) {
    const s = show.says[p.says];
    p.says += 1;
    F.bubbles = F.bubbles.filter((b) => b.id !== s.id);
    F.bubbles.push({ at: t, id: s.id, s: s.s });
    const b = st.bichos.find((x) => x.id === s.id);
    sayFunny(s.s, b?.team ?? 0, live.voices);
  }
  while (p.splash < show.splash.length && show.splash[p.splash].t <= f) {
    const s = show.splash[p.splash];
    p.splash += 1;
    F.splashes.push({ at: t, x: s.x });
    fx.play('splash');
  }
  if (f >= show.len) {
    p.done = true;
    m.top = st.top.slice();
    m.topDirty = true;
  }
}

/** Is there anything to animate? */
function busy(m: Memory, t: number) {
  const F = m.fx;
  const playing = !!m.play && !m.play.done;
  const effects = F.booms.length + F.pops.length + F.bubbles.length + F.splashes.length > 0;
  const flying = !!m.plane && t - m.plane.at < PLANE_MS + 1500;
  return playing || effects || m.moving || flying;
}

/** Where everything is at time `t` (advances the walking and camera smoothing). */
function computeView(m: Memory, live: Live, t: number): { view: ArenaView; world: WorldFrame } {
  const state = m.state;
  const show = state.show;
  const play = m.play && !m.play.done && show?.key === m.play.key ? m.play : null;
  const frame = play ? ((t - play.start) / 1000) * FPS : 0;
  // same smoothing at any frame rate (the factors are per 25 ms)
  const steps = Math.min(4, Math.max(0, t - m.at) / 25);
  m.at = t;
  const walk = 1 - 0.6 ** steps;
  const follow = 1 - 0.82 ** steps;
  const posOf = (b: Bicho): Pos => {
    if (play && show) {
      const path = show.paths.find((x) => x.id === b.id);
      const prev = play.prev.find((x) => x.id === b.id) ?? b;
      if (!path || frame < path.t0) return { b, x: prev.x, y: prev.y, air: false };
      const [x, y] = pathPoint(path.pts, frame - path.t0);
      return { b, x, y, air: frame - path.t0 < path.pts.length / 2 - 1 };
    }
    // smooth walking
    let d = m.disp[b.id];
    if (d == null) {
      d = { x: b.x, y: b.y };
      m.disp[b.id] = d;
    }
    d.x = Math.abs(d.x - b.x) > 60 ? b.x : lerp(d.x, b.x, walk);
    d.y = Math.abs(d.y - b.y) > 60 ? b.y : lerp(d.y, b.y, walk);
    // settle exactly so the loop can stop
    if (Math.abs(d.x - b.x) < 0.1) d.x = b.x;
    if (Math.abs(d.y - b.y) < 0.1) d.y = b.y;
    return { b, x: d.x, y: d.y, air: false };
  };
  const positions = state.bichos.map(posOf);
  if (play) for (const p of positions) m.disp[p.b.id] = { x: p.x, y: p.y };
  let moving = positions.some((p) => p.x !== p.b.x || p.y !== p.b.y);
  // buildings: while a shot plays, the old ones until each is knocked down
  const objs = play && show ? play.prevObjs.filter((o) => !show.gone.some((g) => g.id === o.id && g.t <= frame)) : state.objs;
  const camY = H + 30 - live.viewH;
  const shots: Shot[] = [];
  const shotPos: number[] = [];
  let lastShot: number | null = null;
  if (play && show)
    show.shots.forEach((s, i) => {
      const f = frame - s.t0;
      const [x, y] = pathPoint(s.pts, f);
      shotPos.push(x, y, UPRIGHT.has(s.e) ? (WALKERS.has(s.e) ? (Math.round(f) % 2) * 2 : 0) : f * 25);
      if (f < 0 || f >= s.pts.length / 2) return;
      lastShot = x;
      shots.push({ i, e: s.e, left: s.pts.length > 2 && s.pts[s.pts.length - 2] < s.pts[0], high: y <= camY });
    });
  // camera
  const active = positions[state.active];
  let focus: number;
  if (lastShot !== null) focus = lastShot;
  else if (play && show?.paths.length) {
    const pth = show.paths[show.paths.length - 1];
    focus = pathPoint(pth.pts, frame - pth.t0)[0];
  } else focus = live.panX ?? active?.x ?? W / 2;
  const viewW = live.viewW;
  const wantX = viewW >= W ? (W - viewW) / 2 : clamp(focus - viewW / 2, 0, W - viewW);
  m.camX = Math.abs(m.camX - wantX) > viewW ? wantX : lerp(m.camX, wantX, follow);
  if (Math.abs(m.camX - wantX) < 0.3) m.camX = wantX;
  if (m.camX !== wantX) moving = true;
  m.moving = moving;
  if (m.topDirty) {
    m.topSnap = m.top.slice();
    m.topDirty = false;
    m.topVer++;
  }
  const F = m.fx;
  const looks = positions.map(({ b, y, air }): Look => {
    const napping = b.st === 'nap' && (!play || frame > (show?.len ?? 0) - FPS);
    const hurt = t - (F.hurtAt[b.id] ?? 0) < 1100;
    const isActive = b.id === state.active && (state.phase === 'aim' || state.phase === 'retreat');
    return {
      hidden: b.st === 'swim' && (!play || y >= state.water - 2),
      napping,
      mood: napping ? 'sleepy' : state.phase === 'over' && b.team === state.winner ? 'love' : hurt ? 'dizzy' : air ? 'wow' : isActive ? 'brave' : 'happy',
    };
  });
  const bichos: number[] = [];
  for (const { b, x, y } of positions) {
    const hopT = (t - (F.hops[b.id] ?? 0)) / 900;
    bichos.push(x, y - (hopT < 1 && !live.reducedMotion ? Math.abs(Math.sin(hopT * Math.PI * 2)) * 10 : 0));
  }
  // crates: released when the plane passes over them, then they float down with a parachute
  const pl = m.plane;
  const sp = state.plane;
  const crateY: number[] = [];
  const crates = state.crates.map((cr): ArenaView['crates'][number] => {
    crateY.push(cr.y);
    if (!cr.air || !pl || pl.key !== cr.air || !sp) return 'ground';
    const relT = ((sp.dir > 0 ? cr.x + 60 : W + 60 - cr.x) / (W + 120)) * PLANE_MS;
    const fall = t - pl.at - relT;
    if (fall < 0) return 'hidden';
    const y = planeAltitude(state.top) + 20 + (fall / 1000) * 150;
    if (y >= cr.y) return 'ground';
    m.moving = true;
    crateY[crateY.length - 1] = y;
    return 'air';
  });
  const planeT = pl ? (t - pl.at) / PLANE_MS : 1;
  const plane = !!sp && pl?.key === sp.key && planeT < 1;
  const key = [
    state.key,
    m.topVer,
    play ? 1 : 0,
    looks.map((l) => `${l.hidden ? 'h' : ''}${l.napping ? 'n' : ''}${l.mood}`).join(),
    objs.map((o) => o.id).join(),
    shots.map((s) => `${s.i}${s.high ? 'h' : ''}`).join(),
    crates.join(),
    plane ? 1 : 0,
    F.booms.map((b) => `${b.at}:${b.x}`).join(),
    F.pops.map((b) => `${b.at}:${b.id}`).join(),
    F.bubbles.map((b) => `${b.at}:${b.id}`).join(),
    F.splashes.map((b) => `${b.at}:${b.x}`).join(),
  ].join('|');
  return {
    view: { key, playing: !!play, state, top: m.topSnap, looks, objs, shots, crates, plane, booms: F.booms, pops: F.pops, bubbles: F.bubbles, splashes: F.splashes },
    world: { camX: m.camX, wave: ((t * 0.057) % WAVE_PX), bichos, shots: shotPos, crates: crateY, plane: sp && sp.dir < 0 ? W + 60 - planeT * (W + 120) : -60 + planeT * (W + 120) },
  };
}

// ───────────────────────── pieces ─────────────────────────

function Bubble({ text, color }: { text: string; color: string }) {
  return (
    <View
      style={{
        maxWidth: 170,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radius.sm,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: palette.cream,
        borderBottomLeftRadius: 2,
        boxShadow: `2px 2px 0px ${color}`,
      }}
    >
      <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
        {text}
      </Text>
    </View>
  );
}

/** Little props on the ground; only redrawn when the terrain changes. */
const Decos = memo(function Decos({ props, top, water, k, map }: { props: S['props']; top: number[]; water: number; k: number; map: MapTheme }) {
  return (
    <>
      {props.map((p, i) => {
        const gy = groundAt(top, p.x);
        if (gy >= water - 4) return null;
        return <Deco key={i} i={i} x={p.x} y={gy} k={k} map={map} />;
      })}
    </>
  );
});

/** One critter (memoized: idle critters don't redraw while others move). */
const BichoSprite = memo(function BichoSprite({
  world,
  index,
  id,
  name,
  hp,
  team,
  face,
  k,
  color,
  labelColor,
  mood,
  napping,
  arrow,
  held,
  heldFlip,
}: {
  world: SharedValue<WorldFrame>;
  index: number;
  id: number;
  name: string;
  hp: number;
  team: number;
  face: 1 | -1;
  k: number;
  color: string;
  labelColor: string;
  mood: Mood;
  napping: boolean;
  arrow: boolean;
  held: string | undefined;
  heldFlip: number;
}) {
  const size = SIZE * k;
  const place = useAnimatedStyle(() => {
    const b = world.value.bichos;
    return { transform: [{ translateX: (b[index * 2] ?? 0) * k - size / 2 }, { translateY: (b[index * 2 + 1] ?? 0) * k - size * 0.98 }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, alignItems: 'center', opacity: napping ? 0.75 : 1 }, place]}>
      {!napping && (
        <View style={{ position: 'absolute', top: -14 * Math.max(1, k), flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, borderRadius: 6, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: labelColor, minWidth: 36 }}>
          <Text style={{ fontSize: 9, lineHeight: 12, fontWeight: '800', color: palette.ink }} numberOfLines={1}>
            {name} {hp}
          </Text>
        </View>
      )}
      {arrow && <Text style={{ position: 'absolute', top: -34 * Math.max(1, k), fontSize: 16, lineHeight: 20 }}>🔻</Text>}
      <View style={{ transform: napping ? [{ rotate: '90deg' }] : [] }}>
        <BichoArt color={color} hat={teamHat(team)} mood={mood} face={face} size={size} uid={id} />
      </View>
      {napping && <Text style={{ position: 'absolute', top: -10, right: -6, fontSize: 14, lineHeight: 18 }}>💤</Text>}
      {!!held && <Text style={{ position: 'absolute', top: size * 0.3, left: face > 0 ? size * 0.85 : -size * 0.35, fontSize: 18, lineHeight: 22, transform: [{ scaleX: heldFlip }] }}>{held}</Text>}
    </Animated.View>
  );
});

/** The ground and everything on it: slides with the camera. */
function World({ world, k, camY, children }: { world: SharedValue<WorldFrame>; k: number; camY: number; children: ReactNode }) {
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: -world.value.camX * k }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: -camY * k, width: W * k, height: (H + 40) * k }, slide]}>
      {children}
    </Animated.View>
  );
}

const ShotSprite = memo(function ShotSprite({ world, shot, k }: { world: SharedValue<WorldFrame>; shot: Shot; k: number }) {
  const { i, e } = shot;
  const up = UPRIGHT.has(e);
  const lift = WALKERS.has(e) ? 0.35 : 0;
  const fs = (up ? 26 : 22) * k + 4;
  // emoji animals look left; the plane looks right
  const dir = e === '✈️' ? (shot.left ? -1 : 1) : shot.left ? 1 : -1;
  const place = useAnimatedStyle(() => {
    const s = world.value.shots;
    const x = (s[i * 3] ?? 0) * k - fs / 2;
    const y = (s[i * 3 + 1] ?? 0) * k - fs / 2;
    const a = s[i * 3 + 2] ?? 0;
    return { transform: up ? [{ translateX: x }, { translateY: y - fs * lift + a }, { scaleX: dir }] : [{ translateX: x }, { translateY: y }, { rotate: `${a}deg` }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, place]}>
      <Text style={{ fontSize: fs, lineHeight: fs * 1.15 }}>{e}</Text>
    </Animated.View>
  );
});

/** Points at a shot that left through the top. */
function HighMark({ world, i, k, stageW }: { world: SharedValue<WorldFrame>; i: number; k: number; stageW: number }) {
  const place = useAnimatedStyle(() => {
    const w = world.value;
    return { transform: [{ translateX: Math.max(2, Math.min(stageW - 24, ((w.shots[i * 3] ?? 0) - w.camX) * k - 10)) }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 2, left: 0 }, place]}>
      <Text style={{ fontSize: 18, lineHeight: 22 }}>⬆️</Text>
    </Animated.View>
  );
}

function FallingCrate({ world, i, x, k }: { world: SharedValue<WorldFrame>; i: number; x: number; k: number }) {
  const fs = 20 * k;
  const place = useAnimatedStyle(() => ({ transform: [{ translateY: (world.value.crates[i] ?? 0) * k - fs * 2.2 }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: x * k - fs / 2, top: 0, alignItems: 'center' }, place]}>
      <Text style={{ fontSize: fs, lineHeight: fs * 1.1 }}>🪂</Text>
      <Text style={{ fontSize: fs * 0.9, lineHeight: fs * 1.1, marginTop: -fs * 0.2 }}>📦</Text>
    </Animated.View>
  );
}

/** 0 → 1 once, on the UI thread. */
function useOnce(ms: number) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withTiming(1, { duration: ms, easing: Easing.linear });
  }, [t, ms]);
  return t;
}

function BoomBit({ t, e, ang, reach, fall }: { t: SharedValue<number>; e: string; ang: number; reach: number; fall: number }) {
  const style = useAnimatedStyle(() => {
    const d = reach * (0.3 + t.value * 1.6);
    return { opacity: 1 - t.value, transform: [{ translateX: Math.cos(ang) * d - 8 }, { translateY: Math.sin(ang) * d - 8 + t.value * t.value * fall }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}>
      <Text style={{ fontSize: 15, lineHeight: 18 }}>{e}</Text>
    </Animated.View>
  );
}

const Boom = memo(function Boom({ x, y, r, kind, k, reducedMotion }: { x: number; y: number; r: number; kind: BoomKind; k: number; reducedMotion: boolean }) {
  const t = useOnce(900);
  const bs = BOOM_STYLE[kind];
  const rr = (r + 10) * k * 1.3;
  const ring = useAnimatedStyle(() => ({ opacity: Math.max(0, 0.85 - t.value), transform: [{ scale: (0.4 + t.value * 0.9) / 1.3 }] }));
  const toc = useAnimatedStyle(() => ({ opacity: t.value < 0.7 ? 1 : 0 }));
  const bits = reducedMotion ? [] : bs.bits.concat(bs.bits);
  return (
    <View style={{ position: 'absolute', left: x * k, top: y * k }}>
      <Animated.View style={[{ position: 'absolute', left: -rr, top: -rr, width: rr * 2, height: rr * 2, borderRadius: rr, borderWidth: 3, borderColor: palette.ink, backgroundColor: bs.color }, ring]} />
      {bits.map((e, j) => (
        <BoomBit key={j} t={t} e={e} ang={(j / bits.length) * Math.PI * 2 + x} reach={(r + 6) * k} fall={40 * k} />
      ))}
      {kind === 'martillo' && (
        <Animated.View style={[{ position: 'absolute', left: -20, top: -34, width: 70 }, toc]}>
          <Text style={{ fontSize: 18, lineHeight: 22, fontWeight: '900', color: palette.ink }}>¡TOC!</Text>
        </Animated.View>
      )}
    </View>
  );
});

const Splash = memo(function Splash({ x, y }: { x: number; y: number }) {
  const t = useOnce(900);
  const style = useAnimatedStyle(() => ({ opacity: 1 - t.value, transform: [{ translateY: -t.value * 20 }] }));
  return (
    <Animated.View style={[{ position: 'absolute', left: x - 16, top: y - 30 }, style]}>
      <Text style={{ fontSize: 28, lineHeight: 32 }}>💦</Text>
    </Animated.View>
  );
});

/** "-25" floating up from a critter. */
const DamagePop = memo(function DamagePop({ world, index, v, k }: { world: SharedValue<WorldFrame>; index: number; v: number; k: number }) {
  const t = useOnce(1300);
  const style = useAnimatedStyle(() => {
    const b = world.value.bichos;
    return { opacity: 1 - t.value * t.value, transform: [{ translateX: (b[index * 2] ?? 0) * k - 14 }, { translateY: ((b[index * 2 + 1] ?? 0) - 46) * k - t.value * 40 }] };
  });
  return (
    <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: 60 }, style]}>
      <Text style={{ fontSize: 18, lineHeight: 22, fontWeight: '900', color: palette.danger }}>-{v}</Text>
    </Animated.View>
  );
});

/** A speech bubble that follows its critter without leaving the screen. */
function FollowBubble({ world, index, k, camY, stageW, stageH, children }: { world: SharedValue<WorldFrame>; index: number; k: number; camY: number; stageW: number; stageH: number; children: ReactNode }) {
  const place = useAnimatedStyle(() => {
    const w = world.value;
    const x = ((w.bichos[index * 2] ?? 0) - w.camX) * k - 20;
    const y = ((w.bichos[index * 2 + 1] ?? 0) - 52 - camY) * k - 30;
    return { transform: [{ translateX: Math.max(4, Math.min(stageW - 174, x)) }, { translateY: Math.max(4, Math.min(stageH - 40, y)) }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0 }, place]}>
      {children}
    </Animated.View>
  );
}

/** Aim preview dots, the 🎯 and the target markers (world coords). */
function AimMarks({ k, me, canThrow, aimA, aimP, target, weapon, preview }: { k: number; me: Bicho | undefined; canThrow: boolean; aimA: number; aimP: number; target: { x: number; y: number } | null; weapon: WeaponId; preview: { x: number; y: number }[] }) {
  const wdef = WEAPONS[weapon];
  let sling: ReactNode = null;
  if (canThrow && me && wdef.aim === 'throw') {
    const rad = (aimA * Math.PI) / 180;
    const d = 34 + aimP * 0.55;
    const o = muzzle(me, aimA);
    const cx = (o.x + Math.cos(rad) * d) * k;
    const cy = (o.y - Math.sin(rad) * d) * k;
    sling = (
      <>
        {[0.25, 0.5, 0.75].map((f) => (
          <View key={f} style={{ position: 'absolute', left: (o.x + Math.cos(rad) * d * f) * k - 2.5, top: (o.y - Math.sin(rad) * d * f) * k - 2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: palette.ink, opacity: 0.6 }} />
        ))}
        <Text style={{ position: 'absolute', left: cx - 13, top: cy - 15, fontSize: 24, lineHeight: 30 }}>🎯</Text>
      </>
    );
  }
  return (
    <>
      {preview.map((p, i) => (
        <View key={i} style={{ position: 'absolute', left: p.x * k - 3, top: p.y * k - 3, width: 6, height: 6, borderRadius: 3, backgroundColor: palette.cream, borderWidth: 1.5, borderColor: palette.ink, opacity: 1 - i / (preview.length + 2) }} />
      ))}
      {sling}
      {canThrow && target && wdef.aim === 'target' && weapon !== 'tablon' && (
        <Text style={{ position: 'absolute', left: target.x * k - 14, top: target.y * k - 18, fontSize: 26, lineHeight: 32 }}>{weapon === 'puerta' ? '🌀' : '🎯'}</Text>
      )}
      {canThrow && target && weapon === 'tablon' && (
        <View style={{ position: 'absolute', left: (target.x - OBJ_DEF.tablon.w / 2) * k, top: target.y * k, width: OBJ_DEF.tablon.w * k, height: OBJ_DEF.tablon.h * k, borderRadius: 3, borderWidth: 2, borderStyle: 'dashed', borderColor: palette.ink, backgroundColor: 'rgba(201,139,91,0.5)' }} />
      )}
    </>
  );
}

// ───────────────────────── arena ─────────────────────────

export function Arena({
  state,
  players,
  canAct,
  fx,
  reducedMotion,
  paused,
  voices,
  map,
  k,
  viewW,
  viewH,
  stageW,
  stageH,
  stageReady,
  onStageLayout,
  panX,
  onPlaying,
  me,
  canThrow,
  aimA,
  aimP,
  target,
  weapon,
  preview,
  onAimAt,
  children,
}: {
  state: S;
  players: PlayerProfile[];
  canAct: boolean;
  fx: Fx;
  reducedMotion: boolean;
  paused: boolean;
  voices: boolean;
  map: MapTheme;
  k: number;
  viewW: number;
  viewH: number;
  stageW: number;
  stageH: number;
  stageReady: boolean;
  onStageLayout: (e: LayoutChangeEvent) => void;
  panX: number | null;
  onPlaying: (playing: boolean) => void;
  me: Bicho | undefined;
  canThrow: boolean;
  aimA: number;
  aimP: number;
  target: { x: number; y: number } | null;
  weapon: WeaponId;
  preview: { x: number; y: number }[];
  onAimAt: (w: { x: number; y: number }) => void;
  children?: ReactNode;
}) {
  const { theme } = useTheme();
  const [init] = useState(() => {
    const m = makeMemory(state);
    return { m, ...computeView(m, { k, viewW, viewH, panX, fx, reducedMotion, voices, canAct }, Date.now()) };
  });
  const mem = useRef(init.m);
  const live = useRef<Live>({ k, viewW, viewH, panX, fx, reducedMotion, voices, canAct });
  const [view, setView] = useState<ArenaView>(init.view);
  const world = useSharedValue<WorldFrame>(init.world);
  const drawn = useRef(init.view.key);

  /** Moves everything to time `t`; React only hears about it when there is something new to draw. */
  const draw = (t: number, force: boolean) => {
    const next = computeView(mem.current, live.current, t);
    world.value = next.world;
    if (!force && next.view.key === drawn.current) return;
    drawn.current = next.view.key;
    setView(next.view);
  };

  useLayoutEffect(() => {
    live.current = { k, viewW, viewH, panX, fx, reducedMotion, voices, canAct };
  });

  // a new state: start its playback and redraw right away (before paint)
  useLayoutEffect(() => {
    onState(mem.current, state, live.current);
    draw(Date.now(), true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  useLayoutEffect(() => {
    onPlaying(view.playing);
  }, [onPlaying, view.playing]);

  // animation loop: runs while something moves and stops by itself. A new state, "look around" or a new size wake it up.
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    const loop = () => {
      const t = Date.now();
      const m = mem.current;
      step(m, t, live.current);
      draw(t, false);
      if (busy(m, t)) raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, state, k, viewW, viewH, panX]);

  const { looks, shots } = view;
  const st = view.state;
  const play = view.playing;
  const camY = H + 30 - viewH;
  const sy = (y: number) => (y - camY) * k;
  const retreat = st.phase === 'retreat';

  // drag to aim (world coords); the touch layer is under the overlays, so their buttons don't aim
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    enabled: canThrow,
    onBegin: (e) => onAimAt({ x: e.x / k + mem.current.camX, y: e.y / k + camY }),
    onUpdate: (e) => onAimAt({ x: e.x / k + mem.current.camX, y: e.y / k + camY }),
  });

  return (
    <View onLayout={onStageLayout} style={[{ flex: 1, minHeight: 220, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, overflow: 'hidden' }, NO_SELECT]}>
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
          {stageReady && <Backdrop map={map} seed={st.seed % 9973} world={world} k={k} width={stageW} height={stageH} />}
          {stageReady && (
            <World world={world} k={k} camY={camY}>
              {/* little props behind */}
              <Decos props={st.props} top={view.top} water={st.water} k={k} map={map} />
              <Terrain top={view.top} k={k} map={map} water={st.water} ver={0} />
              {view.objs.map((o) => (
                <ObjSprite key={o.id} o={o} k={k} map={map} />
              ))}
              {/* crates */}
              {st.crates.map((cr, i) => {
                const fs = 20 * k;
                if (view.crates[i] === 'hidden') return null;
                if (view.crates[i] === 'air') return <FallingCrate key={`${cr.id}-air`} world={world} i={i} x={cr.x} k={k} />;
                return (
                  <Animated.View key={cr.id} entering={reducedMotion ? undefined : ZoomIn} style={{ position: 'absolute', left: cr.x * k - fs / 2, top: cr.y * k - fs * 1.15 }}>
                    <Text style={{ fontSize: fs, lineHeight: fs * 1.2 }}>{cr.kind === 'vida' ? '💖' : cr.air ? '📦' : '🎁'}</Text>
                  </Animated.View>
                );
              })}
              {/* supply plane */}
              {st.plane && view.plane && <Plane world={world} dir={st.plane.dir} alt={planeAltitude(st.top)} k={k} />}
              {/* aim preview */}
              <AimMarks k={k} me={me} canThrow={canThrow} aimA={aimA} aimP={aimP} target={target} weapon={weapon} preview={preview} />
              {/* critters */}
              {st.bichos.map((b, i) => {
                const look = looks[i];
                if (!look || look.hidden) return null;
                const isActive = b.id === st.active && (st.phase === 'aim' || retreat);
                const p = players[b.team];
                const held = isActive && canThrow ? HELD[weapon] : undefined;
                return (
                  <BichoSprite
                    key={b.id}
                    world={world}
                    index={i}
                    id={b.id}
                    name={b.name}
                    hp={b.hp}
                    team={b.team}
                    face={b.face}
                    k={k}
                    color={p?.color ?? palette.tangerine}
                    labelColor={p?.color ?? palette.cream}
                    mood={look.mood}
                    napping={look.napping}
                    arrow={isActive && !play}
                    held={held}
                    heldFlip={weapon === 'vaca' ? -b.face : 1}
                  />
                );
              })}
              {/* shots */}
              {shots.map((s) => (
                <ShotSprite key={s.i} world={world} shot={s} k={k} />
              ))}
              {/* booms */}
              {view.booms.map((b) => (
                <Boom key={`b${b.at}-${b.x}-${b.y}`} x={b.x} y={b.y} r={b.r} kind={b.k} k={k} reducedMotion={reducedMotion} />
              ))}
              {view.splashes.map((s) => (
                <Splash key={`s${s.at}-${s.x}`} x={s.x * k} y={st.water * k} />
              ))}
              {/* damage pops */}
              {view.pops.map((d, i) => {
                const index = st.bichos.findIndex((b) => b.id === d.id);
                return index < 0 ? null : <DamagePop key={`d${d.at}-${d.id}-${i}`} world={world} index={index} v={d.v} k={k} />;
              })}
            </World>
          )}
          {/* water (screen-wide, in front) */}
          {stageReady && <Water y={sy(st.water)} width={stageW} height={stageH} color={map.water} lava={st.map === 'volcan'} world={world} k={k} />}
          {/* speech bubbles (screen space, on top of the water) */}
          {stageReady &&
            view.bubbles.map((b) => {
              const index = st.bichos.findIndex((x) => x.id === b.id);
              if (index < 0) return null;
              return (
                <FollowBubble key={`${b.at}-${b.id}`} world={world} index={index} k={k} camY={camY} stageW={stageW} stageH={stageH}>
                  <Animated.View entering={reducedMotion ? undefined : ZoomIn.duration(160)}>
                    <Bubble text={b.s} color={players[st.bichos[index].team]?.color ?? palette.sunshine} />
                  </Animated.View>
                </FollowBubble>
              );
            })}
          {/* off-screen shot indicator */}
          {shots.map((s) => (s.high ? <HighMark key={`o${s.i}`} world={world} i={s.i} k={k} stageW={stageW} /> : null))}
        </View>
      </GestureDetector>
      {children}
    </View>
  );
}

function Plane({ world, dir, alt, k }: { world: SharedValue<WorldFrame>; dir: number; alt: number; k: number }) {
  const fs = 34 * k + 6;
  const fly = useAnimatedStyle(() => ({ transform: [{ translateX: world.value.plane * k - fs / 2 }, { scaleX: dir }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: (alt - 20) * k, flexDirection: 'row', alignItems: 'center' }, fly]}>
      <Text style={{ fontSize: fs * 0.45, lineHeight: fs * 0.6, opacity: 0.7 }}>💨</Text>
      <Text style={{ fontSize: fs, lineHeight: fs * 1.15 }}>✈️</Text>
    </Animated.View>
  );
}
