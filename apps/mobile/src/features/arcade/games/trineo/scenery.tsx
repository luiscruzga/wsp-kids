/**
 * Painted world for "Trineo Loco": a sky that goes from day to sunset to night (stars, moon),
 * three parallax layers (far peaks, blue mountains, a snowy pine forest), the snowy hills drawn per
 * chunk with shaded bands and a bright crest line, ice patches and checkpoint flags, plus the
 * sprites (sled, snowman, rock, pine, snowflake, gold star) and the friendly snowstorm.
 * Everything is SVG with gradients; colors come from `palette` mixed with white/ink.
 */
import { memo, useEffect, useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/tokens';
import { Pandi, type Mood } from '../../characters';
import { BUFFER_HEADER, SPRITE_STRIDE } from '../../engine/arena';
import { CH, chunkContent, groundY, H, makeTerrain, slopeAt, TREND, W } from './logic';
import type { Difficulty } from '../../types';

// ───────────────────────── color helpers ─────────────────────────

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** Lighten (f > 0) or darken (f < 0). */
export function shade(hex: string, f: number): string {
  const c = rgb(hex);
  return toHex(c.map((v) => (f >= 0 ? v + (255 - v) * f : v * (1 + f))));
}
/** Mix a → b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

const WHITE = palette.paper;
const INK = palette.ink;
export const SNOW = {
  top: WHITE,
  b1: mix(WHITE, palette.sky, 0.07),
  b2: mix(WHITE, palette.sky, 0.17),
  b3: mix(WHITE, palette.sky, 0.3),
  deep: shade(mix(palette.sky, palette.grape, 0.35), 0.42),
  line: mix(WHITE, palette.sky, 0.45),
  ice: mix(palette.sky, WHITE, 0.42),
};

// ───────────────────────── sky ─────────────────────────

interface SkyKey {
  p: number;
  top: string;
  bottom: string;
  sun: string;
  sunX: number;
  sunY: number;
  sunA: number;
  stars: number;
  moon: number;
  tint: string;
  tintA: number;
}
const DAY: SkyKey = { p: 0, top: '#5BB2FF', bottom: '#E3F3FF', sun: '#FFF4C2', sunX: 0.8, sunY: 0.17, sunA: 1, stars: 0, moon: 0, tint: '#FFB347', tintA: 0 };
const NIGHT: Omit<SkyKey, 'p'> = { top: '#0F1238', bottom: '#2D3474', sun: '#FF8A4C', sunX: 0.62, sunY: 1.1, sunA: 0, stars: 1, moon: 1, tint: '#141638', tintA: 0.34 };
const KEYS: SkyKey[] = [
  DAY,
  { p: 1, top: '#5C9DEB', bottom: '#FFE6B8', sun: '#FFE08A', sunX: 0.74, sunY: 0.34, sunA: 1, stars: 0, moon: 0, tint: '#FFB347', tintA: 0.05 },
  { p: 1.7, top: '#7A63C9', bottom: '#FF9E6E', sun: '#FF8A4C', sunX: 0.68, sunY: 0.6, sunA: 1, stars: 0.05, moon: 0, tint: '#FF7A45', tintA: 0.13 },
  { p: 2.3, top: '#2E2C66', bottom: '#B5679A', sun: '#FF8A4C', sunX: 0.64, sunY: 0.88, sunA: 0.35, stars: 0.5, moon: 0.45, tint: '#3A2E6E', tintA: 0.22 },
  { p: 2.8, ...NIGHT },
  { p: 4.6, ...NIGHT },
  { p: 5.3, top: '#4C5BA6', bottom: '#FFB7A3', sun: '#FFD08A', sunX: 0.3, sunY: 0.62, sunA: 0.7, stars: 0.25, moon: 0.2, tint: '#6A4C8C', tintA: 0.13 },
  { ...DAY, p: 6 },
];

/** Interpolated sky for a phase in [0, 6). */
export function skyLook(phase: number) {
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].p <= phase) i++;
  const a = KEYS[i];
  const b = KEYS[i + 1];
  const t = Math.max(0, Math.min(1, (phase - a.p) / (b.p - a.p || 1)));
  const n = (x: number, y: number) => x + (y - x) * t;
  return {
    top: mix(a.top, b.top, t),
    bottom: mix(a.bottom, b.bottom, t),
    sun: mix(a.sun, b.sun, t),
    sunX: n(a.sunX, b.sunX),
    sunY: n(a.sunY, b.sunY),
    sunA: n(a.sunA, b.sunA),
    stars: n(a.stars, b.stars),
    moon: n(a.moon, b.moon),
    tint: mix(a.tint, b.tint, t),
    tintA: n(a.tintA, b.tintA),
  };
}

