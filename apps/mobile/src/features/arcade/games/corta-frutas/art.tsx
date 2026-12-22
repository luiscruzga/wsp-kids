/**
 * Art for "Chef Corta Frutas": whole fruits, cut halves (dome + juicy cut face), juice stains,
 * the wooden cutting board and Pandi with a chef hat. Everything is drawn once per sprite slot
 * (react-native-svg); the game moves the slots with shared values.
 *
 * Fruit colors are natural food colors (not UI colors), so they live here as an art table.
 */
import { memo, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';

import { palette } from '@/theme/tokens';
import { Pandi, type Mood } from '../../characters';
import { K } from './logic';

const INK = palette.ink;
let nextId = 1;
function newSvgId() {
  const id = `cf${nextId}`;
  nextId += 1;
  return id;
}
/** Unique gradient ids per SVG instance (web shares one DOM id space). */
function useSvgId() {
  const [id] = useState(newSvgId);
  return id;
}

interface FruitLook {
  name: string;
  /** Skin gradient: highlight → base → shadow. */
  skin: [string, string, string];
  /** Juice color for stains (any hex). */
  juice: string;
  /** Particle colors (must be FX palette colors). */
  drops: string[];
  /** Body ellipse radii in the -50..50 view box (used by the half dome). */
  rx: number;
  ry: number;
}

export const LOOK: FruitLook[] = [
  { name: 'Sandía', skin: ['#8FD46A', '#3E9B3A', '#1F5E23'], juice: '#F2384B', drops: [palette.danger, palette.bubblegum], rx: 45, ry: 37 },
  { name: 'Naranja', skin: ['#FFD07A', '#FF9A1F', '#E0640F'], juice: '#FF9A1F', drops: [palette.tangerine, palette.sunshine], rx: 39, ry: 39 },
  { name: 'Kiwi', skin: ['#B89A7A', '#8A6A4C', '#5C4330'], juice: '#9BD54A', drops: [palette.lime, palette.mint], rx: 40, ry: 34 },
  { name: 'Frutilla', skin: ['#FF8A94', '#F0303F', '#A8122A'], juice: '#F0303F', drops: [palette.danger, palette.bubblegum], rx: 37, ry: 36 },
  { name: 'Piña', skin: ['#FFE07A', '#F5B82E', '#C9861A'], juice: '#FFD447', drops: [palette.sunshine, palette.cream], rx: 34, ry: 36 },
  { name: 'Manzana', skin: ['#FF8C7A', '#E8323A', '#A3161F'], juice: '#FFE9B8', drops: [palette.cream, palette.danger], rx: 41, ry: 37 },
  { name: 'Plátano', skin: ['#FFF09A', '#FFD233', '#E0A410'], juice: '#FFF2B8', drops: [palette.sunshine, palette.cream], rx: 42, ry: 22 },
  { name: 'Coco', skin: ['#A88068', '#6E4A36', '#432C20'], juice: '#FFFFFF', drops: [palette.cream, palette.cream], rx: 39, ry: 39 },
  { name: 'Manzana dorada', skin: ['#FFF7B0', '#FFC83D', '#E08A0A'], juice: '#FFC83D', drops: [palette.sunshine, palette.cream], rx: 41, ry: 37 },
  { name: 'Fruta de hielo', skin: ['#FFFFFF', '#A9DBFF', '#4DA8FF'], juice: '#9FD4FF', drops: [palette.sky, palette.cream], rx: 37, ry: 37 },
  { name: 'Pitahaya arcoíris', skin: ['#FFC2DA', '#FF7AA8', '#C93C7B'], juice: '#FF7AA8', drops: [palette.bubblegum, palette.grape, palette.sunshine, palette.mint], rx: 38, ry: 40 },
  { name: 'Bomba de pimienta', skin: ['#6B6585', '#3B3752', '#1E1B2E'], juice: '#3B3752', drops: [palette.ink, palette.danger], rx: 36, ry: 36 },
];

/** Sprite size (world units) for a fruit of hit radius r: the art body fills ~80 % of the box. */
export const spriteSize = (r: number) => r * 2.55;

function SkinGrad({ id, look, cx = 0.35, cy = 0.3 }: { id: string; look: FruitLook; cx?: number; cy?: number }) {
  return (
    <RadialGradient id={id} cx={cx} cy={cy} r="0.85" fx={cx} fy={cy}>
      <Stop offset="0" stopColor={look.skin[0]} />
      <Stop offset="0.55" stopColor={look.skin[1]} />
      <Stop offset="1" stopColor={look.skin[2]} />
    </RadialGradient>
  );
}

const Shine = ({ x = -16, y = -18, rx = 10, ry = 6, rot = -30 }: { x?: number; y?: number; rx?: number; ry?: number; rot?: number }) => (
  <G>
    <Ellipse cx={x} cy={y} rx={rx} ry={ry} fill="#FFFFFF" opacity={0.55} transform={`rotate(${rot} ${x} ${y})`} />
    <Circle cx={x + rx * 0.9} cy={y + ry * 1.6} r={2.4} fill="#FFFFFF" opacity={0.7} />
  </G>
);

const Leaf = ({ x, y, rot = -30, s = 1 }: { x: number; y: number; rot?: number; s?: number }) => (
  <G transform={`translate(${x} ${y}) rotate(${rot}) scale(${s})`}>
    <Path d="M0 0 C6 -10 18 -10 24 -2 C16 4 6 6 0 0 Z" fill="#4CB050" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
    <Path d="M2 -1 Q12 -4 21 -2" stroke="#2E7D32" strokeWidth={1.5} fill="none" />
  </G>
);

const APPLE = 'M0 -26 C14 -40 42 -34 41 -4 C40 26 20 40 0 33 C-20 40 -40 26 -41 -4 C-42 -34 -14 -40 0 -26 Z';
const STRAWBERRY = 'M0 40 C-26 32 -40 4 -36 -14 C-32 -30 -12 -32 0 -25 C12 -32 32 -30 36 -14 C40 4 26 32 0 40 Z';
const BANANA = 'M-42 -14 C-36 22 28 32 44 -10 C40 -6 36 -4 30 4 C10 18 -22 12 -34 -16 Z';

function Sparkle({ x, y, s = 1, color = '#FFFFFF' }: { x: number; y: number; s?: number; color?: string }) {
  return <Path d={`M${x} ${y - 7 * s} L${x + 1.8 * s} ${y - 1.8 * s} L${x + 7 * s} ${y} L${x + 1.8 * s} ${y + 1.8 * s} L${x} ${y + 7 * s} L${x - 1.8 * s} ${y + 1.8 * s} L${x - 7 * s} ${y} L${x - 1.8 * s} ${y - 1.8 * s} Z`} fill={color} />;
}

function WholeFruit({ kind, id }: { kind: number; id: string }) {
  const look = LOOK[kind];
  const g = `url(#${id}s)`;
  const stroke = { stroke: INK, strokeWidth: 3, strokeLinejoin: 'round' as const };
  switch (kind) {
    case K.sandia: {
      const stripes = [-30, -16, -2, 12, 26].map((x, i) => {
        const yy = 37 * Math.sqrt(Math.max(0, 1 - (x / 45) ** 2)) - 2;
        return <Path key={i} d={`M${x} ${-yy} Q${x + 7} ${-yy / 2} ${x} 0 Q${x - 7} ${yy / 2} ${x + 1} ${yy}`} stroke="#1F5E23" strokeWidth={5} fill="none" strokeLinecap="round" opacity={0.85} />;
      });
      return (
        <G>
          <Ellipse rx={45} ry={37} fill={g} />
          {stripes}
          <Ellipse rx={45} ry={37} fill="none" {...stroke} />
          <Shine x={-20} y={-20} rx={12} ry={6} />
        </G>
      );
    }
    case K.naranja:
      return (
        <G>
          <Circle r={39} fill={g} {...stroke} />
          {[
            [-18, 8],
            [10, 18],
            [20, -6],
            [-6, -14],
            [-24, -8],
            [4, 2],
            [16, 26],
            [-14, 26],
          ].map(([x, y], i) => (
            <Circle key={i} cx={x} cy={y} r={1.6} fill="#C25410" opacity={0.45} />
          ))}
          <Circle cx={0} cy={-37} r={3} fill="#6B4A1F" stroke={INK} strokeWidth={2} />
          <Leaf x={2} y={-38} rot={-20} s={0.9} />
          <Shine x={-16} y={-16} />
        </G>
      );
    case K.kiwi:
      return (
        <G>
          <Ellipse rx={40} ry={34} fill={g} {...stroke} />
          {Array.from({ length: 22 }, (_, i) => {
            const a = (i / 22) * Math.PI * 2;
            const r = 22 + ((i * 7) % 9);
            const x = Math.cos(a) * r * 1.1;
            const y = Math.sin(a) * r * 0.9;
            return <Line key={i} x1={x} y1={y} x2={x + Math.cos(a) * 3} y2={y + Math.sin(a) * 3} stroke="#4A3324" strokeWidth={1.6} strokeLinecap="round" opacity={0.6} />;
          })}
          <Circle cx={38} cy={0} r={2.5} fill="#4A3324" />
          <Shine x={-14} y={-16} rx={9} ry={4} />
        </G>
      );
    case K.frutilla:
      return (
        <G>
          <Path d={STRAWBERRY} fill={g} {...stroke} />
          {[
            [-18, -8],
            [0, -10],
            [18, -8],
            [-24, 6],
            [-8, 4],
            [8, 4],
            [24, 6],
            [-14, 18],
            [2, 18],
            [16, 18],
            [-4, 30],
            [8, 30],
          ].map(([x, y], i) => (
            <Ellipse key={i} cx={x} cy={y} rx={1.6} ry={2.6} fill="#FFE07A" stroke="#A8122A" strokeWidth={0.8} />
          ))}
          <Path d="M0 -26 L-16 -36 L-8 -24 L-24 -24 L-6 -18 L0 -20 L6 -18 L24 -24 L8 -24 L16 -36 Z" fill="#4CB050" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Path d="M0 -24 L2 -40" stroke="#2E7D32" strokeWidth={3} strokeLinecap="round" />
          <Shine x={-18} y={-10} rx={8} ry={5} />
        </G>
      );
    case K.pina:
      return (
        <G>
          <G transform="translate(0 -28)">
            <Path d="M0 4 L-14 -16 L-4 -8 L-6 -22 L0 -10 L6 -22 L4 -8 L14 -16 Z" fill="#4CB050" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
            <Path d="M0 4 L-20 -6 L-6 -2 M0 4 L20 -6 L6 -2" fill="#3E9B3A" stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          </G>
          <Ellipse cy={8} rx={30} ry={34} fill={g} {...stroke} />
          {[-24, -12, 0, 12, 24].map((o, i) => (
            <G key={i} opacity={0.55}>
              <Line x1={o - 16} y1={-14} x2={o + 16} y2={34} stroke="#9A5F12" strokeWidth={1.8} />
              <Line x1={o + 16} y1={-14} x2={o - 16} y2={34} stroke="#9A5F12" strokeWidth={1.8} />
            </G>
          ))}
          <Ellipse cy={8} rx={30} ry={34} fill="none" {...stroke} />
          <Shine x={-12} y={-6} rx={7} ry={5} />
        </G>
      );
    case K.manzana:
    case K.dorada:
      return (
        <G>
          {kind === K.dorada && <Circle r={48} fill={palette.sunshine} opacity={0.3} />}
          <Path d={APPLE} fill={g} {...stroke} />
          <Path d="M0 -26 Q-2 -36 4 -44" stroke="#6B4A1F" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Leaf x={4} y={-38} rot={-10} />
          <Shine x={-20} y={-12} rx={8} ry={6} rot={-50} />
          {kind === K.dorada && (
            <G>
              <Sparkle x={22} y={-14} s={1.1} />
              <Sparkle x={-12} y={18} s={0.7} />
              <Sparkle x={30} y={30} s={0.8} color={palette.cream} />
            </G>
          )}
        </G>
      );
    case K.platano:
      return (
        <G>
          <Path d={BANANA} fill={g} {...stroke} />
          <Path d="M-36 -10 C-26 14 14 22 36 -2" stroke="#C98A0C" strokeWidth={2} fill="none" opacity={0.6} />
          <Path d="M-42 -14 L-46 -20 L-38 -22 L-34 -16 Z" fill="#5C4330" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Circle cx={43} cy={-9} r={3} fill="#5C4330" stroke={INK} strokeWidth={1.5} />
          <Shine x={-14} y={10} rx={9} ry={3} rot={25} />
        </G>
      );
    case K.coco:
      return (
        <G>
          <Circle r={39} fill={g} {...stroke} />
          {Array.from({ length: 18 }, (_, i) => {
            const a = (i / 18) * Math.PI * 2 + 0.2;
            const r = 14 + ((i * 11) % 20);
            const x = Math.cos(a) * r;
            const y = Math.sin(a) * r;
            return <Path key={i} d={`M${x} ${y} q${4} ${-3} ${8} ${-1}`} stroke="#2E1D14" strokeWidth={1.6} fill="none" strokeLinecap="round" opacity={0.55} />;
          })}
          <Circle cx={-8} cy={-18} r={3.6} fill="#2E1D14" />
          <Circle cx={6} cy={-20} r={3.6} fill="#2E1D14" />
          <Circle cx={-1} cy={-8} r={3.6} fill="#2E1D14" />
          <Shine x={-18} y={-22} rx={8} ry={4} />
        </G>
      );
    case K.hielo:
      return (
        <G>
          <Circle r={44} fill={palette.sky} opacity={0.22} />
          <Circle r={37} fill={g} {...stroke} />
          {[0, 60, 120].map((r) => (
            <G key={r} transform={`rotate(${r})`}>
              <Line x1={0} y1={-22} x2={0} y2={22} stroke="#FFFFFF" strokeWidth={3.5} strokeLinecap="round" />
              <Path d="M-6 -16 L0 -10 L6 -16 M-6 16 L0 10 L6 16" stroke="#FFFFFF" strokeWidth={2.5} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </G>
          ))}
          <Path d="M-32 -18 Q-24 -32 -8 -36" stroke="#FFFFFF" strokeWidth={4} strokeLinecap="round" fill="none" opacity={0.8} />
          <Leaf x={4} y={-36} rot={-25} s={0.8} />
        </G>
      );
    case K.arcoiris:
      return (
        <G>
          <Ellipse rx={38} ry={40} fill={`url(#${id}r)`} {...stroke} />
          {[
            [-20, -22, -40],
            [16, -26, 30],
            [-28, 8, -70],
            [26, 6, 70],
            [-8, 28, -150],
            [14, 28, 150],
            [0, -6, 0],
          ].map(([x, y, r], i) => (
            <Path key={i} d={`M${x - 7} ${y + 4} Q${x} ${y - 10} ${x + 7} ${y + 4}`} transform={`rotate(${r} ${x} ${y})`} fill="#7CD67A" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          ))}
          <Path d="M-6 -40 L-2 -50 L4 -40" fill="#7CD67A" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <Shine x={-18} y={-14} rx={7} ry={5} />
          <Sparkle x={26} y={-24} s={0.8} />
        </G>
      );
    case K.bomba:
    default:
      return (
        <G>
          <Circle r={43} fill={palette.danger} opacity={0.2} />
          <Path d="M10 -32 Q16 -44 28 -42" stroke="#8D6E4A" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Rect x={-2} y={-40} width={16} height={10} rx={3} fill="#3B3752" stroke={INK} strokeWidth={2.5} transform="rotate(25 6 -35)" />
          <Circle r={34} fill={g} {...stroke} />
          {/* a red chili painted on the bomb */}
          <Path d="M-14 -6 C-4 -10 14 -4 18 10 C20 20 12 24 8 16 C4 6 -6 2 -16 4 Z" fill={palette.danger} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Path d="M-14 -6 Q-22 -10 -20 -16" stroke="#4CB050" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Path d="M-4 -4 Q6 -4 12 4" stroke="#FFFFFF" strokeWidth={2} strokeLinecap="round" fill="none" opacity={0.6} />
          <Shine x={-16} y={-18} rx={7} ry={4} />
          {/* spark */}
          <Sparkle x={30} y={-43} s={1.3} color={palette.sunshine} />
          <Sparkle x={30} y={-43} s={0.6} color={palette.tangerine} />
        </G>
      );
  }
}

/** Flesh of the cut face, drawn as an ellipse centred at 0,0 with radii rx × ry. */
function CutFace({ kind, rx, ry }: { kind: number; rx: number; ry: number }) {
  const ring = (k: number, fill: string, extra?: object) => <Ellipse rx={rx * k} ry={ry * k} fill={fill} {...extra} />;
  const dots = (n: number, k: number, color: string, r = 1.6) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return <Ellipse key={i} cx={Math.cos(a) * rx * k} cy={Math.sin(a) * ry * k} rx={r} ry={r * 0.6} fill={color} />;
    });
  switch (kind) {
    case K.sandia:
      return (
        <G>
          {ring(1, '#2E7D32')}
          {ring(0.92, '#E8F7C8')}
          {ring(0.84, '#F2384B')}
          {ring(0.5, '#FF6672', { opacity: 0.6 })}
          {dots(9, 0.58, INK, 2)}
        </G>
      );
    case K.naranja:
      return (
        <G>
          {ring(1, '#FF9A1F')}
          {ring(0.88, '#FFF1D6')}
          {ring(0.8, '#FFB43F')}
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return <Line key={i} x1={0} y1={0} x2={Math.cos(a) * rx * 0.8} y2={Math.sin(a) * ry * 0.8} stroke="#FFF1D6" strokeWidth={1.6} />;
          })}
          {ring(0.12, '#FFF1D6')}
        </G>
      );
    case K.kiwi:
      return (
        <G>
          {ring(1, '#7A5A3E')}
          {ring(0.93, '#8BCB3C')}
          {ring(0.62, '#B5E06A')}
          {ring(0.3, '#F4FBE3')}
          {dots(14, 0.42, INK, 1.5)}
        </G>
      );
    case K.frutilla:
      return (
        <G>
          {ring(1, '#E0283A')}
          {ring(0.78, '#FF8C9A')}
          {ring(0.45, '#FFE3E8')}
          {dots(8, 0.9, '#FFE07A', 1.2)}
        </G>
      );
    case K.pina:
      return (
        <G>
          {ring(1, '#C9861A')}
          {ring(0.9, '#FFE36B')}
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <Line key={i} x1={Math.cos(a) * rx * 0.25} y1={Math.sin(a) * ry * 0.25} x2={Math.cos(a) * rx * 0.85} y2={Math.sin(a) * ry * 0.85} stroke="#F5C531" strokeWidth={1.4} />;
          })}
          {ring(0.25, '#FFF6CC')}
        </G>
      );
    case K.manzana:
    case K.dorada: {
      const gold = kind === K.dorada;
      return (
        <G>
          {ring(1, gold ? '#E8A20C' : '#D8202B')}
          {ring(0.9, gold ? '#FFE48A' : '#FFF1D1')}
          {ring(0.35, gold ? '#FFD24D' : '#F6E2B0', { opacity: 0.8 })}
          <Ellipse cx={-3} rx={1.8} ry={ry * 0.22} fill="#5C4330" />
          <Ellipse cx={3} rx={1.8} ry={ry * 0.22} fill="#5C4330" />
          {gold && <Sparkle x={rx * 0.5} y={0} s={0.5} />}
        </G>
      );
    }
    case K.platano:
      return (
        <G>
          {ring(1, '#F2C318')}
          {ring(0.86, '#FFF6D2')}
          {dots(5, 0.25, '#B08850', 1)}
        </G>
      );
    case K.coco:
      return (
        <G>
          {ring(1, '#4E3426')}
          {ring(0.88, '#FFFFFF')}
          {ring(0.66, '#EFE7D8')}
          {ring(0.6, '#DCEAF2', { opacity: 0.8 })}
        </G>
      );
    case K.hielo:
      return (
        <G>
          {ring(1, '#4DA8FF')}
          {ring(0.88, '#DFF1FF')}
          <Line x1={-rx * 0.6} y1={0} x2={rx * 0.6} y2={0} stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
          <Line x1={-rx * 0.3} y1={-ry * 0.6} x2={rx * 0.3} y2={ry * 0.6} stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
          <Line x1={rx * 0.3} y1={-ry * 0.6} x2={-rx * 0.3} y2={ry * 0.6} stroke="#FFFFFF" strokeWidth={2.5} strokeLinecap="round" />
        </G>
      );
    case K.arcoiris:
    default:
      return (
        <G>
          {ring(1, '#E0458A')}
          {ring(0.9, '#FFFFFF')}
          {ring(0.75, '#FFF4FA')}
          {Array.from({ length: 16 }, (_, i) => {
            const a = i * 2.39;
            const k = 0.2 + ((i * 37) % 50) / 100;
            return <Circle key={i} cx={Math.cos(a) * rx * k} cy={Math.sin(a) * ry * k} r={1.1} fill={INK} />;
          })}
        </G>
      );
  }
}

