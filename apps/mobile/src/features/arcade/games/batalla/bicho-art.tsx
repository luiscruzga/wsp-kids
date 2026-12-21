/**
 * The critters of "Batalla de Bichos": a chubby, shiny little grub with big glossy eyes, rosy cheeks,
 * tiny feet and its team's accessory (hat, bow, crown or glasses). Expressions follow the mood.
 */
import { memo } from 'react';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';

import type { Mood } from '../../characters';
import { useBlink } from '../../characters';
import { shade } from './scenery';

export type Hat = 'hat' | 'bow' | 'crown' | 'glasses';

const INK = '#1E1B2E';

function Eyes({ mood, blink, look }: { mood: Mood; blink: boolean; look: number }) {
  const ex = [15, 25];
  if (mood === 'sleepy' || (blink && mood !== 'dizzy' && mood !== 'love')) {
    return (
      <G>
        {ex.map((x) => (
          <Path key={x} d={`M${x - 3.2} 19 Q${x} 21.6 ${x + 3.2} 19`} stroke={INK} strokeWidth={1.4} strokeLinecap="round" fill="none" />
        ))}
      </G>
    );
  }
  if (mood === 'dizzy') {
    return (
      <G>
        {ex.map((x) => (
          <Path key={x} d={`M${x} 18.5 m-0.8 0 a0.8 0.8 0 1 1 1.6 0 a1.8 1.8 0 1 1 -3.4 0.2 a2.8 2.8 0 1 1 5.4 -0.4`} stroke={INK} strokeWidth={1.1} fill="none" strokeLinecap="round" />
        ))}
      </G>
    );
  }
  if (mood === 'love') {
    return (
      <G>
        {ex.map((x) => (
          <Path key={x} d={`M${x} 21.5 L${x - 3.2} 18.2 A1.7 1.7 0 0 1 ${x} 16.6 A1.7 1.7 0 0 1 ${x + 3.2} 18.2 Z`} fill="#F2384B" />
        ))}
      </G>
    );
  }
  const big = mood === 'wow' ? 4.6 : 4.2;
  return (
    <G>
      {ex.map((x) => (
        <G key={x}>
          <Ellipse cx={x} cy={18.5} rx={big} ry={big + 0.6} fill="#FFFFFF" stroke={shade(INK, 0.2)} strokeWidth={0.6} />
          <Circle cx={x + look * 1.2} cy={19.2} r={mood === 'wow' ? 2 : 2.7} fill={INK} />
          <Circle cx={x + look * 1.2 - 0.9} cy={18} r={1} fill="#FFFFFF" />
          <Circle cx={x + look * 1.2 + 0.9} cy={20.3} r={0.45} fill="#FFFFFF" />
        </G>
      ))}
      {mood === 'brave' && (
        <>
          <Path d="M11 12.6 L18 14.4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
          <Path d="M29 12.6 L22 14.4" stroke={INK} strokeWidth={1.4} strokeLinecap="round" />
        </>
      )}
      {mood === 'sad' && (
        <>
          <Path d="M11.5 14.4 L17.5 12.8" stroke={INK} strokeWidth={1.2} strokeLinecap="round" />
          <Path d="M28.5 14.4 L22.5 12.8" stroke={INK} strokeWidth={1.2} strokeLinecap="round" />
        </>
      )}
    </G>
  );
}

function Mouth({ mood }: { mood: Mood }) {
  switch (mood) {
    case 'wow':
      return <Ellipse cx={20} cy={27} rx={2.2} ry={2.6} fill="#7A2335" stroke={INK} strokeWidth={0.8} />;
    case 'dizzy':
      return <Path d="M16 27 Q18 25.5 20 27 Q22 28.5 24 27" stroke={INK} strokeWidth={1.2} fill="none" strokeLinecap="round" />;
    case 'sad':
      return <Path d="M17 28 Q20 25.6 23 28" stroke={INK} strokeWidth={1.3} fill="none" strokeLinecap="round" />;
    case 'sleepy':
      return <Ellipse cx={20} cy={27} rx={1.4} ry={1} fill="#7A2335" />;
    case 'brave':
      return (
        <G>
          <Path d="M15.5 25.5 Q20 30 24.5 25.5 Z" fill="#7A2335" stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
          <Path d="M16.6 25.9 L23.4 25.9 L23 26.9 L17 26.9 Z" fill="#FFFFFF" />
        </G>
      );
    default:
      return (
        <G>
          <Path d="M16 25.4 Q20 30.4 24 25.4 Q20 27 16 25.4 Z" fill="#7A2335" stroke={INK} strokeWidth={0.9} strokeLinejoin="round" />
          <Ellipse cx={20} cy={27.6} rx={1.8} ry={0.9} fill="#FF7AA8" />
        </G>
      );
  }
}

