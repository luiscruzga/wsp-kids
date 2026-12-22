/**
 * "Batalla de Bichos" board: destructible SVG terrain, a camera that follows the action, drag-to-aim,
 * speech bubbles (+ funny voices) and playback of each shot's animation script (`state.show`).
 * The same board runs offline and in calls (TurnBoardProps only).
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, View, type GestureResponderEvent, type HostInstance, type ViewStyle } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { Mood } from '../../characters';
import { turnBasedComponent, type TurnBoardProps } from '../../engine/turn';
import { juice } from '../../fx/juice';
import type { SfxName } from '../../fx/recipes';
import type { GameDef, PlayerProfile } from '../../types';
import { useStage } from '../../ui/kit';
import { ThumbBob } from '../char-common';
import {
  BR,
  carve,
  FPS,
  game,
  groundAt,
  H,
  IDLE_MS,
  launch,
  MAP_IDS,
  muzzle,
  MAPS,
  MAX_HP,
  OBJ_DEF,
  objAt,
  planeAltitude,
  RETREAT_MS,
  RETREAT_STAMINA,
  STAMINA,
  teamHat,
  teamHp,
  W,
  CHAT,
  WEAPON_IDS,
  WEAPONS,
  type BatallaAction,
  type BatallaState,
  type Bicho,
  type BoomKind,
  type Obj,
  type WeaponId,
} from './logic';
import { BichoArt } from './bicho-art';
import { Backdrop, Deco, ObjSprite, Terrain, Water } from './scenery';
import { hush, sayFunny } from './voice';

type S = BatallaState;
type A = BatallaAction;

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

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function pathPoint(pts: number[], f: number): [number, number] {
  const n = pts.length / 2;
  if (n === 0) return [0, 0];
  if (f <= 0) return [pts[0], pts[1]];
  if (f >= n - 1) return [pts[(n - 1) * 2], pts[(n - 1) * 2 + 1]];
  const i = Math.floor(f);
  const t = f - i;
  return [lerp(pts[i * 2], pts[i * 2 + 2], t), lerp(pts[i * 2 + 1], pts[i * 2 + 3], t)];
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

function WindMeter({ wind, max }: { wind: number; max: number }) {
  if (max === 0) return <Text variant="tiny">🌙 Sin viento</Text>;
  const n = Math.round((Math.abs(wind) / Math.max(1, max)) * 3);
  const arrows = n === 0 ? '·' : (wind < 0 ? '⬅️' : '➡️').repeat(n);
  return <Text variant="tiny">💨 {arrows}</Text>;
}

function HoldButton({ label, onFire, disabled, color }: { label: string; onFire: () => void; disabled?: boolean; color?: string }) {
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const stop = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => stop, []);
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPressIn={() => {
        onFire();
        stop();
        timer.current = setInterval(onFire, 120);
      }}
      onPressOut={stop}
      style={({ pressed }) => ({
        minWidth: 46,
        height: 46,
        paddingHorizontal: 10,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: disabled ? '#CFCADB' : color ?? palette.cream,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: pressed ? `1px 1px 0px ${palette.ink}` : `3px 3px 0px ${palette.ink}`,
        transform: pressed ? [{ translateX: 2 }, { translateY: 2 }] : [],
      })}
    >
      <Text style={{ fontSize: 20, lineHeight: 26 }}>{label}</Text>
    </Pressable>
  );
}

// ───────────────────────── board ─────────────────────────

/** Phrases and emotes the kid picks: a 💬 button that opens a little tray. */
function ChatTray({ onPick, open, setOpen }: { onPick: (i: number) => void; open: boolean; setOpen: (v: boolean) => void }) {
  return (
    <View style={{ position: 'absolute', left: 6, top: 6, right: 70, alignItems: 'flex-start', gap: 6 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={open ? 'Cerrar frases y emotes' : 'Decir algo o hacer un emote'}
        onPress={() => setOpen(!open)}
        style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: open ? palette.sunshine : 'rgba(255,247,236,0.9)', borderWidth: 1.5, borderColor: palette.ink }}
      >
        <Text style={{ fontSize: 16, lineHeight: 20 }}>{open ? '✖️' : '💬'}</Text>
      </Pressable>
      {open && (
        <Animated.View entering={ZoomIn.duration(140)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, maxWidth: 440, padding: 6, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `3px 3px 0px ${palette.ink}` }}>
          {CHAT.map((c, i) => (
            <Pressable
              key={i}
              accessibilityRole="button"
              accessibilityLabel={c.s || c.e}
              onPress={() => {
                onPick(i);
                setOpen(false);
              }}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 7, paddingVertical: 3, borderRadius: radius.sm, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: pressed ? palette.sunshine : '#FFFFFF' })}
            >
              <Text style={{ fontSize: 15, lineHeight: 19 }}>{c.e}</Text>
              {!!c.s && (
                <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
                  {c.s}
                </Text>
              )}
            </Pressable>
          ))}
        </Animated.View>
      )}
    </View>
  );
}

