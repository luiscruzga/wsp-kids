/**
 * Painted art for Mini Golf Pandi: the static hole (garden, mowed felt with wooden or stone rails,
 * sand, water, slopes, bumpers, tunnels, the cup), the moving pieces drawn as sprites (ball,
 * sliding walls, windmill) and small looping animations (waving flag, ripples, tunnel swirl).
 * All colors derive from `palette`.
 */
import { memo, useContext, useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/tokens';
import { IdlePaused } from '../../fx/anim';
import { BALL_R, CUP_R, pointInPoly, type HoleDef, type Slider, type Spinner, type V } from './logic';

/* ───────────────────────── colors ───────────────────────── */

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => `#${c.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('')}`;
/** Lighten (f > 0) or darken (f < 0). */
export function shade(hex: string, f: number): string {
  return toHex(rgb(hex).map((x) => (f >= 0 ? x + (255 - x) * f : x * (1 + f))));
}
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((q, i) => q + (y[i]! - q) * t));
}

const felt = mix(palette.mint, palette.lime, 0.45);
export const C = {
  felt,
  feltLight: shade(felt, 0.16),
  feltDark: shade(felt, -0.2),
  garden: shade(mix(palette.mint, palette.lime, 0.75), -0.38),
  gardenLight: shade(mix(palette.mint, palette.lime, 0.75), -0.22),
  gardenDark: shade(mix(palette.mint, palette.lime, 0.75), -0.55),
  wood: mix(palette.tangerine, palette.ink, 0.42),
  woodLight: shade(mix(palette.tangerine, palette.ink, 0.42), 0.3),
  woodDark: shade(mix(palette.tangerine, palette.ink, 0.42), -0.35),
  stone: mix(palette.cream, palette.ink2, 0.42),
  stoneLight: shade(mix(palette.cream, palette.ink2, 0.42), 0.35),
  stoneDark: shade(mix(palette.cream, palette.ink2, 0.42), -0.3),
  sand: mix(palette.sunshine, palette.cream, 0.55),
  sandDark: shade(mix(palette.sunshine, palette.cream, 0.55), -0.18),
  water: palette.sky,
  waterDeep: shade(mix(palette.sky, palette.grape, 0.3), -0.25),
  bush: shade(palette.mint, -0.28),
  bushLight: shade(palette.mint, 0.05),
  ink: palette.ink,
  cream: palette.cream,
};

/* ───────────────────────── helpers ───────────────────────── */

const pts = (p: V[], dx = 0, dy = 0) => p.map((q) => `${(q.x + dx).toFixed(2)},${(q.y + dy).toFixed(2)}`).join(' ');
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function bbox(p: V[]) {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const q of p) {
    x0 = Math.min(x0, q.x);
    y0 = Math.min(y0, q.y);
    x1 = Math.max(x1, q.x);
    y1 = Math.max(y1, q.y);
  }
  return { x0, y0, x1, y1 };
}
function distToPolys(x: number, y: number, polys: V[][]): number {
  let best = Infinity;
  for (const p of polys) {
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const l2 = dx * dx + dy * dy;
      const u = l2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l2)) : 0;
      best = Math.min(best, Math.hypot(x - a.x - dx * u, y - a.y - dy * u));
    }
  }
  return best;
}
/** Deterministic points inside a polygon (for grains, waves, chevrons). */
function scatter(p: V[], step: number, salt: number, jitter = 0.8): V[] {
  const b = bbox(p);
  const out: V[] = [];
  let k = 0;
  for (let y = b.y0 + step / 2; y < b.y1; y += step) {
    for (let x = b.x0 + step / 2; x < b.x1; x += step) {
      k++;
      const px = x + (hash(salt * 977 + k) - 0.5) * step * jitter;
      const py = y + (hash(salt * 613 + k * 7) - 0.5) * step * jitter;
      if (pointInPoly(px, py, p)) out.push({ x: px, y: py });
    }
  }
  return out;
}
const centroid = (p: V[]) => ({ x: p.reduce((a, q) => a + q.x, 0) / p.length, y: p.reduce((a, q) => a + q.y, 0) / p.length });

/* ───────────────────────── garden decorations ───────────────────────── */

const FLOWER = [palette.bubblegum, palette.sunshine, palette.cream, palette.sky, palette.grape, palette.tangerine];

function Flower({ x, y, k, i }: { x: number; y: number; k: number; i: number }) {
  const c = FLOWER[i % FLOWER.length];
  const r = 1.5 * k;
  return (
    <G>
      {[0, 1, 2, 3, 4].map((j) => {
        const a = (j / 5) * Math.PI * 2 + i;
        return <Circle key={j} cx={x + Math.cos(a) * r * 1.1} cy={y + Math.sin(a) * r * 1.1} r={r} fill={c} stroke={C.ink} strokeWidth={0.35} />;
      })}
      <Circle cx={x} cy={y} r={r * 0.75} fill={c === palette.sunshine ? palette.tangerine : palette.sunshine} stroke={C.ink} strokeWidth={0.35} />
    </G>
  );
}

