import { Check, ChevronDown, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';

import { useTheme } from '@/theme/ThemeProvider';
import { motion, radius } from '@/theme/tokens';
import { AppModal } from './AppModal';
import { Text } from './Text';

export function Switch({ value, onChange, label, description, disabled }: { value: boolean; onChange: (v: boolean) => void; label?: string; description?: string; disabled?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: withSpring(value ? 22 : 0, motion.spring) }] }));
  const control = (
    <View style={[styles.track, { backgroundColor: value ? c.success : c.borderSoft, borderColor: c.border, opacity: disabled ? 0.5 : 1 }]}>
      <Animated.View style={[styles.knob, { backgroundColor: c.surface, borderColor: c.border }, knob]} />
    </View>
  );
  return (
    <Pressable
      disabled={disabled}
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled }}
      accessibilityLabel={label}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      {label && (
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyBold">{label}</Text>
          {description && (
            <Text variant="small" muted>
              {description}
            </Text>
          )}
        </View>
      )}
      {control}
    </Pressable>
  );
}

export function Chip({
  label,
  selected,
  onPress,
  color,
  icon: Icon,
  small,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  color?: string;
  icon?: LucideIcon;
  small?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = selected ? (color ?? c.text) : (color ? color : c.surface);
  const fg = selected ? (color ? '#1E1B2E' : c.bg) : color ? '#1E1B2E' : c.text;
  const inner = (
    <View style={[styles.chip, { backgroundColor: bg, borderColor: c.border, paddingVertical: small ? 3 : 6, paddingHorizontal: small ? 8 : 12 }]}>
      {Icon && <Icon size={small ? 12 : 15} color={fg} strokeWidth={2.6} />}
      <Text variant={small ? 'tiny' : 'small'} color={fg}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }} style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.95 : 1 }] })}>
      {inner}
    </Pressable>
  );
}

export function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string; icon?: LucideIcon }[]; value: T; onChange: (v: T) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.segment, { borderColor: c.border, backgroundColor: c.surfaceAlt }]} accessibilityRole="tablist">
      {options.map((o) => {
        const sel = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: sel }}
            style={[styles.segmentItem, sel && { backgroundColor: c.surface, borderColor: c.border, borderWidth: 2, boxShadow: `2px 2px 0px ${c.shadow}` }]}
          >
            {o.icon && <o.icon size={16} color={c.text} strokeWidth={2.5} />}
            <Text variant="small" numberOfLines={1}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export interface SelectOption<T extends string> {
  value: T;
  label: string;
}

export function Select<T extends string>({
  label,
  value,
  options,
  onChange,
  placeholder = 'Todos',
  allowEmpty = true,
  style,
}: {
  label?: string;
  value: T | '';
  options: SelectOption<T>[];
  onChange: (v: T | '') => void;
  placeholder?: string;
  allowEmpty?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <View style={[{ gap: 6 }, style]}>
      {label && <Text variant="small">{label}</Text>}
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? ''}: ${current?.label ?? placeholder}`}
        style={[styles.select, { borderColor: c.border, backgroundColor: c.surface }]}
      >
        <Text style={{ flex: 1 }} numberOfLines={1} muted={!current}>
          {current?.label ?? placeholder}
        </Text>
        <ChevronDown size={18} color={c.textMuted} />
      </Pressable>
      <AppModal visible={open} onClose={() => setOpen(false)} title={label ?? 'Elegir'} maxWidth={380}>
        {[...(allowEmpty ? [{ value: '' as T | '', label: placeholder }] : []), ...options].map((o) => {
          const sel = o.value === value;
          return (
            <Pressable
              key={o.value || '__empty'}
              onPress={() => {
                onChange(o.value);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.option, { backgroundColor: sel ? c.surfaceAlt : pressed ? c.bgAlt : 'transparent', borderColor: sel ? c.border : 'transparent' }]}
            >
              <Text variant="bodyBold" style={{ flex: 1 }}>
                {o.label}
              </Text>
              {sel && <Check size={18} color={c.primary} strokeWidth={3} />}
            </Pressable>
          );
        })}
      </AppModal>
    </View>
  );
}

export function EmptyState({ emoji = '🫧', title, message, action }: { emoji?: string; title: string; message?: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', justifyContent: 'center', padding: 32, gap: 10 }}>
      <Text style={{ fontSize: 56, lineHeight: 64 }}>{emoji}</Text>
      <Text variant="h2" center>
        {title}
      </Text>
      {message && (
        <Text muted center style={{ maxWidth: 360 }}>
          {message}
        </Text>
      )}
      {action}
    </View>
  );
}

export function SectionTitle({ title, action, subtitle }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', columnGap: 12, rowGap: 6 }}>
      <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 180 }}>
        <Text variant="h2">{title}</Text>
        {subtitle && <Text muted>{subtitle}</Text>}
      </View>
      {action}
    </View>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'danger' | 'success' | 'warning' | 'info' }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = { neutral: c.surfaceAlt, danger: c.danger, success: c.success, warning: c.warning, info: c.info }[tone];
  const fg = tone === 'neutral' ? c.text : tone === 'danger' ? '#fff' : '#1E1B2E';
  return (
    <View style={{ backgroundColor: bg, borderColor: c.border, borderWidth: 1.5, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 2, alignSelf: 'flex-start' }}>
      <Text variant="tiny" color={fg}>
        {label}
      </Text>
    </View>
  );
}

/** Small delayed flag to avoid skeleton flashes on fast responses. */
export function useDelayed(flag: boolean, ms = 180) {
  const [v, setV] = useState(false);
  useEffect(() => {
    if (!flag) return setV(false);
    const t = setTimeout(() => setV(true), ms);
    return () => clearTimeout(t);
  }, [flag, ms]);
  return v;
}

const styles = StyleSheet.create({
  track: { width: 52, height: 30, borderRadius: 15, borderWidth: 2, padding: 2, justifyContent: 'center' },
  knob: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 2, borderRadius: radius.pill },
  segment: { flexDirection: 'row', borderWidth: 2, borderRadius: radius.md, padding: 3, gap: 3 },
  segmentItem: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 2, borderColor: 'transparent' },
  select: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 2, borderRadius: radius.md, paddingHorizontal: 14, height: 52 },
  option: { flexDirection: 'row', alignItems: 'center', padding: 12, borderRadius: radius.md, borderWidth: 2 },
});