export function Board({ state, dispatch, chat, players, canAct, fx, reducedMotion, paused, difficulty }: TurnBoardProps<S, A>) {
  const [chatOpen, setChatOpen] = useState(false);
  const talk = chat ?? (canAct ? dispatch : null);
  const { theme } = useTheme();
  const c = theme.colors;
  const stage = useStage();
  const map = MAPS[state.map];

  // ── playback ──
  const prevRef = useRef<S>(state);
  const playRef = useRef<Play | null>(null);
  const topRef = useRef<number[]>(state.top.slice());
  const [topVer, setTopVer] = useState(0);
  const fxRef = useRef<Fxs>({ booms: [], pops: [], bubbles: [], splashes: [], hurtAt: {}, hops: {} });
  const planeAt = useRef<{ key: number; at: number } | null>(null);
  const disp = useRef<Record<number, { x: number; y: number }>>({});
  const lastKeyAt = useRef(Date.now());
  const turnAt = useRef({ turn: state.turns, at: Date.now() });
  const [voices, setVoices] = useState(true);
  const voicesRef = useRef(voices);
  voicesRef.current = voices;
  const [, setTick] = useState(0);
  const now = Date.now();

  useEffect(() => {
    const prev = prevRef.current;
    prevRef.current = state;
    lastKeyAt.current = Date.now();
    if (turnAt.current.turn !== state.turns) turnAt.current = { turn: state.turns, at: Date.now() };
    const show = state.show;
    if (show && show.key !== playRef.current?.key) {
      playRef.current = { key: show.key, start: Date.now(), prev: prev === state ? state.bichos : prev.bichos, prevObjs: prev === state ? state.objs : prev.objs, booms: 0, says: 0, dmg: 0, splash: 0, done: false };
      topRef.current = (prev === state ? state.top : prev.top).slice();
      setTopVer((v) => v + 1);
      if (show.shots.length) fx.play('whoosh', { pitch: 0.9 });
    } else if (!show || playRef.current?.done) {
      topRef.current = state.top.slice();
      setTopVer((v) => v + 1);
    }
    // turn line
    if (state.say && state.say.key !== prev.say?.key) {
      fxRef.current.bubbles = fxRef.current.bubbles.filter((x) => x.id !== state.say!.id);
      fxRef.current.bubbles.push({ at: Date.now(), id: state.say.id, s: state.say.s });
      const b = state.bichos.find((x) => x.id === state.say!.id);
      if (/[a-záéíóúñ]/i.test(state.say.s)) sayFunny(state.say.s, b?.team ?? 0, voicesRef.current);
      if (state.say.emo) {
        fxRef.current.hops[state.say.id] = Date.now();
        fx.play('pop');
      }
    }
    if (state.plane && state.plane.key !== planeAt.current?.key) {
      planeAt.current = { key: state.plane.key, at: Date.now() };
      fx.play('whoosh', { pitch: 0.7 });
    }
    if (state.log && state.log !== prev.log) juice.banner(state.log, { color: palette.sunshine, at: 'top' });
    if (state.phase === 'aim' && prev.turnTeam !== state.turnTeam && canAct) fx.play('go');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.key]);

  useEffect(() => () => hush(), []);

  // ── animation loop (~40 fps while something moves, ~4 fps otherwise) ──
  useEffect(() => {
    if (paused) return;
    let raf = 0;
    let last = 0;
    const loop = () => {
      const t = Date.now();
      const busy = !!playRef.current && !playRef.current.done;
      const effects = fxRef.current.booms.length + fxRef.current.pops.length + fxRef.current.bubbles.length + fxRef.current.splashes.length > 0;
      const flying = !!planeAt.current && t - planeAt.current.at < PLANE_MS + 1500;
      const gap = busy || effects || moving.current || flying ? 25 : 250;
      if (t - last >= gap) {
        last = t;
        step(t);
        setTick(t);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  const moving = useRef(false);

  /** Fires the script's events whose time has come. */
  const step = (t: number) => {
    const p = playRef.current;
    const st = prevRef.current;
    const F = fxRef.current;
    F.booms = F.booms.filter((b) => t - b.at < 900);
    F.pops = F.pops.filter((b) => t - b.at < 1300);
    F.bubbles = F.bubbles.filter((b) => t - b.at < 2200);
    F.splashes = F.splashes.filter((b) => t - b.at < 900);
    if (!p || p.done || !st.show || st.show.key !== p.key) return;
    const show = st.show;
    const f = ((t - p.start) / 1000) * FPS;
    while (p.booms < show.booms.length && show.booms[p.booms].t <= f) {
      const b = show.booms[p.booms++];
      if (!NO_CARVE.has(b.k)) {
        carve(topRef.current, b.x, b.y, b.r);
        setTopVer((v) => v + 1);
      }
      F.booms.push({ at: t, x: b.x, y: b.y, r: b.r, k: b.k });
      fx.play(BOOM_STYLE[b.k].sfx, { pitch: 0.9 + Math.random() * 0.25 });
      if (!reducedMotion && b.r > 14) juice.shake(Math.min(14, b.r / 3));
      fx.haptic(b.r > 25 ? 'heavy' : 'medium');
    }
    while (p.dmg < show.dmg.length && show.dmg[p.dmg].t <= f) {
      const d = show.dmg[p.dmg++];
      F.pops.push({ at: t, id: d.id, v: d.v });
      F.hurtAt[d.id] = t;
    }
    while (p.says < show.says.length && show.says[p.says].t <= f) {
      const s = show.says[p.says++];
      F.bubbles = F.bubbles.filter((b) => b.id !== s.id);
      F.bubbles.push({ at: t, id: s.id, s: s.s });
      const b = st.bichos.find((x) => x.id === s.id);
      sayFunny(s.s, b?.team ?? 0, voicesRef.current);
    }
    while (p.splash < show.splash.length && show.splash[p.splash].t <= f) {
      const s = show.splash[p.splash++];
      F.splashes.push({ at: t, x: s.x });
      fx.play('splash');
    }
    if (f >= show.len) {
      p.done = true;
      topRef.current = st.top.slice();
      setTopVer((v) => v + 1);
    }
  };

  // ── where everything is right now ──
  const play = playRef.current && !playRef.current.done && state.show?.key === playRef.current.key ? playRef.current : null;
  const frame = play ? ((now - play.start) / 1000) * FPS : 0;
  const posOf = (b: Bicho): { x: number; y: number; air: boolean } => {
    if (play && state.show) {
      const path = state.show.paths.find((x) => x.id === b.id);
      const prev = play.prev.find((x) => x.id === b.id) ?? b;
      if (!path || frame < path.t0) return { x: prev.x, y: prev.y, air: false };
      const [x, y] = pathPoint(path.pts, frame - path.t0);
      return { x, y, air: frame - path.t0 < path.pts.length / 2 - 1 };
    }
    // smooth walking
    const d = (disp.current[b.id] ??= { x: b.x, y: b.y });
    d.x = Math.abs(d.x - b.x) > 60 ? b.x : lerp(d.x, b.x, 0.4);
    d.y = Math.abs(d.y - b.y) > 60 ? b.y : lerp(d.y, b.y, 0.4);
    return { x: d.x, y: d.y, air: false };
  };
  const positions = state.bichos.map((b) => ({ b, ...posOf(b) }));
  if (play) for (const p of positions) disp.current[p.b.id] = { x: p.x, y: p.y };
  moving.current = positions.some((p) => Math.abs(p.x - p.b.x) > 0.5 || Math.abs(p.y - p.b.y) > 0.5);
  // buildings: while a shot plays, the old ones until each is knocked down
  const objs = play && state.show ? play.prevObjs.filter((o) => !state.show!.gone.some((g) => g.id === o.id && g.t <= frame)) : state.objs;
  const shots = play && state.show ? state.show.shots.map((s) => ({ e: s.e, f: frame - s.t0, pts: s.pts })).filter((s) => s.f >= 0 && s.f < s.pts.length / 2) : [];

  // ── camera ──
  const kFit = stage.ready ? Math.min(stage.width / W, stage.height / H) : 1;
  const k = stage.ready ? Math.max(kFit, Math.min(1.15, stage.height / (H - 140))) : 1;
  const viewW = stage.width / k;
  const viewH = stage.height / k;
  const active = positions[state.active];
  const [panX, setPanX] = useState<number | null>(null);
  useEffect(() => setPanX(null), [state.active, state.turnTeam]);
  const focus = shots.length ? pathPoint(shots[shots.length - 1].pts, shots[shots.length - 1].f)[0] : play && state.show?.paths.length ? (() => {
    const pth = state.show!.paths[state.show!.paths.length - 1];
    return pathPoint(pth.pts, frame - pth.t0)[0];
  })() : panX ?? active?.x ?? W / 2;
  const cam = useRef({ x: 0 });
  const wantX = viewW >= W ? (W - viewW) / 2 : clamp(focus - viewW / 2, 0, W - viewW);
  cam.current.x = Math.abs(cam.current.x - wantX) > viewW ? wantX : lerp(cam.current.x, wantX, 0.18);
  if (Math.abs(cam.current.x - wantX) > 1) moving.current = true;
  const camX = cam.current.x;
  const camY = H + 30 - viewH;
  const sx = (x: number) => (x - camX) * k;
  const sy = (y: number) => (y - camY) * k;

  // ── aiming (local until "¡Lanzar!") ──
  const me = state.bichos[state.active];
  const ammo = state.ammo[state.turnTeam];
  const [weapon, setWeapon] = useState<WeaponId>('globo');
  const [aim, setAim] = useState({ a: 45, p: 55 });
  const [target, setTarget] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => {
    setAim({ a: me && me.face < 0 ? 135 : 45, p: 55 });
    setTarget(null);
    setWeapon('globo');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.active, state.turnTeam, state.turns]);
  const wdef = WEAPONS[weapon];
  const retreat = state.phase === 'retreat';
  const myTurn = canAct && (state.phase === 'aim' || retreat) && !play;
  const canThrow = myTurn && !retreat;
  const usable = (w: WeaponId) => (ammo?.[w] ?? 0) !== 0;
  useEffect(() => {
    if (!usable(weapon)) setWeapon('globo');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.key]);

  const stageRef = useRef<HostInstance>(null);
  const origin = useRef({ x: 0, y: 0 });
  const measure = () => stageRef.current?.measureInWindow((x, y) => (origin.current = { x, y }));
  const toWorld = (e: GestureResponderEvent) => ({ x: (e.nativeEvent.pageX - origin.current.x) / k + camX, y: (e.nativeEvent.pageY - origin.current.y) / k + camY });
  const aimAt = (e: GestureResponderEvent) => {
    if (!me) return;
    const w = toWorld(e);
    if (wdef.aim === 'target') {
      setTarget({ x: clamp(w.x, 10, W - 10), y: clamp(w.y, 0, H) });
      return;
    }
    if (wdef.aim !== 'throw') return;
    const dx = w.x - me.x;
    const dy = me.y - BR - w.y;
    const a = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    const p = Math.round(clamp(Math.hypot(dx, dy) / 2.2, 5, 100));
    setAim({ a, p });
    if ((dx >= 0 ? 1 : -1) !== me.face) dispatch({ t: 'face', dir: dx >= 0 ? 1 : -1 });
  };
  const live = useRef({ canThrow, aimAt });
  live.current = { canThrow, aimAt };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => live.current.canThrow,
        onMoveShouldSetPanResponder: () => live.current.canThrow,
        onPanResponderGrant: (e) => {
          measure();
          live.current.aimAt(e);
        },
        onPanResponderMove: (e) => live.current.aimAt(e),
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const fire = () => {
    if (!canThrow || !usable(weapon)) return;
    if (wdef.aim === 'target') {
      if (!target) {
        juice.banner('Toca el mapa para elegir dónde 👆', { color: palette.sky });
        return;
      }
      dispatch({ t: 'fire', w: weapon, a: 0, p: 0, tx: target.x, ty: target.y });
      return;
    }
    dispatch({ t: 'fire', w: weapon, a: aim.a, p: aim.p });
  };
  const nudge = (da: number, dp: number) => {
    setAim((x) => {
      const dir = me && me.face < 0 ? -1 : 1;
      return { a: x.a + da * dir, p: clamp(x.p + dp, 5, 100) };
    });
  };

  // keyboard on web
  const keys = useRef({ fire, nudge, dispatch, myTurn });
  keys.current = { fire, nudge, dispatch, myTurn };
  // ↑ fire() itself ignores the retreat phase
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const kk = keys.current;
      if (!kk.myTurn) return;
      const map: Record<string, () => void> = {
        ArrowLeft: () => kk.dispatch({ t: 'walk', dir: -1, n: 2 }),
        ArrowRight: () => kk.dispatch({ t: 'walk', dir: 1, n: 2 }),
        ArrowUp: () => kk.nudge(3, 0),
        ArrowDown: () => kk.nudge(-3, 0),
        w: () => kk.nudge(0, 4),
        s: () => kk.nudge(0, -4),
        ' ': () => kk.fire(),
        Enter: () => kk.fire(),
        j: () => kk.dispatch({ t: 'jump' }),
        b: () => kk.dispatch({ t: 'jump', back: true }),
      };
      const fn = map[e.key];
      if (fn) {
        e.preventDefault();
        fn();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // trajectory preview (first moments of the flight)
  const preview = useMemo(() => {
    if (!canThrow || !me || wdef.aim !== 'throw') return [];
    const v = launch(aim.a, aim.p, wdef);
    let { x, y } = muzzle(me, aim.a);
    let { vx, vy } = v;
    const pts: { x: number; y: number }[] = [];
    const steps = difficulty === 'facil' ? 60 : difficulty === 'normal' ? 38 : 22;
    for (let i = 1; i <= steps; i++) {
      vy += map.gravity * wdef.gravity * (1 / 60);
      vx += state.wind * wdef.wind * (1 / 60);
      x += vx / 60;
      y += vy / 60;
      if (y >= groundAt(state.top, x) || objAt(state.objs, x, y, 2)) break;
      if (i % 4 === 0) pts.push({ x, y });
    }
    return pts;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canThrow, aim.a, aim.p, weapon, me?.x, me?.y, state.wind, state.key, difficulty]);

  // ── HUD bits ──
  const remaining = Math.max(0, Math.ceil((retreat ? RETREAT_MS - (now - lastKeyAt.current) : IDLE_MS - (now - turnAt.current.at)) / 1000));
  const team = players[state.turnTeam];
  const turnText =
    state.phase === 'over'
      ? state.winner === null
        ? '¡Empate!'
        : `¡Ganó ${players[state.winner]?.name ?? 'un equipo'}! 🎉`
      : play || state.phase === 'show'
        ? '¡Miren eso! 👀'
        : retreat
          ? canAct
            ? '¡Escapa! 🏃 Muévete o salta antes que se acabe el tiempo'
            : `${me?.name ?? 'El bicho'} sale corriendo 🏃`
        : canAct
          ? `¡Te toca con ${me?.name ?? 'tu bicho'}!`
          : team?.cpu
            ? `${team.name} está pensando… 🤖`
            : `Turno de ${team?.name ?? '…'} (${me?.name ?? ''})`;

  const F = fxRef.current;
  const nameOf = (p: PlayerProfile | undefined) => p?.name ?? 'Equipo';

  return (
    <View style={{ flex: 1, gap: 8, padding: 8 }}>
      {/* HUD */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
        {players.map((p, t) => {
          const hp = teamHp(state, t);
          const max = state.bichos.filter((b) => b.team === t).length * MAX_HP;
          const out = hp === 0;
          return (
            <View
              key={t}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 3,
                borderRadius: radius.sm,
                borderWidth: 2,
                borderColor: palette.ink,
                backgroundColor: out ? '#CFCADB' : p.color,
                opacity: out ? 0.6 : 1,
                boxShadow: t === state.turnTeam && state.phase !== 'over' ? `3px 3px 0px ${palette.ink}` : undefined,
              }}
            >
              <Text style={{ fontSize: 14, lineHeight: 18 }}>{p.emoji}</Text>
              <Text variant="tiny" color={palette.ink} numberOfLines={1} style={{ maxWidth: 80, fontWeight: '800' }}>
                {nameOf(p)}
              </Text>
              <View style={{ width: 44, height: 7, borderRadius: 4, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                <View style={{ width: `${Math.round((hp / Math.max(1, max)) * 100)}%`, height: '100%', backgroundColor: palette.mint }} />
              </View>
            </View>
          );
        })}
        <View style={{ flex: 1 }} />
        <WindMeter wind={state.wind} max={map.wind} />
        <Pressable onPress={() => setVoices((v) => !v)} accessibilityRole="button" accessibilityLabel={voices ? 'Silenciar voces' : 'Activar voces'} hitSlop={8}>
          <Text style={{ fontSize: 18, lineHeight: 22 }}>{voices ? '🗣️' : '🤐'}</Text>
        </Pressable>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="bodyBold" style={{ flex: 1 }} numberOfLines={1}>
          {turnText}
        </Text>
        {(retreat || state.phase === 'aim') && !play && remaining <= 15 && (
          <Text variant="bodyBold" color={remaining <= 5 ? palette.danger : undefined}>
            ⏰ {remaining}
          </Text>
        )}
        <Text variant="tiny" muted>
          {map.emoji} {map.name}
        </Text>
      </View>

      {/* Stage */}
      <View
        ref={stageRef}
        onLayout={(e) => {
          stage.onLayout(e);
          measure();
        }}
        {...pan.panHandlers}
        style={[{ flex: 1, minHeight: 220, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, overflow: 'hidden' }, NO_SELECT]}
      >
        {stage.ready && <Backdrop map={map} seed={state.seed % 9973} camX={Math.round(camX)} k={k} width={stage.width} height={stage.height} />}
        {stage.ready && (
          <View pointerEvents="none" style={{ position: 'absolute', left: -camX * k, top: -camY * k, width: W * k, height: (H + 40) * k }}>
            {/* little props behind */}
            {state.props.map((p, i) => {
              const gy = groundAt(topRef.current, p.x);
              if (gy >= state.water - 4) return null;
              return <Deco key={i} i={i} x={p.x} y={gy} k={k} map={map} />;
            })}
            <Terrain top={topRef.current} k={k} map={map} water={state.water} ver={topVer} />
            {objs.map((o) => (
              <ObjSprite key={o.id} o={o} k={k} map={map} />
            ))}
            {/* crates */}
            {state.crates.map((cr) => {
              const fs = 20 * k;
              const pl = planeAt.current;
              if (cr.air && pl && pl.key === cr.air && state.plane) {
                // released when the plane passes over it, then floats down with a parachute
                const t = (now - pl.at) / PLANE_MS;
                const px = state.plane.dir > 0 ? -60 + t * (W + 120) : W + 60 - t * (W + 120);
                const passed = state.plane.dir > 0 ? px >= cr.x : px <= cr.x;
                if (!passed) return null;
                const relT = ((state.plane.dir > 0 ? cr.x + 60 : W + 60 - cr.x) / (W + 120)) * PLANE_MS;
                const y = Math.min(cr.y, planeAltitude(state.top) + 20 + ((now - pl.at - relT) / 1000) * 150);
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
            {state.plane && planeAt.current?.key === state.plane.key && now - planeAt.current.at < PLANE_MS && (() => {
              const t = (now - planeAt.current!.at) / PLANE_MS;
              const px = state.plane!.dir > 0 ? -60 + t * (W + 120) : W + 60 - t * (W + 120);
              const fs = 34 * k + 6;
              return (
                <View pointerEvents="none" style={{ position: 'absolute', left: px * k - fs / 2, top: (planeAltitude(state.top) - 20) * k, flexDirection: 'row', alignItems: 'center', transform: [{ scaleX: state.plane!.dir }] }}>
                  <Text style={{ fontSize: fs * 0.45, lineHeight: fs * 0.6, opacity: 0.7 }}>💨</Text>
                  <Text style={{ fontSize: fs, lineHeight: fs * 1.15 }}>✈️</Text>
                </View>
              );
            })()}
            {/* aim preview */}
            {preview.map((p, i) => (
              <View key={i} style={{ position: 'absolute', left: p.x * k - 3, top: p.y * k - 3, width: 6, height: 6, borderRadius: 3, backgroundColor: palette.cream, borderWidth: 1.5, borderColor: palette.ink, opacity: 1 - i / (preview.length + 2) }} />
            ))}
            {canThrow && me && wdef.aim === 'throw' && (() => {
              const rad = (aim.a * Math.PI) / 180;
              const d = 34 + aim.p * 0.55;
              const o = muzzle(me, aim.a);
              const cx = (o.x + Math.cos(rad) * d) * k;
              const cy = (o.y - Math.sin(rad) * d) * k;
              return (
                <>
                  {[0.25, 0.5, 0.75].map((f) => (
                    <View key={f} style={{ position: 'absolute', left: (o.x + Math.cos(rad) * d * f) * k - 2.5, top: (o.y - Math.sin(rad) * d * f) * k - 2.5, width: 5, height: 5, borderRadius: 3, backgroundColor: palette.ink, opacity: 0.6 }} />
                  ))}
                  <Text style={{ position: 'absolute', left: cx - 13, top: cy - 15, fontSize: 24, lineHeight: 30 }}>🎯</Text>
                </>
              );
            })()}
            {canThrow && target && wdef.aim === 'target' && weapon !== 'tablon' && (
              <Text style={{ position: 'absolute', left: target.x * k - 14, top: target.y * k - 18, fontSize: 26, lineHeight: 32 }}>{weapon === 'puerta' ? '🌀' : '🎯'}</Text>
            )}
            {canThrow && target && weapon === 'tablon' && (
              <View style={{ position: 'absolute', left: (target.x - OBJ_DEF.tablon.w / 2) * k, top: target.y * k, width: OBJ_DEF.tablon.w * k, height: OBJ_DEF.tablon.h * k, borderRadius: 3, borderWidth: 2, borderStyle: 'dashed', borderColor: palette.ink, backgroundColor: 'rgba(201,139,91,0.5)' }} />
            )}
            {/* critters */}
            {positions.map(({ b, x, y, air }) => {
              if (b.st === 'swim' && !play) return null;
              if (b.st === 'swim' && play && y >= state.water - 2) return null;
              const size = SIZE * k;
              const napping = b.st === 'nap' && (!play || frame > (state.show?.len ?? 0) - FPS);
              const hurt = now - (F.hurtAt[b.id] ?? 0) < 1100;
              const isActive = b.id === state.active && (state.phase === 'aim' || retreat);
              const mood: Mood = napping ? 'sleepy' : state.phase === 'over' && b.team === state.winner ? 'love' : hurt ? 'dizzy' : air ? 'wow' : isActive ? 'brave' : 'happy';
              const p = players[b.team];
              const hopT = (now - (F.hops[b.id] ?? 0)) / 900;
              const hop = hopT < 1 && !reducedMotion ? Math.abs(Math.sin(hopT * Math.PI * 2)) * 10 * k : 0;
              return (
                <View key={b.id} style={{ position: 'absolute', left: x * k - size / 2, top: y * k - size * 0.98 - hop, width: size, alignItems: 'center', opacity: napping ? 0.75 : 1 }}>
                  {!napping && (
                    <View style={{ position: 'absolute', top: -14 * Math.max(1, k), flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 4, borderRadius: 6, borderWidth: 1.5, borderColor: palette.ink, backgroundColor: p?.color ?? palette.cream, minWidth: 36 }}>
                      <Text style={{ fontSize: 9, lineHeight: 12, fontWeight: '800', color: palette.ink }} numberOfLines={1}>
                        {b.name} {b.hp}
                      </Text>
                    </View>
                  )}
                  {isActive && !play && <Text style={{ position: 'absolute', top: -34 * Math.max(1, k), fontSize: 16, lineHeight: 20 }}>🔻</Text>}
                  <View style={{ transform: napping ? [{ rotate: '90deg' }] : [] }}>
                    <BichoArt color={p?.color ?? palette.tangerine} hat={teamHat(b.team)} mood={mood} face={b.face} size={size} uid={b.id} />
                  </View>
                  {napping && <Text style={{ position: 'absolute', top: -10, right: -6, fontSize: 14, lineHeight: 18 }}>💤</Text>}
                  {isActive && canThrow && HELD[weapon] && <Text style={{ position: 'absolute', top: size * 0.3, left: b.face > 0 ? size * 0.85 : -size * 0.35, fontSize: 18, lineHeight: 22, transform: [{ scaleX: weapon === 'vaca' ? -b.face : 1 }] }}>{HELD[weapon]}</Text>}
                </View>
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
            {F.booms.map((b, i) => {
              const t = (now - b.at) / 900;
              const st = BOOM_STYLE[b.k];
              const rr = (b.r + 10) * k * (0.4 + t * 0.9);
              return (
                <View key={`b${i}`} style={{ position: 'absolute', left: b.x * k, top: b.y * k }}>
                  <View style={{ position: 'absolute', left: -rr, top: -rr, width: rr * 2, height: rr * 2, borderRadius: rr, borderWidth: 3, borderColor: palette.ink, backgroundColor: st.color, opacity: Math.max(0, 0.85 - t) }} />
                  {!reducedMotion &&
                    st.bits.concat(st.bits).map((e, j, all) => {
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
            {F.splashes.map((s, i) => {
              const t = (now - s.at) / 900;
              return (
                <Text key={`s${i}`} style={{ position: 'absolute', left: s.x * k - 16, top: state.water * k - 30 - t * 20, fontSize: 28, lineHeight: 32, opacity: 1 - t }}>
                  💦
                </Text>
              );
            })}
            {/* damage pops */}
            {F.pops.map((d, i) => {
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
        {stage.ready && <Water y={sy(state.water)} width={stage.width} height={stage.height} color={map.water} lava={state.map === 'volcan'} t={now} camX={camX} k={k} />}
        {/* speech bubbles (screen space, on top of the water) */}
        {stage.ready &&
          F.bubbles.map((b, i) => {
            const pos = positions.find((p) => p.b.id === b.id);
            if (!pos) return null;
            const left = clamp(sx(pos.x) - 20, 4, stage.width - 174);
            const top = clamp(sy(pos.y - 52) - 30, 4, stage.height - 40);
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
            <Text key={`o${i}`} pointerEvents="none" style={{ position: 'absolute', top: 2, left: clamp(sx(x) - 10, 2, stage.width - 24), fontSize: 18, lineHeight: 22 }}>
              ⬆️
            </Text>
          );
        })}
        {talk && state.phase !== 'over' && stage.ready && <ChatTray open={chatOpen} setOpen={setChatOpen} onPick={(i) => talk({ t: 'say', i })} />}
        {/* look around */}
        {stage.ready && viewW < W && (state.phase === 'aim' || retreat) && !play && (
          <View style={{ position: 'absolute', right: 6, top: 6, flexDirection: 'row', gap: 6 }}>
            <Pressable accessibilityLabel="Mirar a la izquierda" onPress={() => setPanX((x) => clamp((x ?? active?.x ?? W / 2) - viewW * 0.6, 0, W))} style={{ padding: 4, borderRadius: radius.sm, backgroundColor: 'rgba(255,247,236,0.85)', borderWidth: 1.5, borderColor: palette.ink }}>
              <Text style={{ fontSize: 14, lineHeight: 18 }}>👈</Text>
            </Pressable>
            <Pressable accessibilityLabel="Mirar a la derecha" onPress={() => setPanX((x) => clamp((x ?? active?.x ?? W / 2) + viewW * 0.6, 0, W))} style={{ padding: 4, borderRadius: radius.sm, backgroundColor: 'rgba(255,247,236,0.85)', borderWidth: 1.5, borderColor: palette.ink }}>
              <Text style={{ fontSize: 14, lineHeight: 18 }}>👉</Text>
            </Pressable>
          </View>
        )}
        {canThrow && wdef.aim !== 'melee' && (
          <View pointerEvents="none" style={{ position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, backgroundColor: 'rgba(30,27,46,0.7)' }}>
            <Text variant="tiny" color={palette.cream}>
              {wdef.aim === 'throw' ? `👆 Arrastra para apuntar · ${normAngle(aim.a)}° · fuerza ${aim.p}` : '👆 Toca el mapa para elegir el lugar'}
            </Text>
          </View>
        )}
      </View>

      {/* Controls */}
      {state.phase !== 'over' && (
        <View style={{ gap: 6, opacity: myTurn ? 1 : 0.55 }} pointerEvents={myTurn ? 'auto' : 'none'}>
          {retreat ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine }}>
              <Text style={{ fontSize: 20, lineHeight: 24 }}>🏃</Text>
              <Text variant="small" color={palette.ink} style={{ flex: 1, fontWeight: '800' }}>
                ¡A esconderse! Camina, salta o haz un salto mortal antes de que vuelvan a disparar.
              </Text>
            </View>
          ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
            {WEAPON_IDS.filter((w) => !WEAPONS[w].rare || (ammo?.[w] ?? 0) !== 0).map((w) => {
              const left = ammo?.[w] ?? 0;
              const sel = weapon === w;
              return (
                <Pressable
                  key={w}
                  disabled={left === 0}
                  onPress={() => {
                    setWeapon(w);
                    setTarget(null);
                    fx.tap();
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${WEAPONS[w].name}${left < 0 ? '' : `, quedan ${left}`}`}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingHorizontal: 9,
                    height: 38,
                    borderRadius: radius.md,
                    borderWidth: 2,
                    borderColor: palette.ink,
                    backgroundColor: left === 0 ? '#CFCADB' : sel ? palette.sunshine : palette.cream,
                    opacity: left === 0 ? 0.5 : 1,
                    boxShadow: sel ? `3px 3px 0px ${palette.ink}` : undefined,
                  }}
                >
                  <Text style={{ fontSize: 18, lineHeight: 22 }}>{WEAPONS[w].emoji}</Text>
                  <Text variant="tiny" color={palette.ink} style={{ fontWeight: '800' }}>
                    {left < 0 ? '∞' : left}
                    {WEAPONS[w].rare ? '✨' : ''}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          )}
          {!retreat && (
            <Text variant="tiny" muted numberOfLines={1}>
              {wdef.emoji} {wdef.name}: {wdef.hint}
            </Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <HoldButton label="◀" onFire={() => dispatch({ t: 'walk', dir: -1, n: 2 })} />
            <HoldButton label="⤴" onFire={() => dispatch({ t: 'jump' })} />
            <HoldButton label="🤸" onFire={() => dispatch({ t: 'jump', back: true })} />
            <HoldButton label="▶" onFire={() => dispatch({ t: 'walk', dir: 1, n: 2 })} />
            {wdef.aim === 'throw' && !retreat && (
              <>
                <HoldButton label="↺" onFire={() => nudge(2, 0)} color={palette.sky} />
                <HoldButton label="↻" onFire={() => nudge(-2, 0)} color={palette.sky} />
                <HoldButton label="−" onFire={() => nudge(0, -3)} color={palette.bubblegum} />
                <HoldButton label="+" onFire={() => nudge(0, 3)} color={palette.bubblegum} />
              </>
            )}
            <View style={{ flex: 1, minWidth: 8 }} />
            {retreat ? (
              <Button label="¡Listo!" variant="mint" size="md" onPress={() => dispatch({ t: 'pass' })} />
            ) : (
              <>
                <Button label="Pasar" variant="ghost" size="sm" onPress={() => dispatch({ t: 'pass' })} />
                <Button label={`${wdef.tool ? 'Usar' : '¡Lanzar!'} ${wdef.emoji}`} size="md" onPress={fire} disabled={!canThrow || !usable(weapon)} />
              </>
            )}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="tiny" muted>
              🦶 Pasos
            </Text>
            <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.border, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((state.stamina / (retreat ? RETREAT_STAMINA : STAMINA)) * 100)}%`, height: '100%', backgroundColor: retreat ? palette.sunshine : palette.mint }} />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

const normAngle = (a: number) => {
  const x = ((a % 360) + 360) % 360;
  return x > 90 && x <= 270 ? 180 - x : x > 270 ? x - 360 : x;
};

function Thumb({ size, reducedMotion }: { size: number; reducedMotion: boolean }) {
  return (
    <ThumbBob reducedMotion={reducedMotion}>
      <View>
        <BichoArt color={palette.tangerine} hat="crown" mood="brave" face={1} size={size * 0.9} uid={-1} />
        <Text style={{ position: 'absolute', right: -size * 0.1, top: -size * 0.05, fontSize: size * 0.34, lineHeight: size * 0.42 }}>🎈</Text>
      </View>
    </ThumbBob>
  );
}

export const def: GameDef = {
  id: 'batalla',
  title: 'Batalla de Bichos',
  tagline: 'Globos, sandías y pastelazos por turnos',
  emoji: '🎈',
  color: palette.bubblegum,
  category: 'fiesta',
  modes: ['vs-cpu', 'turnos'],
  minPlayers: 2,
  maxPlayers: 4,
  difficulty: true,
  scoring: 'wins',
  networkable: 'turn',
  isNew: true,
  thumb: Thumb,
  variants: {
    label: 'Mapa',
    options: [{ value: 'sorpresa', label: '🎲 Sorpresa' }, ...MAP_IDS.map((m) => ({ value: m, label: `${MAPS[m].emoji} ${MAPS[m].name}` }))],
    default: 'sorpresa',
  },
  rules: [
    'Cada equipo tiene bichitos. Por turnos de 30 segundos ⏰, mueve a tu bicho (los pasos son limitados 🦶) y lanza algo divertido.',
    'Salta ⤴ o haz un salto mortal 🤸 para subirte a techos, muros y puentes. ¡Escóndete detrás de las casas!',
    'Después de lanzar tienes unos segunditos para escapar 🏃.',
    'Los tambores rojos explotan si les pegas 💥. El tablón 🪵 y el pico ⛏️ sirven para armar escondites.',
    'Arrastra el dedo en el mapa para apuntar: más lejos = más fuerza. Luego toca "¡Lanzar!".',
    'Ojo con el viento 💨: mueve los globos y las cosas livianas.',
    'Los cráteres cambian el mapa. ¡Si empujas a un bicho al agua o fuera del mapa, se va a nadar!',
    'De cerquita: martillo 🔨, súper puño 🥊 y bate 🏏 (¡jonrón!). De lejos: mortero 🎉, racimo de uvas 🍇, ataque aéreo ✈️ y la Piña Aleluya 🍍.',
    'Los que caminan solitos: vacas locas 🐄, oveja explosiva 🐑 (salta muros) y la abuelita bailarina 👵.',
    'A veces pasa un avión ✈️ que tira cajas 📦 en paracaídas con lo más poderoso: banana bomba 🍌, súper oveja 🦸, burro de piedra 🫏 y terremoto 🫨.',
    'Toca 💬 para decir una frase o hacer un emote, ¡aunque no sea tu turno!',
    'Recoge cajas 🎁 (cosas nuevas) y 💖 (vida). Gana el último equipo en pie.',
    'Después de varias rondas sube la marea 🌊: ¡apúrate!',
  ],
  component: turnBasedComponent(game, Board),
};