function Bush({ x, y, k, i }: { x: number; y: number; k: number; i: number }) {
  const blobs = [
    [0, 0, 4.2],
    [-3.4, 1.4, 3.2],
    [3.3, 1.2, 3.4],
    [0.6, -2.6, 3],
  ];
  return (
    <G>
      <Ellipse cx={x + 1.2 * k} cy={y + 3.6 * k} rx={7 * k} ry={3 * k} fill={C.ink} opacity={0.25} />
      {blobs.map(([dx, dy, r], j) => (
        <Circle key={j} cx={x + dx * k} cy={y + dy * k} r={r * k} fill={C.bush} stroke={C.ink} strokeWidth={0.6} />
      ))}
      {blobs.map(([dx, dy, r], j) => (
        <Circle key={`h${j}`} cx={x + (dx - r * 0.3) * k} cy={y + (dy - r * 0.35) * k} r={r * 0.45 * k} fill={C.bushLight} opacity={0.55} />
      ))}
      {i % 3 === 0 && <Circle cx={x + 1.5 * k} cy={y - 0.5 * k} r={0.9 * k} fill={palette.danger} stroke={C.ink} strokeWidth={0.3} />}
      {i % 3 === 0 && <Circle cx={x - 2 * k} cy={y + 1.5 * k} r={0.9 * k} fill={palette.danger} stroke={C.ink} strokeWidth={0.3} />}
    </G>
  );
}

function Rock({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <G>
      <Ellipse cx={x + 1} cy={y + 1.6} rx={4 * k} ry={2.4 * k} fill={C.ink} opacity={0.25} />
      <Path d={`M${x - 3.6 * k} ${y + 1.2 * k} Q${x - 3.8 * k} ${y - 2.4 * k} ${x - 0.4 * k} ${y - 2.8 * k} Q${x + 3.6 * k} ${y - 2.6 * k} ${x + 3.8 * k} ${y + 0.8 * k} Q${x + 1 * k} ${y + 2.6 * k} ${x - 3.6 * k} ${y + 1.2 * k} Z`} fill={C.stone} stroke={C.ink} strokeWidth={0.6} />
      <Path d={`M${x - 2.2 * k} ${y - 1 * k} Q${x - 1 * k} ${y - 2.2 * k} ${x + 1.2 * k} ${y - 2 * k}`} stroke={C.stoneLight} strokeWidth={0.8} fill="none" strokeLinecap="round" />
    </G>
  );
}

function Tree({ x, y, k }: { x: number; y: number; k: number }) {
  return (
    <G>
      <Ellipse cx={x + 3 * k} cy={y + 4 * k} rx={10 * k} ry={8 * k} fill={C.ink} opacity={0.28} />
      <Circle cx={x} cy={y} r={9 * k} fill={shade(C.bush, -0.15)} stroke={C.ink} strokeWidth={0.7} />
      <Circle cx={x - 3 * k} cy={y - 2.5 * k} r={5 * k} fill={C.bush} />
      <Circle cx={x + 3 * k} cy={y - 1 * k} r={4.2 * k} fill={C.bush} />
      <Circle cx={x - 4 * k} cy={y - 4 * k} r={2.4 * k} fill={C.bushLight} opacity={0.6} />
      <Circle cx={x + 1.5 * k} cy={y - 3.5 * k} r={1.8 * k} fill={C.bushLight} opacity={0.6} />
    </G>
  );
}

function Mushroom({ x, y }: { x: number; y: number }) {
  return (
    <G>
      <Circle cx={x} cy={y} r={2.4} fill={palette.danger} stroke={C.ink} strokeWidth={0.5} />
      <Circle cx={x - 0.9} cy={y - 0.7} r={0.55} fill={palette.cream} />
      <Circle cx={x + 1} cy={y + 0.2} r={0.45} fill={palette.cream} />
      <Circle cx={x - 0.1} cy={y + 1.2} r={0.35} fill={palette.cream} />
    </G>
  );
}

function Decorations({ hole, salt }: { hole: HoleDef; salt: number }) {
  const items: ReactNode[] = [];
  const step = 12;
  let k = 0;
  for (let y = 2; y < hole.h; y += step) {
    for (let x = 2; x < hole.w; x += step) {
      k++;
      const px = x + hash(salt * 31 + k) * step * 0.8;
      const py = y + hash(salt * 57 + k * 3) * step * 0.8;
      if (hole.areas.some((a) => pointInPoly(px, py, a))) continue;
      const d = distToPolys(px, py, hole.areas);
      if (d < 6.5) continue;
      if (Math.hypot(px - hole.caddie.x, py - hole.caddie.y) < 15) continue;
      const r = hash(salt * 91 + k * 13);
      if (d > 13 && r < 0.3 && px > 6 && py > 6 && px < hole.w - 6 && py < hole.h - 6) items.push(<Tree key={k} x={px} y={py} k={0.9 + hash(k) * 0.3} />);
      else if (r < 0.5) items.push(<Flower key={k} x={px} y={py} k={0.8 + hash(k * 5) * 0.5} i={k} />);
      else if (r < 0.68 && d > 8) items.push(<Bush key={k} x={px} y={py} k={0.7 + hash(k * 9) * 0.3} i={k} />);
      else if (r < 0.78) items.push(<Rock key={k} x={px} y={py} k={0.6 + hash(k * 11) * 0.4} />);
      else if (r < 0.83) items.push(<Mushroom key={k} x={px} y={py} />);
      else
        items.push(
          <Path key={k} d={`M${px - 2} ${py} l1 -2.4 M${px} ${py} l0 -3 M${px + 2} ${py} l-1 -2.4`} stroke={C.gardenDark} strokeWidth={0.7} strokeLinecap="round" />,
        );
    }
  }
  return <G>{items}</G>;
}

