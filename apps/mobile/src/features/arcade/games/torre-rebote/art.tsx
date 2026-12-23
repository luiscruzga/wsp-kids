/**
 * Drawing for "Torre Rebote": a pseudo-3D tower (rings as ellipses with a front side face, the
 * back half hidden by the pole), level backdrops with parallax decorations and the ball.
 *
 * The tower is drawn in tower-space units inside an SVG whose viewBox covers only the floors
 * on screen; `buildView` turns the simulation into a small, plain snapshot so the SVG can be
 * re-rendered at ~30 fps with few elements (runs of equal segments are merged into one path,
 * all spikes of a floor go in one path).
 */
import { memo } from 'react';
import { PixelRatio, Platform, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/tokens';
import { Face, type Mood } from '../../characters';
import { CX, floorRot, GAP, H, K, R_BALL_PATH, R_IN, R_OUT, SEG, SEGS, STAR_LIFT, THICK, TILT, W, wrap, type Floor, type SegKind, type TowerState } from './logic';

/* ───────────────────────── colors ───────────────────────── */

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
/** Mix two palette colors (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  const c = x.map((v, i) => Math.round(v + (y[i] - v) * t));
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
const INK = palette.ink;
const LIGHT = palette.paper;

export type Deco = 'candy' | 'ocean' | 'space' | 'jungle';
export interface LevelTheme {
  id: Deco;
  name: string;
  emoji: string;
  bg: [string, string];
  ring: string;
  pole: string;
}

export const THEMES: LevelTheme[] = [
  { id: 'candy', name: 'Dulcería', emoji: '🍭', bg: [mix(palette.bubblegum, palette.cream, 0.55), mix(palette.grape, palette.cream, 0.35)], ring: palette.mint, pole: mix(palette.cream, palette.bubblegum, 0.25) },
  { id: 'ocean', name: 'Fondo del mar', emoji: '🐠', bg: [mix(palette.sky, palette.cream, 0.4), mix(palette.sky, palette.ink, 0.5)], ring: palette.sunshine, pole: mix(palette.mint, palette.cream, 0.2) },
  { id: 'space', name: 'Espacio', emoji: '🪐', bg: [palette.night, mix(palette.grape, palette.night, 0.45)], ring: palette.tangerine, pole: palette.moon },
  { id: 'jungle', name: 'Selva', emoji: '🌴', bg: [mix(palette.lime, palette.cream, 0.45), mix(palette.mint, palette.ink, 0.35)], ring: palette.bubblegum, pole: mix(palette.tangerine, palette.ink, 0.4) },
];
export const themeFor = (level: number) => THEMES[(level - 1) % THEMES.length];

const FINISH_COLORS = [palette.sunshine, palette.tangerine, palette.bubblegum, palette.grape, palette.sky, palette.mint];

function baseColor(kind: SegKind, theme: LevelTheme, idx: number) {
  switch (kind) {
    case K.SPIKE:
      return palette.danger;
    case K.GLASS:
      return palette.sky;
    case K.TRAMP:
      return palette.sunshine;
    case K.FINISH:
      return FINISH_COLORS[idx % FINISH_COLORS.length];
    default:
      return theme.ring;
  }
}

/* ───────────────────────── snapshot ───────────────────────── */

export interface Piece {
  /** Screen angles, t0 < t1, inside one half (back or front). */
  t0: number;
  t1: number;
  kind: SegKind;
  idx: number;
  /** Draw the cut wall at t0 / t1 (next to a hole). */
  cap0: boolean;
  cap1: boolean;
  /** Raised (moving spike block). */
  lift: number;
}
export interface FloorView {
  i: number;
  y: number;
  back: Piece[];
  front: Piece[];
  star: { x: number; y: number; front: boolean } | null;
}
export interface TowerView {
  y0: number;
  h: number;
  floors: FloorView[];
  poleTop: number;
  poleBottom: number;
  theme: number;
}

const hole = (k: SegKind) => k === K.GAP || k === K.BROKEN;

interface Run {
  a0: number;
  a1: number;
  kind: SegKind;
  idx: number;
  cap0: boolean;
  cap1: boolean;
  lift: number;
}

function runsOf(f: Floor): Run[] {
  if (f.smashed) return [];
  const segs = f.segs;
  const out: Run[] = [];
  // start at a boundary so runs don't wrap (FINISH is never merged: each tile has its color)
  let start = 0;
  for (let j = 0; j < SEGS; j++) {
    if (segs[j] !== segs[(j + SEGS - 1) % SEGS] || segs[j] === K.FINISH) {
      start = j;
      break;
    }
  }
  let j = 0;
  while (j < SEGS) {
    const a = (start + j) % SEGS;
    const kind = segs[a];
    let n = 1;
    if (kind !== K.FINISH) while (j + n < SEGS && segs[(start + j + n) % SEGS] === kind) n++;
    if (!hole(kind)) {
      out.push({
        a0: (start + j) * SEG,
        a1: (start + j + n) * SEG,
        kind,
        idx: a,
        cap0: hole(segs[(a + SEGS - 1) % SEGS]),
        cap1: hole(segs[(start + j + n) % SEGS]),
        lift: 0,
      });
    }
    j += n;
  }
  for (const m of f.movers) out.push({ a0: m.a, a1: m.a + m.w, kind: K.SPIKE, idx: 0, cap0: true, cap1: true, lift: 1.6 });
  return out;
}

/** Splits a run (local angles) at the back/front boundaries (screen angles 0 and π). */
function splitRun(r: Run, rot: number, back: Piece[], front: Piece[]) {
  const t0 = wrap(r.a0 + rot);
  const t1 = t0 + (r.a1 - r.a0);
  let a = t0;
  let k = Math.floor(t0 / Math.PI) + 1;
  while (a < t1 - 1e-6) {
    const b = Math.min(t1, k * Math.PI);
    if (b - a > 1e-4) {
      const mid = (a + b) / 2;
      const piece: Piece = { t0: a, t1: b, kind: r.kind, idx: r.idx, cap0: a === t0 && r.cap0, cap1: b === t1 && r.cap1, lift: r.lift };
      (Math.sin(mid) > 0 ? front : back).push(piece);
    }
    a = b;
    k++;
  }
}

export function floorView(f: Floor, i: number, rot: number): FloorView {
  const back: Piece[] = [];
  const front: Piece[] = [];
  for (const r of runsOf(f)) splitRun(r, rot, back, front);
  let star: FloorView['star'] = null;
  if (f.star !== null && !f.smashed) {
    const t = f.star + rot;
    star = { x: CX + R_BALL_PATH * Math.cos(t), y: f.y - STAR_LIFT + R_BALL_PATH * Math.sin(t) * TILT, front: Math.sin(t) > 0 };
  }
  return { i, y: f.y, back, front, star };
}

/** Floors that can be on screen right now. */
export function visibleRange(s: TowerState) {
  const n = s.floors.length;
  const top = s.floors[0]?.y ?? 0;
  const i0 = Math.max(0, Math.floor((s.cam - 24 - top) / GAP));
  const i1 = Math.min(n - 1, Math.ceil((s.cam + H + 12 - top) / GAP));
  return [i0, i1] as const;
}

export function buildView(s: TowerState): TowerView {
  const [i0, i1] = visibleRange(s);
  const floors: FloorView[] = [];
  for (let i = i0; i <= i1; i++) floors.push(floorView(s.floors[i], i, floorRot(s, s.floors[i])));
  const first = s.floors[0];
  const last = s.floors[s.floors.length - 1];
  const y0 = (s.floors[i0]?.y ?? 0) - GAP;
  return { y0, h: (i1 - i0 + 2) * GAP + 4, floors, poleTop: first.y - 26, poleBottom: last.y + THICK, theme: (s.built - 1) % THEMES.length };
}

/* ───────────────────────── geometry ───────────────────────── */

const P = (n: number) => (Math.round(n * 100) / 100).toString();
const ox = (t: number, r: number) => CX + r * Math.cos(t);
const oy = (t: number, r: number, y: number) => y + r * Math.sin(t) * TILT;
const pt = (t: number, r: number, y: number) => `${P(ox(t, r))} ${P(oy(t, r, y))}`;

function topPath(t0: number, t1: number, y: number) {
  const large = t1 - t0 > Math.PI ? 1 : 0;
  return `M${pt(t0, R_OUT, y)}A${R_OUT} ${P(R_OUT * TILT)} 0 ${large} 1 ${pt(t1, R_OUT, y)}L${pt(t1, R_IN, y)}A${R_IN} ${P(R_IN * TILT)} 0 ${large} 0 ${pt(t0, R_IN, y)}Z`;
}
function sidePath(t0: number, t1: number, y: number, h: number) {
  return `M${pt(t0, R_OUT, y)}A${R_OUT} ${P(R_OUT * TILT)} 0 0 1 ${pt(t1, R_OUT, y)}L${pt(t1, R_OUT, y + h)}A${R_OUT} ${P(R_OUT * TILT)} 0 0 0 ${pt(t0, R_OUT, y + h)}Z`;
}
function wallPath(t: number, y: number, h: number) {
  return `M${pt(t, R_OUT, y)}L${pt(t, R_IN, y)}L${pt(t, R_IN, y + h)}L${pt(t, R_OUT, y + h)}Z`;
}
function arcPath(t0: number, t1: number, r: number, y: number) {
  return `M${pt(t0, r, y)}A${r} ${P(r * TILT)} 0 0 1 ${pt(t1, r, y)}`;
}
/** All spikes of the given pieces in one path (two rows of cones). */
function spikesPath(pieces: Piece[], y: number, lit: boolean) {
  let d = '';
  for (const p of pieces) {
    if (p.kind !== K.SPIKE) continue;
    const yy = y - p.lift;
    for (const r of [R_IN + 8, R_OUT - 7]) {
      const step = 9 / r; // ~9 units apart
      const n = Math.max(1, Math.round((p.t1 - p.t0) / step));
      for (let k = 0; k < n; k++) {
        const t = p.t0 + ((k + 0.5) * (p.t1 - p.t0)) / n;
        const x = ox(t, r);
        const by = oy(t, r, yy);
        const hw = 2.6;
        const hgt = 6.5;
        d += lit ? `M${P(x - hw)} ${P(by)}L${P(x)} ${P(by - hgt)}L${P(x)} ${P(by + 0.6)}Z` : `M${P(x - hw)} ${P(by)}L${P(x)} ${P(by - hgt)}L${P(x + hw)} ${P(by)}Q${P(x)} ${P(by + 1.4)} ${P(x - hw)} ${P(by)}Z`;
      }
    }
  }
  return d;
}

function starPath(cx: number, cy: number, r: number) {
  let d = '';
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const rr = k % 2 ? r * 0.45 : r;
    d += `${k ? 'L' : 'M'}${P(cx + rr * Math.cos(a))} ${P(cy + rr * Math.sin(a))}`;
  }
  return `${d}Z`;
}

