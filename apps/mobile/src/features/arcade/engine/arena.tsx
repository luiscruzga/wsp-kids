/**
 * Real-time "fiesta" engine for 1–4 players (local humans + CPU bots).
 *
 * Simulation and rendering are separate:
 * - `RealtimeGame.step(state, inputs, dt)` is a deterministic fixed-step simulation
 *   (dt = 1/60 s). It may mutate `state` in place for speed but must not read clocks or
 *   Math.random (use `state.seed` + rng.ts). Inputs are one `PlayerInput` per player.
 * - `pack(state, out)` writes a flat render buffer: [shakeX, shakeY, ...sprites] with 5
 *   numbers per sprite slot (x, y, scale (0 hides), rotation rad, tint index). The `Scene`
 *   draws pooled <Sprite/>s that read that buffer from a shared value on the UI thread,
 *   so React does NOT re-render every frame. Low-rate HUD data (scores, timer, tiles) goes
 *   through `hud()` at ~10 Hz.
 *
 * World units: a 100 × 100 square (origin top-left). The host scales it to fit.
 */
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { Platform, useWindowDimensions, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, ZoomIn, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { juice } from '../fx/juice';
import { cpuPlayer } from '../players';
import { pickBotWinner, QuickFinish } from '../ui/QuickFinish';
import type { Difficulty, Fx, GameProps, GameResult, PlayerProfile } from '../types';

export const WORLD = 100;
export const STEP = 1 / 60;
export const SPRITE_STRIDE = 5;
export const BUFFER_HEADER = 2;

export interface PlayerInput {
  /** Joystick vector, each axis in [-1, 1] (length ≤ 1). */
  x: number;
  y: number;
  /** Action button held. Games detect presses themselves (keep `prevAction` in state). */
  action: boolean;
}
export const NO_INPUT: PlayerInput = { x: 0, y: 0, action: false };

export type ArenaEvent = { type: 'bump' | 'good' | 'bad' | 'shake' | 'out'; player?: number };

export interface ArenaHud {
  /** Per-player value shown in the scoreboard (coins, lives, tiles…). */
  scores: (number | string)[];
  /** Seconds left in the round. */
  timeLeft: number;
  /** Game-specific low-rate data for the Scene (painted tiles…). Must be JSON. */
  extra?: unknown;
}

export interface SceneProps {
  frame: SharedValue<number[]>;
  players: PlayerProfile[];
  /** Pixels per world unit. */
  scale: number;
  hud: ArenaHud;
  reducedMotion: boolean;
}

export interface RealtimeOptions {
  difficulty: Difficulty;
  variant?: string;
  /** Extra setup choices (`GameSetup.extra`). */
  extra?: Record<string, string>;
  /** Team of each seat (team games; see `RealtimeGame.arrange`). */
  teams?: number[];
}

export interface TeamInfo {
  name: string;
  emoji: string;
  color: string;
}

export interface RealtimeGame<S> {
  id: string;
  /** Label + emoji for the action button ("Empujar", "💨"). */
  action: { label: string; emoji: string };
  /** Team games (2 vs 2…): which team each seat plays for. Critters take the team color and rounds are won by the whole team. */
  teams?: { list: TeamInfo[] };
  /**
   * How many seats this setup uses (default 4) and, for team games, the team of each seat.
   * `humans` take the first seats; bots fill the rest.
   */
  arrange?(humans: number, opts: RealtimeOptions): { seats: number; teams?: number[] };
  init(players: PlayerProfile[], seed: number, opts: RealtimeOptions): S;
  step(state: S, inputs: PlayerInput[], dt: number): S;
  bot(state: S, player: number, difficulty: Difficulty): PlayerInput;
  isOver(state: S): boolean;
  /** Player indices from 1st place. */
  ranking(state: S): number[];
  /** True when `player` is knocked out of the round (offers "Terminar ya" when only bots are left). */
  isOut?(state: S, player: number): boolean;
  hud(state: S): ArenaHud;
  /** Returns and clears the events produced since the last call (for haptics/sound). */
  drainEvents(state: S): ArenaEvent[];
  pack(state: S, out: number[]): void;
  /** Number of sprite slots the Scene uses (buffer length = 2 + slots × 5). */
  slots: number;
  Scene: ComponentType<SceneProps>;
}

/* ───────────────────────── buffer helpers ───────────────────────── */

export function writeSprite(out: number[], slot: number, x: number, y: number, s = 1, rot = 0, tint = -1) {
  const k = BUFFER_HEADER + slot * SPRITE_STRIDE;
  out[k] = x;
  out[k + 1] = y;
  out[k + 2] = s;
  out[k + 3] = rot;
  out[k + 4] = tint;
}
export function hideSprite(out: number[], slot: number) {
  out[BUFFER_HEADER + slot * SPRITE_STRIDE + 2] = 0;
}

/** Tint table for `tint` indices: player colors first, then extras. */
export const TINTS = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.sunshine, palette.grape, palette.lime, palette.cream, palette.ink, palette.danger] as const;
export const TINT = { p0: 0, p1: 1, p2: 2, p3: 3, sunshine: 4, grape: 5, lime: 6, cream: 7, ink: 8, danger: 9 } as const;

