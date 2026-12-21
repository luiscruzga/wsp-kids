/**
 * "Juice": the shared game-feel bus for every Arcade game.
 *
 * Games call `juice.*` (plain JS, cheap, safe to call from game loops) and the `FxLayer`
 * mounted by `GamePlayer` draws the effects on top of the game: pooled particles on the
 * UI thread, score popups, combo meter, screen shake, flashes, celebrations. Loops built on
 * `useFixedLoop` / `ArenaHost` read `juice.timeScale()` so hit-stop and slow-motion work
 * everywhere for free.
 *
 * Coordinates are pixels relative to the game area (the FxLayer). Without coordinates, the
 * effect appears where the kid last touched (perfect for board/puzzle games) or centered.
 * `juice.fromWindow(x, y)` converts window coordinates (e.g. `measureInWindow`).
 */

import { createEmitter, type BurstOpts, type Spawn } from './emitter';

export type { BurstOpts, ParticleKind, Spawn } from './emitter';
export { FX_COLORS } from './emitter';

export type JuiceEvent =
  | { type: 'spawn'; items: Spawn[] }
  | { type: 'popup'; text: string; x: number; y: number; color: string; big: boolean; rise?: number }
  | { type: 'shake'; amp: number }
  | { type: 'flash'; color: string; alpha: number }
  | { type: 'combo'; n: number }
  | { type: 'banner'; text: string; color: string; emoji?: string; at: 'top' | 'center' }
  | { type: 'zoom'; amount: number };

const particles = createEmitter();

type Listener = (e: JuiceEvent) => void;
const listeners = new Set<Listener>();
const emit = (e: JuiceEvent) => listeners.forEach((l) => l(e));

let layerOrigin = { x: 0, y: 0, w: 0, h: 0 };
let lastTouch = { x: -1, y: -1, at: 0 };
let reduced = false;
let enabled = true;

// time scale (hit-stop / slow motion)
let scaleUntil = 0;
let scaleValue = 1;

// combo
let comboN = 0;
let comboAt = 0;
const COMBO_WINDOW = 3200;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function where(x?: number, y?: number): { x: number; y: number } {
  if (x !== undefined && y !== undefined) return { x, y };
  if (lastTouch.x >= 0 && now() - lastTouch.at < 2500) return { x: lastTouch.x, y: lastTouch.y };
  return { x: layerOrigin.w / 2, y: layerOrigin.h / 2 };
}