const STAR_PTS = Array.from({ length: 46 }, (_, i) => ({ x: hash(i * 17 + 3) * W, y: hash(i * 29 + 5) * H * 0.55, r: 0.25 + hash(i * 3 + 1) * 0.45, big: i % 9 === 0 }));
const CLOUDS = [
  { x: 22, y: 12, s: 1 },
  { x: 70, y: 7, s: 0.7 },
  { x: 118, y: 16, s: 1.15 },
];

/** Sky gradient, sun with glow, moon, stars and soft clouds (static per phase step). */
export const Sky = memo(function Sky({ phase, scale }: { phase: number; scale: number }) {
  const k = skyLook(phase);
  const cloud = mix(WHITE, k.bottom, 0.25);
  return (
    <Svg width={W * scale} height={H * scale} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id="tl-sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={k.top} />
          <Stop offset="0.75" stopColor={k.bottom} />
          <Stop offset="1" stopColor={k.bottom} />
        </LinearGradient>
        <RadialGradient id="tl-sun" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={k.sun} stopOpacity={1} />
          <Stop offset="0.28" stopColor={k.sun} stopOpacity={0.9} />
          <Stop offset="0.36" stopColor={k.sun} stopOpacity={0.35} />
          <Stop offset="1" stopColor={k.sun} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient id="tl-moon" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={palette.moon} stopOpacity={0.55} />
          <Stop offset="1" stopColor={palette.moon} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill="url(#tl-sky)" />
      {k.stars > 0.02 &&
        STAR_PTS.map((s, i) =>
          s.big ? (
            <Path key={i} d={`M${s.x} ${s.y - 1.4} L${s.x + 0.35} ${s.y - 0.35} L${s.x + 1.4} ${s.y} L${s.x + 0.35} ${s.y + 0.35} L${s.x} ${s.y + 1.4} L${s.x - 0.35} ${s.y + 0.35} L${s.x - 1.4} ${s.y} L${s.x - 0.35} ${s.y - 0.35} Z`} fill={palette.moon} opacity={k.stars} />
          ) : (
            <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={WHITE} opacity={k.stars * (0.45 + (i % 4) * 0.15)} />
          ),
        )}
      {k.moon > 0.02 && (
        <G opacity={k.moon}>
          <Circle cx={36} cy={17} r={14} fill="url(#tl-moon)" />
          <Circle cx={36} cy={17} r={6.5} fill={palette.moon} />
          <Circle cx={39} cy={15} r={5.6} fill={k.top} />
          <Circle cx={33.2} cy={19.5} r={0.9} fill={shade(palette.moon, -0.12)} />
        </G>
      )}
      {k.sunA > 0.02 && <Circle cx={k.sunX * W} cy={k.sunY * H} r={22} fill="url(#tl-sun)" opacity={k.sunA} />}
      {(1 - k.stars) > 0.1 &&
        CLOUDS.map((c, i) => (
          <G key={i} opacity={(1 - k.stars) * 0.85} transform={`translate(${c.x} ${c.y}) scale(${c.s})`}>
            <Ellipse cx={0} cy={2} rx={13} ry={3.4} fill={cloud} />
            <Circle cx={-5} cy={0} r={4.2} fill={cloud} />
            <Circle cx={1.5} cy={-1.8} r={5.4} fill={WHITE} opacity={0.9} />
            <Circle cx={7} cy={0.6} r={3.6} fill={cloud} />
          </G>
        ))}
    </Svg>
  );
});

// ───────────────────────── parallax ─────────────────────────

const CAM_K = BUFFER_HEADER; // camera slot 0: x, y, -, rel, gap

/** Horizontally repeating layer moved by the camera stored in the frame buffer. */
export function Strip({ frame, scale, factor, vfactor, top, height, children }: { frame: SharedValue<number[]>; scale: number; factor: number; vfactor: number; top: number; height: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => {
    const b = frame.value;
    const camX = b[CAM_K] ?? 0;
    const rel = b[CAM_K + 3] ?? 0;
    const off = (((camX * factor) % W) + W) % W;
    const ty = Math.max(-26, Math.min(26, -rel * vfactor));
    return { transform: [{ translateX: -off * scale }, { translateY: ty * scale }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: top * scale, width: W * 2 * scale, height: height * scale, flexDirection: 'row' }, style]}>
      <View style={{ width: W * scale, height: height * scale }}>{children}</View>
      <View style={{ width: W * scale, height: height * scale }}>{children}</View>
    </Animated.View>
  );
}

