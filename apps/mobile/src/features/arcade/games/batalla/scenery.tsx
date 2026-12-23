/**
 * Painted scenery for "Batalla de Bichos": a sky with sun/moon, clouds and parallax mountain ranges,
 * textured soil (strata, pebbles, grass blades), animated water, and shaded buildings, trees and barrels.
 * Everything is SVG with gradients (no emoji), tinted from each map's palette.
 */
import { memo, type ReactNode } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import { COLS, CW, H, OBJ_DEF, W, type MapId, type MapTheme, type Obj } from './logic';

// ───────────────────────── color helpers ─────────────────────────

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.replace(/./g, (c) => c + c) : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const toHex = (c: number[]) => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;
/** Lighten (f > 0) or darken (f < 0) a color. */
export function shade(hex: string, f: number): string {
  const c = rgb(hex);
  return toHex(c.map((v) => (f >= 0 ? v + (255 - v) * f : v * (1 + f))));
}
/** Mix two colors (t = 0 → a, 1 → b). */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return toHex(x.map((v, i) => v + (y[i]! - v) * t));
}
/** Stable pseudo-random 0..1 from an integer. */
const hash = (n: number) => {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

type Range = 'hills' | 'peaks' | 'dunes' | 'flat' | 'islands';
const RANGE: Record<MapId, Range> = {
  isla: 'islands',
  montanas: 'peaks',
  dulces: 'hills',
  luna: 'flat',
  bosque: 'hills',
  volcan: 'peaks',
  desierto: 'dunes',
  archipielago: 'islands',
};
const NIGHT = (m: MapId) => m === 'luna';

// ───────────────────────── sky + parallax ─────────────────────────

function ridge(range: Range, u: number, seed: number, layer: number): number {
  const p = seed * 0.001 + layer * 3.1;
  switch (range) {
    case 'peaks':
      return 0.55 * Math.abs(Math.sin(u * 2.1 + p)) ** 1.4 + 0.25 * Math.abs(Math.sin(u * 5.3 + p * 2)) + 0.08 * Math.sin(u * 17 + p);
    case 'dunes':
      return 0.35 + 0.22 * Math.sin(u * 1.3 + p) + 0.1 * Math.sin(u * 3.7 + p * 1.7);
    case 'flat':
      return 0.25 + 0.06 * Math.sin(u * 2 + p) + 0.04 * Math.sin(u * 9 + p) - (Math.sin(u * 0.9 + p) > 0.85 ? 0.12 : 0);
    case 'islands':
      return Math.max(0.02, 0.45 * Math.sin(u * 1.6 + p) + 0.15 * Math.sin(u * 4.4 + p)) ;
    default:
      return 0.4 + 0.22 * Math.sin(u * 1.7 + p) + 0.12 * Math.sin(u * 4.1 + p * 1.3) + 0.04 * Math.sin(u * 13 + p);
  }
}

/** What moves on the stage, written by the loop and read on the UI thread (world units). */
export interface WorldFrame {
  camX: number;
  /** Horizontal travel of the waves, in px. */
  wave: number;
  /** x, y per critter, by index in the state. */
  bichos: number[];
  /** x, y, turn (deg) or step (px) per shot of the script. */
  shots: number[];
  /** y per crate. */
  crates: number[];
  /** x of the supply plane. */
  plane: number;
}

/** A still drawing that slides `depth` times as much as the ground. */
function Parallax({ world, depth, k, children }: { world: SharedValue<WorldFrame>; depth: number; k: number; children: ReactNode }) {
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: -world.value.camX * k * depth }] }));
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}>{children}</Animated.View>;
}