/* ───────────────────────── math helpers ───────────────────────── */

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const len = (x: number, y: number) => Math.sqrt(x * x + y * y);
/** Deterministic hash noise in [0,1) from integers (handy for bots/particles without RNG state). */
export function hash01(a: number, b = 0): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Steer toward a point: returns a joystick vector. */
export function toward(fromX: number, fromY: number, toX: number, toY: number, deadZone = 1): PlayerInput {
  const dx = toX - fromX;
  const dy = toY - fromY;
  const d = len(dx, dy);
  if (d < deadZone) return NO_INPUT;
  return { x: dx / d, y: dy / d, action: false };
}

/* ───────────────────────── particles ───────────────────────── */

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  tint: number;
}
export function makeParticles(n: number): Particle[] {
  return Array.from({ length: n }, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, tint: 0 }));
}
/** Spawns a burst using deterministic noise from `salt` (e.g. the tick). */
export function burst(ps: Particle[], x: number, y: number, count: number, tint: number, salt: number, speed = 40) {
  let made = 0;
  for (let i = 0; i < ps.length && made < count; i++) {
    const p = ps[i];
    if (p.life > 0) continue;
    const a = hash01(salt, i) * Math.PI * 2;
    const v = speed * (0.4 + hash01(salt + 7, i) * 0.8);
    p.x = x;
    p.y = y;
    p.vx = Math.cos(a) * v;
    p.vy = Math.sin(a) * v;
    p.life = 0.5 + hash01(salt + 13, i) * 0.3;
    p.tint = tint;
    made++;
  }
}
export function stepParticles(ps: Particle[], dt: number, gravity = 0) {
  for (const p of ps) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += gravity * dt;
    p.vx *= 0.96;
    p.vy *= 0.96;
  }
}
export function packParticles(ps: Particle[], out: number[], firstSlot: number) {
  ps.forEach((p, i) => (p.life > 0 ? writeSprite(out, firstSlot + i, p.x, p.y, Math.min(1, p.life * 2), 0, p.tint) : hideSprite(out, firstSlot + i)));
}

/* ───────────────────────── rendering ───────────────────────── */