const tri = (v: number) => 1 - 2 * Math.abs(v - Math.floor(v) - 0.5);
const S = 2;

function ridgePath(fn: (u: number) => number, height: number) {
  let d = `M0 ${height}`;
  for (let x = 0; x <= W; x += S) d += ` L${x} ${fn(x / W).toFixed(2)}`;
  return `${d} L${W} ${height} Z`;
}
function capPath(fn: (u: number) => number, thick: (u: number) => number) {
  let top = '';
  let bot = '';
  for (let x = 0; x <= W; x += S) {
    const y = fn(x / W);
    top += `${top ? ' L' : 'M'}${x} ${y.toFixed(2)}`;
    bot = ` L${x} ${(y + thick(x / W)).toFixed(2)}${bot}`;
  }
  return `${top}${bot} Z`;
}

const LH = 130;

/** Far lavender peaks with snowcaps. */
export const FarRange = memo(function FarRange({ scale }: { scale: number }) {
  const shape = (u: number) => 0.62 * tri(3 * u + 0.15) ** 1.6 + 0.26 * tri(7 * u + 0.4) + 0.08 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * 13 * u));
  const y = (u: number) => 50 - 34 * shape(u);
  const thick = (u: number) => Math.max(0, shape(u) - 0.52) * 26 * (0.65 + 0.35 * Math.sin(Math.PI * 2 * 29 * u));
  const top = mix(palette.grape, WHITE, 0.58);
  return (
    <Svg width={W * scale} height={LH * scale} viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="tl-far" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.1" stopColor={top} />
          <Stop offset="0.5" stopColor={mix(top, palette.sky, 0.35)} />
          <Stop offset="1" stopColor={mix(WHITE, palette.sky, 0.3)} />
        </LinearGradient>
      </Defs>
      <Path d={ridgePath(y, LH)} fill="url(#tl-far)" />
      <Path d={capPath(y, thick)} fill={WHITE} opacity={0.85} />
    </Svg>
  );
});

/** Blue mountains, closer, with small caps and a soft haze at their feet. */
export const MidRange = memo(function MidRange({ scale }: { scale: number }) {
  const shape = (u: number) => 0.58 * tri(2 * u + 0.6) ** 1.25 + 0.3 * tri(5 * u + 0.1) + 0.12 * (0.5 + 0.5 * Math.sin(Math.PI * 2 * 11 * u + 1));
  const y = (u: number) => 62 - 30 * shape(u);
  const thick = (u: number) => Math.max(0, shape(u) - 0.62) * 22 * (0.6 + 0.4 * Math.sin(Math.PI * 2 * 31 * u));
  const top = mix(palette.sky, INK, 0.28);
  return (
    <Svg width={W * scale} height={LH * scale} viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="tl-mid" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.2" stopColor={top} />
          <Stop offset="0.48" stopColor={mix(top, WHITE, 0.4)} />
          <Stop offset="0.6" stopColor={mix(WHITE, palette.sky, 0.28)} />
        </LinearGradient>
      </Defs>
      <Path d={ridgePath(y, LH)} fill="url(#tl-mid)" />
      <Path d={capPath(y, thick)} fill={WHITE} opacity={0.9} />
    </Svg>
  );
});

const PINES = Array.from({ length: 22 }, (_, i) => ({ x: (i + 0.3 + hash(i * 7 + 2) * 0.5) * (W / 22), h: 9 + hash(i * 11 + 4) * 7, back: i % 3 === 1 }));

/** Offsets to draw a pine at so the tile repeats seamlessly (copies only near the edges). */
const wraps = (x: number) => (x < 8 ? [0, W] : x > W - 8 ? [-W, 0] : [0]);

