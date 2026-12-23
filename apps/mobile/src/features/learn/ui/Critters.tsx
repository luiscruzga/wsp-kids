/**
 * Original sticker-pop characters for the learning games, drawn with SVG (ink outline, candy fills).
 * One parametrized critter (ears + accessory + mood) gives the whole cast; plus props (fish,
 * asteroid, snail, slime, lock, dice) used by the scenes.
 */
import { useEffect } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

import { palette } from '@/theme/tokens';

export type Mood = 'idle' | 'happy' | 'oops' | 'party' | 'think';
export type Ears = 'cat' | 'bear' | 'bunny' | 'antenna' | 'owl' | 'none';
export type Accessory = 'chef' | 'helmet' | 'cap' | 'bow' | 'goggles' | 'crown' | 'scarf' | 'none';

export interface CritterLook {
  color: string;
  belly?: string;
  ears: Ears;
  acc?: Accessory;
}

/** The cast. Keys are referenced by the game catalog (`GameMeta.character`). */
export const CAST = {
  saltarin: { name: 'Saltarín', look: { color: palette.mint, belly: palette.paper, ears: 'bunny', acc: 'scarf' } },
  michi: { name: 'Michi Pescador', look: { color: palette.sunshine, belly: palette.paper, ears: 'cat', acc: 'cap' } },
  chispa: { name: 'Capitana Chispa', look: { color: palette.sky, belly: palette.paper, ears: 'antenna', acc: 'goggles' } },
  pompon: { name: 'Chef Pompón', look: { color: palette.bubblegum, belly: palette.paper, ears: 'bear', acc: 'chef' } },
  tomi: { name: 'Guardián Tomi', look: { color: palette.tangerine, belly: palette.sunshine, ears: 'bear', acc: 'helmet' } },
  lupa: { name: 'Búho Lupa', look: { color: palette.grape, belly: palette.sand, ears: 'owl', acc: 'goggles' } },
  queque: { name: 'Don Queque', look: { color: palette.lime, belly: palette.paper, ears: 'bear', acc: 'cap' } },
  dado: { name: 'Dadito', look: { color: palette.sky, belly: palette.paper, ears: 'cat', acc: 'bow' } },
  bolita: { name: 'Bolita', look: { color: palette.bubblegum, belly: palette.paper, ears: 'none', acc: 'none' } },
  teacher: { name: 'Miss Lulú', look: { color: palette.mint, belly: palette.paper, ears: 'owl', acc: 'bow' } },
} as const satisfies Record<string, { name: string; look: CritterLook }>;

export type CastId = keyof typeof CAST;

function EarsSvg({ ears, color }: { ears: Ears; color: string }) {
  const st = { stroke: palette.ink, strokeWidth: 3, strokeLinejoin: 'round' as const };
  switch (ears) {
    case 'cat':
      return <Path d="M24 34 L22 10 L42 24 Z M76 34 L78 10 L58 24 Z" fill={color} {...st} />;
    case 'bear':
      return (
        <G>
          <Circle cx={26} cy={24} r={11} fill={color} {...st} />
          <Circle cx={74} cy={24} r={11} fill={color} {...st} />
          <Circle cx={26} cy={24} r={5} fill={palette.bubblegum} />
          <Circle cx={74} cy={24} r={5} fill={palette.bubblegum} />
        </G>
      );
    case 'bunny':
      return (
        <G>
          <Ellipse cx={36} cy={12} rx={8} ry={20} fill={color} {...st} />
          <Ellipse cx={64} cy={12} rx={8} ry={20} fill={color} {...st} />
          <Ellipse cx={36} cy={13} rx={3.5} ry={13} fill={palette.bubblegum} />
          <Ellipse cx={64} cy={13} rx={3.5} ry={13} fill={palette.bubblegum} />
        </G>
      );
    case 'antenna':
      return (
        <G>
          <Path d="M50 24 L50 6" {...st} />
          <Circle cx={50} cy={6} r={5} fill={palette.sunshine} {...st} />
        </G>
      );
    case 'owl':
      return <Path d="M22 32 L18 12 L36 24 Z M78 32 L82 12 L64 24 Z" fill={color} {...st} />;
    default:
      return null;
  }
}

