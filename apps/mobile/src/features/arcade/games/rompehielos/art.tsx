import Svg, { Ellipse, Path } from 'react-native-svg';

import { palette } from '@/theme/tokens';
import { Face, type Mood } from '../../characters';

/** Pingu-panda: an original little penguin with a scarf. */
export function Penguin({ size, mood = 'happy' }: { size: number; mood?: Mood }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Ellipse cx={36} cy={92} rx={13} ry={6} fill={palette.tangerine} stroke={palette.ink} strokeWidth={3} />
      <Ellipse cx={64} cy={92} rx={13} ry={6} fill={palette.tangerine} stroke={palette.ink} strokeWidth={3} />
      <Path d="M18 50 Q2 62 10 78 Q20 76 26 64 Z" fill={palette.ink2} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M82 50 Q98 62 90 78 Q80 76 74 64 Z" fill={palette.ink2} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M50 5 Q84 6 84 50 Q84 92 50 92 Q16 92 16 50 Q16 6 50 5 Z" fill={palette.ink2} stroke={palette.ink} strokeWidth={3} />
      <Path d="M50 24 Q60 12 70 22 Q80 36 72 52 Q74 86 50 86 Q26 86 28 52 Q20 36 30 22 Q40 12 50 24 Z" fill={palette.cream} />
      <Face cx={50} cy={36} mood={mood} k={0.85} />
      <Path d="M43 42 L57 42 L50 51 Z" fill={palette.tangerine} stroke={palette.ink} strokeWidth={2.5} strokeLinejoin="round" />
      <Path d="M22 58 Q50 70 78 58 L78 67 Q50 79 22 67 Z" fill={palette.danger} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
      <Path d="M62 70 L74 67 L77 84 L65 86 Z" fill={palette.danger} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />
    </Svg>
  );
}