function PineShape({ x, base, h, dark, light, snow = true }: { x: number; base: number; h: number; dark: string; light: string; snow?: boolean }) {
  const w = h * 0.55;
  const tiers = [0, 0.32, 0.6];
  return (
    <G>
      <Rect x={x - h * 0.05} y={base - h * 0.16} width={h * 0.1} height={h * 0.18} fill={mix(palette.tangerine, INK, 0.55)} />
      {tiers.map((f, i) => {
        const ty = base - h * 0.12 - f * h * 0.82;
        const tw = w * (1 - f * 0.62);
        const th = h * 0.42;
        return (
          <G key={i}>
            <Polygon points={`${x},${ty - th} ${x + tw / 2},${ty} ${x - tw / 2},${ty}`} fill={dark} />
            <Polygon points={`${x},${ty - th} ${x - tw / 2},${ty} ${x - tw * 0.05},${ty}`} fill={light} />
            {snow && <Path d={`M${x - tw * 0.22} ${ty - th * 0.55} L${x} ${ty - th} L${x + tw * 0.22} ${ty - th * 0.55} Q${x} ${ty - th * 0.42} ${x - tw * 0.22} ${ty - th * 0.55} Z`} fill={WHITE} opacity={0.95} />}
            {snow && <Path d={`M${x - tw / 2} ${ty} Q${x} ${ty - 1.2} ${x + tw / 2} ${ty} Q${x} ${ty + 0.6} ${x - tw / 2} ${ty} Z`} fill={WHITE} opacity={0.85} />}
          </G>
        );
      })}
    </G>
  );
}