function AccSvg({ acc }: { acc: Accessory }) {
  const st = { stroke: palette.ink, strokeWidth: 3, strokeLinejoin: 'round' as const };
  switch (acc) {
    case 'chef':
      return (
        <G>
          <Path d="M32 26 C22 26 22 10 34 12 C36 2 50 0 54 8 C62 2 78 6 72 20 C76 24 72 28 68 28 Z" fill={palette.paper} {...st} />
          <Rect x={33} y={24} width={35} height={8} rx={2} fill={palette.paper} {...st} />
        </G>
      );
    case 'helmet':
      return <Path d="M22 34 C22 12 78 12 78 34 Z M46 14 L50 4 L54 14" fill={palette.sky} {...st} />;
    case 'cap':
      return <Path d="M26 30 C26 14 74 14 74 30 Z M70 28 L90 30 L74 32" fill={palette.tangerine} {...st} />;
    case 'bow':
      return <Path d="M60 22 L74 14 L74 30 Z M60 22 L46 14 L46 30 Z" fill={palette.bubblegum} {...st} />;
    case 'crown':
      return <Path d="M30 26 L32 8 L42 18 L50 4 L58 18 L68 8 L70 26 Z" fill={palette.sunshine} {...st} />;
    case 'scarf':
      return <Path d="M26 78 C40 86 60 86 74 78 L76 86 C60 94 40 94 24 86 Z M64 86 L68 98 L58 96 Z" fill={palette.tangerine} {...st} />;
    default:
      return null;
  }
}

function Face({ mood, goggles }: { mood: Mood; goggles: boolean }) {
  const ink = palette.ink;
  const eyes =
    mood === 'happy' || mood === 'party' ? (
      <G>
        <Path d="M33 52 Q38 45 43 52" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
        <Path d="M57 52 Q62 45 67 52" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
      </G>
    ) : mood === 'oops' ? (
      <G>
        <Circle cx={38} cy={50} r={6} fill={palette.paper} stroke={ink} strokeWidth={2.5} />
        <Circle cx={62} cy={50} r={6} fill={palette.paper} stroke={ink} strokeWidth={2.5} />
        <Circle cx={38} cy={51} r={2.5} fill={ink} />
        <Circle cx={62} cy={51} r={2.5} fill={ink} />
        <Path d="M76 36 Q80 44 76 46 Q72 44 76 36 Z" fill={palette.sky} stroke={ink} strokeWidth={1.5} />
      </G>
    ) : mood === 'think' ? (
      <G>
        <Circle cx={40} cy={48} r={4.5} fill={ink} />
        <Circle cx={64} cy={48} r={4.5} fill={ink} />
      </G>
    ) : (
      <G>
        <Circle cx={38} cy={50} r={4.5} fill={ink} />
        <Circle cx={62} cy={50} r={4.5} fill={ink} />
        <Circle cx={39.5} cy={48.5} r={1.5} fill={palette.paper} />
        <Circle cx={63.5} cy={48.5} r={1.5} fill={palette.paper} />
      </G>
    );
  const mouth =
    mood === 'party' ? (
      <Path d="M38 62 Q50 80 62 62 Z" fill={palette.tangerine} stroke={ink} strokeWidth={3} strokeLinejoin="round" />
    ) : mood === 'happy' ? (
      <Path d="M40 62 Q50 74 60 62" stroke={ink} strokeWidth={3.5} fill="none" strokeLinecap="round" />
    ) : mood === 'oops' ? (
      <Path d="M43 68 Q50 62 57 68" stroke={ink} strokeWidth={3} fill="none" strokeLinecap="round" />
    ) : mood === 'think' ? (
      <Path d="M44 66 L56 64" stroke={ink} strokeWidth={3} strokeLinecap="round" />
    ) : (
      <Path d="M43 63 Q50 69 57 63" stroke={ink} strokeWidth={3} fill="none" strokeLinecap="round" />
    );
  return (
    <G>
      {goggles && (
        <G>
          <Circle cx={38} cy={50} r={11} fill="none" stroke={ink} strokeWidth={3} />
          <Circle cx={62} cy={50} r={11} fill="none" stroke={ink} strokeWidth={3} />
          <Path d="M49 50 L51 50" stroke={ink} strokeWidth={3} />
        </G>
      )}
      {eyes}
      {mouth}
      <Ellipse cx={28} cy={62} rx={5} ry={3} fill={palette.bubblegum} opacity={0.7} />
      <Ellipse cx={72} cy={62} rx={5} ry={3} fill={palette.bubblegum} opacity={0.7} />
    </G>
  );
}