/* ───────────────────────── the hole ───────────────────────── */

function Chevron({ x, y, dir }: { x: number; y: number; dir: V }) {
  const a = (Math.atan2(dir.y, dir.x) * 180) / Math.PI;
  return <Path d={`M${x - 2} ${y - 2.6} L${x + 1.4} ${y} L${x - 2} ${y + 2.6}`} stroke={C.feltDark} strokeWidth={1.1} fill="none" strokeLinecap="round" strokeLinejoin="round" transform={`rotate(${a} ${x} ${y})`} />;
}

/** Static painted hole (re-renders only when the hole or the scale change). */
export const HoleArt = memo(function HoleArt({ hole, idx, scale }: { hole: HoleDef; idx: number; scale: number }) {
  const id = `mg${idx}`;
  const castle = hole.gimmick === 'castillo';
  const rim = castle ? C.stone : C.wood;
  const rimLight = castle ? C.stoneLight : C.woodLight;
  const rimDark = castle ? C.stoneDark : C.woodDark;
  const all = hole.areas;
  const garden = scatter([{ x: 0, y: 0 }, { x: hole.w, y: 0 }, { x: hole.w, y: hole.h }, { x: 0, y: hole.h }], 22, idx + 40, 1);
  return (
    <Svg width={hole.w * scale} height={hole.h * scale} viewBox={`0 0 ${hole.w} ${hole.h}`}>
      <Defs>
        <LinearGradient id={`${id}f`} x1="0" y1="0" x2="0.3" y2="1">
          <Stop offset="0" stopColor={C.feltLight} />
          <Stop offset="1" stopColor={C.felt} />
        </LinearGradient>
        <LinearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={C.gardenLight} />
          <Stop offset="1" stopColor={C.garden} />
        </LinearGradient>
        <LinearGradient id={`${id}w`} x1="0" y1="0" x2="0.4" y2="1">
          <Stop offset="0" stopColor={shade(C.water, 0.2)} />
          <Stop offset="1" stopColor={C.waterDeep} />
        </LinearGradient>
        <LinearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={shade(C.sand, 0.25)} />
          <Stop offset="1" stopColor={C.sand} />
        </LinearGradient>
        <RadialGradient id={`${id}c`} cx="0.55" cy="0.6" r="0.6">
          <Stop offset="0" stopColor={palette.night} />
          <Stop offset="0.7" stopColor={palette.ink} />
          <Stop offset="1" stopColor={palette.ink2} />
        </RadialGradient>
        <RadialGradient id={`${id}b`} cx="0.38" cy="0.35" r="0.7">
          <Stop offset="0" stopColor={shade(palette.bubblegum, 0.45)} />
          <Stop offset="0.6" stopColor={palette.bubblegum} />
          <Stop offset="1" stopColor={shade(palette.bubblegum, -0.25)} />
        </RadialGradient>
        <RadialGradient id={`${id}t`} cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={palette.night} />
          <Stop offset="0.75" stopColor={shade(palette.grape, -0.45)} />
          <Stop offset="1" stopColor={palette.grape} />
        </RadialGradient>
        <ClipPath id={`${id}k`}>
          {all.map((a, i) => (
            <Polygon key={i} points={pts(a)} />
          ))}
        </ClipPath>
        {hole.zones.map((z, i) => {
          if (z.kind !== 'slope' || !z.push) return null;
          const d = Math.hypot(z.push.x, z.push.y) || 1;
          const nx = z.push.x / d;
          const ny = z.push.y / d;
          return (
            <LinearGradient key={i} id={`${id}z${i}`} x1={`${0.5 - nx / 2}`} y1={`${0.5 - ny / 2}`} x2={`${0.5 + nx / 2}`} y2={`${0.5 + ny / 2}`}>
              <Stop offset="0" stopColor={palette.cream} stopOpacity={0.4} />
              <Stop offset="1" stopColor={C.feltDark} stopOpacity={0.55} />
            </LinearGradient>
          );
        })}
      </Defs>

      {/* garden */}
      <Rect x={0} y={0} width={hole.w} height={hole.h} fill={`url(#${id}g)`} />
      {garden.map((p, i) => (
        <Ellipse key={i} cx={p.x} cy={p.y} rx={9 + hash(i + idx) * 8} ry={5 + hash(i * 3 + idx) * 4} fill={i % 2 ? C.gardenLight : C.gardenDark} opacity={0.22} />
      ))}
      <Decorations hole={hole} salt={idx + 1} />

      {/* course: shadow, rails, felt */}
      {all.map((a, i) => (
        <Polygon key={`sh${i}`} points={pts(a, 2, 3)} fill={C.ink} stroke={C.ink} strokeWidth={8} strokeLinejoin="round" opacity={0.3} />
      ))}
      {all.map((a, i) => (
        <G key={`r${i}`}>
          <Polygon points={pts(a)} fill="none" stroke={C.ink} strokeWidth={9} strokeLinejoin="round" />
          <Polygon points={pts(a)} fill="none" stroke={rimDark} strokeWidth={7.6} strokeLinejoin="round" />
          <Polygon points={pts(a, -0.5, -0.6)} fill="none" stroke={rim} strokeWidth={6.2} strokeLinejoin="round" />
          <Polygon points={pts(a, -0.9, -1)} fill="none" stroke={rimLight} strokeWidth={1.4} strokeLinejoin="round" opacity={0.7} />
          <Polygon points={pts(a)} fill="none" stroke={rimDark} strokeWidth={7} strokeDasharray={castle ? '0.7 4' : '0.6 9'} opacity={0.7} />
        </G>
      ))}
      {all.map((a, i) => (
        <Polygon key={`f${i}`} points={pts(a)} fill={`url(#${id}f)`} />
      ))}
      {/* mowing stripes */}
      <G clipPath={`url(#${id}k)`}>
        <G transform={`rotate(-28 ${hole.w / 2} ${hole.h / 2})`}>
          {Array.from({ length: Math.ceil((hole.h * 2) / 14) }, (_, i) => (
            <Rect key={i} x={-hole.w} y={-hole.h / 2 + i * 14} width={hole.w * 3} height={7} fill={palette.cream} opacity={0.08} />
          ))}
        </G>
        {all.map((a, i) => (
          <Polygon key={i} points={pts(a)} fill="none" stroke={C.ink} strokeWidth={3} opacity={0.18} />
        ))}
      </G>

      {/* zones */}
      {hole.zones.map((z, i) => {
        if (z.kind === 'sand') {
          const grains = scatter(z.pts, 3.2, i + idx * 10, 1);
          return (
            <G key={i}>
              <Polygon points={pts(z.pts)} fill={C.sandDark} stroke={shade(C.sandDark, -0.25)} strokeWidth={0.9} strokeLinejoin="round" />
              <Polygon points={pts(z.pts, -0.4, -0.5)} fill={`url(#${id}s)`} />
              {grains.map((g, j) => (
                <Circle key={j} cx={g.x} cy={g.y} r={0.28 + hash(j) * 0.25} fill={j % 4 === 0 ? palette.cream : C.sandDark} opacity={0.75} />
              ))}
            </G>
          );
        }
        if (z.kind === 'water') {
          const waves = scatter(z.pts, 8, i + idx * 20, 0.9);
          return (
            <G key={i}>
              <Polygon points={pts(z.pts)} fill={C.waterDeep} stroke={shade(C.waterDeep, -0.3)} strokeWidth={1.2} strokeLinejoin="round" />
              <Polygon points={pts(z.pts, 0.3, 0.5)} fill={`url(#${id}w)`} />
              <Polygon points={pts(z.pts)} fill="none" stroke={palette.cream} strokeWidth={1.1} opacity={0.45} strokeLinejoin="round" />
              {waves.map((p, j) => (
                <Path key={j} d={`M${p.x - 3} ${p.y} q1.5 -1.2 3 0 q1.5 1.2 3 0`} stroke={palette.cream} strokeWidth={0.55} fill="none" opacity={0.55} strokeLinecap="round" />
              ))}
              {waves.slice(0, 2).map((p, j) => (
                <G key={`l${j}`}>
                  <Circle cx={p.x + 2} cy={p.y + 3} r={2.4} fill={palette.mint} stroke={C.ink} strokeWidth={0.4} />
                  <Path d={`M${p.x + 2} ${p.y + 3} L${p.x + 4.4} ${p.y + 2}`} stroke={C.ink} strokeWidth={0.4} />
                  {j === 0 && <Circle cx={p.x + 1.4} cy={p.y + 2.4} r={0.8} fill={palette.bubblegum} />}
                </G>
              ))}
            </G>
          );
        }
        // slope
        const dir = z.push ?? { x: 0, y: 1 };
        const marks = scatter(z.pts, 10, i + idx * 30, 0);
        return (
          <G key={i}>
            <Polygon points={pts(z.pts)} fill={`url(#${id}z${i})`} />
            <Polygon points={pts(z.pts)} fill="none" stroke={C.feltDark} strokeWidth={0.7} strokeDasharray="2 2" opacity={0.6} />
            {marks.map((p, j) => (
              <Chevron key={j} x={p.x} y={p.y} dir={dir} />
            ))}
          </G>
        );
      })}

      {/* bridges */}
      {hole.bridges?.map((b, i) => (
        <G key={`br${i}`}>
          <Rect x={b.x0 + 1} y={b.y0 + 1.5} width={b.x1 - b.x0} height={b.y1 - b.y0} fill={C.ink} opacity={0.3} />
          <Rect x={b.x0} y={b.y0} width={b.x1 - b.x0} height={b.y1 - b.y0} fill={C.wood} stroke={C.ink} strokeWidth={0.6} />
          {Array.from({ length: Math.floor((b.y1 - b.y0) / 3.2) }, (_, j) => (
            <Line key={j} x1={b.x0} y1={b.y0 + 3.2 * (j + 1)} x2={b.x1} y2={b.y0 + 3.2 * (j + 1)} stroke={C.woodDark} strokeWidth={0.5} />
          ))}
          <Rect x={b.x0 + 0.5} y={b.y0} width={1.2} height={b.y1 - b.y0} fill={C.woodLight} opacity={0.5} />
          {[b.x0, b.x1].flatMap((x) => [b.y0, b.y1].map((y) => <Circle key={`${x}-${y}`} cx={x} cy={y} r={1.4} fill={C.woodDark} stroke={C.ink} strokeWidth={0.5} />))}
        </G>
      ))}

      {/* slider grooves and windmill sweep */}
      {hole.sliders.map((s, i) => {
        const b = bbox(s.pts);
        const ax = Math.abs(s.amp.x);
        const ay = Math.abs(s.amp.y);
        return (
          <G key={`sl${i}`}>
            <Rect x={s.x + b.x0 - ax} y={s.y + b.y0 - ay} width={b.x1 - b.x0 + 2 * ax} height={b.y1 - b.y0 + 2 * ay} rx={2} fill={C.feltDark} opacity={0.28} />
            <Line x1={s.x + b.x0 - ax + 2} y1={s.y} x2={s.x + b.x1 + ax - 2} y2={s.y} stroke={C.feltDark} strokeWidth={0.7} strokeDasharray="2 2" />
          </G>
        );
      })}
      {hole.spinners.map((s, i) => (
        <Circle key={`sp${i}`} cx={s.x} cy={s.y} r={s.len + 1} fill={C.feltDark} opacity={0.18} stroke={C.feltDark} strokeWidth={0.6} strokeDasharray="2 2" />
      ))}

      {/* blocks */}
      {hole.blocks.map((b, i) => {
        const bb = bbox(b);
        return (
          <G key={`b${i}`}>
            <Polygon points={pts(b, 1.6, 2.4)} fill={C.ink} opacity={0.3} />
            <Polygon points={pts(b)} fill={rim} stroke={C.ink} strokeWidth={0.9} strokeLinejoin="round" />
            {castle &&
              Array.from({ length: Math.floor((bb.y1 - bb.y0) / 4) }, (_, r) => (
                <G key={r}>
                  <Line x1={bb.x0} y1={bb.y0 + 4 * (r + 1)} x2={bb.x1} y2={bb.y0 + 4 * (r + 1)} stroke={rimDark} strokeWidth={0.5} />
                  {Array.from({ length: Math.floor((bb.x1 - bb.x0) / 7) }, (_, c) => (
                    <Line key={c} x1={bb.x0 + 7 * c + (r % 2 ? 3.5 : 0) + 3} y1={bb.y0 + 4 * r} x2={bb.x0 + 7 * c + (r % 2 ? 3.5 : 0) + 3} y2={bb.y0 + 4 * (r + 1)} stroke={rimDark} strokeWidth={0.5} />
                  ))}
                </G>
              ))}
            <Polygon points={pts(b, -0.6, -0.6)} fill="none" stroke={rimLight} strokeWidth={0.8} opacity={0.6} />
          </G>
        );
      })}
      {castle && hole.blocks.length >= 2 && (
        <G>
          {[
            { x: bbox(hole.blocks[0]).x1, y: (bbox(hole.blocks[0]).y0 + bbox(hole.blocks[0]).y1) / 2, f: palette.tangerine },
            { x: bbox(hole.blocks[1]).x0, y: (bbox(hole.blocks[1]).y0 + bbox(hole.blocks[1]).y1) / 2, f: palette.sky },
            { x: bbox(hole.blocks[0]).x0 + 8, y: (bbox(hole.blocks[0]).y0 + bbox(hole.blocks[0]).y1) / 2, f: palette.sunshine },
            { x: bbox(hole.blocks[1]).x1 - 8, y: (bbox(hole.blocks[1]).y0 + bbox(hole.blocks[1]).y1) / 2, f: palette.bubblegum },
          ].map((t, i) => (
            <G key={i}>
              <Circle cx={t.x + 1.5} cy={t.y + 2.2} r={8} fill={C.ink} opacity={0.3} />
              <Circle cx={t.x} cy={t.y} r={8} fill={C.stone} stroke={C.ink} strokeWidth={0.9} />
              {Array.from({ length: 8 }, (_, j) => {
                const a = (j / 8) * Math.PI * 2;
                return <Rect key={j} x={t.x + Math.cos(a) * 6.6 - 1.2} y={t.y + Math.sin(a) * 6.6 - 1.2} width={2.4} height={2.4} fill={C.stoneLight} stroke={C.ink} strokeWidth={0.4} />;
              })}
              <Circle cx={t.x} cy={t.y} r={4.4} fill={t.f} stroke={C.ink} strokeWidth={0.7} />
              <Path d={`M${t.x} ${t.y - 4.4} L${t.x} ${t.y + 4.4} M${t.x - 4.4} ${t.y} L${t.x + 4.4} ${t.y}`} stroke={C.ink} strokeWidth={0.4} opacity={0.5} />
            </G>
          ))}
        </G>
      )}

      {/* bumpers */}
      {hole.bumpers.map((b, i) => (
        <G key={`bu${i}`}>
          <Circle cx={b.x + 1.2} cy={b.y + 1.8} r={b.r + 0.4} fill={C.ink} opacity={0.32} />
          <Circle cx={b.x} cy={b.y} r={b.r} fill={palette.danger} stroke={C.ink} strokeWidth={0.9} />
          <Circle cx={b.x} cy={b.y} r={b.r * 0.72} fill={`url(#${id}b)`} stroke={C.ink} strokeWidth={0.5} />
          <Circle cx={b.x} cy={b.y} r={b.r * 0.3} fill={palette.cream} stroke={C.ink} strokeWidth={0.4} />
          <Ellipse cx={b.x - b.r * 0.35} cy={b.y - b.r * 0.4} rx={b.r * 0.25} ry={b.r * 0.15} fill={palette.cream} opacity={0.8} transform={`rotate(-35 ${b.x - b.r * 0.35} ${b.y - b.r * 0.4})`} />
        </G>
      ))}

      {/* tunnels */}
      {hole.tunnels.map((t, i) => (
        <G key={`tn${i}`}>
          <Circle cx={t.x + 1} cy={t.y + 1.6} r={t.r + 2} fill={C.ink} opacity={0.3} />
          <Circle cx={t.x} cy={t.y} r={t.r + 2} fill={C.stone} stroke={C.ink} strokeWidth={0.8} />
          {Array.from({ length: 10 }, (_, j) => {
            const a = (j / 10) * Math.PI * 2;
            return <Line key={j} x1={t.x + Math.cos(a) * t.r} y1={t.y + Math.sin(a) * t.r} x2={t.x + Math.cos(a) * (t.r + 2)} y2={t.y + Math.sin(a) * (t.r + 2)} stroke={C.stoneDark} strokeWidth={0.45} />;
          })}
          <Circle cx={t.x} cy={t.y} r={t.r} fill={`url(#${id}t)`} stroke={C.ink} strokeWidth={0.6} />
          {/* exit portal */}
          <Circle cx={t.ox} cy={t.oy} r={6.5} fill={palette.grape} opacity={0.25} />
          <Circle cx={t.ox} cy={t.oy} r={5.2} fill="none" stroke={palette.grape} strokeWidth={1.4} strokeDasharray="2.4 1.6" />
          {[0, 1, 2, 3].map((j) => {
            const a = (j / 4) * Math.PI * 2 + 0.6;
            return <Circle key={j} cx={t.ox + Math.cos(a) * 8} cy={t.oy + Math.sin(a) * 8} r={0.8} fill={palette.sunshine} stroke={C.ink} strokeWidth={0.3} />;
          })}
        </G>
      ))}

      {/* tee mat */}
      <G>
        <Rect x={hole.tee.x - 6 + 0.8} y={hole.tee.y - 5 + 1.2} width={12} height={10} rx={2} fill={C.ink} opacity={0.25} />
        <Rect x={hole.tee.x - 6} y={hole.tee.y - 5} width={12} height={10} rx={2} fill={shade(C.felt, -0.1)} stroke={C.ink} strokeWidth={0.6} />
        <Rect x={hole.tee.x - 6} y={hole.tee.y - 5} width={12} height={10} rx={2} fill="none" stroke={palette.cream} strokeWidth={0.5} strokeDasharray="1 1" opacity={0.7} />
        <Circle cx={hole.tee.x - 8.5} cy={hole.tee.y} r={1.3} fill={palette.tangerine} stroke={C.ink} strokeWidth={0.4} />
        <Circle cx={hole.tee.x + 8.5} cy={hole.tee.y} r={1.3} fill={palette.tangerine} stroke={C.ink} strokeWidth={0.4} />
      </G>

      {/* cup */}
      <Circle cx={hole.cup.x} cy={hole.cup.y} r={CUP_R + 2.6} fill={C.feltLight} opacity={0.55} />
      <Circle cx={hole.cup.x} cy={hole.cup.y} r={CUP_R + 0.9} fill={palette.cream} stroke={C.ink} strokeWidth={0.6} />
      <Circle cx={hole.cup.x} cy={hole.cup.y} r={CUP_R} fill={`url(#${id}c)`} />
      <Path d={`M${hole.cup.x - CUP_R * 0.75} ${hole.cup.y - CUP_R * 0.45} A${CUP_R} ${CUP_R} 0 0 1 ${hole.cup.x + CUP_R * 0.6} ${hole.cup.y - CUP_R * 0.6}`} stroke={C.ink} strokeWidth={1.2} fill="none" opacity={0.6} />
    </Svg>
  );
});