/* ───────────────────────── tower ───────────────────────── */

const KINDS: SegKind[] = [K.SOLID, K.SPIKE, K.GLASS, K.TRAMP];

/** Gradients shared by the whole tower (ids prefixed: web shares one DOM). */
const TowerDefs = memo(function TowerDefs({ theme, id }: { theme: LevelTheme; id: string }) {
  return (
    <Defs>
      {KINDS.map((k) => {
        const c = baseColor(k, theme, 0);
        return (
          <G key={k}>
            <LinearGradient id={`${id}-top${k}`} gradientUnits="userSpaceOnUse" x1={CX - R_OUT} y1="0" x2={CX + R_OUT} y2="0">
              <Stop offset="0" stopColor={mix(c, INK, 0.12)} />
              <Stop offset="0.38" stopColor={mix(c, LIGHT, 0.35)} />
              <Stop offset="1" stopColor={mix(c, INK, 0.18)} />
            </LinearGradient>
            <LinearGradient id={`${id}-side${k}`} gradientUnits="userSpaceOnUse" x1={CX - R_OUT} y1="0" x2={CX + R_OUT} y2="0">
              <Stop offset="0" stopColor={mix(c, INK, 0.6)} />
              <Stop offset="0.35" stopColor={mix(c, INK, 0.18)} />
              <Stop offset="1" stopColor={mix(c, INK, 0.62)} />
            </LinearGradient>
          </G>
        );
      })}
      <LinearGradient id={`${id}-pole`} gradientUnits="userSpaceOnUse" x1={CX - R_IN} y1="0" x2={CX + R_IN} y2="0">
        <Stop offset="0" stopColor={mix(theme.pole, INK, 0.45)} />
        <Stop offset="0.32" stopColor={mix(theme.pole, LIGHT, 0.5)} />
        <Stop offset="0.55" stopColor={theme.pole} />
        <Stop offset="1" stopColor={mix(theme.pole, INK, 0.55)} />
      </LinearGradient>
      <LinearGradient id={`${id}-spike`} x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor={palette.paper} />
        <Stop offset="1" stopColor={mix(palette.moon, INK, 0.3)} />
      </LinearGradient>
      <RadialGradient id={`${id}-star`} cx="0.4" cy="0.35" r="0.7">
        <Stop offset="0" stopColor={palette.cream} />
        <Stop offset="0.45" stopColor={palette.sunshine} />
        <Stop offset="1" stopColor={mix(palette.sunshine, palette.tangerine, 0.6)} />
      </RadialGradient>
    </Defs>
  );
});