function Accessory({ hat, color }: { hat: Hat; color: string }) {
  switch (hat) {
    case 'hat':
      return (
        <G>
          <Ellipse cx={20} cy={7.6} rx={11} ry={2.4} fill="#3A3360" stroke={INK} strokeWidth={0.8} />
          <Path d="M13.5 7.6 Q13.5 -0.5 20 -0.5 Q26.5 -0.5 26.5 7.6 Z" fill="#4A4278" stroke={INK} strokeWidth={0.8} />
          <Rect x={13.6} y={4.4} width={12.8} height={2.2} fill={shade(color, -0.1)} />
          <Path d="M15.4 1.8 Q17 0.6 19 0.8" stroke="#FFFFFF" strokeWidth={0.8} opacity={0.5} fill="none" />
        </G>
      );
    case 'bow':
      return (
        <G>
          <Path d="M20 6 L12.5 2 Q10.5 6 12.5 10 Z" fill="#FF7AA8" stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
          <Path d="M20 6 L27.5 2 Q29.5 6 27.5 10 Z" fill="#FF7AA8" stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
          <Circle cx={20} cy={6} r={2.2} fill="#FF4F8B" stroke={INK} strokeWidth={0.8} />
          <Path d="M13.4 4 Q14.5 3.4 16 4.4" stroke="#FFFFFF" strokeWidth={0.7} opacity={0.7} fill="none" />
        </G>
      );
    case 'crown':
      return (
        <G>
          <Polygon points="12.5,9 12.5,2.5 16,5.6 20,0.6 24,5.6 27.5,2.5 27.5,9" fill="#FFC83D" stroke={INK} strokeWidth={0.8} strokeLinejoin="round" />
          <Circle cx={20} cy={6.4} r={1.3} fill="#F2384B" />
          <Circle cx={15} cy={7.2} r={0.9} fill="#4DA8FF" />
          <Circle cx={25} cy={7.2} r={0.9} fill="#2EC4A6" />
          <Path d="M13.5 8 L26.5 8" stroke="#FFF2C9" strokeWidth={0.6} />
        </G>
      );
    default:
      return (
        <G>
          <Path d="M5.5 18.5 L34.5 18.5" stroke={INK} strokeWidth={1.2} />
          <Rect x={9.6} y={14.6} width={10.6} height={8} rx={3.6} fill="rgba(77,168,255,0.28)" stroke={INK} strokeWidth={1.3} />
          <Rect x={19.8} y={14.6} width={10.6} height={8} rx={3.6} fill="rgba(77,168,255,0.28)" stroke={INK} strokeWidth={1.3} />
          <Path d="M11.5 16.5 L14 15.8" stroke="#FFFFFF" strokeWidth={0.9} strokeLinecap="round" />
          <Path d="M21.7 16.5 L24.2 15.8" stroke="#FFFFFF" strokeWidth={0.9} strokeLinecap="round" />
        </G>
      );
  }
}