/* ───────────────────────── sprites ───────────────────────── */

export function BallArt({ px }: { px: number }) {
  const s = (BALL_R * 2 + 2) * px;
  return (
    <Svg width={s} height={s} viewBox={`0 0 ${BALL_R * 2 + 2} ${BALL_R * 2 + 2}`}>
      <Defs>
        <RadialGradient id="mgball" cx="0.35" cy="0.32" r="0.75">
          <Stop offset="0" stopColor={palette.paper} />
          <Stop offset="0.55" stopColor={palette.cream} />
          <Stop offset="1" stopColor={shade(palette.cream, -0.3)} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={BALL_R + 1.6} cy={BALL_R + 1.9} rx={BALL_R} ry={BALL_R * 0.8} fill={C.ink} opacity={0.3} />
      <Circle cx={BALL_R + 1} cy={BALL_R + 1} r={BALL_R} fill="url(#mgball)" stroke={C.ink} strokeWidth={0.45} />
      <Circle cx={BALL_R + 1 - 0.4} cy={BALL_R + 1 + 0.6} r={0.28} fill={C.ink} opacity={0.2} />
      <Circle cx={BALL_R + 1 + 0.8} cy={BALL_R + 1 + 0.2} r={0.28} fill={C.ink} opacity={0.2} />
      <Circle cx={BALL_R + 1 + 0.2} cy={BALL_R + 1 + 1.3} r={0.28} fill={C.ink} opacity={0.2} />
      <Circle cx={BALL_R + 1 - 0.8} cy={BALL_R + 1 - 0.9} r={0.6} fill={palette.paper} />
    </Svg>
  );
}

