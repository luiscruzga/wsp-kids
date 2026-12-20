import { useEffect } from 'react';
import { View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';

import { useTheme } from '@/theme/ThemeProvider';
import { radius as R } from '@/theme/tokens';

const AnimatedGradient = Animated.createAnimatedComponent(LinearGradient);

/** Shimmer block. Compose skeleton layouts that mirror the real content shape. */
export function Skeleton({
  width = '100%',
  height = 14,
  radius = R.sm,
  style,
}: {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.quad) }), -1, false);
  }, [t]);
  const shimmer = useAnimatedStyle(() => ({ transform: [{ translateX: `${interpolate(t.value, [0, 1], [-100, 100])}%` as any }] }));
  return (
    <View style={[{ width, height, borderRadius: radius, backgroundColor: theme.colors.skeleton, overflow: 'hidden' }, style]}>
      <AnimatedGradient
        colors={['transparent', theme.colors.skeletonHighlight, 'transparent']}
        start={{ x: 0, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={[{ position: 'absolute', top: 0, bottom: 0, width: '100%' }, shimmer]}
      />
    </View>
  );
}

export function SkeletonRow({ avatar = 48, lines = 2 }: { avatar?: number; lines?: number }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }}>
      <Skeleton width={avatar} height={avatar} radius={avatar / 3} />
      <View style={{ flex: 1, gap: 8 }}>
        <Skeleton width="55%" height={14} />
        {lines > 1 && <Skeleton width="85%" height={12} />}
      </View>
    </View>
  );
}

export function SkeletonList({ count = 6, avatar = 48 }: { count?: number; avatar?: number }) {
  return (
    <View style={{ paddingHorizontal: 16 }}>
      {Array.from({ length: count }, (_, i) => (
        <SkeletonRow key={i} avatar={avatar} />
      ))}
    </View>
  );
}

export function SkeletonCard({ height = 140 }: { height?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ borderWidth: 2, borderColor: theme.colors.borderSoft, borderRadius: R.lg, padding: 16, gap: 12 }}>
      <Skeleton width="40%" height={16} />
      <Skeleton height={height - 60} radius={R.md} />
    </View>
  );
}

export function SkeletonChat() {
  return (
    <View style={{ padding: 16, gap: 14 }}>
      {[0.6, 0.45, 0.7, 0.35, 0.55, 0.5].map((w, i) => (
        <View key={i} style={{ alignItems: i % 3 === 1 ? 'flex-end' : 'flex-start' }}>
          <Skeleton width={`${w * 100}%`} height={i % 2 ? 44 : 60} radius={18} />
        </View>
      ))}
    </View>
  );
}