function Grads({ id, kind }: { id: string; kind: number }) {
  return (
    <Defs>
      <SkinGrad id={`${id}s`} look={LOOK[kind]} />
      {kind === K.arcoiris && (
        <LinearGradient id={`${id}r`} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={palette.danger} />
          <Stop offset="0.2" stopColor={palette.tangerine} />
          <Stop offset="0.4" stopColor={palette.sunshine} />
          <Stop offset="0.6" stopColor={palette.mint} />
          <Stop offset="0.8" stopColor={palette.sky} />
          <Stop offset="1" stopColor={palette.grape} />
        </LinearGradient>
      )}
    </Defs>
  );
}

/** A whole fruit (or pepper bomb) drawn into a `size` px square. */
export const FruitArt = memo(function FruitArt({ kind, size }: { kind: number; size: number }) {
  const id = useSvgId();
  return (
    <Svg width={size} height={size} viewBox="-50 -50 100 100">
      <Grads id={id} kind={kind} />
      <WholeFruit kind={kind} id={id} />
    </Svg>
  );
});

/**
 * Half of a fruit: the dome points up (local -y) and the juicy cut face lies on the x axis,
 * seen slightly from above so the flesh shows.
 */
export const HalfArt = memo(function HalfArt({ kind, size }: { kind: number; size: number }) {
  const id = useSvgId();
  const look = LOOK[kind];
  const rx = look.rx;
  const ry = look.ry;
  const fy = Math.max(8, ry * 0.36);
  const dome = `M${-rx} 0 A${rx} ${ry} 0 0 1 ${rx} 0 Z`;
  return (
    <Svg width={size} height={size} viewBox="-50 -50 100 100">
      <Grads id={id} kind={kind} />
      <Path d={dome} fill={kind === K.arcoiris ? `url(#${id}r)` : `url(#${id}s)`} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      {kind === K.sandia && [-24, -6, 12, 28].map((x, i) => <Path key={i} d={`M${x} ${-Math.sqrt(Math.max(0, 1 - (x / rx) ** 2)) * ry + 2} Q${x + 5} ${-ry / 3} ${x} -2`} stroke="#1F5E23" strokeWidth={5} strokeLinecap="round" fill="none" />)}
      {kind === K.frutilla && <Path d="M0 -36 L-10 -44 L-4 -34 L-16 -34 L0 -30 L16 -34 L4 -34 L10 -44 Z" fill="#4CB050" stroke={INK} strokeWidth={2} strokeLinejoin="round" />}
      {kind === K.pina && <Path d="M0 -32 L-10 -48 L-2 -40 L0 -50 L2 -40 L10 -48 Z" fill="#4CB050" stroke={INK} strokeWidth={2} strokeLinejoin="round" />}
      {(kind === K.manzana || kind === K.dorada) && <Path d="M0 -36 Q-2 -42 3 -48" stroke="#6B4A1F" strokeWidth={4} strokeLinecap="round" fill="none" />}
      <Shine x={-rx * 0.4} y={-ry * 0.55} rx={7} ry={4} />
      <G>
        <CutFace kind={kind} rx={rx} ry={fy} />
        <Ellipse rx={rx} ry={fy} fill="none" stroke={INK} strokeWidth={2.5} />
        <Ellipse cx={-rx * 0.35} cy={-fy * 0.35} rx={rx * 0.22} ry={fy * 0.22} fill="#FFFFFF" opacity={0.35} />
      </G>
    </Svg>
  );
});

