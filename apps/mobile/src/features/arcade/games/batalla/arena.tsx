/**
 * The "Batalla de Bichos" stage: plays back each shot's animation script (`state.show`), the camera,
 * explosions, bubbles and the world drawing.
 *
 * Performance: everything that changes with time lives in a mutable `Memory` that only the loop and
 * effects touch. Each tick (~40 fps while something moves, ~4 fps otherwise) the loop builds an
 * immutable `ArenaView` snapshot and puts it in state, so only this component re-renders; the heavy
 * pieces (terrain, buildings, decos, critter art) are memoized and skip unless what they draw changed.
 */
import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, View, type LayoutChangeEvent, type ViewStyle } from 'react-native';
import { GestureDetector, usePanGesture } from 'react-native-gesture-handler';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { Mood } from '../../characters';
import { juice } from '../../fx/juice';
import type { SfxName } from '../../fx/recipes';
import type { Fx, PlayerProfile } from '../../types';
import { BichoArt } from './bicho-art';
import { carve, FPS, groundAt, H, muzzle, OBJ_DEF, planeAltitude, teamHat, W, WEAPONS, type BatallaState, type Bicho, type BoomKind, type MapTheme, type Obj, type WeaponId } from './logic';
import { Backdrop, Deco, ObjSprite, Terrain, Water } from './scenery';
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
type Shot = { e: string; f: number; pts: number[] };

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
  fx: Fxs;
  plane: { key: number; at: number } | null;
  disp: Record<number, { x: number; y: number }>;
  camX: number;
  moving: boolean;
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