export function SliderArt({ slider, px, castle }: { slider: Slider; px: number; castle: boolean }) {
  const b = bbox(slider.pts);
  const w = b.x1 - b.x0;
  const h = b.y1 - b.y0;
  return (
    <View style={{ width: w * px, height: h * px, borderRadius: px * 1.2, borderWidth: 1.5, borderColor: C.ink, backgroundColor: castle ? C.stoneDark : C.wood, boxShadow: `${px * 1.4}px ${px * 2}px 0px rgba(30,27,46,0.35)`, overflow: 'hidden', flexDirection: 'row' }}>
      {Array.from({ length: castle ? Math.max(3, Math.floor(w / 3)) : Math.max(2, Math.floor(w / 5)) }, (_, i) => (
        <View key={i} style={{ flex: 1, borderRightWidth: 1, borderColor: castle ? C.ink : C.woodDark, backgroundColor: castle ? (i % 2 ? C.stone : C.stoneDark) : i % 2 ? C.wood : C.woodLight }} />
      ))}
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: Math.max(1, h * px * 0.25), backgroundColor: palette.cream, opacity: 0.25 }} />
    </View>
  );
}

export function SpinnerArt({ sp, px }: { sp: Spinner; px: number }) {
  const S = sp.len * 2 + 6;
  const c = S / 2;
  return (
    <Svg width={S * px} height={S * px} viewBox={`0 0 ${S} ${S}`}>
      {Array.from({ length: sp.arms }, (_, k) => {
        const a = (k / sp.arms) * 360;
        return (
          <G key={k} transform={`rotate(${a} ${c} ${c})`}>
            <Rect x={c + 1} y={c - 1.6 + 1.8} width={sp.len} height={3.6} fill={C.ink} opacity={0.25} />
            <Rect x={c} y={c - 0.6} width={sp.len} height={1.2} fill={C.woodDark} stroke={C.ink} strokeWidth={0.4} />
            <Rect x={c + 4} y={c - 1.7} width={sp.len - 4} height={3.4} rx={0.6} fill={palette.cream} stroke={C.ink} strokeWidth={0.6} />
            {[0.33, 0.66].map((f) => (
              <Line key={f} x1={c + 4 + (sp.len - 4) * f} y1={c - 1.7} x2={c + 4 + (sp.len - 4) * f} y2={c + 1.7} stroke={C.woodDark} strokeWidth={0.4} />
            ))}
            <Line x1={c + 4} y1={c} x2={c + sp.len} y2={c} stroke={C.woodDark} strokeWidth={0.35} />
            <Rect x={c + sp.len - 2.4} y={c - 1.7} width={2.4} height={3.4} fill={palette.tangerine} stroke={C.ink} strokeWidth={0.5} />
          </G>
        );
      })}
      <Circle cx={c + 0.8} cy={c + 1.2} r={sp.hub} fill={C.ink} opacity={0.3} />
      <Circle cx={c} cy={c} r={sp.hub} fill={palette.tangerine} stroke={C.ink} strokeWidth={0.7} />
      {[0, 1, 2, 3, 4, 5].map((j) => {
        const a = (j / 6) * Math.PI * 2;
        return <Line key={j} x1={c} y1={c} x2={c + Math.cos(a) * sp.hub} y2={c + Math.sin(a) * sp.hub} stroke={C.ink} strokeWidth={0.35} opacity={0.5} />;
      })}
      <Circle cx={c} cy={c} r={1} fill={palette.sunshine} stroke={C.ink} strokeWidth={0.4} />
    </Svg>
  );
}