const fillTop = (p: Piece, theme: LevelTheme, id: string) => (p.kind === K.FINISH ? mix(baseColor(p.kind, theme, p.idx), LIGHT, 0.15) : `url(#${id}-top${p.kind})`);
const fillSide = (p: Piece, theme: LevelTheme, id: string) => (p.kind === K.FINISH ? mix(baseColor(p.kind, theme, p.idx), INK, 0.35) : `url(#${id}-side${p.kind})`);

function Star({ x, y, id }: { x: number; y: number; id: string }) {
  return (
    <G>
      <Ellipse cx={x} cy={y + STAR_LIFT - 0.5} rx={3} ry={1} fill={INK} fillOpacity={0.18} />
      <Path d={starPath(x, y, 3.8)} fill={`url(#${id}-star)`} stroke={INK} strokeWidth={0.7} strokeLinejoin="round" />
    </G>
  );
}

function BackFloor({ f, theme, id }: { f: FloorView; theme: LevelTheme; id: string }) {
  const spikes = spikesPath(f.back, f.y, false);
  return (
    <G>
      {f.back.map((p, k) => {
        const glass = p.kind === K.GLASS;
        const c = mix(baseColor(p.kind, theme, p.idx), INK, 0.32);
        const y = f.y - p.lift;
        return (
          <G key={k} opacity={glass ? 0.5 : 1}>
            {p.cap0 && Math.cos(p.t0) < 0 && <Path d={wallPath(p.t0, y, THICK + p.lift)} fill={mix(c, INK, 0.3)} stroke={INK} strokeWidth={0.5} />}
            {p.cap1 && Math.cos(p.t1) > 0 && <Path d={wallPath(p.t1, y, THICK + p.lift)} fill={mix(c, INK, 0.3)} stroke={INK} strokeWidth={0.5} />}
            <Path d={topPath(p.t0, p.t1, y)} fill={c} stroke={INK} strokeWidth={0.55} strokeLinejoin="round" />
          </G>
        );
      })}
      {spikes ? <Path d={spikes} fill={mix(palette.moon, INK, 0.35)} stroke={INK} strokeWidth={0.45} strokeLinejoin="round" /> : null}
      {f.star && !f.star.front && <Star x={f.star.x} y={f.star.y} id={id} />}
    </G>
  );
}