export function Sprite({
  frame,
  slot,
  size,
  scale,
  children,
  style,
  tinted,
}: {
  frame: SharedValue<number[]>;
  slot: number;
  /** Size in world units. */
  size: number;
  scale: number;
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Use the buffer's tint index as background color. */
  tinted?: boolean;
}) {
  const px = size * scale;
  const anim = useAnimatedStyle(() => {
    const b = frame.value;
    const k = BUFFER_HEADER + slot * SPRITE_STRIDE;
    const s = b[k + 2] ?? 0;
    const t = b[k + 4] ?? -1;
    const base = {
      opacity: s > 0 ? 1 : 0,
      transform: [{ translateX: (b[k] ?? 0) * scale - px / 2 }, { translateY: (b[k + 1] ?? 0) * scale - px / 2 }, { scale: s > 0 ? s : 0.001 }, { rotate: `${b[k + 3] ?? 0}rad` }],
    };
    return tinted && t >= 0 ? { ...base, backgroundColor: TINTS[t] ?? TINTS[0] } : base;
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: px, height: px, alignItems: 'center', justifyContent: 'center' }, style, anim]}>
      {children}
    </Animated.View>
  );
}

/** Round critter: colored body with ink outline and the player's emoji. */
export function Critter({ player, sizePx }: { player: PlayerProfile; sizePx: number }) {
  return (
    <View style={{ width: sizePx, height: sizePx, borderRadius: sizePx / 2, backgroundColor: player.color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `2px 3px 0px ${palette.ink}` }}>
      <Text style={{ fontSize: sizePx * 0.55, lineHeight: sizePx * 0.7 }}>{player.emoji}</Text>
    </View>
  );
}

/* ───────────────────────── input ───────────────────────── */

type InputBank = PlayerInput[];

const KEYMAP: { up: string[]; down: string[]; left: string[]; right: string[]; action: string[] }[] = [
  { up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], action: ['Space'] },
  { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], action: ['Enter'] },
  { up: ['KeyI'], down: ['KeyK'], left: ['KeyJ'], right: ['KeyL'], action: ['KeyU'] },
  { up: ['Numpad8'], down: ['Numpad5', 'Numpad2'], left: ['Numpad4'], right: ['Numpad6'], action: ['Numpad0'] },
];
export const KEY_HELP = ['WASD + Espacio', 'Flechas + Enter', 'IJKL + U', 'Teclado numérico 8456 + 0'];

/** Keyboard state per human slot (web). When only one human plays, arrows also work for P1. */
export function useKeyboardInputs(humanCount: number) {
  const keys = useRef(new Set<string>());
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const all = new Set(KEYMAP.flatMap((m) => [...m.up, ...m.down, ...m.left, ...m.right, ...m.action]));
    const down = (e: KeyboardEvent) => {
      if (all.has(e.code)) {
        keys.current.add(e.code);
        e.preventDefault();
      }
    };
    const up = (e: KeyboardEvent) => keys.current.delete(e.code);
    const blur = () => keys.current.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', blur);
    };
  }, []);
  return (slot: number): PlayerInput | null => {
    const maps = humanCount === 1 && slot === 0 ? [KEYMAP[0], KEYMAP[1]] : [KEYMAP[slot]];
    const k = keys.current;
    let x = 0;
    let y = 0;
    let action = false;
    for (const m of maps) {
      if (!m) continue;
      if (m.left.some((c) => k.has(c))) x -= 1;
      if (m.right.some((c) => k.has(c))) x += 1;
      if (m.up.some((c) => k.has(c))) y -= 1;
      if (m.down.some((c) => k.has(c))) y += 1;
      if (m.action.some((c) => k.has(c))) action = true;
    }
    if (!x && !y && !action) return null;
    const d = len(x, y);
    return d > 1 ? { x: x / d, y: y / d, action } : { x, y, action };
  };
}