/** Sky gradient, sun or moon, clouds or stars, and two mountain ranges that move slower than the ground (drawn once; only their position changes). */
export const Backdrop = memo(function Backdrop({ map, seed, world, k, width, height }: { map: MapTheme; seed: number; world: SharedValue<WorldFrame>; k: number; width: number; height: number }) {
  // how far the camera can go, in px: the drawings are that much wider
  const travel = Math.max(0, W * k - width);
  const range = RANGE[map.id];
  const night = NIGHT(map.id);
  const horizon = map.sky[1];
  const far = mix(horizon, map.id === 'luna' ? '#8C88A3' : map.id === 'desierto' ? map.ground : shade(map.grass, -0.2), 0.35);
  const mid = mix(horizon, map.id === 'luna' ? '#6E6A86' : map.id === 'desierto' || map.id === 'volcan' ? shade(map.ground, -0.15) : shade(map.grass, -0.35), 0.62);
  const layers = [
    { d: 0.18, base: height * 0.62, amp: height * (range === 'peaks' ? 0.42 : 0.24), color: far, snow: range === 'peaks' && map.id === 'montanas' },
    { d: 0.42, base: height * 0.78, amp: height * (range === 'peaks' ? 0.3 : 0.2), color: mid, snow: false },
  ];
  const paths = layers.map((L, li) => {
    let d = `M0 ${height}`;
    let snow = '';
    const step = 10;
    const wide = Math.ceil(width + travel * L.d);
    for (let x = 0; x <= wide + step; x += step) {
      const u = x / k / 160;
      const y = L.base - ridge(range, u, seed, li) * L.amp;
      d += ` L${x} ${y.toFixed(1)}`;
      if (L.snow && y < L.base - L.amp * 0.55) snow += `${snow ? ' L' : 'M'}${x} ${y.toFixed(1)}`;
    }
    d += ` L${wide + step} ${height} Z`;
    return { d, snow, wide };
  });
  const sunX = width * 0.78;
  const cloudW = Math.ceil(width + travel * 0.08);
  const sunY = height * (night ? 0.16 : 0.18);
  const sunColor = map.id === 'volcan' ? '#FF8A4C' : map.id === 'desierto' ? '#FFE08A' : '#FFF4C2';
  const clouds = night ? [] : Array.from({ length: 6 }, (_, i) => ({ x: hash(seed + i * 31) * 1.6 - 0.3, y: 0.08 + hash(seed + i * 7) * 0.3, s: 0.7 + hash(seed + i * 13) * 0.8 }));
  const stars = night ? Array.from({ length: 60 }, (_, i) => ({ x: hash(seed + i * 17) * width, y: hash(seed + i * 29) * height * 0.6, r: 0.6 + hash(i * 3) * 1.3 })) : [];
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
    <Svg width={width} height={height}>
      <Defs>
        <LinearGradient id="bb-sky" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={map.sky[0]} />
          <Stop offset="1" stopColor={map.sky[1]} />
        </LinearGradient>
        <RadialGradient id="bb-sun" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor={sunColor} stopOpacity={0.9} />
          <Stop offset="0.35" stopColor={sunColor} stopOpacity={0.35} />
          <Stop offset="1" stopColor={sunColor} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={width} height={height} fill="url(#bb-sky)" />
      {stars.map((s, i) => (
        <Circle key={i} cx={s.x} cy={s.y} r={s.r} fill="#FFFFFF" opacity={0.5 + (i % 3) * 0.15} />
      ))}
      <Circle cx={sunX} cy={sunY} r={night ? 60 : 90} fill="url(#bb-sun)" opacity={night ? 0.5 : 1} />
      {night ? (
        <G>
          <Path d={`M${sunX} ${sunY - 22} A22 22 0 1 0 ${sunX} ${sunY + 22} A16 22 0 1 1 ${sunX} ${sunY - 22} Z`} fill="#F4F1FF" />
          <Circle cx={sunX - 12} cy={sunY + 4} r={2.5} fill="#D8D3EE" />
          <Circle cx={sunX - 8} cy={sunY - 9} r={1.6} fill="#D8D3EE" />
        </G>
      ) : (
        <Circle cx={sunX} cy={sunY} r={24} fill={sunColor} />
      )}
    </Svg>
      {clouds.length > 0 && (
        <Parallax world={world} depth={0.08} k={k}>
          <Svg width={cloudW} height={height * 0.55}>
            {clouds.map((c, i) => {
              const x = (((c.x * width) % (width * 1.6)) + width * 1.6) % (width * 1.6) - width * 0.3;
              const y = c.y * height;
              const s = c.s * 22;
              return (
                <G key={i} opacity={0.88}>
                  <Ellipse cx={x} cy={y + s * 0.35} rx={s * 2.4} ry={s * 0.55} fill={shade(horizon, -0.06)} />
                  <Circle cx={x - s * 1.2} cy={y} r={s * 0.8} fill="#FFFFFF" />
                  <Circle cx={x} cy={y - s * 0.35} r={s * 1.05} fill="#FFFFFF" />
                  <Circle cx={x + s * 1.15} cy={y + s * 0.05} r={s * 0.75} fill="#FFFFFF" />
                  <Ellipse cx={x} cy={y + s * 0.3} rx={s * 2.1} ry={s * 0.5} fill="#FFFFFF" />
                </G>
              );
            })}
          </Svg>
        </Parallax>
      )}
      {paths.map((p, i) => (
        <Parallax key={i} world={world} depth={layers[i]!.d} k={k}>
          <Svg width={p.wide} height={height}>
            <Defs>
              <LinearGradient id={`bb-haze${i}`} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={horizon} stopOpacity={0} />
                <Stop offset="1" stopColor={horizon} stopOpacity={0.55} />
              </LinearGradient>
            </Defs>
            <Path d={p.d} fill={layers[i]!.color} />
            {!!p.snow && <Path d={p.snow} stroke="#FFFFFF" strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.85} />}
            <Rect x={0} y={height * 0.45} width={p.wide} height={height * 0.55} fill={`url(#bb-haze${i})`} opacity={i === 0 ? 0.9 : 0.5} />
          </Svg>
        </Parallax>
      ))}
    </View>
  );
});