function FrontFloor({ f, theme, id }: { f: FloorView; theme: LevelTheme; id: string }) {
  const spikes = spikesPath(f.front, f.y, false);
  const lit = spikesPath(f.front, f.y, true);
  return (
    <G>
      {f.front.map((p, k) => {
        const glass = p.kind === K.GLASS;
        const y = f.y - p.lift;
        const h = THICK + p.lift;
        const wall = mix(baseColor(p.kind, theme, p.idx), INK, 0.45);
        return (
          <G key={k} opacity={glass ? 0.62 : 1}>
            <Path d={sidePath(p.t0, p.t1, y, h)} fill={fillSide(p, theme, id)} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
            {p.cap0 && Math.cos(p.t0) < 0 && <Path d={wallPath(p.t0, y, h)} fill={wall} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />}
            {p.cap1 && Math.cos(p.t1) > 0 && <Path d={wallPath(p.t1, y, h)} fill={wall} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />}
            <Path d={topPath(p.t0, p.t1, y)} fill={fillTop(p, theme, id)} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
            {/* rim light along the outer edge */}
            <Path d={arcPath(p.t0 + 0.04, p.t1 - 0.04, R_OUT - 1.4, y)} stroke={LIGHT} strokeOpacity={glass ? 0.95 : 0.45} strokeWidth={glass ? 1.3 : 0.8} fill="none" strokeLinecap="round" />
            {glass && p.t1 - p.t0 > 0.3 && <Path d={arcPath(p.t0 + 0.12, Math.min(p.t1 - 0.1, p.t0 + 0.4), R_IN + 7, y)} stroke={LIGHT} strokeOpacity={0.9} strokeWidth={1.6} fill="none" strokeLinecap="round" />}
            {p.kind === K.TRAMP && (
              <G>
                <Path d={arcPath(p.t0 + 0.06, p.t1 - 0.06, R_BALL_PATH, y)} stroke={palette.bubblegum} strokeWidth={4.2} fill="none" strokeLinecap="round" />
                <Path d={arcPath(p.t0 + 0.06, p.t1 - 0.06, R_BALL_PATH, y)} stroke={LIGHT} strokeOpacity={0.6} strokeWidth={1} fill="none" strokeLinecap="round" />
              </G>
            )}
          </G>
        );
      })}
      {spikes ? <Path d={spikes} fill={`url(#${id}-spike)`} stroke={INK} strokeWidth={0.55} strokeLinejoin="round" /> : null}
      {lit ? <Path d={lit} fill={LIGHT} fillOpacity={0.55} /> : null}
      {f.star && f.star.front && <Star x={f.star.x} y={f.star.y} id={id} />}
    </G>
  );
}

