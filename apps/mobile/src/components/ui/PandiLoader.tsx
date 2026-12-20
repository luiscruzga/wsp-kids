/**
 * Pandi's signature loader: the mascot bounces on a squishy shadow while three candy
 * "typing" bubbles hop around it in a wave, and a caption rotates playful messages.
 */
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { LogoMark } from '@/components/brand';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { Text } from './Text';

const CAPTIONS = ['Llamando a la pandilla…', 'Inflando globitos…', 'Buscando a tus amigos…', 'Casi listo…'];

function Dot({ color, delay, size }: { color: string; delay: number; size: number }) {
  const y = useSharedValue(0);
  useEffect(() => {
    y.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(-size * 0.9, { duration: 260, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 260, easing: Easing.in(Easing.quad) }), withTiming(0, { duration: 260 })), -1),
    );
  }, [delay, size, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }, { scaleY: y.value === 0 ? 0.85 : 1 }] }));
  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color, borderWidth: 2, borderColor: palette.ink },
        style,
      ]}
    />
  );
}

export function PandiLoader({ size = 84, caption = true, fullscreen = false }: { size?: number; caption?: boolean; fullscreen?: boolean }) {
  const { theme } = useTheme();
  const bounce = useSharedValue(0);
  const [i, setI] = useState(0);

  useEffect(() => {
    bounce.value = withRepeat(
      withSequence(withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) }), withTiming(0, { duration: 380, easing: Easing.in(Easing.cubic) })),
      -1,
    );
    if (!caption) return;
    const t = setInterval(() => setI((n) => (n + 1) % CAPTIONS.length), 1600);
    return () => clearInterval(t);
  }, [bounce, caption]);

  const body = useAnimatedStyle(() => ({
    transform: [
      { translateY: -bounce.value * size * 0.28 },
      { scaleX: 1 + (1 - bounce.value) * 0.08 },
      { scaleY: 1 - (1 - bounce.value) * 0.08 },
      { rotate: `${(bounce.value - 0.5) * 8}deg` },
    ],
  }));
  const shadow = useAnimatedStyle(() => ({ transform: [{ scaleX: 1 - bounce.value * 0.35 }], opacity: 0.25 - bounce.value * 0.12 }));

  const content = (
    <View style={{ alignItems: 'center', gap: 14 }} accessibilityRole="progressbar" accessibilityLabel="Cargando">
      <View style={{ alignItems: 'center' }}>
        <Animated.View style={body}>
          <LogoMark size={size} />
        </Animated.View>
        <Animated.View style={[{ width: size * 0.7, height: size * 0.12, borderRadius: 99, backgroundColor: theme.colors.text, marginTop: 4 }, shadow]} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8, height: size * 0.3, alignItems: 'flex-end' }}>
        <Dot color={palette.sunshine} delay={0} size={size * 0.14} />
        <Dot color={palette.mint} delay={130} size={size * 0.14} />
        <Dot color={palette.sky} delay={260} size={size * 0.14} />
      </View>
      {caption && (
        <Animated.View key={i} entering={FadeIn.duration(250)} exiting={FadeOut.duration(200)}>
          <Text variant="bodyBold" muted>
            {CAPTIONS[i]}
          </Text>
        </Animated.View>
      )}
    </View>
  );

  if (!fullscreen) return content;
  return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.bg }}>{content}</View>;
}
