/**
 * Original Arcade characters drawn with SVG in the sticker-pop style (ink outlines, hard
 * shadow, candy colors, expressive faces). All designs are Pandi's own.
 *
 * - `<Pandi mood size />`: the panda mascot (runner, maze, racer driver…).
 * - `<Critter look mood size />`: a configurable blob creature used by many games (Topitos,
 *   Nubis, Gotitas, Mochi the pet, the creature builder…).
 * - `<Fishy />`, `<Chef />` small extras.
 * - `<Animated character>` wrappers: `useCharacter()` gives idle bob/breathe, jump, hit and
 *   happy wiggle via `useJuicy`.
 *
 * Faces blink on a slow JS timer (only re-renders the face, every few seconds).
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { palette } from '@/theme/tokens';

export type Mood = 'happy' | 'sad' | 'wow' | 'silly' | 'sleepy' | 'brave' | 'love' | 'dizzy';

const INK = palette.ink;

/** `true` = characters below don't blink (the Arcade hub: dozens of them, still mounted under every open game). */
export const StillCharacters = createContext(false);

/** Blinks every 2.5–4.5 s. */
export function useBlink(wanted = true): boolean {
  const enabled = !useContext(StillCharacters) && wanted;
  const [closed, setClosed] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let t: ReturnType<typeof setTimeout>;
    const loop = () => {
      t = setTimeout(
        () => {
          setClosed(true);
          t = setTimeout(() => {
            setClosed(false);
            loop();
          }, 130);
        },
        2500 + Math.random() * 2000,
      );
    };
    loop();
    return () => clearTimeout(t);
  }, [enabled]);
  return closed;
}