/** On-screen joystick (multi-touch safe: each one is its own gesture). */
export function Joystick({ size, color, onChange, label }: { size: number; color: string; onChange: (x: number, y: number) => void; label: string }) {
  const { theme } = useTheme();
  const kx = useSharedValue(0);
  const ky = useSharedValue(0);
  const r = size / 2;
  const move = (ex: number, ey: number) => {
    let dx = (ex - r) / (r * 0.75);
    let dy = (ey - r) / (r * 0.75);
    const d = len(dx, dy);
    if (d > 1) {
      dx /= d;
      dy /= d;
    }
    kx.value = dx * r * 0.55;
    ky.value = dy * r * 0.55;
    onChange(d < 0.15 ? 0 : dx, d < 0.15 ? 0 : dy);
  };
  const reset = () => {
    kx.value = 0;
    ky.value = 0;
    onChange(0, 0);
  };
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin((e) => move(e.x, e.y))
    .onUpdate((e) => move(e.x, e.y))
    .onFinalize(reset);
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: kx.value }, { translateY: ky.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <View
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        style={{ width: size, height: size, borderRadius: r, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}
      >
        <Animated.View style={[{ width: size * 0.44, height: size * 0.44, borderRadius: size * 0.22, backgroundColor: color, borderWidth: 2, borderColor: palette.ink, boxShadow: `2px 2px 0px ${palette.ink}` }, knob]} />
      </View>
    </GestureDetector>
  );
}

export function ActionButton({ size, color, emoji, label, onChange }: { size: number; color: string; emoji: string; label: string; onChange: (down: boolean) => void }) {
  const pressed = useSharedValue(0);
  const pan = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onBegin(() => {
      pressed.value = 1;
      onChange(true);
    })
    .onFinalize(() => {
      pressed.value = 0;
      onChange(false);
    });
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: pressed.value * 3 }, { translateY: pressed.value * 3 }] }));
  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel={label}
        style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `3px 3px 0px ${palette.ink}` }, style]}
      >
        <Text style={{ fontSize: size * 0.4, lineHeight: size * 0.5 }}>{emoji}</Text>
      </Animated.View>
    </GestureDetector>
  );
}

/** Inputs are written outside render (module helpers keep the component compilable). */
function setStick(bank: InputBank, slot: number, x: number, y: number) {
  bank[slot].x = x;
  bank[slot].y = y;
}
function setAction(bank: InputBank, slot: number, down: boolean) {
  bank[slot].action = down;
}

function ControlCluster({ player, bank, slot, compact, action, mirror }: { player: PlayerProfile; bank: InputBank; slot: number; compact: boolean; action: { label: string; emoji: string }; mirror?: boolean }) {
  const stick = compact ? 96 : 124;
  const btn = compact ? 58 : 72;
  const items = [
    <Joystick key="j" size={stick} color={player.color} label={`Control de ${player.name}`} onChange={(x, y) => setStick(bank, slot, x, y)} />,
    <ActionButton key="b" size={btn} color={player.color} emoji={action.emoji} label={`${action.label} (${player.name})`} onChange={(d) => setAction(bank, slot, d)} />,
  ];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: compact ? 8 : 18 }}>
      {mirror ? items.reverse() : items}
    </View>
  );
}

/* ───────────────────────── host ───────────────────────── */

type Phase = 'countdown' | 'play' | 'roundEnd';

/** Fills empty seats with CPU bots so arenas always have `seats` critters (4 unless the game asks for more). */
export function arenaPlayers(players: PlayerProfile[], seats = 4): PlayerProfile[] {
  const used = new Set(players.map((p) => p.color));
  const out = players.slice(0, seats);
  let i = 0;
  while (out.length < seats) {
    const bot = cpuPlayer(i);
    const color = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.grape, palette.sunshine].find((c) => !used.has(c)) ?? bot.color;
    used.add(color);
    out.push({ ...bot, color });
    i++;
  }
  return out;
}