/* ───────────────────────── looping animations ───────────────────────── */

/** One shared 0→1 clock for every looping decoration (flag, ripples, swirls). */
export function useLoopClock(reducedMotion: boolean, ms = 2400) {
  const clock = useSharedValue(0);
  const resting = useContext(IdlePaused);
  useEffect(() => {
    if (resting) return;
    if (reducedMotion) {
      clock.value = 0.25;
      return;
    }
    clock.value = 0;
    clock.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(clock);
  }, [resting, reducedMotion, ms, clock]);
  return clock;
}

export function Flag({ x, y, px, clock, color }: { x: number; y: number; px: number; clock: SharedValue<number>; color: string }) {
  const poleH = 15 * px;
  const fw = 10 * px;
  const fh = 6.5 * px;
  const wave = useAnimatedStyle(() => {
    const a = Math.sin(clock.value * Math.PI * 4);
    return { transform: [{ scaleX: 0.86 + a * 0.12 }, { skewY: `${a * 8}deg` }] };
  });
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x * px - 1.5, top: y * px - poleH, width: fw + 3, height: poleH }}>
      <View style={{ position: 'absolute', left: 0, top: 0, width: 3, height: poleH, backgroundColor: palette.cream, borderWidth: 1, borderColor: C.ink, borderRadius: 2 }} />
      <Animated.View style={[{ position: 'absolute', left: 2.5, top: 1, width: fw, height: fh, transformOrigin: 'left center' }, wave]}>
        <Svg width={fw} height={fh} viewBox="0 0 20 13">
          <Path d="M0 0.8 Q10 -1 19.5 6.5 Q10 14 0 12.2 Z" fill={color} stroke={C.ink} strokeWidth={1.4} strokeLinejoin="round" />
          <Circle cx={7} cy={6.5} r={2.6} fill={palette.cream} stroke={C.ink} strokeWidth={1} />
          <Path d="M2 3 Q8 2 13 5" stroke={palette.cream} strokeWidth={1} opacity={0.5} fill="none" />
        </Svg>
      </Animated.View>
    </View>
  );
}

