/** Shared visuals for clubs: the sticker crest, the weekly XP bar and the color / emoji catalogs. */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import type { ClubColor } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export const CLUB_COLORS: { id: ClubColor; label: string; hex: string }[] = [
  { id: 'tangerine', label: 'Mandarina', hex: palette.tangerine },
  { id: 'sunshine', label: 'Sol', hex: palette.sunshine },
  { id: 'mint', label: 'Menta', hex: palette.mint },
  { id: 'sky', label: 'Cielo', hex: palette.sky },
  { id: 'bubblegum', label: 'Chicle', hex: palette.bubblegum },
  { id: 'grape', label: 'Uva', hex: palette.grape },
  { id: 'lime', label: 'Limón', hex: palette.lime },
];
export const clubColor = (id: string | undefined) => CLUB_COLORS.find((c) => c.id === id)?.hex ?? palette.tangerine;

export const CLUB_EMOJIS = ['🐼', '🦊', '🐯', '🦄', '🐉', '🦖', '🐙', '🦈', '🐝', '🦉', '🚀', '⚡', '🔥', '🌈', '⭐', '☄️', '🌊', '🍉', '🍕', '⚽', '🎮', '🎸', '👑', '💎'];

/** The club badge: a tilted candy shield with the emoji, ink outline and hard shadow. */
export function ClubCrest({ emoji, color, size = 64, tilt = -5 }: { emoji: string; color: string; size?: number; tilt?: number }) {
  const { theme } = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size * 1.1,
        borderTopLeftRadius: size * 0.26,
        borderTopRightRadius: size * 0.26,
        borderBottomLeftRadius: size * 0.5,
        borderBottomRightRadius: size * 0.5,
        borderWidth: size >= 48 ? 3 : 2,
        borderColor: theme.colors.border,
        backgroundColor: clubColor(color),
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `${size >= 48 ? 4 : 2}px ${size >= 48 ? 4 : 2}px 0px ${theme.colors.shadow}`,
        transform: [{ rotate: `${tilt}deg` }],
      }}
    >
      <View style={{ position: 'absolute', left: size * 0.14, top: size * 0.1, width: size * 0.3, height: size * 0.09, borderRadius: size, backgroundColor: palette.paper, opacity: 0.5 }} />
      <Text style={{ fontSize: size * 0.5, lineHeight: size * 0.62 }}>{emoji}</Text>
    </View>
  );
}

/** Progress bar that springs to its value (share of the best club / best member). */
export function XpBar({ value, max, color, delay = 0, height = 12 }: { value: number; max: number; color: string; delay?: number; height?: number }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const share = max > 0 ? Math.max(value > 0 ? 0.04 : 0, Math.min(1, value / max)) : 0;
  const t = useSharedValue(reduced ? share : 0);
  useEffect(() => {
    t.value = reduced ? share : withDelay(delay, withSpring(share, { damping: 14, stiffness: 90, mass: 1 }));
  }, [share, delay, reduced, t]);
  const fill = useAnimatedStyle(() => ({ width: `${t.value * 100}%` }));
  return (
    <View style={{ height, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden' }}>
      <Animated.View style={[{ height: '100%', backgroundColor: color, borderRightWidth: share > 0 && share < 1 ? 2 : 0, borderColor: theme.colors.border }, fill]} />
    </View>
  );
}