/** Eyes + mouth + cheeks centered at (cx, cy) in a 100-unit space. `k` scales the face. */
export function Face({ cx, cy, mood = 'happy', k = 1, blink = false, eyes = 2, cheek = palette.bubblegum, eyeColor = INK }: { cx: number; cy: number; mood?: Mood; k?: number; blink?: boolean; eyes?: 1 | 2 | 3; cheek?: string; eyeColor?: string }) {
  const ex = 11 * k;
  const ey = cy - 4 * k;
  const eyeXs = eyes === 1 ? [cx] : eyes === 3 ? [cx - ex * 1.2, cx, cx + ex * 1.2] : [cx - ex, cx + ex];
  const closed = blink || mood === 'sleepy';
  const eye = (x: number, i: number) => {
    if (mood === 'dizzy')
      return <Path key={i} d={`M${x - 4 * k} ${ey - 4 * k} L${x + 4 * k} ${ey + 4 * k} M${x + 4 * k} ${ey - 4 * k} L${x - 4 * k} ${ey + 4 * k}`} stroke={eyeColor} strokeWidth={2.6 * k} strokeLinecap="round" />;
    if (mood === 'love')
      return <Path key={i} d={`M${x} ${ey + 4 * k} C${x - 8 * k} ${ey - 2 * k} ${x - 4 * k} ${ey - 8 * k} ${x} ${ey - 3 * k} C${x + 4 * k} ${ey - 8 * k} ${x + 8 * k} ${ey - 2 * k} ${x} ${ey + 4 * k} Z`} fill={palette.danger} stroke={INK} strokeWidth={1.2 * k} />;
    if (closed) return <Path key={i} d={`M${x - 4.5 * k} ${ey} Q${x} ${ey + 3.5 * k} ${x + 4.5 * k} ${ey}`} stroke={eyeColor} strokeWidth={2.6 * k} strokeLinecap="round" fill="none" />;
    const big = mood === 'wow' ? 1.35 : 1;
    return (
      <G key={i}>
        <Ellipse cx={x} cy={ey} rx={4.2 * k * big} ry={5.4 * k * big} fill={eyeColor} />
        <Circle cx={x + 1.5 * k} cy={ey - 2 * k} r={1.6 * k * big} fill="#FFFFFF" />
        {mood === 'brave' && <Path d={`M${x - 6 * k} ${ey - 9 * k} L${x + 5 * k} ${ey - (i === 0 ? 6 : 10) * k}`} stroke={INK} strokeWidth={2.4 * k} strokeLinecap="round" />}
        {mood === 'sad' && <Path d={`M${x - 5 * k} ${ey - 8 * k} L${x + 5 * k} ${ey - (i === 0 ? 10 : 6) * k}`} stroke={INK} strokeWidth={2 * k} strokeLinecap="round" />}
      </G>
    );
  };
  const my = cy + 8 * k;
  let mouth;
  switch (mood) {
    case 'sad':
      mouth = <Path d={`M${cx - 6 * k} ${my + 3 * k} Q${cx} ${my - 3 * k} ${cx + 6 * k} ${my + 3 * k}`} stroke={INK} strokeWidth={2.4 * k} fill="none" strokeLinecap="round" />;
      break;
    case 'wow':
    case 'dizzy':
      mouth = <Ellipse cx={cx} cy={my + 1 * k} rx={3.6 * k} ry={4.6 * k} fill={INK} />;
      break;
    case 'silly':
      mouth = (
        <G>
          <Path d={`M${cx - 7 * k} ${my} Q${cx} ${my + 7 * k} ${cx + 7 * k} ${my}`} stroke={INK} strokeWidth={2.4 * k} fill="none" strokeLinecap="round" />
          <Path d={`M${cx + 1 * k} ${my + 3 * k} q${3 * k} ${7 * k} ${6 * k} ${0}`} fill={palette.bubblegum} stroke={INK} strokeWidth={1.6 * k} />
        </G>
      );
      break;
    case 'sleepy':
      mouth = <Ellipse cx={cx} cy={my + 1 * k} rx={2.4 * k} ry={1.8 * k} fill={INK} />;
      break;
    case 'brave':
      mouth = <Path d={`M${cx - 6 * k} ${my + 1 * k} L${cx + 6 * k} ${my + 1 * k}`} stroke={INK} strokeWidth={2.4 * k} strokeLinecap="round" />;
      break;
    default:
      mouth = <Path d={`M${cx - 7 * k} ${my - 1 * k} Q${cx} ${my + 9 * k} ${cx + 7 * k} ${my - 1 * k} Z`} fill={INK} stroke={INK} strokeWidth={1.4 * k} strokeLinejoin="round" />;
  }
  return (
    <G>
      {cheek && mood !== 'dizzy' && (
        <G opacity={0.75}>
          <Ellipse cx={cx - ex * 1.65} cy={my - 2 * k} rx={4.5 * k} ry={2.8 * k} fill={cheek} />
          <Ellipse cx={cx + ex * 1.65} cy={my - 2 * k} rx={4.5 * k} ry={2.8 * k} fill={cheek} />
        </G>
      )}
      {eyeXs.map(eye)}
      {mouth}
    </G>
  );
}

/* ───────────────────────── Pandi ───────────────────────── */

export function Pandi({ size = 80, mood = 'happy', color = palette.tangerine, blink: blinkProp, scarf = true }: { size?: number; mood?: Mood; color?: string; blink?: boolean; scarf?: boolean }) {
  const auto = useBlink(blinkProp === undefined);
  const blink = blinkProp ?? auto;
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {/* shadow */}
      <Ellipse cx={52} cy={95} rx={26} ry={4} fill={INK} opacity={0.18} />
      {/* ears */}
      <Circle cx={24} cy={20} r={12} fill={INK} />
      <Circle cx={76} cy={20} r={12} fill={INK} />
      <Circle cx={24} cy={20} r={5.5} fill={color} />
      <Circle cx={76} cy={20} r={5.5} fill={color} />
      {/* body */}
      <Path d="M28 66 Q26 92 50 92 Q74 92 72 66 Z" fill={palette.cream} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      <Ellipse cx={31} cy={80} rx={8} ry={10} fill={INK} />
      <Ellipse cx={69} cy={80} rx={8} ry={10} fill={INK} />
      {scarf && <Path d="M30 64 Q50 74 70 64 L70 70 Q50 80 30 70 Z" fill={color} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />}
      {/* head */}
      <Ellipse cx={50} cy={42} rx={33} ry={29} fill={palette.cream} stroke={INK} strokeWidth={3} />
      {/* eye patches */}
      <Ellipse cx={37} cy={40} rx={10} ry={12} fill={INK} transform="rotate(-20 37 40)" />
      <Ellipse cx={63} cy={40} rx={10} ry={12} fill={INK} transform="rotate(20 63 40)" />
      <Face cx={50} cy={44} mood={mood} k={1.05} blink={blink} eyeColor={palette.cream} />
      {/* nose */}
      <Ellipse cx={50} cy={49} rx={3.4} ry={2.4} fill={INK} />
    </Svg>
  );
}