function Ripple({ x, y, px, clock, offset }: { x: number; y: number; px: number; clock: SharedValue<number>; offset: number }) {
  const w = 12 * px;
  const h = 6 * px;
  const style = useAnimatedStyle(() => {
    const p = (clock.value + offset) % 1;
    return { opacity: (1 - p) * 0.8, transform: [{ scale: 0.3 + p * 1.1 }] };
  });
  return <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x * px - w / 2, top: y * px - h / 2, width: w, height: h, borderRadius: w / 2, borderWidth: 1.5, borderColor: palette.cream }, style]} />;
}

/** Animated rings over every pond. */
export function WaterRipples({ hole, px, clock }: { hole: HoleDef; px: number; clock: SharedValue<number> }) {
  const spots: V[] = [];
  hole.zones.forEach((z) => {
    if (z.kind !== 'water') return;
    const c = centroid(z.pts);
    const b = bbox(z.pts);
    const cand = [c, { x: c.x - (b.x1 - b.x0) * 0.22, y: c.y + 3 }, { x: c.x + (b.x1 - b.x0) * 0.22, y: c.y - 3 }];
    for (const p of cand) if (pointInPoly(p.x, p.y, z.pts)) spots.push(p);
  });
  return (
    <>
      {spots.map((p, i) => (
        <Ripple key={i} x={p.x} y={p.y} px={px} clock={clock} offset={(i * 0.37) % 1} />
      ))}
    </>
  );
}