export function ArenaHost<S>({ game, props }: { game: RealtimeGame<S>; props: GameProps }) {
  const { setup, paused, fx, onFinish, reducedMotion } = props;
  const { theme } = useTheme();
  const { width: winW, height: winH } = useWindowDimensions();
  const baseOpts: RealtimeOptions = { difficulty: setup.difficulty, variant: setup.variant, extra: setup.extra };
  // computed once (useState initializers: cheap re-renders and compiler friendly)
  const [layout] = useState(() => game.arrange?.(Math.min(4, setup.players.filter((p) => !p.cpu).length), baseOpts) ?? { seats: 4 });
  const opts: RealtimeOptions = { ...baseOpts, teams: layout.teams };
  const teamOf = layout.teams;
  const teams = game.teams && teamOf ? { list: game.teams.list, of: (i: number) => teamOf[i] ?? 0 } : undefined;
  const [players] = useState(() => arenaPlayers(setup.players, layout.seats).map((p, i) => (teams ? { ...p, color: teams.list[teams.of(i)]?.color ?? p.color } : p)));
  const humanSlots = players.map((p, i) => (p.cpu ? -1 : i)).filter((i) => i >= 0);
  const rounds = setup.variant === '1' ? 1 : setup.variant === '5' ? 5 : 3;
  /** "Fácil" runs the whole arena a bit slower for the youngest kids. */
  const speed = setup.difficulty === 'facil' ? 0.85 : 1;

  const [round, setRound] = useState(1);
  const [phase, setPhase] = useState<Phase>('countdown');
  const [count, setCount] = useState(3);
  const [roundWinner, setRoundWinner] = useState<number | null>(null);
  const [tally, setTally] = useState<number[]>(() => players.map(() => 0));
  const [initialState] = useState(() => game.init(players, setup.seed, opts));
  const stateRef = useRef<S>(initialState);
  const [bank] = useState<InputBank>(() => players.map(() => ({ ...NO_INPUT })));
  const readKeys = useKeyboardInputs(humanSlots.length);
  const bufRef = useRef<number[] | null>(null);
  const frame = useSharedValue<number[]>(new Array(BUFFER_HEADER + game.slots * SPRITE_STRIDE).fill(0));
  const [hud, setHud] = useState<ArenaHud>(() => game.hud(initialState));
  /** Every human critter is out (checked by the loop, so render never reads the live state). */
  const [allHumansOut, setAllHumansOut] = useState(false);
  /** Scratch buffer the loop packs sprites into (only touched in effects). */
  const getBuf = () => {
    if (!bufRef.current) bufRef.current = new Array(BUFFER_HEADER + game.slots * SPRITE_STRIDE).fill(0);
    return bufRef.current;
  };
  const hudKey = useRef('');
  const lastHaptic = useRef(0);
  const shakeAmp = useRef(0);

  // Initial frame
  useEffect(() => {
    const buf = getBuf();
    game.pack(stateRef.current, buf);
    frame.set(buf.slice());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  // Countdown 3-2-1
  useEffect(() => {
    if (phase !== 'countdown' || paused) return;
    if (count === 0) {
      const t = setTimeout(() => setPhase('play'), 550);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      setCount((c) => c - 1);
      if (count === 1) {
        fx.play('go');
        juice.punch(0.05);
      } else fx.play('tick', { pitch: 1 + (3 - count) * 0.1 });
    }, 750);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, count, paused]);

  // Fixed-step loop
  useEffect(() => {
    if (phase !== 'play' || paused) return;
    let raf = 0;
    let last = 0;
    let acc = 0;
    let frames = 0;
    let alive = true;
    const loop = (t: number) => {
      if (!alive) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : STEP;
      last = t;
      acc += dt * juice.timeScale() * speed;
      let s = stateRef.current;
      let steps = 0;
      while (acc >= STEP && steps < 6) {
        const inputs = players.map((p, i) => {
          if (p.cpu) return game.bot(s, i, setup.difficulty);
          const k = humanSlots.indexOf(i);
          return readKeys(k) ?? bank[i];
        });
        s = game.step(s, inputs, STEP);
        acc -= STEP;
        steps++;
      }
      if (steps === 6) acc = 0;
      stateRef.current = s;

      // feedback
      const events = game.drainEvents(s);
      if (events.length) {
        const now = t;
        for (const e of events) {
          if (e.type === 'shake' || e.type === 'out') shakeAmp.current = reducedMotion ? 0 : 2.2;
          if (e.type === 'out') {
            juice.hitStop(90);
            juice.flash('#FFFFFF', 0.25);
          } else if (e.type === 'good' && e.player !== undefined && !players[e.player]?.cpu) {
            juice.comboHit();
          }
        }
        if (now - lastHaptic.current > 90) {
          lastHaptic.current = now;
          const e = events.find((x) => x.player === undefined || !players[x.player]?.cpu) ?? events[0];
          if (e.type === 'good') fx.good();
          else if (e.type === 'bad' || e.type === 'out') fx.bad();
          else fx.bump();
        }
      }

      const buf = getBuf();
      game.pack(s, buf);
      if (shakeAmp.current > 0.05) {
        buf[0] = (hash01(frames, 1) - 0.5) * shakeAmp.current * 2;
        buf[1] = (hash01(frames, 2) - 0.5) * shakeAmp.current * 2;
        shakeAmp.current *= 0.85;
      } else {
        buf[0] = 0;
        buf[1] = 0;
      }
      frame.set(buf.slice());

      frames += 1;
      if (frames % 6 === 0) {
        // whole seconds: the clock only shows those, and a fractional time made the HUD "change" (and the arena re-render) every check
        const raw = game.hud(s);
        const h = { ...raw, timeLeft: Math.ceil(raw.timeLeft) };
        const key = JSON.stringify(h);
        if (key !== hudKey.current) {
          hudKey.current = key;
          setHud(h);
        }
        const out = !!game.isOut && humanSlots.length > 0 && humanSlots.every((i) => game.isOut!(s, i));
        setAllHumansOut(out);
      }

      if (game.isOver(s)) {
        setHud(game.hud(s));
        const winner = game.ranking(s)[0];
        setRoundWinner(winner);
        setTally((tl) => tl.map((v, i) => ((teams ? teams.of(i) === teams.of(winner) : i === winner) ? v + 1 : v)));
        setPhase('roundEnd');
        juice.punch(0.06);
        juice.flash('#FFF7EC', 0.35);
        if (teams ? players.some((p, i) => !p.cpu && teams.of(i) === teams.of(winner)) : !players[winner]?.cpu) {
          fx.win();
          juice.confetti(30);
        } else fx.play('lose', { volume: 0.6 });
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused]);

  // Between rounds
  useEffect(() => {
    if (phase !== 'roundEnd' || paused) return;
    const t = setTimeout(() => {
      if (round >= rounds) {
        const order = players.map((_, i) => i).sort((a, b) => tally[b] - tally[a] || game.ranking(stateRef.current).indexOf(a) - game.ranking(stateRef.current).indexOf(b));
        const team = teams?.list[teams.of(order[0])];
        const humanWon = teams ? players.some((p, i) => !p.cpu && teams.of(i) === teams.of(order[0])) : !players[order[0]].cpu;
        const result: GameResult = {
          ranking: order,
          won: humanWon,
          score: humanSlots.length === 1 ? tally[humanSlots[0]] : undefined,
          summary: `${team ? `${team.emoji} ${team.name}` : `${players[order[0]].emoji} ${players[order[0]].name}`} ganó ${tally[order[0]]} ${tally[order[0]] === 1 ? 'ronda' : 'rondas'}`,
        };
        onFinish(result);
        return;
      }
      stateRef.current = game.init(players, setup.seed + round * 101, opts);
      setAllHumansOut(false);
      setHud(game.hud(stateRef.current));
      setRound((r) => r + 1);
      setCount(3);
      setRoundWinner(null);
      setPhase('countdown');
    }, 2200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused]);

  // Layout
  const [area, setArea] = useState({ w: winW, h: winH });
  const landscape = area.w > area.h * 1.15;
  const humans = humanSlots.length;
  const compact = humans > 1 || Math.min(area.w, area.h) < 420;
  const ctrlH = compact ? 110 : 140;
  const ctrlW = compact ? 180 : 230;
  const hudH = 44;
  const topCtrl = !landscape && humans > 2;
  const side = landscape
    ? Math.max(120, Math.min(area.h - hudH - 8, area.w - (Platform.OS === 'web' && humans <= 1 && area.w > 900 ? 0 : 2 * ctrlW)))
    : Math.max(120, Math.min(area.w - 8, area.h - hudH - ctrlH * (topCtrl ? 2 : 1) - 12));
  const scale = side / WORLD;
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: (frame.value[0] ?? 0) * scale }, { translateY: (frame.value[1] ?? 0) * scale }] }));

  // The kid is out and only bots are left: offer to end the whole match with a random bot winner.
  const isOut = game.isOut;
  const humansOut = !!isOut && !teams && phase === 'play' && humanSlots.length > 0 && players.some((p) => p.cpu) && allHumansOut;
  const finishNow = () => {
    if (!isOut) return;
    const s = stateRef.current;
    const stillIn = players.map((_, i) => i).filter((i) => players[i].cpu && !isOut(s, i));
    const { winner, ranking } = pickBotWinner(game.ranking(s), stillIn);
    onFinish({ ranking, won: false, score: humanSlots.length === 1 ? tally[humanSlots[0]] : undefined, summary: `${players[winner].emoji} ${players[winner].name} ganó por sorteo 🎲` });
  };

  const Scene = game.Scene;
  const cluster = (k: number, mirror = false) => {
    const i = humanSlots[k];
    if (i === undefined) return <View key={`e${k}`} />;
    return <ControlCluster key={k} player={players[i]} bank={bank} slot={i} compact={compact} action={game.action} mirror={mirror} />;
  };

  const scoreboard = (
    <View style={{ height: hudH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, flexWrap: 'nowrap' }}>
      {(teams ? teams.list.map((_, t) => players.findIndex((_p, i) => teams.of(i) === t)).filter((i) => i >= 0) : players.map((_, i) => i)).map((i) => ({ p: players[i], i })).map(({ p, i }) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: p.color }}>
          <Text style={{ fontSize: players.length > 6 ? 12 : 15 }}>{teams ? players.filter((_p, k) => teams.of(k) === teams.of(i)).map((m) => m.emoji).join('') : p.emoji}</Text>
          <Text variant="bodyBold" color={palette.ink}>
            {hud.scores[i]}
          </Text>
          {rounds > 1 && (
            <Text variant="tiny" color={palette.ink}>
              {'★'.repeat(tally[i])}
            </Text>
          )}
        </View>
      ))}
      <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: hud.timeLeft <= 10 ? palette.danger : theme.colors.surface }}>
        <Text variant="bodyBold" color={hud.timeLeft <= 10 ? '#fff' : theme.colors.text}>
          ⏱ {Math.ceil(hud.timeLeft)}
        </Text>
      </View>
    </View>
  );

  const stage = (
    <View style={{ width: side, height: side, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, overflow: 'hidden', backgroundColor: palette.night3, boxShadow: `4px 4px 0px ${theme.colors.shadow}` }}>
      <Animated.View style={[{ width: side, height: side }, shake]}>
        <Scene frame={frame} players={players} scale={scale} hud={hud} reducedMotion={reducedMotion} />
      </Animated.View>
      {phase === 'countdown' && (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,18,31,0.35)' }}>
          {round > 1 || rounds > 1 ? (
            <Text variant="h3" color={palette.cream}>
              Ronda {round} de {rounds}
            </Text>
          ) : null}
          <Animated.View key={count} entering={reducedMotion ? FadeIn : ZoomIn.springify().damping(10)} exiting={FadeOut.duration(120)}>
            <Text style={{ fontSize: Math.min(110, side * 0.3), lineHeight: Math.min(130, side * 0.36), fontFamily: 'BricolageGrotesque_800ExtraBold', color: palette.sunshine }}>{count > 0 ? count : '¡YA!'}</Text>
          </Animated.View>
          {round === 1 && Platform.OS === 'web' && count > 0 && (
            <Text variant="small" color={palette.cream} center>
              {humanSlots.map((_, k) => `${players[humanSlots[k]].emoji} ${humans === 1 ? 'WASD o flechas + Espacio' : KEY_HELP[k]}`).join('   ·   ')}
            </Text>
          )}
        </View>
      )}
      {phase === 'roundEnd' && roundWinner !== null && (
        <Animated.View entering={ZoomIn.springify().damping(12)} pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,18,31,0.45)', gap: 8 }}>
          <Text style={{ fontSize: 64, lineHeight: 76 }}>{teams ? teams.list[teams.of(roundWinner)].emoji : players[roundWinner].emoji}</Text>
          <Text variant="h2" color={palette.cream} center>
            ¡{teams ? teams.list[teams.of(roundWinner)].name : players[roundWinner].name} gana la ronda!
          </Text>
        </Animated.View>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }} onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {landscape ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: ctrlW, alignSelf: 'stretch', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 }}>
            {cluster(2)}
            {cluster(0)}
          </View>
          <View style={{ alignItems: 'center' }}>
            {scoreboard}
            {stage}
          </View>
          <View style={{ width: ctrlW, alignSelf: 'stretch', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12 }}>
            {cluster(3, true)}
            {humans === 1 ? <View /> : cluster(1, true)}
          </View>
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'space-between' }}>
          {topCtrl && (
            <View style={{ height: ctrlH, width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10 }}>
              {cluster(2)}
              {cluster(3, true)}
            </View>
          )}
          {scoreboard}
          {stage}
          <View style={{ height: ctrlH, width: '100%', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 10 }}>
            {humans === 1 ? (
              <>
                <Joystick size={compact ? 104 : 124} color={players[humanSlots[0]].color} label={`Control de ${players[humanSlots[0]].name}`} onChange={(x, y) => setStick(bank, humanSlots[0], x, y)} />
                <ActionButton size={compact ? 70 : 84} color={players[humanSlots[0]].color} emoji={game.action.emoji} label={game.action.label} onChange={(d) => setAction(bank, humanSlots[0], d)} />
              </>
            ) : (
              <>
                {cluster(0)}
                {cluster(1, true)}
              </>
            )}
          </View>
        </View>
      )}
      {humansOut && <QuickFinish onFinish={finishNow} reducedMotion={reducedMotion} />}
    </View>
  );
}

export function realtimeComponent<S>(game: RealtimeGame<S>): ComponentType<GameProps> {
  function ArenaGameScreen(props: GameProps) {
    return <ArenaHost game={game} props={props} />;
  }
  return ArenaGameScreen;
}

/* ───────────────────────── solo arcade loop ───────────────────────── */

/**
 * rAF loop with a fixed step for solo arcade games (snake, catcher, breakout).
 * `tick(dt)` runs at 60 Hz while `running`; keep game state in refs and push render data
 * to shared values (see `Sprite`) so the loop doesn't re-render React each frame.
 */
export function useFixedLoop(running: boolean, tick: (dt: number) => void) {
  const fn = useRef(tick);
  useEffect(() => {
    fn.current = tick;
  });
  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = 0;
    let acc = 0;
    let alive = true;
    const loop = (t: number) => {
      if (!alive) return;
      const dt = last ? Math.min(0.1, (t - last) / 1000) : STEP;
      last = t;
      acc += dt * juice.timeScale();
      let n = 0;
      while (acc >= STEP && n < 6) {
        fn.current(STEP);
        acc -= STEP;
        n++;
      }
      if (n === 6) acc = 0;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
  }, [running]);
}

export type { Fx };