/** One critter. `face` 1 looks right, -1 left. Size in px (the drawing is 40 × 44). */
export const BichoArt = memo(function BichoArt({ color, hat, mood, face, size, uid }: { color: string; hat: Hat; mood: Mood; face: 1 | -1; size: number; uid: number }) {
  const blink = useBlink(mood !== 'sleepy');
  const id = `bk${uid}`;
  const dark = shade(color, -0.32);
  return (
    <Svg width={size} height={size * 1.1} viewBox="0 0 40 44" style={{ transform: [{ scaleX: face }] }}>
      <Defs>
        <RadialGradient id={`${id}b`} cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor={shade(color, 0.35)} />
          <Stop offset="0.55" stopColor={color} />
          <Stop offset="1" stopColor={dark} />
        </RadialGradient>
        <LinearGradient id={`${id}t`} x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={shade(color, 0.1)} />
          <Stop offset="1" stopColor={dark} />
        </LinearGradient>
      </Defs>
      {/* shadow */}
      <Ellipse cx={20} cy={42.5} rx={12} ry={1.6} fill="#000000" opacity={0.2} />
      {/* little tail (a grub segment) */}
      <Ellipse cx={8} cy={37} rx={6} ry={4.6} fill={`url(#${id}t)`} stroke={dark} strokeWidth={0.8} />
      <Ellipse cx={4.2} cy={39} rx={3.4} ry={2.8} fill={`url(#${id}t)`} stroke={dark} strokeWidth={0.8} />
      {/* feet */}
      <Ellipse cx={15} cy={41.2} rx={3.6} ry={2} fill={dark} />
      <Ellipse cx={26} cy={41.2} rx={3.6} ry={2} fill={dark} />
      {/* body */}
      <Path d="M20 6 C31 6 35 15 35 25 C35 36 29 41.5 20 41.5 C11 41.5 6 36 6 25 C6 15 10 6 20 6 Z" fill={`url(#${id}b)`} stroke={dark} strokeWidth={1} />
      {/* belly */}
      <Ellipse cx={21} cy={33.5} rx={8.6} ry={6.4} fill="#FFF7EC" opacity={0.85} />
      <Path d="M14.5 32 Q21 30 27.5 32" stroke={shade(color, -0.1)} strokeWidth={0.6} fill="none" opacity={0.5} />
      <Path d="M14.8 35.2 Q21 33.4 27.2 35.2" stroke={shade(color, -0.1)} strokeWidth={0.6} fill="none" opacity={0.5} />
      {/* shine */}
      <Ellipse cx={13} cy={12.5} rx={3.4} ry={2.2} fill="#FFFFFF" opacity={0.55} transform="rotate(-30 13 12.5)" />
      {/* antennae when there's no hat in the way */}
      {(hat === 'glasses' || hat === 'bow') && (
        <G>
          <Path d="M16 7 Q13 2 10.5 1.5" stroke={dark} strokeWidth={1.1} fill="none" strokeLinecap="round" />
          <Path d="M24 7 Q27 2 29.5 1.5" stroke={dark} strokeWidth={1.1} fill="none" strokeLinecap="round" />
          <Circle cx={10.3} cy={1.6} r={1.6} fill={shade(color, 0.2)} stroke={dark} strokeWidth={0.7} />
          <Circle cx={29.7} cy={1.6} r={1.6} fill={shade(color, 0.2)} stroke={dark} strokeWidth={0.7} />
        </G>
      )}
      {/* cheeks */}
      <Ellipse cx={10.5} cy={25} rx={2.8} ry={1.7} fill="#FF7AA8" opacity={mood === 'sad' ? 0.25 : 0.55} />
      <Ellipse cx={29.5} cy={25} rx={2.8} ry={1.7} fill="#FF7AA8" opacity={mood === 'sad' ? 0.25 : 0.55} />
      <Eyes mood={mood} blink={blink} look={1} />
      <Mouth mood={mood} />
      <Accessory hat={hat} color={color} />
      {/* tiny arms */}
      <Path d={mood === 'wow' || mood === 'love' ? 'M33.5 24 Q37.5 19 38 15.5' : 'M33.8 27 Q37.5 29 38.5 32'} stroke={dark} strokeWidth={2.4} strokeLinecap="round" fill="none" />
      <Path d={mood === 'wow' || mood === 'love' ? 'M6.5 24 Q2.5 19 2 15.5' : 'M6.2 27 Q3 29.5 2.6 32.5'} stroke={dark} strokeWidth={2.4} strokeLinecap="round" fill="none" />
    </Svg>
  );
});