function Swirl({ x, y, r, px, clock, dir }: { x: number; y: number; r: number; px: number; clock: SharedValue<number>; dir: number }) {
  const s = r * 2 * px;
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${clock.value * Math.PI * 2 * dir}rad` }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x * px - s / 2, top: y * px - s / 2, width: s, height: s }, style]}>
      <Svg width={s} height={s} viewBox="-10 -10 20 20">
        <Path d="M0 0 Q4 -1 5 -5 M0 0 Q1 4 5 5 M0 0 Q-4 1 -5 5 M0 0 Q-1 -4 -5 -5" stroke={palette.grape} strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.85} />
        <Circle cx={0} cy={0} r={1.3} fill={palette.sunshine} />
      </Svg>
    </Animated.View>
  );
}

export function TunnelSwirls({ hole, px, clock }: { hole: HoleDef; px: number; clock: SharedValue<number> }) {
  return (
    <>
      {hole.tunnels.map((t, i) => (
        <View key={i} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
          <Swirl x={t.x} y={t.y} r={t.r} px={px} clock={clock} dir={1} />
          <Swirl x={t.ox} y={t.oy} r={5} px={px} clock={clock} dir={-1} />
        </View>
      ))}
    </>
  );
}

/* ───────────────────────── hub thumbnail ───────────────────────── */

export function ThumbArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="mgthf" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={C.feltLight} />
          <Stop offset="1" stopColor={C.felt} />
        </LinearGradient>
        <RadialGradient id="mgthb" cx="0.35" cy="0.32" r="0.75">
          <Stop offset="0" stopColor={palette.paper} />
          <Stop offset="1" stopColor={shade(palette.cream, -0.3)} />
        </RadialGradient>
      </Defs>
      <Path d="M18 30 Q14 12 34 12 L70 12 Q88 12 86 32 L84 74 Q84 90 66 90 L32 90 Q14 90 16 72 Z" fill={C.ink} opacity={0.3} transform="translate(3 4)" />
      <Path d="M18 30 Q14 12 34 12 L70 12 Q88 12 86 32 L84 74 Q84 90 66 90 L32 90 Q14 90 16 72 Z" fill="url(#mgthf)" stroke={C.wood} strokeWidth={6} />
      <Path d="M18 30 Q14 12 34 12 L70 12 Q88 12 86 32 L84 74 Q84 90 66 90 L32 90 Q14 90 16 72 Z" fill="none" stroke={C.ink} strokeWidth={2} />
      <Path d="M22 70 Q40 66 52 56 L64 40" stroke={palette.cream} strokeWidth={2.5} strokeDasharray="1 5" strokeLinecap="round" fill="none" />
      <Circle cx={66} cy={34} r={7} fill={palette.cream} stroke={C.ink} strokeWidth={1.5} />
      <Circle cx={66} cy={34} r={5.5} fill={palette.ink} />
      <Rect x={65} y={6} width={3} height={28} rx={1.5} fill={palette.cream} stroke={C.ink} strokeWidth={1.2} />
      <Path d="M68 7 Q80 9 88 15 Q80 21 68 22 Z" fill={palette.tangerine} stroke={C.ink} strokeWidth={1.6} strokeLinejoin="round" />
      <Circle cx={26} cy={72} r={8} fill={C.ink} opacity={0.25} />
      <Circle cx={24} cy={70} r={7} fill="url(#mgthb)" stroke={C.ink} strokeWidth={1.6} />
      <Circle cx={21.5} cy={67.5} r={2} fill={palette.paper} />
    </Svg>
  );
}