// ───────────────────────── terrain ─────────────────────────

/** Soil with a gradient, strata, pebbles, a darker topsoil band and grass with little blades. */
export const Terrain = memo(function Terrain({ top, k, map, water, ver }: { top: number[]; k: number; map: MapTheme; water: number; ver: number }) {
  void ver;
  let d = `M0 ${H + 40} L0 ${top[0]}`;
  let edge = `M0 ${top[0]}`;
  for (let i = 0; i < COLS; i++) {
    const x = ((i + 0.5) * CW).toFixed(1);
    d += ` L${x} ${top[i]}`;
    edge += ` L${x} ${top[i]}`;
  }
  d += ` L${W} ${top[COLS - 1]} L${W} ${H + 40} Z`;
  edge += ` L${W} ${top[COLS - 1]}`;
  const g = map.ground;
  const grassy = map.id !== 'luna' && map.id !== 'desierto' && map.id !== 'volcan';
  // grass blades and little flowers (stable per column)
  let blades = '';
  const flowers: { x: number; y: number; c: string }[] = [];
  if (grassy || map.id === 'desierto') {
    for (let i = 1; i < COLS - 1; i++) {
      const y = top[i]!;
      if (y >= water - 2 || Math.abs(top[i + 1]! - top[i - 1]!) > 14) continue;
      const r = hash(i * 7 + 3);
      if (r < 0.35) continue;
      const x = (i + 0.5) * CW + (r - 0.5) * 3;
      const h = 4 + r * 6;
      blades += `M${(x - 2).toFixed(1)} ${y} L${(x - 3.5).toFixed(1)} ${(y - h * 0.8).toFixed(1)} L${(x - 0.5).toFixed(1)} ${y} M${x.toFixed(1)} ${y} L${(x + 1).toFixed(1)} ${(y - h).toFixed(1)} L${(x + 2).toFixed(1)} ${y} `;
      if (grassy && r > 0.93) flowers.push({ x, y: y - h - 1, c: [ '#FF7AA8', '#FFC83D', '#FFFFFF', '#7C5CFF'][i % 4]! });
    }
  }
  const pebbles = Array.from({ length: 110 }, (_, i) => ({ x: hash(i * 11 + 1) * W, y: 230 + hash(i * 5 + 2) * (H - 200), r: 2 + hash(i * 3 + 7) * 5 }));
  const strata = [0.35, 0.6, 0.82].map((f, i) => {
    let p = '';
    for (let x = 0; x <= W; x += 20) p += `${x === 0 ? 'M' : ' L'}${x} ${(200 + f * (H - 160) + 10 * Math.sin(x / 70 + i * 2)).toFixed(1)}`;
    return p;
  });
  return (
    <Svg width={W * k} height={(H + 40) * k} viewBox={`0 0 ${W} ${H + 40}`} style={{ position: 'absolute', left: 0, top: 0 }} pointerEvents="none">
      <Defs>
        <LinearGradient id={`bb-soil-${map.id}`} x1="0" y1="200" x2="0" y2={H + 40} gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor={shade(g, 0.08)} />
          <Stop offset="0.55" stopColor={shade(g, -0.18)} />
          <Stop offset="1" stopColor={shade(g, -0.45)} />
        </LinearGradient>
        <LinearGradient id={`bb-grass-${map.id}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={shade(map.grass, 0.2)} />
          <Stop offset="1" stopColor={shade(map.grass, -0.25)} />
        </LinearGradient>
        <ClipPath id={`bb-clip-${map.id}`}>
          <Path d={d} />
        </ClipPath>
      </Defs>
      <Path d={d} fill={`url(#bb-soil-${map.id})`} />
      <G clipPath={`url(#bb-clip-${map.id})`}>
        {strata.map((p, i) => (
          <Path key={i} d={p} stroke={shade(g, -0.3)} strokeWidth={6 + i * 3} fill="none" opacity={0.18} />
        ))}
        {pebbles.map((p, i) => (
          <G key={i}>
            <Ellipse cx={p.x} cy={p.y} rx={p.r * 1.3} ry={p.r} fill={shade(g, i % 3 === 0 ? 0.12 : -0.28)} opacity={0.55} />
            <Ellipse cx={p.x - p.r * 0.3} cy={p.y - p.r * 0.3} rx={p.r * 0.5} ry={p.r * 0.3} fill="#FFFFFF" opacity={0.15} />
          </G>
        ))}
        <Path d={edge} stroke={shade(g, -0.25)} strokeWidth={22} fill="none" strokeLinejoin="round" opacity={0.35} transform="translate(0 12)" />
      </G>
      <Path d={d} fill="none" stroke={shade(g, -0.5)} strokeWidth={1.4} strokeLinejoin="round" />
      <Path d={edge} fill="none" stroke={`url(#bb-grass-${map.id})`} strokeWidth={map.id === 'luna' ? 4 : 8} strokeLinejoin="round" strokeLinecap="round" transform="translate(0 2)" />
      <Path d={edge} fill="none" stroke={shade(map.grass, 0.35)} strokeWidth={1.6} strokeLinejoin="round" opacity={0.8} transform="translate(0 -1)" />
      {!!blades && <Path d={blades} fill={shade(map.grass, map.id === 'desierto' ? -0.1 : -0.05)} />}
      {flowers.map((f, i) => (
        <G key={i}>
          <Circle cx={f.x} cy={f.y} r={2.2} fill={f.c} />
          <Circle cx={f.x} cy={f.y} r={0.9} fill="#FFC83D" />
        </G>
      ))}
    </Svg>
  );
});

// ───────────────────────── water ─────────────────────────

/** The waves repeat every this many px. */
export const WAVE_PX = 216;

/** Water (or lava) with a gradient, waves and a foam line. Drawn once; it slides with the camera and the loop. Screen space. */
export const Water = memo(function Water({ y, width, height, color, lava, world, k }: { y: number; width: number; height: number; color: string; lava: boolean; world: SharedValue<WorldFrame>; k: number }) {
  const h = Math.max(0, height - y);
  const style = useAnimatedStyle(() => {
    const w = world.value;
    return { transform: [{ translateX: -((((w.camX * k + w.wave) % WAVE_PX) + WAVE_PX) % WAVE_PX) }] };
  });
  if (h <= 0) return null;
  const wide = Math.ceil(width + WAVE_PX);
  const a = (Math.PI * 2) / WAVE_PX;
  let wave = `M0 ${h + 2} L0 6`;
  let foam = '';
  for (let x = 0; x <= wide + 12; x += 12) {
    const yy = 6 + 3.2 * Math.sin(x * a) + 1.6 * Math.sin(x * a * 3);
    wave += ` L${x} ${yy.toFixed(1)}`;
    foam += `${foam ? ' L' : 'M'}${x} ${yy.toFixed(1)}`;
  }
  wave += ` L${wide + 12} ${h + 2} Z`;
  // little highlights, repeated with the waves
  let shine = '';
  for (let i = 0; i < 4; i++) for (let x = ((i * 173) % WAVE_PX) - WAVE_PX; x < wide; x += WAVE_PX) shine += `M${x} ${18 + i * 11}h40`;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: y - 6 }, style]}>
      <Svg width={wide} height={h + 2}>
        <Defs>
          <LinearGradient id="bb-water" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={lava ? shade(color, 0.25) : shade(color, 0.15)} stopOpacity={0.88} />
            <Stop offset="1" stopColor={shade(color, -0.45)} stopOpacity={0.97} />
          </LinearGradient>
        </Defs>
        <Path d={wave} fill="url(#bb-water)" />
        <Path d={shine} stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" opacity={0.25} />
        <Path d={foam} fill="none" stroke={lava ? '#FFE08A' : '#FFFFFF'} strokeWidth={2.5} strokeLinejoin="round" opacity={0.75} />
      </Svg>
    </Animated.View>
  );
});