/** Snowy forest hill with pines. */
export const Forest = memo(function Forest({ scale }: { scale: number }) {
  const y = (u: number) => 62 - 4.5 * Math.sin(Math.PI * 2 * 2 * u) - 2.5 * Math.sin(Math.PI * 2 * 5 * u + 1);
  const dark = mix(palette.mint, INK, 0.58);
  const light = mix(palette.mint, INK, 0.38);
  const backDark = mix(mix(palette.mint, INK, 0.45), palette.sky, 0.35);
  return (
    <Svg width={W * scale} height={LH * scale} viewBox={`0 0 ${W} ${LH}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="tl-forest" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0.4" stopColor={mix(WHITE, palette.sky, 0.2)} />
          <Stop offset="0.7" stopColor={mix(WHITE, palette.sky, 0.38)} />
        </LinearGradient>
      </Defs>
      {PINES.filter((p) => p.back).flatMap((p) => wraps(p.x).map((o) => <PineShape key={`b${p.x}${o}`} x={p.x + o} base={y((((p.x + o) / W) % 1 + 1) % 1) - 1.5} h={p.h * 0.8} dark={backDark} light={mix(backDark, WHITE, 0.2)} snow={false} />))}
      <Path d={ridgePath(y, LH)} fill="url(#tl-forest)" />
      {PINES.filter((p) => !p.back).flatMap((p) => wraps(p.x).map((o) => <PineShape key={`f${p.x}${o}`} x={p.x + o} base={y((((p.x + o) / W) % 1 + 1) % 1) + 1} h={p.h} dark={dark} light={light} />))}
    </Svg>
  );
});

// ───────────────────────── hills (per chunk) ─────────────────────────

const STEP = 4;

/** One chunk of snowy hill in world coordinates (static: drawn once, moved by the world layer). */
export const ChunkView = memo(function ChunkView({ c, seed, difficulty, scale }: { c: number; seed: number; difficulty: Difficulty; scale: number }) {
  const g = useMemo(() => {
    const t = makeTerrain(seed);
    const x0 = c * CH;
    const xs: number[] = [];
    for (let x = x0; x <= x0 + CH + 0.01; x += STEP) xs.push(x);
    xs.push(x0 + CH + 1);
    const ys = xs.map((x) => groundY(t, x));
    const top = Math.min(...ys) - 34;
    const bottom = Math.max(...ys) + H + 30;
    const f = (n: number) => n.toFixed(2);
    const surf = xs.map((x, i) => `${i ? 'L' : 'M'}${f(x)} ${f(ys[i])}`).join(' ');
    const band = (dy: number) => `${surf} ${xs
      .map((_, i) => xs.length - 1 - i)
      .map((i) => `L${f(xs[i])} ${f(ys[i] + dy)}`)
      .join(' ')} Z`;
    const fill = `${surf} L${f(x0 + CH + 1)} ${f(bottom)} L${f(x0)} ${f(bottom)} Z`;
    // shaded downhill faces (sun comes from the left)
    const shadeRuns: string[] = [];
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) {
        const fw = run.map((i, k) => `${k ? 'L' : 'M'}${f(xs[i])} ${f(ys[i])}`).join(' ');
        const bw = run
          .slice()
          .reverse()
          .map((i) => `L${f(xs[i])} ${f(ys[i] + 26)}`)
          .join(' ');
        shadeRuns.push(`${fw} ${bw} Z`);
      }
      run = [];
    };
    xs.forEach((x, i) => {
      if (slopeAt(t, x) > 0.28) run.push(i);
      else flush();
    });
    flush();
    const content = chunkContent(seed, difficulty, c, t);
    const ice = content.ice.map((p) => {
      const pts: number[] = [];
      for (let x = p.x0; x <= p.x1; x += 2) pts.push(x);
      const up = pts.map((x, i) => `${i ? 'L' : 'M'}${f(x)} ${f(groundY(t, x) - 0.35)}`).join(' ');
      const dn = pts
        .slice()
        .reverse()
        .map((x) => `L${f(x)} ${f(groundY(t, x) + 2.4)}`)
        .join(' ');
      const glints = [0.25, 0.55, 0.8].map((k) => {
        const gx = p.x0 + (p.x1 - p.x0) * k;
        return { x: gx, y: groundY(t, gx) + 0.6 };
      });
      return { body: `${up} ${dn} Z`, line: up, glints };
    });
    const sparkles = Array.from({ length: 10 }, (_, i) => {
      const sx = x0 + hash(c * 97 + i) * CH;
      return { x: sx, y: groundY(t, sx) + 3 + hash(c * 131 + i * 7) * 22, r: 0.35 + hash(i + c) * 0.35 };
    });
    const tufts = Array.from({ length: 5 }, (_, i) => {
      const sx = x0 + (i + hash(c * 53 + i)) * (CH / 5);
      return { x: sx, y: groundY(t, sx), w: 4 + hash(c * 59 + i) * 5 };
    });
    return { x0, top, bottom, surf, fill, b3: band(34), b2: band(17), b1: band(8), b0: band(3), shadeRuns, flags: content.flags, ice, sparkles, tufts };
  }, [c, seed, difficulty]);
  const h = g.bottom - g.top;
  return (
    <Svg
      width={(CH + 1) * scale}
      height={h * scale}
      viewBox={`${g.x0} ${g.top} ${CH + 1} ${h}`}
      preserveAspectRatio="none"
      style={{ position: 'absolute', left: g.x0 * scale, top: g.top * scale }}
      pointerEvents="none"
    >
      <Path d={g.fill} fill={SNOW.deep} />
      <Path d={g.b3} fill={SNOW.b3} />
      <Path d={g.b2} fill={SNOW.b2} />
      <Path d={g.b1} fill={SNOW.b1} />
      <Path d={g.b0} fill={SNOW.top} />
      {g.sparkles.map((s, i) => (
        <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill={WHITE} opacity={0.8} />
      ))}
      {g.tufts.map((s, i) => (
        <Path key={i} d={`M${s.x - s.w / 2} ${s.y + 0.4} Q${s.x} ${s.y - 1.6} ${s.x + s.w / 2} ${s.y + 0.4} Z`} fill={WHITE} />
      ))}
      <Path d={g.surf} stroke={SNOW.line} strokeWidth={0.7} fill="none" transform="translate(0 1.4)" opacity={0.7} />
      <Path d={g.surf} stroke={WHITE} strokeWidth={1.3} fill="none" strokeLinecap="round" />
      {g.ice.map((p, i) => (
        <G key={i}>
          <Path d={p.body} fill={SNOW.ice} opacity={0.92} />
          <Path d={p.line} stroke={WHITE} strokeWidth={0.6} fill="none" transform="translate(0 0.5)" />
          {p.glints.map((q, j) => (
            <Path key={j} d={`M${q.x} ${q.y - 1} L${q.x + 0.35} ${q.y} L${q.x} ${q.y + 1} L${q.x - 0.35} ${q.y} Z`} fill={WHITE} />
          ))}
        </G>
      ))}
      {g.flags.map((fl) => (
        <G key={fl.n}>
          <Ellipse cx={fl.x} cy={fl.y + 0.4} rx={4} ry={1.4} fill={WHITE} />
          <Line x1={fl.x} y1={fl.y + 0.5} x2={fl.x} y2={fl.y - 24} stroke={INK} strokeWidth={1} strokeLinecap="round" />
          <Path d={`M${fl.x + 0.4} ${fl.y - 23.5} Q${fl.x + 6} ${fl.y - 24.8} ${fl.x + 11} ${fl.y - 21} Q${fl.x + 6} ${fl.y - 19.5} ${fl.x + 0.4} ${fl.y - 16.5} Z`} fill={palette.tangerine} stroke={INK} strokeWidth={0.6} strokeLinejoin="round" />
          <Path d={`M${fl.x + 0.4} ${fl.y - 21} Q${fl.x + 5} ${fl.y - 21.8} ${fl.x + 8.4} ${fl.y - 20.4}`} stroke={palette.sunshine} strokeWidth={1} fill="none" />
          <Circle cx={fl.x} cy={fl.y - 24.6} r={1.1} fill={palette.sunshine} stroke={INK} strokeWidth={0.5} />
        </G>
      ))}
    </Svg>
  );
});

/** Day/night tint over the world (sunset orange, night blue). */
export const Tint = memo(function Tint({ phase, scale }: { phase: number; scale: number }) {
  const k = skyLook(phase);
  if (k.tintA < 0.01) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: W * scale, height: H * scale, backgroundColor: k.tint, opacity: k.tintA }} />;
});

// ───────────────────────── sprites ─────────────────────────

/** Rock with a snow cap. Drawn in the lower half of its 100×100 box. */
export const RockArt = memo(function RockArt({ size }: { size: number }) {
  const base = mix(palette.grape, INK, 0.45);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <LinearGradient id="tl-rock" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={mix(base, WHITE, 0.45)} />
          <Stop offset="1" stopColor={base} />
        </LinearGradient>
      </Defs>
      <Ellipse cx={50} cy={97} rx={44} ry={4} fill={INK} opacity={0.15} />
      <Path d="M8 98 L14 70 L32 54 L58 50 L80 60 L93 80 L92 98 Z" fill="url(#tl-rock)" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
      <Path d="M58 50 L64 78 L92 98" fill="none" stroke={INK} strokeWidth={2} opacity={0.35} />
      <Path d="M17 66 Q24 56 34 55 Q46 49 58 51 Q72 53 80 61 Q70 62 63 59 Q52 62 44 58 Q32 63 17 66 Z" fill={WHITE} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
    </Svg>
  );
});

/** Friendly snowman with a scarf, carrot nose and hat. */
export const SnowmanArt = memo(function SnowmanArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Defs>
        <RadialGradient id="tl-ball" cx="0.38" cy="0.32" r="0.75">
          <Stop offset="0" stopColor={WHITE} />
          <Stop offset="0.7" stopColor={mix(WHITE, palette.sky, 0.15)} />
          <Stop offset="1" stopColor={mix(WHITE, palette.sky, 0.38)} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={50} cy={97} rx={30} ry={4} fill={INK} opacity={0.15} />
      <Line x1={36} y1={52} x2={14} y2={40} stroke={mix(palette.tangerine, INK, 0.55)} strokeWidth={3} strokeLinecap="round" />
      <Line x1={20} y1={44} x2={14} y2={46} stroke={mix(palette.tangerine, INK, 0.55)} strokeWidth={2.5} strokeLinecap="round" />
      <Line x1={64} y1={52} x2={86} y2={38} stroke={mix(palette.tangerine, INK, 0.55)} strokeWidth={3} strokeLinecap="round" />
      <Circle cx={50} cy={77} r={20} fill="url(#tl-ball)" stroke={INK} strokeWidth={3} />
      <Circle cx={50} cy={52} r={15} fill="url(#tl-ball)" stroke={INK} strokeWidth={3} />
      <Circle cx={50} cy={47} r={1.8} fill={INK} />
      <Circle cx={50} cy={56} r={1.8} fill={INK} />
      <Circle cx={50} cy={30} r={12} fill="url(#tl-ball)" stroke={INK} strokeWidth={3} />
      <Path d="M36 38 Q50 46 64 38 L64 42 Q50 50 36 42 Z" fill={palette.danger} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Path d="M58 41 L64 56 L58 56 L54 43 Z" fill={palette.danger} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      <Circle cx={45.5} cy={27} r={1.8} fill={INK} />
      <Circle cx={54.5} cy={27} r={1.8} fill={INK} />
      <Path d="M50 30 L62 32 L50 33.5 Z" fill={palette.tangerine} stroke={INK} strokeWidth={1.2} strokeLinejoin="round" />
      <Path d="M45 35 Q50 38 55 35" stroke={INK} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Circle cx={42} cy={32} r={2.2} fill={palette.bubblegum} opacity={0.7} />
      <Circle cx={58} cy={32} r={2.2} fill={palette.bubblegum} opacity={0.7} />
      <Rect x={37} y={18} width={26} height={3.5} rx={1.5} fill={INK} />
      <Rect x={41} y={4} width={18} height={15} rx={2} fill={INK} />
      <Rect x={41} y={13} width={18} height={3} fill={palette.danger} />
    </Svg>
  );
});

/** Snowy pine (obstacle). */
export const PineArt = memo(function PineArt({ size }: { size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Ellipse cx={50} cy={97} rx={26} ry={3.5} fill={INK} opacity={0.15} />
      <Rect x={45} y={82} width={10} height={16} fill={mix(palette.tangerine, INK, 0.5)} stroke={INK} strokeWidth={2.5} />
      {[0, 1, 2].map((i) => {
        const y = 86 - i * 25;
        const w = 70 - i * 17;
        return (
          <G key={i}>
            <Path d={`M50 ${y - 40} L${50 + w / 2} ${y} L${50 - w / 2} ${y} Z`} fill={mix(palette.mint, INK, 0.5)} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
            <Path d={`M50 ${y - 40} L${50 - w / 2} ${y} L${50 - w * 0.06} ${y} Z`} fill={mix(palette.mint, INK, 0.28)} />
            <Path d={`M${50 - w / 2 + 2} ${y - 1} Q50 ${y - 9} ${50 + w / 2 - 2} ${y - 1} Q50 ${y + 2} ${50 - w / 2 + 2} ${y - 1} Z`} fill={WHITE} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
          </G>
        );
      })}
      <Path d="M43 16 L50 4 L57 16 Q50 13 43 16 Z" fill={WHITE} stroke={INK} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
});

/** Snowflake collectible: blue sticker with a white flake. */
export const FlakeArt = memo(function FlakeArt({ size }: { size: number }) {
  const arms = [0, 60, 120];
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={50} cy={50} r={44} fill={palette.sky} stroke={INK} strokeWidth={6} />
      <Circle cx={40} cy={36} r={12} fill={WHITE} opacity={0.25} />
      {arms.map((a) => (
        <G key={a} transform={`rotate(${a} 50 50)`}>
          <Line x1={50} y1={20} x2={50} y2={80} stroke={WHITE} strokeWidth={7} strokeLinecap="round" />
          <Path d="M41 26 L50 34 L59 26 M41 74 L50 66 L59 74" stroke={WHITE} strokeWidth={5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </G>
      ))}
    </Svg>
  );
});

/** Gold star (bonus, high up in the air). */
export const GoldArt = memo(function GoldArt({ size }: { size: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? 20 : 45;
    return `${(50 + Math.cos(a) * r).toFixed(1)},${(52 + Math.sin(a) * r).toFixed(1)}`;
  }).join(' ');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Circle cx={50} cy={52} r={48} fill={palette.sunshine} opacity={0.25} />
      <Polygon points={pts} fill={palette.sunshine} stroke={INK} strokeWidth={6} strokeLinejoin="round" />
      <Path d="M38 40 L46 34" stroke={WHITE} strokeWidth={6} strokeLinecap="round" opacity={0.8} />
    </Svg>
  );
});

/** Red wooden sled with curled runners (front to the right). */
export const SledArt = memo(function SledArt({ width }: { width: number }) {
  return (
    <Svg width={width} height={width * 0.32} viewBox="0 0 100 32">
      <Defs>
        <LinearGradient id="tl-sled" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={shade(palette.danger, 0.18)} />
          <Stop offset="1" stopColor={shade(palette.danger, -0.25)} />
        </LinearGradient>
      </Defs>
      <Line x1={24} y1={15} x2={22} y2={26} stroke={INK} strokeWidth={3.5} />
      <Line x1={66} y1={15} x2={68} y2={26} stroke={INK} strokeWidth={3.5} />
      <Path d="M4 27 L82 27 Q95 27 96 17 Q96 10 89 10" stroke={INK} strokeWidth={4.5} fill="none" strokeLinecap="round" />
      <Path d="M4 27 L82 27 Q95 27 96 17 Q96 10 89 10" stroke={mix(WHITE, palette.sky, 0.3)} strokeWidth={1.6} fill="none" strokeLinecap="round" />
      <Rect x={6} y={6} width={80} height={10} rx={4} fill="url(#tl-sled)" stroke={INK} strokeWidth={3} />
      <Line x1={12} y1={10} x2={80} y2={10} stroke={palette.sunshine} strokeWidth={2.2} strokeLinecap="round" />
    </Svg>
  );
});

/** Pandi on the sled with a flying scarf. The box is `u` world units square (scaled px = `px`). */
export function Rider({ px, mood, speedy }: { px: (u: number) => number; mood: Mood; speedy: boolean }) {
  const box = 26;
  return (
    <View style={{ width: px(box), height: px(box) }}>
      <Svg width={px(box)} height={px(box)} viewBox={`0 0 ${box} ${box}`} style={{ position: 'absolute', left: 0, top: 0 }}>
        <Path
          d={speedy ? 'M10 15.2 Q6 14.2 3.2 15.4 Q1.2 16.4 0.2 14.6 Q2.2 13.8 3.4 13 Q6.4 12.2 10 13.4 Z' : 'M10 15.4 Q7 16 5 18 Q3.6 19.4 2.4 18.4 Q3.6 17 4.6 15.4 Q7 13.4 10 13.6 Z'}
          fill={palette.tangerine}
          stroke={INK}
          strokeWidth={0.45}
          strokeLinejoin="round"
        />
      </Svg>
      <View style={{ position: 'absolute', left: px(5.2), bottom: px(3.6) }}>
        <Pandi size={px(16.5)} mood={mood} />
      </View>
      <View style={{ position: 'absolute', left: px(2), bottom: 0 }}>
        <SledArt width={px(22)} />
      </View>
    </View>
  );
}

/** The friendly snowstorm: a frosty wall of swirling clouds with a puffy face blowing wind. */
export const StormArt = memo(function StormArt({ w, h }: { w: number; h: number }) {
  // drawn in units: width 90, height H + 24
  const UW = 90;
  const UH = H + 24;
  const frost = mix(WHITE, palette.sky, 0.32);
  const puff = mix(WHITE, palette.sky, 0.12);
  const puffs = [
    { x: 74, y: 10, r: 13 },
    { x: 80, y: 30, r: 11 },
    { x: 72, y: 50, r: 15 },
    { x: 81, y: 72, r: 11 },
    { x: 73, y: 92, r: 14 },
    { x: 62, y: 20, r: 12 },
    { x: 60, y: 80, r: 13 },
  ];
  const flakes = Array.from({ length: 16 }, (_, i) => ({ x: 30 + hash(i * 13) * 58, y: hash(i * 7 + 1) * UH, r: 0.6 + hash(i) * 0.9 }));
  return (
    <Svg width={w} height={h} viewBox={`0 0 ${UW} ${UH}`} preserveAspectRatio="none">
      <Defs>
        <LinearGradient id="tl-storm" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={frost} stopOpacity={1} />
          <Stop offset="0.6" stopColor={frost} stopOpacity={0.95} />
          <Stop offset="0.82" stopColor={puff} stopOpacity={0.75} />
          <Stop offset="1" stopColor={puff} stopOpacity={0} />
        </LinearGradient>
        <RadialGradient id="tl-puff" cx="0.4" cy="0.35" r="0.7">
          <Stop offset="0" stopColor={WHITE} />
          <Stop offset="1" stopColor={puff} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={UW} height={UH} fill="url(#tl-storm)" />
      {puffs.map((p, i) => (
        <Circle key={i} cx={p.x} cy={p.y} r={p.r} fill="url(#tl-puff)" opacity={0.95} />
      ))}
      {[18, 44, 66, 88].map((y, i) => (
        <Path key={i} d={`M${54 + (i % 2) * 6} ${y} q8 -5 16 0 t16 0`} stroke={WHITE} strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.9} />
      ))}
      {flakes.map((f, i) => (
        <Circle key={i} cx={f.x} cy={f.y} r={f.r} fill={WHITE} />
      ))}
      {/* face on the big middle puff */}
      <Ellipse cx={68} cy={46} rx={1.8} ry={2.4} fill={INK} />
      <Ellipse cx={76} cy={46} rx={1.8} ry={2.4} fill={INK} />
      <Circle cx={68.6} cy={45.2} r={0.6} fill={WHITE} />
      <Circle cx={76.6} cy={45.2} r={0.6} fill={WHITE} />
      <Circle cx={65} cy={51} r={2} fill={palette.bubblegum} opacity={0.6} />
      <Circle cx={79} cy={51} r={2} fill={palette.bubblegum} opacity={0.6} />
      <Ellipse cx={72.5} cy={53} rx={2.4} ry={2} fill={INK} />
      <Path d="M76 53 q5 -2 10 0 M76 56 q4 1 8 3" stroke={WHITE} strokeWidth={1.2} fill="none" strokeLinecap="round" />
    </Svg>
  );
});

/** Gently bobbing wrapper (off with reduced motion). */
export function Bob({ children, reducedMotion, amp = 2, ms = 1400 }: { children: ReactNode; reducedMotion: boolean; amp?: number; ms?: number }) {
  const v = useSharedValue(0);
  useEffect(() => {
    if (reducedMotion) return;
    v.value = withRepeat(withTiming(1, { duration: ms, easing: Easing.inOut(Easing.sin) }), -1, true);
    return () => cancelAnimation(v);
  }, [reducedMotion, ms, v]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (v.value - 0.5) * amp * 2 }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
}

/** Trend line of the mountain (for parallax offsets). */
export const trendY = (x: number) => 60 + x * TREND;
