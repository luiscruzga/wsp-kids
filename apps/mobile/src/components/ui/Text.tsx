import { Text as RNText, type TextProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { type } from '@/theme/tokens';

export type TextVariant = keyof typeof type;

export interface AppTextProps extends TextProps {
  variant?: TextVariant;
  color?: string;
  muted?: boolean;
  center?: boolean;
}

export function Text({ variant = 'body', color, muted, center, style, ...rest }: AppTextProps) {
  const { theme } = useTheme();
  return (
    <RNText
      {...rest}
      style={[
        type[variant],
        { color: color ?? (muted ? theme.colors.textMuted : theme.colors.text) },
        center && { textAlign: 'center' },
        style,
      ]}
    />
  );
}