function Pole({ top, bottom, y0, h, floors, theme, id }: { top: number; bottom: number; y0: number; h: number; floors: FloorView[]; theme: LevelTheme; id: string }) {
  const a = Math.max(top, y0 - 2);
  const b = Math.min(bottom, y0 + h + 2);
  if (b <= a) return null;
  return (
    <G>
      <Rect x={CX - R_IN} y={a} width={R_IN * 2} height={b - a} fill={`url(#${id}-pole)`} />
      <Path d={`M${CX - R_IN} ${a}V${b}M${CX + R_IN} ${a}V${b}`} stroke={INK} strokeWidth={0.7} />
      {/* soft shadow each ring casts on the pole */}
      <Path
        d={floors.map((f) => `M${CX - R_IN} ${P(f.y + THICK)}A${R_IN} ${P(R_IN * TILT)} 0 0 0 ${CX + R_IN} ${P(f.y + THICK)}L${CX + R_IN} ${P(f.y + THICK + 5)}A${R_IN} ${P(R_IN * TILT)} 0 0 1 ${CX - R_IN} ${P(f.y + THICK + 5)}Z`).join('') || 'M0 0'}
        fill={INK}
        fillOpacity={0.16}
      />
      {top >= y0 - 4 && (
        <G>
          <Ellipse cx={CX} cy={top} rx={R_IN} ry={R_IN * TILT} fill={mix(theme.pole, LIGHT, 0.45)} stroke={INK} strokeWidth={0.7} />
          <Path d={`M${CX} ${top}V${top - 14}`} stroke={INK} strokeWidth={1} />
          <Path d={`M${CX} ${top - 14}L${CX + 9} ${top - 11}L${CX} ${top - 8}Z`} fill={palette.tangerine} stroke={INK} strokeWidth={0.7} strokeLinejoin="round" />
        </G>
      )}
    </G>
  );
}

/** Kinds in drawing order (the raised spike blocks go over the ring they slide on). */
const ORDER: SegKind[] = [K.SOLID, K.GLASS, K.TRAMP, K.SPIKE];
const hasFinish = (f: FloorView) => f.back.some((p) => p.kind === K.FINISH) || f.front.some((p) => p.kind === K.FINISH);
/** An empty path keeps the element mounted: the tree has the same shape in every frame. */
const orNone = (d: string) => d || 'M0 0';

/**
 * All the plain floors, one path per kind and part. Floors never overlap inside a half, so they can share paths:
 * ~25 elements whatever is on screen, instead of one set per ring piece (this redraws ~30 times per second).
 * Never `opacity` here: on Android each element that has it is painted into its own full-size bitmap. Use
 * `fillOpacity` / `strokeOpacity`.
 */
function BackFloors({ floors, theme, id }: { floors: FloorView[]; theme: LevelTheme; id: string }) {
  let spikes = '';
  for (const f of floors) spikes += spikesPath(f.back, f.y, false);
  return (
    <G>
      {ORDER.map((kind) => {
        let walls = '';
        let tops = '';
        for (const f of floors)
          for (const p of f.back) {
            if (p.kind !== kind) continue;
            const y = f.y - p.lift;
            if (p.cap0 && Math.cos(p.t0) < 0) walls += wallPath(p.t0, y, THICK + p.lift);
            if (p.cap1 && Math.cos(p.t1) > 0) walls += wallPath(p.t1, y, THICK + p.lift);
            tops += topPath(p.t0, p.t1, y);
          }
        const c = mix(baseColor(kind, theme, 0), INK, 0.32);
        const o = kind === K.GLASS ? 0.5 : 1;
        return (
          <G key={kind}>
            <Path d={orNone(walls)} fillOpacity={o} strokeOpacity={o} fill={mix(c, INK, 0.3)} stroke={INK} strokeWidth={0.5} />
            <Path d={orNone(tops)} fillOpacity={o} strokeOpacity={o} fill={c} stroke={INK} strokeWidth={0.55} strokeLinejoin="round" />
          </G>
        );
      })}
      <Path d={orNone(spikes)} fill={mix(palette.moon, INK, 0.35)} stroke={INK} strokeWidth={0.45} strokeLinejoin="round" />
      {floors.map((f) => (f.star && !f.star.front ? <Star key={f.i} x={f.star.x} y={f.star.y} id={id} /> : null))}
    </G>
  );
}