export const juice = {
  /** Global particle emitter (FxLayer's ParticleLayer listens to it). */
  particles,
  subscribe(l: Listener) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  /** FxLayer internals. */
  _setLayer(o: { x: number; y: number; w: number; h: number }) {
    layerOrigin = o;
  },
  /** Remember a touch point (window coords) so effects without coordinates appear there. */
  touchAt(windowX: number, windowY: number) {
    juice._touch(windowX, windowY);
  },
  _touch(windowX: number, windowY: number) {
    lastTouch = { x: windowX - layerOrigin.x, y: windowY - layerOrigin.y, at: now() };
  },
  _config(o: { reducedMotion: boolean; enabled?: boolean }) {
    reduced = o.reducedMotion;
    enabled = o.enabled ?? true;
  },
  get reducedMotion() {
    return reduced;
  },
  size() {
    return { w: layerOrigin.w, h: layerOrigin.h };
  },
  /** Window → layer coordinates. */
  fromWindow(x: number, y: number) {
    return { x: x - layerOrigin.x, y: y - layerOrigin.y };
  },
  lastTouch() {
    return where();
  },

  burst(x?: number, y?: number, o: BurstOpts = {}) {
    if (!enabled) return;
    const p = where(x, y);
    particles.burst(p.x, p.y, o);
  },
  /** Small happy sparkle (dots + a few stars + a ring). */
  sparkle(x?: number, y?: number, colors?: string[]) {
    if (!enabled) return;
    const p = where(x, y);
    particles.sparkle(p.x, p.y, colors);
  },
  /** Expanding shockwave ring. */
  ring(x?: number, y?: number, color = '#FFC83D', size = 90) {
    if (!enabled) return;
    const p = where(x, y);
    particles.ring(p.x, p.y, color, size);
  },
  /** White puffs (crashes, landings). */
  smoke(x?: number, y?: number) {
    if (!enabled) return;
    const p = where(x, y);
    particles.smoke(p.x, p.y);
  },
  /** Short-lived dot that stays in place (call every few frames for trails). */
  trail(x: number, y: number, color = '#FFC83D', size = 8) {
    if (enabled) particles.trail(x, y, color, size);
  },
  confetti(count = 36) {
    const { w } = layerOrigin;
    for (let i = 0; i < 3; i++) juice.burst(w * (0.2 + i * 0.3), -10, { kind: 'confetti', count: Math.ceil(count / 3), speed: 320, angle: Math.PI / 2, spread: 2.2, life: 1.8, gravity: 420 });
  },
  /** Floating "+100" that bounces in and drifts up. `rise` = how many px it travels (keep it small next to things the kid must see). */
  popup(text: string, x?: number, y?: number, o: { color?: string; big?: boolean; rise?: number } = {}) {
    if (!enabled) return;
    const p = where(x, y);
    emit({ type: 'popup', text, x: p.x, y: p.y, color: o.color ?? '#FFC83D', big: !!o.big, rise: o.rise });
  },
  /**
   * Banner ("¡COMBO x5!", "¡NIVEL 3!"). By default it is a compact ribbon at the TOP of the game
   * so it never covers the playfield. Use `at: 'center'` only when play is stopped (round end,
   * "¡YA!" countdown, a board game's winning line).
   */
  banner(text: string, o: { color?: string; emoji?: string; at?: 'top' | 'center' } = {}) {
    if (!enabled) return;
    emit({ type: 'banner', text, color: o.color ?? '#FFC83D', emoji: o.emoji, at: o.at ?? 'top' });
  },
  shake(amp = 7) {
    if (!enabled || reduced) return;
    emit({ type: 'shake', amp: Math.min(amp, 18) });
  },
  flash(color = '#FFFFFF', alpha = 0.35) {
    if (!enabled) return;
    emit({ type: 'flash', color, alpha: reduced ? Math.min(alpha, 0.15) : alpha });
  },
  /** Quick camera punch (zoom in and back). */
  punch(amount = 0.04) {
    if (!enabled || reduced) return;
    emit({ type: 'zoom', amount });
  },
  /** Freeze game loops for a few ms on a big impact. */
  hitStop(ms = 70) {
    if (reduced) return;
    scaleUntil = now() + ms;
    scaleValue = 0;
  },
  /** Slow loops down (final moment). */
  slowMo(ms = 900, scale = 0.3) {
    if (reduced) return;
    scaleUntil = now() + ms;
    scaleValue = scale;
  },
  /** Multiplier for loop dt (0 = hit-stop, <1 = slow motion). */
  timeScale(): number {
    if (scaleUntil && now() < scaleUntil) return scaleValue;
    scaleUntil = 0;
    return 1;
  },

  /** Combo meter: call on each success; returns the current combo. */
  comboHit(): number {
    const t = now();
    comboN = t - comboAt < COMBO_WINDOW ? comboN + 1 : 1;
    comboAt = t;
    emit({ type: 'combo', n: comboN });
    return comboN;
  },
  comboReset() {
    if (comboN === 0) return;
    comboN = 0;
    emit({ type: 'combo', n: 0 });
  },
  /** Show an externally counted combo (games with their own combo logic). */
  comboSet(n: number) {
    comboN = n;
    comboAt = now();
    emit({ type: 'combo', n });
  },
  get combo() {
    return comboN;
  },

  /** Full win celebration: confetti + stars + flash. */
  celebrate() {
    const { w, h } = layerOrigin;
    juice.confetti(42);
    juice.burst(w / 2, h / 2, { kind: 'star', count: 12, speed: 420, colors: ['#FFC83D', '#FFF7EC'], gravity: 200, life: 1 });
    juice.ring(w / 2, h / 2, '#FFC83D', Math.max(w, h) * 0.6);
    juice.flash('#FFF7EC', 0.4);
  },
};

export type Juice = typeof juice;
