import * as Haptics from 'expo-haptics';
import type { LucideIcon } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type GestureResponderEvent, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { radius, type } from '@/theme/tokens';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'sunshine' | 'mint';

export interface ButtonProps {
  label?: string;
  children?: ReactNode;
  onPress?: (e: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  size?: 'sm' | 'md' | 'lg';
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/** Sticker button: ink outline + hard offset shadow that "presses in" on tap. */
export function Button({
  label,
  children,
  onPress,
  variant = 'primary',
  size = 'md',
  icon: Icon,
  iconRight: IconRight,
  loading,
  disabled,
  full,
  style,
  accessibilityLabel,
  testID,
}: ButtonProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [hover, setHover] = useState(false);
  const palette: Record<ButtonVariant, { bg: string; fg: string; border: string; shadow: boolean }> = {
    primary: { bg: c.primary, fg: c.onPrimary, border: c.border, shadow: true },
    secondary: { bg: c.surface, fg: c.text, border: c.border, shadow: true },
    ghost: { bg: 'transparent', fg: c.text, border: 'transparent', shadow: false },
    danger: { bg: c.danger, fg: '#FFFFFF', border: c.border, shadow: true },
    sunshine: { bg: '#FFC83D', fg: '#1E1B2E', border: c.border, shadow: true },
    mint: { bg: c.success, fg: '#0D2B25', border: c.border, shadow: true },
  };
  const p = palette[variant];
  const h = size === 'sm' ? 38 : size === 'lg' ? 58 : 48;
  const off = size === 'sm' ? 2 : 4;
  const iconSize = size === 'sm' ? 16 : size === 'lg' ? 22 : 19;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!isDisabled, busy: !!loading }}
      disabled={isDisabled}
      onHoverIn={() => setHover(true)}
      onHoverOut={() => setHover(false)}
      onPress={(e) => {
        if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
        onPress?.(e);
      }}
      style={[full && { alignSelf: 'stretch' }, style]}
    >
      {({ pressed }) => {
        const lift = p.shadow ? (pressed ? 0 : hover ? off + 1 : off) : 0;
        return (
          <View
            style={[
              styles.base,
              {
                height: h,
                paddingHorizontal: size === 'sm' ? 14 : 20,
                backgroundColor: variant === 'ghost' && (pressed || hover) ? c.surfaceAlt : p.bg,
                borderColor: p.border,
                borderWidth: variant === 'ghost' ? 0 : 2,
                opacity: isDisabled ? 0.55 : 1,
                transform: [{ translateX: p.shadow ? off - lift : 0 }, { translateY: p.shadow ? off - lift : 0 }],
                boxShadow: lift ? `${lift}px ${lift}px 0px ${c.shadow}` : undefined,
              },
            ]}
          >
            {loading ? (
              <ActivityIndicator color={p.fg} />
            ) : (
              <>
                {Icon && <Icon size={iconSize} color={p.fg} strokeWidth={2.5} />}
                {label ? (
                  <Text style={[size === 'sm' ? type.small : type.bodyBold, { color: p.fg }]} numberOfLines={1}>
                    {label}
                  </Text>
                ) : (
                  children
                )}
                {IconRight && <IconRight size={iconSize} color={p.fg} strokeWidth={2.5} />}
              </>
            )}
          </View>
        );
      }}
    </Pressable>
  );
}

export function IconButton({
  icon: Icon,
  onPress,
  label,
  size = 44,
  variant = 'secondary',
  badge,
  color,
  style,
}: {
  icon: LucideIcon;
  onPress?: (e: GestureResponderEvent) => void;
  label: string;
  size?: number;
  variant?: 'secondary' | 'ghost' | 'primary';
  badge?: number;
  color?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = variant === 'primary' ? c.primary : variant === 'ghost' ? 'transparent' : c.surface;
  const fg = color ?? (variant === 'primary' ? c.onPrimary : c.text);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed, hovered }: any) => [
        {
          width: size,
          height: size,
          borderRadius: radius.md,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: variant === 'ghost' && (pressed || hovered) ? c.surfaceAlt : bg,
          borderWidth: variant === 'ghost' ? 0 : 2,
          borderColor: c.border,
          transform: [{ scale: pressed ? 0.92 : 1 }],
        },
        style,
      ]}
    >
      <Icon size={Math.round(size * 0.46)} color={fg} strokeWidth={2.4} />
      {!!badge && badge > 0 && (
        <View style={[styles.badge, { backgroundColor: c.danger, borderColor: c.bg }]}>
          <Text variant="tiny" color="#fff">
            {badge > 99 ? '99+' : badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  badge: {
    position: 'absolute',
    top: -6,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 4,
    borderRadius: 10,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