/** Static critter drawing. */
export function CritterArt({ look, mood = 'idle', size = 96 }: { look: CritterLook; mood?: Mood; size?: number }) {
  const acc = look.acc ?? 'none';
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <EarsSvg ears={look.ears} color={look.color} />
      <Path d="M50 22 C76 22 86 40 86 60 C86 82 70 94 50 94 C30 94 14 82 14 60 C14 40 24 22 50 22 Z" fill={look.color} stroke={palette.ink} strokeWidth={3} />
      <Ellipse cx={50} cy={78} rx={20} ry={13} fill={look.belly ?? palette.paper} opacity={0.85} />
      {acc !== 'goggles' && acc !== 'scarf' && <AccSvg acc={acc} />}
      <Face mood={mood} goggles={acc === 'goggles'} />
      {acc === 'scarf' && <AccSvg acc="scarf" />}
      {mood === 'party' && <Path d="M10 20 L14 28 L6 26 Z M88 16 L92 24 L84 24 Z" fill={palette.sunshine} stroke={palette.ink} strokeWidth={1.5} />}
    </Svg>
  );
}

/** Animated critter: idle bob, jump on happy/party, wobble on oops. `react` changes re-trigger. */
export function Critter({ id, look, mood = 'idle', size = 96, react, style }: { id?: CastId; look?: CritterLook; mood?: Mood; size?: number; react?: unknown; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const bob = useSharedValue(0);
  const jump = useSharedValue(0);
  const tilt = useSharedValue(0);
  const l = look ?? CAST[id ?? 'bolita'].look;
  useEffect(() => {
    if (reduced) return;
    bob.value = withRepeat(withSequence(withTiming(1, { duration: 800, easing: Easing.inOut(Easing.sin) }), withTiming(0, { duration: 800, easing: Easing.inOut(Easing.sin) })), -1);
  }, [bob, reduced]);
  useEffect(() => {
    if (reduced || !react) return;
    if (mood === 'happy' || mood === 'party') {
      jump.value = withSequence(withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 220, easing: Easing.in(Easing.quad) }), withTiming(0.35, { duration: 110 }), withTiming(0, { duration: 130 }));
    } else if (mood === 'oops' || mood === 'think') {
      tilt.value = withSequence(withTiming(1, { duration: 120 }), withTiming(-1, { duration: 160 }), withSpring(0, { damping: 7, stiffness: 200, mass: 1 }));
    }
  }, [jump, mood, react, reduced, tilt]);
  const anim = useAnimatedStyle(() => ({
    transform: [{ translateY: -bob.value * 4 - jump.value * size * 0.35 }, { rotate: `${tilt.value * 8}deg` }, { scaleY: 1 - bob.value * 0.03 + jump.value * 0.06 }],
  }));
  return (
    <Animated.View style={[{ width: size, height: size }, anim, style]} accessibilityLabel={id ? CAST[id].name : 'Personaje'}>
      <CritterArt look={l} mood={mood} size={size} />
    </Animated.View>
  );
}

// ---------- props ----------

