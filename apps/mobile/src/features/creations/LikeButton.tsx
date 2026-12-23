/** Heart button with a sticker "pop": the heart bounces and little hearts fly out when you like something. */
import { Heart } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import Animated, { Easing, type SharedValue, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const SPARKS = [-70, -25, 25, 70];

function Spark({ t, angle }: { t: SharedValue<number>; angle: number }) {
  const style = useAnimatedStyle(() => {
    const d = t.value * 26;
    const a = ((angle - 90) * Math.PI) / 180;
    return { opacity: t.value === 0 ? 0 : 1 - t.value, transform: [{ translateX: Math.cos(a) * d }, { translateY: Math.sin(a) * d }, { scale: 0.5 + t.value * 0.7 }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 12, top: 6 }, style]}>
      <Heart size={10} color={palette.bubblegum} fill={palette.bubblegum} />
    </Animated.View>
  );
}

export function LikeButton({ liked, count, onToggle, disabled, label }: { liked: boolean; count: number; onToggle: (next: boolean) => void; disabled?: boolean; label: string }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const s = useSharedValue(1);
  const burst = useSharedValue(0);
  const heart = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { rotate: `${(s.value - 1) * -20}deg` }] }));

  const press = () => {
    const next = !liked;
    if (next) {
      fx.play('pop');
      fx.haptic('light');
      if (!reduced) {
        s.set(withSequence(withTiming(1.5, { duration: 90 }), withSpring(1, { damping: 5, stiffness: 300, mass: 1 })));
        burst.set(0);
        burst.set(withTiming(1, { duration: 520, easing: Easing.out(Easing.quad) }));
      }
    } else if (!reduced) s.set(withSequence(withTiming(0.8, { duration: 70 }), withSpring(1, { damping: 8, stiffness: 300, mass: 1 })));
    onToggle(next);
  };

  return (
    <Pressable
      onPress={press}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: liked, disabled }}
      accessibilityLabel={liked ? `Quitar me gusta a ${label}` : `Me gusta ${label}`}
      hitSlop={6}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        height: 36,
        paddingHorizontal: 10,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: liked ? palette.bubblegum : theme.colors.surface,
        opacity: disabled ? 0.6 : 1,
      }}
    >
      <View>
        <Animated.View style={heart}>
          <Heart size={18} color={palette.ink} fill={liked ? palette.danger : 'transparent'} strokeWidth={2.4} />
        </Animated.View>
        {SPARKS.map((a) => (
          <Spark key={a} t={burst} angle={a} />
        ))}
      </View>
      <Text variant="bodyBold" color={liked ? palette.ink : theme.colors.text}>
        {formatNumber(count)}
      </Text>
    </Pressable>
  );
}
