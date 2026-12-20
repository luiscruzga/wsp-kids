import { useEffect, useState } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';

import { BRAND, BUBBLE, HEART, SHIELD, SHINE, SMILE } from './paths';

export interface LogoProps {
  /** Rendered width/height in px. Default 48. */
  size?: number;
  /** Gentle bob + periodic blink. Respects reduced-motion. */
  animated?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Static vector of the mascot. `blink` squashes the eyes. */
export function LogoMark({ size = 48, blink = false }: { size?: number; blink?: boolean }) {
  const eyeRy = blink ? 4 : 32;
  return (
    <Svg width={size} height={size} viewBox="0 0 512 512">
      <Path d={BUBBLE} transform="translate(16 16)" fill={BRAND.ink} />
      <Path d={BUBBLE} fill={BRAND.tangerine} stroke={BRAND.ink} strokeWidth={18} strokeLinejoin="round" />
      <Path d={SHINE} fill="none" stroke="#FFFFFF" strokeOpacity={0.55} strokeWidth={16} strokeLinecap="round" />
      <Ellipse cx={162} cy={270} rx={28} ry={17} fill={BRAND.bubblegum} />
      <Ellipse cx={338} cy={270} rx={28} ry={17} fill={BRAND.bubblegum} />
      <Ellipse cx={202} cy={212} rx={24} ry={eyeRy} fill={BRAND.ink} />
      <Ellipse cx={298} cy={212} rx={24} ry={eyeRy} fill={BRAND.ink} />
      {!blink && (
        <G>
          <Circle cx={210} cy={200} r={8} fill="#FFFFFF" />
          <Circle cx={306} cy={200} r={8} fill="#FFFFFF" />
        </G>
      )}
      <Path d={SMILE} fill="none" stroke={BRAND.ink} strokeWidth={16} strokeLinecap="round" />
      <Path d={SHIELD} transform="translate(10 10)" fill={BRAND.ink} />
      <Path d={SHIELD} fill={BRAND.mint} stroke={BRAND.ink} strokeWidth={13} strokeLinejoin="round" />
      <Path d={HEART} fill="#FFFFFF" />
    </Svg>
  );
}

export function Logo({ size = 48, animated = false, style, accessibilityLabel = 'Pandi' }: LogoProps) {
  const reduced = useReducedMotion();
  const active = animated && !reduced;
  const bob = useSharedValue(0);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    if (!active) return;
    bob.value = withRepeat(
      withSequence(
        withTiming(-size * 0.06, { duration: 900, easing: Easing.inOut(Easing.quad) }),
        withTiming(0, { duration: 900, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
    );
    let timeout: ReturnType<typeof setTimeout>;
    const interval = setInterval(() => {
      setBlink(true);
      timeout = setTimeout(() => setBlink(false), 140);
    }, 3200);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
      bob.value = 0;
    };
  }, [active, bob, size]);

  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value }] }));

  if (!active) {
    return (
      <View style={style} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
        <LogoMark size={size} />
      </View>
    );
  }
  return (
    <Animated.View style={[style, animatedStyle]} accessibilityRole="image" accessibilityLabel={accessibilityLabel}>
      <LogoMark size={size} blink={blink} />
    </Animated.View>
  );
}

export default Logo;