/** Juice splat in the fruit's color (opacity comes from the sprite). */
export const StainArt = memo(function StainArt({ kind, size }: { kind: number; size: number }) {
  const color = LOOK[kind]?.juice ?? palette.danger;
  const pts = 14;
  let d = '';
  for (let i = 0; i <= pts; i++) {
    const a = (i / pts) * Math.PI * 2;
    const r = 26 + ((i * 53) % 11) + (i % 3 === 0 ? 6 : 0);
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r * 0.85;
    d += i === 0 ? `M${x.toFixed(1)} ${y.toFixed(1)}` : ` L${x.toFixed(1)} ${y.toFixed(1)}`;
  }
  return (
    <Svg width={size} height={size} viewBox="-50 -50 100 100">
      <Path d={`${d} Z`} fill={color} strokeLinejoin="round" />
      {[
        [38, -10, 5],
        [-40, 14, 4],
        [20, 34, 3.5],
        [-18, -38, 4.5],
        [44, 18, 2.5],
        [-30, -26, 2.5],
      ].map(([x, y, r], i) => (
        <Circle key={i} cx={x} cy={y} r={r} fill={color} />
      ))}
      <Ellipse cx={-8} cy={-8} rx={10} ry={5} fill="#FFFFFF" opacity={0.25} />
    </Svg>
  );
});