/* ───────────────────────── Critter ───────────────────────── */

export type BodyShape = 'round' | 'bean' | 'cloud' | 'drop' | 'mole' | 'square';
export type Ears = 'none' | 'round' | 'cat' | 'bunny' | 'horns' | 'antenna' | 'leaf';
export type Accessory = 'none' | 'hat' | 'bow' | 'crown' | 'glasses' | 'flower' | 'cap' | 'chef';
export type Pattern = 'none' | 'spots' | 'belly' | 'stripes';

export interface CritterLook {
  body: BodyShape;
  color: string;
  ears?: Ears;
  eyes?: 1 | 2 | 3;
  accessory?: Accessory;
  pattern?: Pattern;
  accent?: string;
}

const BODY: Record<BodyShape, string> = {
  round: 'M50 14 C78 14 90 36 90 58 C90 82 72 92 50 92 C28 92 10 82 10 58 C10 36 22 14 50 14 Z',
  bean: 'M50 10 C74 10 84 30 84 54 C84 80 70 92 50 92 C30 92 16 80 16 54 C16 30 26 10 50 10 Z',
  cloud: 'M22 86 C8 86 6 66 18 62 C12 46 28 34 40 42 C42 24 66 22 70 40 C84 34 96 52 86 62 C96 70 90 86 78 86 Z',
  drop: 'M50 8 C58 26 86 44 86 64 C86 82 70 92 50 92 C30 92 14 82 14 64 C14 44 42 26 50 8 Z',
  mole: 'M18 96 L18 52 C18 28 32 16 50 16 C68 16 82 28 82 52 L82 96 Z',
  square: 'M22 18 L78 18 Q88 18 88 28 L88 82 Q88 92 78 92 L22 92 Q12 92 12 82 L12 28 Q12 18 22 18 Z',
};
const FACE_Y: Record<BodyShape, number> = { round: 52, bean: 48, cloud: 62, drop: 62, mole: 46, square: 50 };
const TOP_Y: Record<BodyShape, number> = { round: 14, bean: 10, cloud: 26, drop: 20, mole: 16, square: 18 };