// ───────────────────────── buildings & obstacles ─────────────────────────

type TreeStyle = 'leafy' | 'palm' | 'pine' | 'candy' | 'cactus';
const TREE: Record<MapId, TreeStyle> = { isla: 'palm', archipielago: 'palm', montanas: 'pine', bosque: 'leafy', dulces: 'candy', desierto: 'cactus', luna: 'leafy', volcan: 'leafy' };

/** Houses, trees, barrels, rocks, walls and bridges with gradients and soft shadows. */
export const ObjSprite = memo(function ObjSprite({ o, k, map }: { o: Obj; k: number; map: MapTheme }) {
  const { w, h } = o;
  const deco = map.deco;
  const hurt = o.hp < OBJ_DEF[o.k].hp * 0.5;
  const id = `bb-o${o.id}`;
  const line = 'rgba(30,27,46,0.55)';
  // a bit of room around the box for canopies and shadows
  const pad = 10;
  let body: ReactNode = null;
  let defs: ReactNode = null;
  switch (o.k) {
    case 'casa': {
      const roofY = h * 0.46;
      defs = (
        <>
          <LinearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={shade(deco.wall, 0.08)} />
            <Stop offset="1" stopColor={shade(deco.wall, -0.18)} />
          </LinearGradient>
          <LinearGradient id={`${id}r`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={shade(deco.roof, 0.15)} />
            <Stop offset="1" stopColor={shade(deco.roof, -0.3)} />
          </LinearGradient>
        </>
      );
      body = (
        <>
          <Rect x={w * 0.68} y={h * 0.08} width={6} height={h * 0.3} fill={shade(deco.rock, -0.1)} stroke={line} strokeWidth={0.8} />
          <Rect x={3} y={roofY - 2} width={w - 6} height={h - roofY + 2} fill={`url(#${id}w)`} stroke={line} strokeWidth={1} />
          <Rect x={3} y={h - 5} width={w - 6} height={5} fill={shade(deco.rock, -0.15)} />
          <Polygon points={`-1,${roofY + 1} ${w / 2},1 ${w + 1},${roofY + 1}`} fill={`url(#${id}r)`} stroke={shade(deco.roof, -0.45)} strokeWidth={1} strokeLinejoin="round" />
          {[0.3, 0.55, 0.8].map((f) => (
            <Line key={f} x1={w / 2 - (w / 2 + 1) * f} y1={1 + (roofY) * f} x2={w / 2 + (w / 2 + 1) * f} y2={1 + roofY * f} stroke={shade(deco.roof, -0.35)} strokeWidth={0.8} opacity={0.7} />
          ))}
          <Rect x={w / 2 - 5} y={h - 17} width={10} height={16} rx={1.5} fill={shade(deco.trunk, -0.1)} stroke={line} strokeWidth={0.8} />
          <Circle cx={w / 2 + 2.5} cy={h - 9} r={0.9} fill="#FFC83D" />
          {[7, w - 16].map((x) => (
            <G key={x}>
              <Rect x={x} y={h * 0.56} width={9} height={8} fill={map.id === 'luna' ? '#FFE08A' : '#BFE3FF'} stroke={shade(deco.trunk, -0.2)} strokeWidth={1.2} />
              <Line x1={x + 4.5} y1={h * 0.56} x2={x + 4.5} y2={h * 0.56 + 8} stroke={shade(deco.trunk, -0.2)} strokeWidth={0.8} />
              <Line x1={x + 1.5} y1={h * 0.56 + 6} x2={x + 4} y2={h * 0.56 + 2} stroke="#FFFFFF" strokeWidth={0.8} opacity={0.8} />
            </G>
          ))}
        </>
      );
      break;
    }
    case 'arbol': {
      const style = TREE[map.id];
      const leaf = deco.leaf;
      if (style === 'palm') {
        body = (
          <>
            <Path d={`M${w / 2 - 2} ${h} Q${w / 2 + 5} ${h * 0.6} ${w / 2 + 1} ${h * 0.25} L${w / 2 + 5} ${h * 0.25} Q${w / 2 + 9} ${h * 0.6} ${w / 2 + 3} ${h} Z`} fill={deco.trunk} stroke={line} strokeWidth={0.8} />
            {[0.4, 0.55, 0.7, 0.85].map((f) => (
              <Line key={f} x1={w / 2 + 1} y1={h * f} x2={w / 2 + 6} y2={h * f - 1} stroke={shade(deco.trunk, -0.3)} strokeWidth={0.8} />
            ))}
            {[-150, -115, -70, -35, -5, -180].map((a, i) => {
              const r = (a * Math.PI) / 180;
              const cx = w / 2 + 3;
              const cy = h * 0.25;
              const ex = cx + Math.cos(r) * 17;
              const ey = cy - Math.sin(-r) * 8 + 6;
              return <Path key={i} d={`M${cx} ${cy} Q${(cx + ex) / 2} ${cy - 9} ${ex} ${ey}`} stroke={i % 2 ? leaf : shade(leaf, -0.2)} strokeWidth={4.5} strokeLinecap="round" fill="none" />;
            })}
            <Circle cx={w / 2 + 1} cy={h * 0.28} r={2} fill="#8A5A3B" />
            <Circle cx={w / 2 + 5} cy={h * 0.29} r={2} fill="#6E4E3A" />
          </>
        );
      } else if (style === 'pine') {
        body = (
          <>
            <Rect x={w / 2 - 2.5} y={h * 0.78} width={5} height={h * 0.22} fill={deco.trunk} />
            {[0, 1, 2].map((i) => {
              const y0 = h * (0.05 + i * 0.22);
              const hw = w * (0.28 + i * 0.1);
              return (
                <G key={i}>
                  <Polygon points={`${w / 2},${y0} ${w / 2 - hw},${y0 + h * 0.34} ${w / 2 + hw},${y0 + h * 0.34}`} fill={shade(leaf, -0.1 - i * 0.05)} stroke={line} strokeWidth={0.6} />
                  <Polygon points={`${w / 2},${y0} ${w / 2 - hw * 0.5},${y0 + h * 0.12} ${w / 2 + hw * 0.4},${y0 + h * 0.1}`} fill="#FFFFFF" opacity={0.9} />
                </G>
              );
            })}
          </>
        );
      } else if (style === 'cactus') {
        const c = '#5DAE5B';
        body = (
          <>
            <Rect x={w / 2 - 5} y={h * 0.15} width={10} height={h * 0.85} rx={5} fill={c} stroke={shade(c, -0.35)} strokeWidth={1} />
            <Path d={`M${w / 2 - 5} ${h * 0.6} L${w * 0.15} ${h * 0.6} L${w * 0.15} ${h * 0.35}`} stroke={c} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Path d={`M${w / 2 + 5} ${h * 0.48} L${w * 0.85} ${h * 0.48} L${w * 0.85} ${h * 0.25}`} stroke={c} strokeWidth={7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <Line x1={w / 2} y1={h * 0.2} x2={w / 2} y2={h * 0.95} stroke={shade(c, -0.25)} strokeWidth={1} />
            <Circle cx={w / 2} cy={h * 0.15} r={2.5} fill="#FF7AA8" />
          </>
        );
      } else {
        const candy = style === 'candy';
        body = (
          <>
            <Path d={`M${w / 2 - 4} ${h} L${w / 2 - 2.5} ${h * 0.45} L${w / 2 + 2.5} ${h * 0.45} L${w / 2 + 4} ${h} Z`} fill={candy ? '#FFF0F6' : deco.trunk} stroke={line} strokeWidth={0.8} />
            {candy
              ? [0.55, 0.7, 0.85].map((f) => <Line key={f} x1={w / 2 - 3} y1={h * f} x2={w / 2 + 3} y2={h * f - 3} stroke="#FF7AA8" strokeWidth={2} />)
              : [0.6, 0.8].map((f) => <Line key={f} x1={w / 2 - 1} y1={h * f} x2={w / 2 + 1} y2={h * f + 4} stroke={shade(deco.trunk, -0.3)} strokeWidth={0.8} />)}
            <Circle cx={w * 0.28} cy={h * 0.42} r={w * 0.27} fill={shade(leaf, -0.25)} />
            <Circle cx={w * 0.72} cy={h * 0.42} r={w * 0.27} fill={shade(leaf, -0.2)} />
            <Circle cx={w / 2} cy={h * 0.26} r={w * 0.42} fill={leaf} />
            <Circle cx={w * 0.38} cy={h * 0.18} r={w * 0.18} fill={shade(leaf, 0.2)} />
            <Circle cx={w * 0.62} cy={h * 0.34} r={w * 0.13} fill={shade(leaf, 0.12)} />
            {map.id === 'bosque' && <Circle cx={w * 0.7} cy={h * 0.2} r={1.8} fill="#F2384B" />}
          </>
        );
      }
      break;
    }
    case 'tambor': {
      defs = (
        <LinearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#9E1B2A" />
          <Stop offset="0.35" stopColor="#FF5A63" />
          <Stop offset="0.6" stopColor="#E02E3F" />
          <Stop offset="1" stopColor="#7A1220" />
        </LinearGradient>
      );
      body = (
        <>
          <Rect x={1} y={2} width={w - 2} height={h - 3} rx={2} fill={`url(#${id}b)`} />
          <Ellipse cx={w / 2} cy={2.5} rx={w / 2 - 1} ry={2.2} fill="#C42433" stroke="#7A1220" strokeWidth={0.8} />
          {[0.3, 0.72].map((f) => (
            <Rect key={f} x={1} y={h * f} width={w - 2} height={1.6} fill="#5E0F18" opacity={0.7} />
          ))}
          <Polygon points={`${w / 2},${h * 0.4} ${w / 2 - 4},${h * 0.62} ${w / 2 + 4},${h * 0.62}`} fill="#FFC83D" stroke="#1E1B2E" strokeWidth={0.6} />
          <Line x1={w / 2} y1={h * 0.46} x2={w / 2} y2={h * 0.55} stroke="#1E1B2E" strokeWidth={0.9} />
        </>
      );
      break;
    }
    case 'roca': {
      const c = deco.rock;
      body = (
        <>
          <Path d={`M1 ${h} L3 ${h * 0.5} Q${w * 0.25} ${h * 0.05} ${w * 0.55} 2 Q${w - 3} ${h * 0.18} ${w - 1} ${h} Z`} fill={c} stroke={shade(c, -0.4)} strokeWidth={1} strokeLinejoin="round" />
          <Path d={`M4 ${h * 0.55} Q${w * 0.25} ${h * 0.1} ${w * 0.55} 3 L${w * 0.45} ${h * 0.5} Z`} fill={shade(c, 0.22)} opacity={0.8} />
          <Path d={`M${w * 0.6} ${h * 0.15} Q${w - 4} ${h * 0.25} ${w - 2} ${h} L${w * 0.55} ${h} Z`} fill={shade(c, -0.22)} opacity={0.7} />
          {map.id === 'bosque' && <Path d={`M${w * 0.2} ${h * 0.35} Q${w * 0.45} ${h * 0.05} ${w * 0.6} ${h * 0.12}`} stroke="#3FB26B" strokeWidth={3} strokeLinecap="round" fill="none" />}
        </>
      );
      break;
    }
    case 'muro': {
      const c = deco.rock;
      const rows = Math.floor(h / 8);
      body = (
        <>
          <Rect x={0} y={0} width={w} height={h} fill={shade(c, -0.35)} />
          {Array.from({ length: rows }, (_, r) =>
            (r % 2 ? [[-0.5, 0.5], [0.5, 1.5]] : [[0, 1]]).map(([a, b], j) => (
              <Rect key={`${r}-${j}`} x={Math.max(0, a! * w) + 0.6} y={r * 8 + 0.6} width={Math.min(w, b! * w) - Math.max(0, a! * w) - 1.2} height={6.8} rx={1} fill={shade(c, (hash(o.id * 50 + r * 3 + j) - 0.5) * 0.3)} />
            )),
          )}
          <Rect x={0} y={0} width={w} height={3} fill={shade(c, 0.25)} />
        </>
      );
      break;
    }
    default: {
      const plank = o.k === 'tablon' ? '#C98B5B' : deco.trunk;
      const n = Math.floor(w / 9);
      body = (
        <>
          {o.k === 'puente' && (
            <>
              <Rect x={0} y={-8} width={3} height={h + 10} fill={shade(plank, -0.3)} />
              <Rect x={w - 3} y={-8} width={3} height={h + 10} fill={shade(plank, -0.3)} />
              <Path d={`M1.5 -7 Q${w / 2} 2 ${w - 1.5} -7`} stroke={shade(plank, -0.45)} strokeWidth={1.2} fill="none" />
            </>
          )}
          {Array.from({ length: n }, (_, i) => (
            <Rect key={i} x={i * (w / n) + 0.5} y={1} width={w / n - 1} height={h - 2} rx={1} fill={shade(plank, (hash(o.id * 31 + i) - 0.5) * 0.3)} stroke={shade(plank, -0.4)} strokeWidth={0.6} />
          ))}
          <Rect x={0} y={1} width={w} height={2} fill="#FFFFFF" opacity={0.2} />
        </>
      );
    }
  }
  const grounded = !OBJ_DEF[o.k].floats;
  return (
    <Svg
      width={(w + pad * 2) * k}
      height={(h + pad * 2) * k}
      viewBox={`${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`}
      style={{ position: 'absolute', left: (o.x - w / 2 - pad) * k, top: (o.y - pad) * k, opacity: hurt ? 0.88 : 1 }}
      pointerEvents="none"
    >
      {defs && <Defs>{defs}</Defs>}
      {grounded && <Ellipse cx={w / 2} cy={h - 2} rx={w * 0.6} ry={3} fill="#000000" opacity={0.18} />}
      {body}
      {hurt && <Path d={`M${w * 0.3} 2 L${w * 0.45} ${h * 0.4} L${w * 0.35} ${h * 0.6} L${w * 0.55} ${h - 2}`} stroke="#1E1B2E" strokeWidth={1.2} fill="none" opacity={0.7} />}
    </Svg>
  );
});

// ───────────────────────── small decorations ─────────────────────────

type DecoKind = 'bush' | 'stone' | 'shell' | 'mushroom' | 'crystal' | 'lollipop' | 'bones' | 'snowman';
const DECOS: Record<MapId, DecoKind[]> = {
  isla: ['bush', 'shell', 'stone'],
  montanas: ['stone', 'snowman', 'bush'],
  dulces: ['lollipop', 'bush', 'lollipop'],
  luna: ['crystal', 'stone', 'crystal'],
  bosque: ['mushroom', 'bush', 'stone'],
  volcan: ['crystal', 'stone', 'stone'],
  desierto: ['bones', 'stone', 'bush'],
  archipielago: ['shell', 'bush', 'stone'],
};

/** Little props sitting on the ground (bushes, stones, mushrooms…), world coords. */
export const Deco = memo(function Deco({ i, x, y, k, map }: { i: number; x: number; y: number; k: number; map: MapTheme }) {
  const kind = DECOS[map.id][i % 3]!;
  const s = 18;
  let el: ReactNode;
  switch (kind) {
    case 'bush':
      el = (
        <>
          <Circle cx={5} cy={13} r={5} fill={shade(map.deco.leaf, -0.25)} />
          <Circle cx={13} cy={13} r={5} fill={shade(map.deco.leaf, -0.15)} />
          <Circle cx={9} cy={10} r={6} fill={map.deco.leaf} />
          <Circle cx={7} cy={8} r={2} fill={shade(map.deco.leaf, 0.25)} />
        </>
      );
      break;
    case 'stone':
      el = <Path d="M2 18 Q3 10 9 9 Q16 10 16 18 Z" fill={map.deco.rock} stroke={shade(map.deco.rock, -0.4)} strokeWidth={0.6} />;
      break;
    case 'shell':
      el = <Path d="M3 18 Q9 6 15 18 Z M9 18 L9 9 M6 18 L8 10 M12 18 L10 10" fill="#FFD8C9" stroke="#D9A08A" strokeWidth={0.8} />;
      break;
    case 'mushroom':
      el = (
        <>
          <Rect x={7} y={10} width={4} height={8} rx={1.5} fill="#FFF7EC" />
          <Path d="M2 11 Q9 1 16 11 Z" fill="#F2384B" />
          <Circle cx={7} cy={7} r={1.3} fill="#FFFFFF" />
          <Circle cx={11.5} cy={8.5} r={1} fill="#FFFFFF" />
        </>
      );
      break;
    case 'crystal':
      el = <Polygon points="9,2 13,10 11,18 7,18 5,10" fill={map.id === 'volcan' ? '#FF8A4C' : '#B98BFF'} stroke="#FFFFFF" strokeWidth={0.6} opacity={0.9} />;
      break;
    case 'lollipop':
      el = (
        <>
          <Line x1={9} y1={9} x2={9} y2={18} stroke="#FFFFFF" strokeWidth={1.6} />
          <Circle cx={9} cy={7} r={5.5} fill="#FF7AA8" />
          <Path d="M9 7 m-3 0 a3 3 0 1 1 3 3" stroke="#FFFFFF" strokeWidth={1.2} fill="none" />
        </>
      );
      break;
    case 'bones':
      el = <Path d="M3 16 L15 13" stroke="#F6EFE3" strokeWidth={2.4} strokeLinecap="round" />;
      break;
    default:
      el = (
        <>
          <Circle cx={9} cy={14} r={4.5} fill="#FFFFFF" stroke="#C9D6E8" strokeWidth={0.6} />
          <Circle cx={9} cy={7.5} r={3.2} fill="#FFFFFF" stroke="#C9D6E8" strokeWidth={0.6} />
          <Polygon points="9,7.5 12,8.2 9,8.8" fill="#FF6B3D" />
        </>
      );
  }
  return (
    <Svg width={s * k} height={s * k} viewBox="0 0 18 18" style={{ position: 'absolute', left: (x - s / 2) * k, top: (y - s + 2) * k }} pointerEvents="none">
      {el}
    </Svg>
  );
});