/** What one frame draws. */
interface ArenaView {
  now: number;
  frame: number;
  playing: boolean;
  state: S;
  top: number[];
  positions: Pos[];
  objs: Obj[];
  shots: Shot[];
  camX: number;
  booms: Fxs['booms'];
  pops: Fxs['pops'];
  bubbles: Fxs['bubbles'];
  splashes: Fxs['splashes'];
  hurtAt: Record<number, number>;
  hops: Record<number, number>;
  plane: { key: number; at: number } | null;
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
  return { state, stateKey: null, play: null, top, topSnap: top.slice(), topDirty: false, fx: { booms: [], pops: [], bubbles: [], splashes: [], hurtAt: {}, hops: {} }, plane: null, disp: {}, camX: 0, moving: false };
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

/** Should the loop run fast (~40 fps)? */
function busy(m: Memory, t: number) {
  const F = m.fx;
  const playing = !!m.play && !m.play.done;
  const effects = F.booms.length + F.pops.length + F.bubbles.length + F.splashes.length > 0;
  const flying = !!m.plane && t - m.plane.at < PLANE_MS + 1500;
  return playing || effects || m.moving || flying;
}

/** Where everything is at time `t` (advances the walking and camera smoothing). */
function computeView(m: Memory, live: Live, t: number): ArenaView {
  const state = m.state;
  const show = state.show;
  const play = m.play && !m.play.done && show?.key === m.play.key ? m.play : null;
  const frame = play ? ((t - play.start) / 1000) * FPS : 0;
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
    d.x = Math.abs(d.x - b.x) > 60 ? b.x : lerp(d.x, b.x, 0.4);
    d.y = Math.abs(d.y - b.y) > 60 ? b.y : lerp(d.y, b.y, 0.4);
    // settle exactly so idle critters stop redrawing
    if (Math.abs(d.x - b.x) < 0.01) d.x = b.x;
    if (Math.abs(d.y - b.y) < 0.01) d.y = b.y;
    return { b, x: d.x, y: d.y, air: false };
  };
  const positions = state.bichos.map(posOf);
  if (play) for (const p of positions) m.disp[p.b.id] = { x: p.x, y: p.y };
  let moving = positions.some((p) => Math.abs(p.x - p.b.x) > 0.5 || Math.abs(p.y - p.b.y) > 0.5);
  // buildings: while a shot plays, the old ones until each is knocked down
  const objs = play && show ? play.prevObjs.filter((o) => !show.gone.some((g) => g.id === o.id && g.t <= frame)) : state.objs;
  const shots = play && show ? show.shots.map((s) => ({ e: s.e, f: frame - s.t0, pts: s.pts })).filter((s) => s.f >= 0 && s.f < s.pts.length / 2) : [];
  // camera
  const active = positions[state.active];
  let focus: number;
  if (shots.length) focus = pathPoint(shots[shots.length - 1].pts, shots[shots.length - 1].f)[0];
  else if (play && show?.paths.length) {
    const pth = show.paths[show.paths.length - 1];
    focus = pathPoint(pth.pts, frame - pth.t0)[0];
  } else focus = live.panX ?? active?.x ?? W / 2;
  const viewW = live.viewW;
  const wantX = viewW >= W ? (W - viewW) / 2 : clamp(focus - viewW / 2, 0, W - viewW);
  m.camX = Math.abs(m.camX - wantX) > viewW ? wantX : lerp(m.camX, wantX, 0.18);
  if (Math.abs(m.camX - wantX) > 1) moving = true;
  m.moving = moving;
  if (m.topDirty) {
    m.topSnap = m.top.slice();
    m.topDirty = false;
  }
  const F = m.fx;
  return {
    now: t,
    frame,
    playing: !!play,
    state,
    top: m.topSnap,
    positions,
    objs,
    shots,
    camX: m.camX,
    booms: F.booms.slice(),
    pops: F.pops.slice(),
    bubbles: F.bubbles.slice(),
    splashes: F.splashes.slice(),
    hurtAt: { ...F.hurtAt },
    hops: { ...F.hops },
    plane: m.plane,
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
  id,
  name,
  hp,
  team,
  face,
  x,
  y,
  k,
  color,
  labelColor,
  mood,
  hop,
  napping,
  arrow,
  held,
  heldFlip,
}: {
  id: number;
  name: string;
  hp: number;
  team: number;
  face: 1 | -1;
  x: number;
  y: number;
  k: number;
  color: string;
  labelColor: string;
  mood: Mood;
  hop: number;
  napping: boolean;
  arrow: boolean;
  held: string | undefined;
  heldFlip: number;
}) {
  const size = SIZE * k;
  return (
    <View style={{ position: 'absolute', left: x * k - size / 2, top: y * k - size * 0.98 - hop, width: size, alignItems: 'center', opacity: napping ? 0.75 : 1 }}>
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
    </View>
  );
});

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
    return { m, view: computeView(m, { k, viewW, viewH, panX, fx, reducedMotion, voices, canAct }, Date.now()) };
  });
  const mem = useRef(init.m);
  const live = useRef<Live>({ k, viewW, viewH, panX, fx, reducedMotion, voices, canAct });
  const [view, setView] = useState<ArenaView>(init.view);

  useLayoutEffect(() => {
    live.current = { k, viewW, viewH, panX, fx, reducedMotion, voices, canAct };
  });

  // a new state: start its playback and redraw right away (before paint)
  useLayoutEffect(() => {
    onState(mem.current, state, live.current);
    setView(computeView(mem.current, live.current, Date.now()));
  }, [state]);

  // the camera reacts at once to "look around" and to size changes
  useLayoutEffect(() => {
    setView(computeView(mem.current, live.current, Date.now()));
  }, [k, viewW, viewH, panX]);

  useLayoutEffect(() => {
    onPlaying(view.playing);
  }, [onPlaying, view.playing]);

  // animation loop (~40 fps while something moves, ~4 fps otherwise)
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = 0;
    const loop = () => {
      const t = Date.now();
      const m = mem.current;
      const gap = busy(m, t) ? 25 : 250;
      if (t - last >= gap) {
        last = t;
        step(m, t, live.current);
        setView(computeView(m, live.current, t));
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [paused]);

  const { now, frame, positions, shots, camX } = view;
  const st = view.state;
  const play = view.playing;
  const camY = H + 30 - viewH;
  const sx = (x: number) => (x - camX) * k;
  const sy = (y: number) => (y - camY) * k;
  const retreat = st.phase === 'retreat';

  // drag to aim (world coords); the touch layer is under the overlays, so their buttons don't aim
  const pan = usePanGesture({
    runOnJS: true,
    minDistance: 0,
    enabled: canThrow,
    onBegin: (e) => onAimAt({ x: e.x / k + camX, y: e.y / k + camY }),
    onUpdate: (e) => onAimAt({ x: e.x / k + camX, y: e.y / k + camY }),
  });

  return (
    <View onLayout={onStageLayout} style={[{ flex: 1, minHeight: 220, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, overflow: 'hidden' }, NO_SELECT]}>
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }}>
          {stageReady && <Backdrop map={map} seed={st.seed % 9973} camX={Math.round(camX)} k={k} width={stageW} height={stageH} />}
          {stageReady && (
            <View pointerEvents="none" style={{ position: 'absolute', left: -camX * k, top: -camY * k, width: W * k, height: (H + 40) * k }}>
              {/* little props behind */}
              <Decos props={st.props} top={view.top} water={st.water} k={k} map={map} />
              <Terrain top={view.top} k={k} map={map} water={st.water} ver={0} />
              {view.objs.map((o) => (
                <ObjSprite key={o.id} o={o} k={k} map={map} />
              ))}
              {/* crates */}
              {st.crates.map((cr) => {
                const fs = 20 * k;
                const pl = view.plane;
                if (cr.air && pl && pl.key === cr.air && st.plane) {
                  // released when the plane passes over it, then floats down with a parachute
                  const t = (now - pl.at) / PLANE_MS;
                  const px = st.plane.dir > 0 ? -60 + t * (W + 120) : W + 60 - t * (W + 120);
                  const passed = st.plane.dir > 0 ? px >= cr.x : px <= cr.x;
                  if (!passed) return null;
                  const relT = ((st.plane.dir > 0 ? cr.x + 60 : W + 60 - cr.x) / (W + 120)) * PLANE_MS;
                  const y = Math.min(cr.y, planeAltitude(st.top) + 20 + ((now - pl.at - relT) / 1000) * 150);
                  if (y < cr.y) {
                    return (
                      <View key={cr.id} style={{ position: 'absolute', left: cr.x * k - fs / 2, top: y * k - fs * 2.2, alignItems: 'center' }}>
                        <Text style={{ fontSize: fs, lineHeight: fs * 1.1 }}>🪂</Text>
                        <Text style={{ fontSize: fs * 0.9, lineHeight: fs * 1.1, marginTop: -fs * 0.2 }}>📦</Text>
                      </View>
                    );
                  }
                }
                return (
                  <Animated.View key={cr.id} entering={reducedMotion ? undefined : ZoomIn} style={{ position: 'absolute', left: cr.x * k - fs / 2, top: cr.y * k - fs * 1.15 }}>
                    <Text style={{ fontSize: fs, lineHeight: fs * 1.2 }}>{cr.kind === 'vida' ? '💖' : cr.air ? '📦' : '🎁'}</Text>
                  </Animated.View>
                );
              })}
              {/* supply plane */}
              {st.plane && view.plane?.key === st.plane.key && now - view.plane.at < PLANE_MS && <Plane t={(now - view.plane.at) / PLANE_MS} dir={st.plane.dir} alt={planeAltitude(st.top)} k={k} />}
              {/* aim preview */}
              <AimMarks k={k} me={me} canThrow={canThrow} aimA={aimA} aimP={aimP} target={target} weapon={weapon} preview={preview} />
              {/* critters */}
              {positions.map(({ b, x, y, air }) => {
                if (b.st === 'swim' && !play) return null;
                if (b.st === 'swim' && play && y >= st.water - 2) return null;
                const napping = b.st === 'nap' && (!play || frame > (st.show?.len ?? 0) - FPS);
                const hurt = now - (view.hurtAt[b.id] ?? 0) < 1100;
                const isActive = b.id === st.active && (st.phase === 'aim' || retreat);
                const mood: Mood = napping ? 'sleepy' : st.phase === 'over' && b.team === st.winner ? 'love' : hurt ? 'dizzy' : air ? 'wow' : isActive ? 'brave' : 'happy';
                const p = players[b.team];
                const hopT = (now - (view.hops[b.id] ?? 0)) / 900;
                const hop = hopT < 1 && !reducedMotion ? Math.abs(Math.sin(hopT * Math.PI * 2)) * 10 * k : 0;
                const held = isActive && canThrow ? HELD[weapon] : undefined;
                return (
                  <BichoSprite
                    key={b.id}
                    id={b.id}
                    name={b.name}
                    hp={b.hp}
                    team={b.team}
                    face={b.face}
                    x={x}
                    y={y}
                    k={k}
                    color={p?.color ?? palette.tangerine}
                    labelColor={p?.color ?? palette.cream}
                    mood={mood}
                    hop={hop}
                    napping={napping}
                    arrow={isActive && !play}
                    held={held}
                    heldFlip={weapon === 'vaca' ? -b.face : 1}
                  />
                );
              })}
              {/* shots */}
              {shots.map((s, i) => {
                const [x, y] = pathPoint(s.pts, s.f);
                const up = UPRIGHT.has(s.e);
                const walker = WALKERS.has(s.e);
                const fs = (up ? 26 : 22) * k + 4;
                const goesLeft = s.pts.length > 2 && s.pts[s.pts.length - 2] < s.pts[0];
                // emoji animals look left; the plane looks right
                const dir = s.e === '✈️' ? (goesLeft ? -1 : 1) : goesLeft ? 1 : -1;
                const tr = up ? [{ scaleX: dir }, { translateY: walker ? -fs * 0.35 + (Math.round(s.f) % 2) * 2 : 0 }] : [{ rotate: `${Math.round(s.f * 25)}deg` }];
                return (
                  <Text key={i} style={{ position: 'absolute', left: x * k - fs / 2, top: y * k - fs / 2, fontSize: fs, lineHeight: fs * 1.15, transform: tr }}>
                    {s.e}
                  </Text>
                );
              })}
              {/* booms */}
              {view.booms.map((b, i) => {
                const t = (now - b.at) / 900;
                const bs = BOOM_STYLE[b.k];
                const rr = (b.r + 10) * k * (0.4 + t * 0.9);
                return (
                  <View key={`b${i}`} style={{ position: 'absolute', left: b.x * k, top: b.y * k }}>
                    <View style={{ position: 'absolute', left: -rr, top: -rr, width: rr * 2, height: rr * 2, borderRadius: rr, borderWidth: 3, borderColor: palette.ink, backgroundColor: bs.color, opacity: Math.max(0, 0.85 - t) }} />
                    {!reducedMotion &&
                      bs.bits.concat(bs.bits).map((e, j, all) => {
                        const ang = (j / all.length) * Math.PI * 2 + b.x;
                        const d = (b.r + 6) * k * (0.3 + t * 1.6);
                        return (
                          <Text key={j} style={{ position: 'absolute', left: Math.cos(ang) * d - 8, top: Math.sin(ang) * d - 8 + t * t * 40 * k, fontSize: 15, lineHeight: 18, opacity: Math.max(0, 1 - t) }}>
                            {e}
                          </Text>
                        );
                      })}
                    {b.k === 'martillo' && t < 0.7 && <Text style={{ position: 'absolute', left: -20, top: -34, fontSize: 18, lineHeight: 22, fontWeight: '900', color: palette.ink }}>¡TOC!</Text>}
                  </View>
                );
              })}
              {view.splashes.map((s, i) => {
                const t = (now - s.at) / 900;
                return (
                  <Text key={`s${i}`} style={{ position: 'absolute', left: s.x * k - 16, top: st.water * k - 30 - t * 20, fontSize: 28, lineHeight: 32, opacity: 1 - t }}>
                    💦
                  </Text>
                );
              })}
              {/* damage pops */}
              {view.pops.map((d, i) => {
                const pos = positions.find((p) => p.b.id === d.id);
                if (!pos) return null;
                const t = (now - d.at) / 1300;
                return (
                  <Text key={`d${i}`} style={{ position: 'absolute', left: pos.x * k - 14, top: (pos.y - 46) * k - t * 40, fontSize: 18, lineHeight: 22, fontWeight: '900', color: palette.danger, opacity: 1 - t * t }}>
                    -{d.v}
                  </Text>
                );
              })}
            </View>
          )}
          {/* water (screen-wide, in front) */}
          {stageReady && <Water y={sy(st.water)} width={stageW} height={stageH} color={map.water} lava={st.map === 'volcan'} t={now} camX={camX} k={k} />}
          {/* speech bubbles (screen space, on top of the water) */}
          {stageReady &&
            view.bubbles.map((b, i) => {
              const pos = positions.find((p) => p.b.id === b.id);
              if (!pos) return null;
              const left = clamp(sx(pos.x) - 20, 4, stageW - 174);
              const top = clamp(sy(pos.y - 52) - 30, 4, stageH - 40);
              return (
                <Animated.View key={`${b.at}-${i}`} entering={reducedMotion ? undefined : ZoomIn.duration(160)} pointerEvents="none" style={{ position: 'absolute', left, top }}>
                  <Bubble text={b.s} color={players[pos.b.team]?.color ?? palette.sunshine} />
                </Animated.View>
              );
            })}
          {/* off-screen shot indicator */}
          {shots.map((s, i) => {
            const [x, y] = pathPoint(s.pts, s.f);
            if (y > camY) return null;
            return (
              <Text key={`o${i}`} pointerEvents="none" style={{ position: 'absolute', top: 2, left: clamp(sx(x) - 10, 2, stageW - 24), fontSize: 18, lineHeight: 22 }}>
                ⬆️
              </Text>
            );
          })}
        </View>
      </GestureDetector>
      {children}
    </View>
  );
}

function Plane({ t, dir, alt, k }: { t: number; dir: number; alt: number; k: number }) {
  const px = dir > 0 ? -60 + t * (W + 120) : W + 60 - t * (W + 120);
  const fs = 34 * k + 6;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: px * k - fs / 2, top: (alt - 20) * k, flexDirection: 'row', alignItems: 'center', transform: [{ scaleX: dir }] }}>
      <Text style={{ fontSize: fs * 0.45, lineHeight: fs * 0.6, opacity: 0.7 }}>💨</Text>
      <Text style={{ fontSize: fs, lineHeight: fs * 1.15 }}>✈️</Text>
    </View>
  );
}