function EarsSvg({ ears, color, accent, top }: { ears: Ears; color: string; accent: string; top: number }) {
  switch (ears) {
    case 'round':
      return (
        <G>
          <Circle cx={26} cy={top + 10} r={11} fill={color} stroke={INK} strokeWidth={3} />
          <Circle cx={74} cy={top + 10} r={11} fill={color} stroke={INK} strokeWidth={3} />
          <Circle cx={26} cy={top + 10} r={5} fill={accent} />
          <Circle cx={74} cy={top + 10} r={5} fill={accent} />
        </G>
      );
    case 'cat':
      return (
        <G>
          <Path d={`M20 ${top + 22} L24 ${top - 8} L42 ${top + 8} Z`} fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d={`M80 ${top + 22} L76 ${top - 8} L58 ${top + 8} Z`} fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        </G>
      );
    case 'bunny':
      return (
        <G>
          <Ellipse cx={36} cy={top - 10} rx={7} ry={20} fill={color} stroke={INK} strokeWidth={3} />
          <Ellipse cx={64} cy={top - 10} rx={7} ry={20} fill={color} stroke={INK} strokeWidth={3} />
          <Ellipse cx={36} cy={top - 10} rx={3} ry={13} fill={accent} />
          <Ellipse cx={64} cy={top - 10} rx={3} ry={13} fill={accent} />
        </G>
      );
    case 'horns':
      return (
        <G>
          <Path d={`M30 ${top + 10} Q22 ${top - 10} 32 ${top - 14} Q34 ${top} 40 ${top + 6} Z`} fill={palette.cream} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d={`M70 ${top + 10} Q78 ${top - 10} 68 ${top - 14} Q66 ${top} 60 ${top + 6} Z`} fill={palette.cream} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        </G>
      );
    case 'antenna':
      return (
        <G>
          <Path d={`M40 ${top + 4} Q34 ${top - 10} 30 ${top - 16}`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />
          <Path d={`M60 ${top + 4} Q66 ${top - 10} 70 ${top - 16}`} stroke={INK} strokeWidth={3} fill="none" strokeLinecap="round" />
          <Circle cx={30} cy={top - 17} r={5} fill={accent} stroke={INK} strokeWidth={2.5} />
          <Circle cx={70} cy={top - 17} r={5} fill={accent} stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'leaf':
      return <Path d={`M50 ${top + 4} Q44 ${top - 16} 58 ${top - 20} Q62 ${top - 6} 50 ${top + 4} Z`} fill={palette.lime} stroke={INK} strokeWidth={3} strokeLinejoin="round" />;
    default:
      return null;
  }
}

function AccessorySvg({ kind, top, accent }: { kind: Accessory; top: number; accent: string }) {
  switch (kind) {
    case 'hat':
      return (
        <G>
          <Rect x={30} y={top - 4} width={40} height={6} rx={3} fill={INK} />
          <Rect x={37} y={top - 22} width={26} height={20} rx={3} fill={INK} />
          <Rect x={37} y={top - 8} width={26} height={4} fill={accent} />
        </G>
      );
    case 'cap':
      return <Path d={`M30 ${top + 6} Q30 ${top - 14} 50 ${top - 14} Q70 ${top - 14} 70 ${top + 6} L84 ${top + 8} L70 ${top + 2}`} fill={accent} stroke={INK} strokeWidth={3} strokeLinejoin="round" />;
    case 'chef':
      return (
        <G>
          <Rect x={34} y={top - 6} width={32} height={10} rx={2} fill={palette.paper} stroke={INK} strokeWidth={2.5} />
          <Path d={`M34 ${top - 4} C24 ${top - 14} 32 ${top - 30} 42 ${top - 24} C44 ${top - 34} 58 ${top - 34} 60 ${top - 24} C70 ${top - 30} 76 ${top - 14} 66 ${top - 4} Z`} fill={palette.paper} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
        </G>
      );
    case 'bow':
      return (
        <G>
          <Path d={`M50 ${top + 2} L34 ${top - 8} L34 ${top + 12} Z M50 ${top + 2} L66 ${top - 8} L66 ${top + 12} Z`} fill={palette.bubblegum} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />
          <Circle cx={50} cy={top + 2} r={4} fill={palette.bubblegum} stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'crown':
      return <Path d={`M34 ${top + 4} L34 ${top - 12} L42 ${top - 4} L50 ${top - 16} L58 ${top - 4} L66 ${top - 12} L66 ${top + 4} Z`} fill={palette.sunshine} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />;
    case 'flower':
      return (
        <G>
          {[0, 72, 144, 216, 288].map((a) => (
            <Circle key={a} cx={68 + Math.cos((a * Math.PI) / 180) * 6} cy={top + 6 + Math.sin((a * Math.PI) / 180) * 6} r={4.5} fill={palette.bubblegum} stroke={INK} strokeWidth={1.8} />
          ))}
          <Circle cx={68} cy={top + 6} r={3.5} fill={palette.sunshine} stroke={INK} strokeWidth={1.8} />
        </G>
      );
    default:
      return null;
  }
}

export function Critter({ look, size = 80, mood = 'happy', blink: blinkProp, shadow = true }: { look: CritterLook; size?: number; mood?: Mood; blink?: boolean; shadow?: boolean }) {
  const auto = useBlink(blinkProp === undefined);
  const blink = blinkProp ?? auto;
  const { body, color } = look;
  const accent = look.accent ?? palette.bubblegum;
  const top = TOP_Y[body];
  const fy = FACE_Y[body];
  return (
    <Svg width={size} height={size} viewBox="-6 -24 112 124">
      {shadow && body !== 'mole' && <Ellipse cx={52} cy={96} rx={30} ry={4} fill={INK} opacity={0.18} />}
      <EarsSvg ears={look.ears ?? 'none'} color={color} accent={accent} top={top} />
      <Path d={BODY[body]} fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
      {look.pattern === 'belly' && <Ellipse cx={50} cy={fy + 26} rx={20} ry={13} fill={palette.cream} opacity={0.85} />}
      {look.pattern === 'spots' && (
        <G opacity={0.55}>
          <Circle cx={26} cy={fy + 14} r={5} fill={accent} />
          <Circle cx={76} cy={fy + 20} r={6} fill={accent} />
          <Circle cx={68} cy={top + 14} r={4} fill={accent} />
        </G>
      )}
      {look.pattern === 'stripes' && (
        <G opacity={0.4}>
          <Path d={`M20 ${fy + 18} Q50 ${fy + 24} 80 ${fy + 18}`} stroke={accent} strokeWidth={5} fill="none" />
          <Path d={`M24 ${fy + 30} Q50 ${fy + 36} 76 ${fy + 30}`} stroke={accent} strokeWidth={5} fill="none" />
        </G>
      )}
      {/* shine */}
      <Path d={`M30 ${top + 14} Q34 ${top + 6} 42 ${top + 4}`} stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={4} strokeLinecap="round" fill="none" />
      <Face cx={50} cy={fy} mood={mood} blink={blink} eyes={look.eyes ?? 2} />
      {look.accessory === 'glasses' && (
        <G>
          <Circle cx={39} cy={fy - 4} r={8} fill="none" stroke={INK} strokeWidth={2.5} />
          <Circle cx={61} cy={fy - 4} r={8} fill="none" stroke={INK} strokeWidth={2.5} />
          <Path d={`M47 ${fy - 4} L53 ${fy - 4}`} stroke={INK} strokeWidth={2.5} />
        </G>
      )}
      <AccessorySvg kind={look.accessory ?? 'none'} top={top} accent={accent} />
    </Svg>
  );
}

/* ───────────────────────── extras ───────────────────────── */

export function Fishy({ size = 48, color = palette.sky, mood = 'happy', flip = false }: { size?: number; color?: string; mood?: Mood; flip?: boolean }) {
  return (
    <View style={{ transform: [{ scaleX: flip ? -1 : 1 }] }}>
      <Svg width={size} height={size * 0.7} viewBox="0 0 100 70">
        <Path d="M78 35 L98 16 L96 54 Z" fill={color} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <Ellipse cx={44} cy={35} rx={38} ry={26} fill={color} stroke={INK} strokeWidth={3} />
        <Path d="M40 10 Q52 0 60 12" fill={color} stroke={INK} strokeWidth={3} />
        <Path d="M50 22 Q58 35 50 48" stroke={INK} strokeWidth={2} fill="none" opacity={0.4} />
        <Face cx={26} cy={34} mood={mood} k={0.7} eyes={1} cheek={palette.bubblegum} />
      </Svg>
    </View>
  );
}

/** Pre-made looks used across games. */
export const LOOKS = {
  topito: { body: 'mole', color: '#B08968', ears: 'round', pattern: 'belly', accent: palette.bubblegum } as CritterLook,
  topitoOro: { body: 'mole', color: palette.sunshine, ears: 'round', pattern: 'belly', accessory: 'crown', accent: palette.tangerine } as CritterLook,
  nubi: { body: 'cloud', color: palette.cream, accent: palette.sky } as CritterLook,
  gotita: (color: string): CritterLook => ({ body: 'drop', color }),
  mochi: { body: 'bean', color: palette.bubblegum, ears: 'cat', pattern: 'belly', accent: palette.sunshine } as CritterLook,
  chef: { body: 'round', color: palette.sunshine, ears: 'round', accessory: 'chef', accent: palette.tangerine } as CritterLook,
  pinchito: { body: 'round', color: palette.grape, ears: 'horns', accent: palette.sunshine } as CritterLook,
};
