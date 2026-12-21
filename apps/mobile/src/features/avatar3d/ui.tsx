/** Small building blocks of the avatar creator and skin editor (sticker style). */
import { Check } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

import type { Option } from './catalog';
import { LockTag } from '@/features/progress/ui';

export function OptionGrid({ options, value, onChange, size = 72, lockLevel }: { options: Option[]; value: string; onChange: (id: string) => void; size?: number; /** progress: level that unlocks an option (null = free) */ lockLevel?: (id: string) => number | null }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const sel = o.id === value;
        const lock = sel ? null : (lockLevel?.(o.id) ?? null);
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            accessibilityRole="button"
            accessibilityState={{ selected: sel }}
            accessibilityLabel={lock ? `${o.label} (se desbloquea en el nivel ${lock})` : o.label}
            style={({ pressed }) => ({
              width: size,
              height: size + 10,
              borderRadius: radius.md,
              borderWidth: 2,
              borderColor: c.border,
              backgroundColor: sel ? palette.sunshine : c.surface,
              alignItems: 'center',
              justifyContent: 'center',
              gap: 2,
              boxShadow: sel ? `0px 0px 0px ${c.shadow}` : `3px 3px 0px ${c.shadow}`,
              transform: [{ translateX: sel || pressed ? 2 : 0 }, { translateY: sel || pressed ? 2 : 0 }],
            })}
          >
            <Text style={{ fontSize: size * 0.4, lineHeight: size * 0.5, opacity: lock ? 0.45 : 1 }}>{o.emoji}</Text>
            {!!lock && <LockTag level={lock} />}
            <Text variant="tiny" color={sel ? palette.ink : c.text} numberOfLines={1} style={{ paddingHorizontal: 2 }}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ColorRow({ colors, value, onChange, label, size = 34 }: { colors: string[]; value: string | undefined; onChange: (c: string) => void; label?: string; size?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label && <Text variant="small">{label}</Text>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {colors.map((col) => {
          const sel = value?.toLowerCase() === col.toLowerCase();
          return (
            <Pressable
              key={col}
              onPress={() => onChange(col)}
              accessibilityRole="button"
              accessibilityState={{ selected: sel }}
              accessibilityLabel={`Color ${col}`}
              style={({ pressed }) => ({
                width: size,
                height: size,
                borderRadius: size / 2,
                backgroundColor: col,
                borderWidth: sel ? 3 : 2,
                borderColor: theme.colors.border,
                alignItems: 'center',
                justifyContent: 'center',
                transform: [{ scale: pressed ? 0.9 : sel ? 1.08 : 1 }],
              })}
            >
              {sel && <Check size={size * 0.5} color={isLight(col) ? palette.ink : '#FFFFFF'} strokeWidth={3} />}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function isLight(hex: string) {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return r * 0.299 + g * 0.587 + b * 0.114 > 150;
}