export function FishArt({ color, size = 90, flip }: { color: string; size?: number; flip?: boolean }) {
  return (
    <View style={{ transform: [{ scaleX: flip ? -1 : 1 }] }}>
      <Svg width={size} height={size * 0.6} viewBox="0 0 100 60">
        <Path d="M78 30 L98 12 L96 48 Z" fill={color} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
        <Path d="M6 30 C14 8 60 2 80 30 C60 58 14 52 6 30 Z" fill={color} stroke={palette.ink} strokeWidth={3} />
        <Path d="M40 14 C44 4 56 4 58 12" fill={color} stroke={palette.ink} strokeWidth={2.5} />
        <Circle cx={22} cy={26} r={5} fill={palette.paper} stroke={palette.ink} strokeWidth={2} />
        <Circle cx={21} cy={26} r={2.2} fill={palette.ink} />
        <Path d="M10 36 Q14 40 18 36" stroke={palette.ink} strokeWidth={2} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export function AsteroidArt({ size = 90, smile }: { size?: number; smile?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M30 10 L64 6 L90 28 L94 62 L72 90 L36 94 L10 70 L6 36 Z" fill={palette.sand} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
      <Circle cx={30} cy={30} r={7} fill={palette.moon} stroke={palette.ink} strokeWidth={2} />
      <Circle cx={74} cy={68} r={9} fill={palette.moon} stroke={palette.ink} strokeWidth={2} />
      {smile && <Path d="M36 56 Q50 70 64 56" stroke={palette.ink} strokeWidth={3} fill="none" strokeLinecap="round" />}
      {smile && <Circle cx={40} cy={46} r={3} fill={palette.ink} />}
      {smile && <Circle cx={60} cy={46} r={3} fill={palette.ink} />}
    </Svg>
  );
}

export function RocketArt({ size = 70 }: { size?: number }) {
  return (
    <Svg width={size} height={size * 1.3} viewBox="0 0 70 92">
      <Path d="M24 70 L35 90 L46 70 Z" fill={palette.sunshine} stroke={palette.ink} strokeWidth={2.5} strokeLinejoin="round" />
      <Path d="M35 4 C54 20 54 52 48 70 L22 70 C16 52 16 20 35 4 Z" fill={palette.paper} stroke={palette.ink} strokeWidth={3} />
      <Circle cx={35} cy={34} r={9} fill={palette.sky} stroke={palette.ink} strokeWidth={3} />
      <Path d="M22 50 L8 70 L22 66 Z M48 50 L62 70 L48 66 Z" fill={palette.tangerine} stroke={palette.ink} strokeWidth={2.5} strokeLinejoin="round" />
    </Svg>
  );
}

export function SnailArt({ shell, size = 80, mood = 'idle' }: { shell: string; size?: number; mood?: Mood }) {
  return (
    <Svg width={size} height={size * 0.75} viewBox="0 0 100 75">
      <Path d="M6 66 C6 54 20 52 30 52 L86 52 C94 52 96 66 90 70 L12 70 C8 70 6 68 6 66 Z" fill={palette.lime} stroke={palette.ink} strokeWidth={3} />
      <Path d="M80 52 L84 34 M90 52 L96 36" stroke={palette.ink} strokeWidth={3} strokeLinecap="round" />
      <Circle cx={84} cy={32} r={4} fill={palette.ink} />
      <Circle cx={96} cy={34} r={4} fill={palette.ink} />
      <Circle cx={44} cy={34} r={28} fill={shell} stroke={palette.ink} strokeWidth={3} />
      <Path d="M44 34 m0 -6 a6 6 0 1 1 -6 6 a12 12 0 1 1 12 12 a18 18 0 1 1 -18 -18" stroke={palette.ink} strokeWidth={2.5} fill="none" strokeLinecap="round" />
      {mood === 'happy' || mood === 'party' ? <Path d="M78 60 Q84 66 90 60" stroke={palette.ink} strokeWidth={2.5} fill="none" strokeLinecap="round" /> : <Path d="M80 62 L88 62" stroke={palette.ink} strokeWidth={2.5} strokeLinecap="round" />}
    </Svg>
  );
}

export function SlimeArt({ color, size = 52, happy }: { color: string; size?: number; happy?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Path d="M10 86 C6 50 26 20 50 20 C74 20 94 50 90 86 C80 92 70 84 62 90 C54 96 46 96 38 90 C30 84 20 92 10 86 Z" fill={color} stroke={palette.ink} strokeWidth={4} />
      <Ellipse cx={34} cy={36} rx={8} ry={5} fill={palette.paper} opacity={0.6} />
      {happy ? (
        <G>
          <Path d="M32 54 Q38 46 44 54 M56 54 Q62 46 68 54" stroke={palette.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
          <Path d="M38 66 Q50 78 62 66" stroke={palette.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
        </G>
      ) : (
        <G>
          <Circle cx={38} cy={54} r={5} fill={palette.ink} />
          <Circle cx={62} cy={54} r={5} fill={palette.ink} />
          <Path d="M42 68 Q50 72 58 68" stroke={palette.ink} strokeWidth={4} fill="none" strokeLinecap="round" />
        </G>
      )}
    </Svg>
  );
}

export function TowerArt({ color, size = 52, level = 1 }: { color: string; size?: number; level?: number }) {
  return (
    <Svg width={size} height={size * 1.2} viewBox="0 0 100 120">
      <Path d="M24 116 L30 44 L70 44 L76 116 Z" fill={color} stroke={palette.ink} strokeWidth={4} strokeLinejoin="round" />
      <Path d="M20 44 L20 26 L32 26 L32 34 L44 34 L44 26 L56 26 L56 34 L68 34 L68 26 L80 26 L80 44 Z" fill={color} stroke={palette.ink} strokeWidth={4} strokeLinejoin="round" />
      <Rect x={42} y={70} width={16} height={22} rx={8} fill={palette.ink} />
      <Circle cx={50} cy={12} r={level > 1 ? 10 : 7} fill={palette.sunshine} stroke={palette.ink} strokeWidth={3} />
    </Svg>
  );
}

export function LockArt({ open, color, size = 56 }: { open: boolean; color: string; size?: number }) {
  return (
    <Svg width={size} height={size * 1.15} viewBox="0 0 80 92">
      <Path d={open ? 'M22 40 L22 24 C22 6 50 4 54 18' : 'M22 40 L22 24 C22 6 58 6 58 24 L58 40'} stroke={palette.ink} strokeWidth={7} fill="none" strokeLinecap="round" />
      <Rect x={8} y={38} width={64} height={50} rx={10} fill={color} stroke={palette.ink} strokeWidth={3.5} />
      <Circle cx={40} cy={58} r={7} fill={palette.ink} />
      <Path d="M40 60 L40 74" stroke={palette.ink} strokeWidth={5} strokeLinecap="round" />
    </Svg>
  );
}

const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 26], [72, 26], [28, 50], [72, 50], [28, 74], [72, 74]],
};

export function DiceArt({ value, size = 64 }: { value: number; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Rect x={6} y={6} width={88} height={88} rx={18} fill={palette.paper} stroke={palette.ink} strokeWidth={5} />
      {(PIPS[value] ?? PIPS[1]!).map(([x, y], i) => (
        <Circle key={i} cx={x} cy={y} r={8.5} fill={palette.ink} />
      ))}
    </Svg>
  );
}

/** Wraps a growing pet (Mi mascota sabia): stage 0 egg, 1 baby, 2 kid, 3 wise (glasses + crown). */
export function PetArt({ stage, color, mood = 'idle', size = 150 }: { stage: number; color: string; mood?: Mood; size?: number }) {
  if (stage <= 0) {
    return (
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d="M50 8 C72 8 84 40 84 62 C84 82 70 94 50 94 C30 94 16 82 16 62 C16 40 28 8 50 8 Z" fill={palette.paper} stroke={palette.ink} strokeWidth={3} />
        <Path d="M24 54 L34 46 L42 56 L52 44 L62 56 L70 46 L78 54" stroke={palette.ink} strokeWidth={2.5} fill="none" strokeLinejoin="round" />
        <Circle cx={38} cy={72} r={6} fill={color} opacity={0.7} />
        <Circle cx={62} cy={30} r={5} fill={color} opacity={0.7} />
        <Circle cx={60} cy={76} r={4} fill={color} opacity={0.7} />
      </Svg>
    );
  }
  const look: CritterLook = { color, belly: palette.paper, ears: stage === 1 ? 'none' : stage === 2 ? 'cat' : 'owl', acc: stage >= 3 ? 'crown' : stage === 2 ? 'bow' : 'none' };
  const scale = stage === 1 ? 0.72 : stage === 2 ? 0.86 : 1;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }}>
      <CritterArt look={look} mood={mood} size={size * scale} />
      {stage >= 3 && (
        <View style={{ position: 'absolute', bottom: size * 0.4 }} pointerEvents="none">
          <Svg width={size * 0.5} height={size * 0.2} viewBox="0 0 50 20">
            <Circle cx={13} cy={10} r={8} fill="none" stroke={palette.ink} strokeWidth={2.5} />
            <Circle cx={37} cy={10} r={8} fill="none" stroke={palette.ink} strokeWidth={2.5} />
            <Path d="M21 10 L29 10" stroke={palette.ink} strokeWidth={2.5} />
          </Svg>
        </View>
      )}
    </View>
  );
}