function FrontFloors({ floors, theme, id }: { floors: FloorView[]; theme: LevelTheme; id: string }) {
  let spikes = '';
  let lit = '';
  for (const f of floors) {
    spikes += spikesPath(f.front, f.y, false);
    lit += spikesPath(f.front, f.y, true);
  }
  return (
    <G>
      {ORDER.map((kind) => {
        const glass = kind === K.GLASS;
        const o = glass ? 0.62 : 1;
        let sides = '';
        let walls = '';
        let tops = '';
        let rims = '';
        let mid = '';
        for (const f of floors)
          for (const p of f.front) {
            if (p.kind !== kind) continue;
            const y = f.y - p.lift;
            const h = THICK + p.lift;
            sides += sidePath(p.t0, p.t1, y, h);
            if (p.cap0 && Math.cos(p.t0) < 0) walls += wallPath(p.t0, y, h);
            if (p.cap1 && Math.cos(p.t1) > 0) walls += wallPath(p.t1, y, h);
            tops += topPath(p.t0, p.t1, y);
            rims += arcPath(p.t0 + 0.04, p.t1 - 0.04, R_OUT - 1.4, y);
            if (glass && p.t1 - p.t0 > 0.3) mid += arcPath(p.t0 + 0.12, Math.min(p.t1 - 0.1, p.t0 + 0.4), R_IN + 7, y);
            if (kind === K.TRAMP) mid += arcPath(p.t0 + 0.06, p.t1 - 0.06, R_BALL_PATH, y);
          }
        return (
          <G key={kind}>
            <Path d={orNone(sides)} fillOpacity={o} strokeOpacity={o} fill={`url(#${id}-side${kind})`} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
            <Path d={orNone(walls)} fillOpacity={o} strokeOpacity={o} fill={mix(baseColor(kind, theme, 0), INK, 0.45)} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
            <Path d={orNone(tops)} fillOpacity={o} strokeOpacity={o} fill={`url(#${id}-top${kind})`} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
            {/* rim light along the outer edge */}
            {rims ? <Path d={rims} stroke={LIGHT} strokeOpacity={glass ? 0.95 : 0.45} strokeWidth={glass ? 1.3 : 0.8} fill="none" strokeLinecap="round" /> : null}
            {mid && glass ? <Path d={mid} stroke={LIGHT} strokeOpacity={0.9} strokeWidth={1.6} fill="none" strokeLinecap="round" /> : null}
            {mid && !glass ? <Path d={mid} stroke={palette.bubblegum} strokeWidth={4.2} fill="none" strokeLinecap="round" /> : null}
            {mid && !glass ? <Path d={mid} stroke={LIGHT} strokeOpacity={0.6} strokeWidth={1} fill="none" strokeLinecap="round" /> : null}
          </G>
        );
      })}
      {spikes ? <Path d={spikes} fill={`url(#${id}-spike)`} stroke={INK} strokeWidth={0.55} strokeLinejoin="round" /> : null}
      {lit ? <Path d={lit} fill={LIGHT} fillOpacity={0.55} /> : null}
      {floors.map((f) => (f.star && f.star.front ? <Star key={f.i} x={f.star.x} y={f.star.y} id={id} /> : null))}
    </G>
  );
}

/** On phones an SVG is painted by the CPU into a bitmap: ~1.6 px per dp looks the same here and costs a third of 2.75. */
const DETAIL = Platform.OS === 'web' ? 1 : Math.min(1, 1.6 / PixelRatio.get());

