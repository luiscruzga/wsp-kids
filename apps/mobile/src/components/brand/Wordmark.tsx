import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { Logo } from './Logo';
import { BRAND, LETTERS, STAR } from './paths';

export interface WordmarkProps {
  /** Total rendered height in px. Default 40. */
  height?: number;
  /** 'ink' for light backgrounds, 'cream' for dark ones. */
  tone?: 'ink' | 'cream';
  /** Show the mascot mark before the text. Default true. */
  withMark?: boolean;
  /** Animate the mascot (bob + blink). */
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
}

const TEXT_VB_W = 740;
const TEXT_VB_H = 330;

/** Just the "pandi" letterforms. */
export function WordmarkText({ height = 40, tone = 'ink' }: { height?: number; tone?: 'ink' | 'cream' }) {
  const fill = tone === 'cream' ? BRAND.cream : BRAND.ink;
  const shadow = tone === 'cream' ? BRAND.ink : BRAND.tangerine;
  const width = (height * TEXT_VB_W) / TEXT_VB_H;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${TEXT_VB_W} ${TEXT_VB_H}`}>
      <G transform="translate(0 8)">
        {LETTERS.map((d, i) => (
          <Path key={`s${i}`} d={d} transform="translate(8 8)" fill="none" stroke={shadow} strokeWidth={44} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {LETTERS.map((d, i) => (
          <Path key={`f${i}`} d={d} fill="none" stroke={fill} strokeWidth={44} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        <Path d={STAR} transform="translate(6 6)" fill={BRAND.ink} stroke={BRAND.ink} strokeWidth={8} strokeLinejoin="round" />
        <Path d={STAR} fill={BRAND.sunshine} stroke={BRAND.ink} strokeWidth={8} strokeLinejoin="round" />
      </G>
    </Svg>
  );
}

export function Wordmark({ height = 40, tone = 'ink', withMark = true, animated = false, style }: WordmarkProps) {
  return (
    <View
      style={[{ flexDirection: 'row', alignItems: 'center', gap: height * 0.12 }, style]}
      accessibilityRole="header"
      accessibilityLabel="Pandi"
    >
      {withMark && <Logo size={height * 1.05} animated={animated} />}
      <WordmarkText height={height * 0.92} tone={tone} />
    </View>
  );
}

export default Wordmark;