/** Wooden cutting board with planks, grain, knots and a soft vignette. */
export const Board = memo(function Board({ w, h }: { w: number; h: number }) {
  const id = useSvgId();
  const planks = 4;
  const pw = w / planks;
  return (
    <Svg width={w} height={h} style={{ position: 'absolute', left: 0, top: 0 }}>
      <Defs>
        <LinearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#E9B77E" />
          <Stop offset="1" stopColor="#C98A4E" />
        </LinearGradient>
        <LinearGradient id={`${id}p`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.12} />
          <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0} />
          <Stop offset="1" stopColor="#5A3415" stopOpacity={0.12} />
        </LinearGradient>
        <RadialGradient id={`${id}v`} cx="0.5" cy="0.45" r="0.75">
          <Stop offset="0.55" stopColor={INK} stopOpacity={0} />
          <Stop offset="1" stopColor={INK} stopOpacity={0.35} />
        </RadialGradient>
      </Defs>
      <Rect width={w} height={h} fill={`url(#${id}w)`} />
      {Array.from({ length: planks }, (_, p) => (
        <G key={p}>
          <Rect x={p * pw} width={pw} height={h} fill={`url(#${id}p)`} />
          {Array.from({ length: 5 }, (_, i) => {
            const x = p * pw + pw * (0.15 + i * 0.18);
            const wob = pw * 0.05 * (((p + i) % 3) - 1);
            return <Path key={i} d={`M${x} 0 C${x + wob} ${h * 0.25} ${x - wob} ${h * 0.5} ${x + wob * 0.5} ${h * 0.75} S${x} ${h} ${x} ${h}`} stroke="#8D5A2B" strokeWidth={1.2} fill="none" opacity={0.28} />;
          })}
          {p > 0 && <Line x1={p * pw} y1={0} x2={p * pw} y2={h} stroke="#7A4A22" strokeWidth={2} opacity={0.5} />}
          {p > 0 && <Line x1={p * pw + 2} y1={0} x2={p * pw + 2} y2={h} stroke="#FFFFFF" strokeWidth={1} opacity={0.15} />}
        </G>
      ))}
      {[
        [0.22, 0.3, 1],
        [0.68, 0.72, 0.8],
        [0.85, 0.2, 0.6],
      ].map(([x, y, s], i) => (
        <G key={i}>
          <Ellipse cx={w * x} cy={h * y} rx={pw * 0.09 * s} ry={pw * 0.05 * s} fill="#8D5A2B" opacity={0.45} />
          <Ellipse cx={w * x} cy={h * y} rx={pw * 0.16 * s} ry={pw * 0.09 * s} fill="none" stroke="#8D5A2B" strokeWidth={1.2} opacity={0.3} />
        </G>
      ))}
      {/* knife marks */}
      {[
        [0.3, 0.55, 20],
        [0.55, 0.4, -15],
        [0.75, 0.6, 35],
      ].map(([x, y, r], i) => (
        <Line key={i} x1={w * x - pw * 0.2} y1={h * y} x2={w * x + pw * 0.2} y2={h * y} stroke="#7A4A22" strokeWidth={1} opacity={0.25} transform={`rotate(${r} ${w * x} ${h * y})`} />
      ))}
      {/* hanging hole */}
      <Circle cx={w - pw * 0.35} cy={h * 0.1} r={Math.max(6, pw * 0.08)} fill="#7A4A22" opacity={0.55} />
      <Circle cx={w - pw * 0.35} cy={h * 0.1 + 1.5} r={Math.max(6, pw * 0.08)} fill="none" stroke="#FFFFFF" strokeWidth={1} opacity={0.25} />
      <Rect width={w} height={h} fill={`url(#${id}v)`} />
    </Svg>
  );
});

/** Pandi wearing a chef hat. */
export function ChefPandi({ size, mood }: { size: number; mood: Mood }) {
  return (
    <View style={{ width: size, height: size * 1.12 }}>
      <View style={{ position: 'absolute', left: 0, top: size * 0.12 }}>
        <Pandi size={size} mood={mood} color={palette.tangerine} />
      </View>
      <Svg width={size} height={size * 0.5} viewBox="0 0 100 50" style={{ position: 'absolute', left: 0, top: 0 }}>
        <Path d="M30 40 C16 40 14 22 28 20 C28 6 46 2 52 12 C58 2 78 6 74 22 C88 22 86 40 70 40 Z" fill="#FFFFFF" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <Rect x={30} y={36} width={40} height={10} rx={3} fill="#FFFFFF" stroke={INK} strokeWidth={3} />
        <Path d="M42 24 Q44 32 42 36 M58 24 Q56 32 58 36" stroke={palette.sand} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

/** Speech bubble next to the chef. */
export function Bubble({ children }: { children: ReactNode }) {
  return (
    <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, borderWidth: 2, borderColor: INK, backgroundColor: palette.cream, boxShadow: `2px 2px 0px ${INK}` }}>
      {children}
    </View>
  );
}