/** The visible part of the tower, in tower-space units. */
export const TowerSvg = memo(function TowerSvg({ view, scale }: { view: TowerView; scale: number }) {
  const theme = THEMES[view.theme];
  const id = 'trb';
  const plain = view.floors.filter((f) => !hasFinish(f));
  const finish = view.floors.filter(hasFinish);
  return (
    <Svg width={W * scale * DETAIL} height={view.h * scale * DETAIL} viewBox={`0 ${P(view.y0)} ${W} ${P(view.h)}`} style={{ position: 'absolute', left: 0, top: view.y0 * scale, transformOrigin: 'top left', transform: [{ scale: 1 / DETAIL }] }} pointerEvents="none">
      <TowerDefs theme={theme} id={id} />
      <BackFloors floors={plain} theme={theme} id={id} />
      {finish.map((f) => (
        <BackFloor key={`b${f.i}`} f={f} theme={theme} id={id} />
      ))}
      <Pole top={view.poleTop} bottom={view.poleBottom} y0={view.y0} h={view.h} floors={view.floors} theme={theme} id={id} />
      <FrontFloors floors={plain} theme={theme} id={id} />
      {finish.map((f) => (
        <FrontFloor key={`f${f.i}`} f={f} theme={theme} id={id} />
      ))}
    </Svg>
  );
});

/* ───────────────────────── backdrop ───────────────────────── */

/** Static sky gradient for the level theme. */
export const Sky = memo(function Sky({ theme, scale }: { theme: LevelTheme; scale: number }) {
  return (
    <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id="trb-sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={theme.bg[0]} />
          <Stop offset="1" stopColor={theme.bg[1]} />
        </LinearGradient>
        <RadialGradient id="trb-glow" cx="0.5" cy="0.35" r="0.6">
          <Stop offset="0" stopColor={LIGHT} stopOpacity={theme.id === 'space' ? 0.12 : 0.35} />
          <Stop offset="1" stopColor={LIGHT} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill="url(#trb-sky)" />
      <Rect x={0} y={0} width={W} height={H} fill="url(#trb-glow)" />
      {theme.id === 'space' && (
        <G>
          <Circle cx={80} cy={22} r={11} fill={palette.bubblegum} stroke={INK} strokeWidth={0.8} />
          <Path d="M66 26 Q80 14 95 18" stroke={palette.sunshine} strokeWidth={2.2} fill="none" strokeLinecap="round" />
          <Circle cx={76} cy={19} r={2.4} fill={mix(palette.bubblegum, INK, 0.2)} />
        </G>
      )}
      {theme.id === 'ocean' && (
        <G opacity={0.22}>
          {[12, 38, 66].map((x) => (
            <Path key={x} d={`M${x} 0L${x + 14} 0L${x + 34} ${H}L${x + 10} ${H}Z`} fill={LIGHT} />
          ))}
        </G>
      )}
      {theme.id === 'jungle' && (
        <G>
          <Circle cx={18} cy={20} r={9} fill={palette.sunshine} opacity={0.85} />
        </G>
      )}
      {theme.id === 'candy' && (
        <G opacity={0.9}>
          <Ellipse cx={20} cy={22} rx={14} ry={6} fill={palette.cream} />
          <Ellipse cx={28} cy={18} rx={9} ry={6} fill={palette.cream} />
          <Ellipse cx={82} cy={40} rx={12} ry={5} fill={palette.cream} />
        </G>
      )}
    </Svg>
  );
});

/** One H-tall tile of decorations (drawn twice and scrolled for parallax). */
export const DecoTile = memo(function DecoTile({ theme, scale }: { theme: LevelTheme; scale: number }) {
  // drawn behind the tower; mostly on the sides so they peek around it
  const items = Array.from({ length: 10 }, (_, k) => {
    const side = k % 3 === 2 ? ((k * 37) % 60) + 20 : k % 2 ? 4 + ((k * 7) % 9) : 96 - ((k * 5) % 9);
    return { x: side, y: ((k * 53 + 7) % (H - 10)) + 5, k };
  });
  return (
    <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} pointerEvents="none">
      {items.map(({ x, y, k }) => {
        switch (theme.id) {
          case 'candy':
            return k % 2 ? (
              <G key={k}>
                <Path d={`M${x} ${y}V${y + 10}`} stroke={palette.cream} strokeWidth={1.2} />
                <Circle cx={x} cy={y} r={4} fill={[palette.bubblegum, palette.sunshine, palette.mint][k % 3]} stroke={INK} strokeWidth={0.6} />
                <Path d={`M${x - 2} ${y}a2 2 0 1 1 2 2`} stroke={palette.cream} strokeWidth={0.9} fill="none" />
              </G>
            ) : (
              <Path key={k} d={`M${x - 3} ${y + 3}Q${x - 3} ${y - 3} ${x} ${y - 3}Q${x + 3} ${y - 3} ${x + 3} ${y + 3}Z`} fill={[palette.grape, palette.tangerine, palette.sky][k % 3]} stroke={INK} strokeWidth={0.6} opacity={0.75} />
            );
          case 'ocean':
            return (
              <G key={k} opacity={0.7}>
                <Circle cx={x} cy={y} r={1.6 + (k % 3)} fill="none" stroke={palette.cream} strokeWidth={0.7} />
                <Circle cx={x - 0.6} cy={y - 0.6} r={0.5} fill={palette.cream} />
              </G>
            );
          case 'space':
            return (
              <G key={k}>
                <Path d={starPath(x, y, 1.2 + (k % 3) * 0.6)} fill={k % 2 ? palette.sunshine : palette.moon} />
                <Circle cx={(x * 7) % W} cy={(y * 3) % H} r={0.5} fill={palette.moon} opacity={0.8} />
              </G>
            );
          default:
            return <Ellipse key={k} cx={x} cy={y} rx={4.5} ry={1.8} fill={k % 2 ? palette.lime : palette.mint} stroke={INK} strokeWidth={0.5} transform={`rotate(${(k * 47) % 180 - 90} ${x} ${y})`} opacity={0.8} />;
        }
      })}
    </Svg>
  );
});

