import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export interface CardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Hard shadow offset in px (0 = flat). */
  lift?: number;
  tint?: string;
  padded?: boolean;
  onPress?: () => void;
  accessibilityLabel?: string;
}

export function Card({ children, style, lift = 4, tint, padded = true, onPress, accessibilityLabel }: CardProps) {
  const { theme } = useTheme();
  const base: ViewStyle = {
    backgroundColor: tint ?? theme.colors.surface,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: theme.colors.border,
    padding: padded ? 16 : 0,
    boxShadow: lift ? `${lift}px ${lift}px 0px ${theme.colors.shadow}` : undefined,
  };
  if (!onPress) return <View style={[base, style]}>{children}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed, hovered }: any) => [
        base,
        {
          transform: [{ translateX: pressed ? lift : hovered ? -1 : 0 }, { translateY: pressed ? lift : hovered ? -1 : 0 }],
          boxShadow: pressed ? undefined : `${lift + (hovered ? 1 : 0)}px ${lift + (hovered ? 1 : 0)}px 0px ${theme.colors.shadow}`,
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}