/* ───────────────────────── ball ───────────────────────── */

export function BallArt({ size, superOn, mood }: { size: number; superOn: boolean; mood: Mood }) {
  const stops = superOn ? [palette.cream, palette.sunshine, palette.danger] : [palette.cream, palette.tangerine, mix(palette.tangerine, INK, 0.35)];
  return (
    <Svg width={size} height={size} viewBox="-10 -10 120 120">
      <Defs>
        <RadialGradient id={superOn ? 'trb-ball-s' : 'trb-ball'} cx="0.36" cy="0.3" r="0.75">
          <Stop offset="0" stopColor={stops[0]} />
          <Stop offset="0.32" stopColor={stops[1]} />
          <Stop offset="1" stopColor={stops[2]} />
        </RadialGradient>
      </Defs>
      {superOn && <Circle cx={50} cy={50} r={56} fill={palette.sunshine} opacity={0.35} />}
      <Circle cx={50} cy={50} r={46} fill={`url(#${superOn ? 'trb-ball-s' : 'trb-ball'})`} stroke={INK} strokeWidth={5} />
      <Ellipse cx={34} cy={26} rx={11} ry={7} fill={LIGHT} opacity={0.75} transform="rotate(-30 34 26)" />
      <Face cx={50} cy={54} mood={mood} k={1.15} cheek={superOn ? palette.tangerine : palette.bubblegum} />
    </Svg>
  );
}

/* ───────────────────────── thumbnail ───────────────────────── */

const THUMB_FLOORS: Floor[] = [0, 1, 2].map((i) => ({
  y: 34 + i * 30,
  segs: [K.SOLID, K.SOLID, K.GAP, K.GAP, K.SOLID, K.GLASS, K.SOLID, K.SPIKE, K.SOLID, K.SOLID, K.TRAMP, K.SOLID].map((k, j) => (i === 1 && j === 3 ? K.SOLID : k)) as SegKind[],
  counter: false,
  spin: 0,
  off: 0,
  movers: [],
  star: null,
  smashed: false,
  finish: false,
}));

export function ThumbArt({ size }: { size: number }) {
  const theme = THEMES[0];
  const floors = THUMB_FLOORS.map((f, i) => floorView(f, i, 0.9 + i * 1.7));
  const id = 'trt';
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="4 -2 92 110">
        <TowerDefs theme={theme} id={id} />
        {floors.map((f) => (
          <BackFloor key={`b${f.i}`} f={f} theme={theme} id={id} />
        ))}
        <Pole top={14} bottom={100} y0={-2} h={110} floors={floors} theme={theme} id={id} />
        {floors.map((f) => (
          <FrontFloor key={`f${f.i}`} f={f} theme={theme} id={id} />
        ))}
        <Ellipse cx={CX} cy={34 + R_BALL_PATH * TILT} rx={5} ry={1.6} fill={INK} opacity={0.25} />
        <Circle cx={CX} cy={34 + R_BALL_PATH * TILT - 12} r={7} fill={palette.tangerine} stroke={INK} strokeWidth={1.4} />
        <Ellipse cx={CX - 2.5} cy={34 + R_BALL_PATH * TILT - 15} rx={2} ry={1.2} fill={LIGHT} opacity={0.8} />
        <Circle cx={CX - 2.2} cy={34 + R_BALL_PATH * TILT - 11.5} r={1} fill={INK} />
        <Circle cx={CX + 2.2} cy={34 + R_BALL_PATH * TILT - 11.5} r={1} fill={INK} />
      </Svg>
    </View>
  );
}
