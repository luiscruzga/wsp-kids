/** Small progress visuals: level badge, XP bar, framed avatar, reward chip. */
import { Lock } from 'lucide-react-native';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Avatar, Text } from '@/components/ui';
import type { RewardDef } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { FRAME_STYLES, levelColor, rewardKindLabel } from './cosmetics';

/** Sticker-style level badge. `xs` fits next to a name in lists. */
export function LevelBadge({ level, size = 'sm', style }: { level: number; size?: 'xs' | 'sm' | 'md' | 'lg'; style?: StyleProp<ViewStyle> }) {
  const { theme } = useTheme();
  const dims = { xs: { h: 18, f: 11, px: 5, b: 1.5 }, sm: { h: 24, f: 13, px: 7, b: 2 }, md: { h: 36, f: 18, px: 10, b: 2 }, lg: { h: 64, f: 32, px: 14, b: 3 } }[size];
  return (
    <View
      accessibilityLabel={`Nivel ${level}`}
      style={[
        {
          minWidth: dims.h,
          height: dims.h,
          paddingHorizontal: dims.px,
          borderRadius: size === 'lg' ? radius.lg : radius.sm,
          borderWidth: dims.b,
          borderColor: palette.ink,
          backgroundColor: levelColor(level),
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 2,
          boxShadow: size === 'xs' ? undefined : `${size === 'lg' ? 4 : 2}px ${size === 'lg' ? 4 : 2}px 0px ${theme.colors.shadow}`,
          transform: [{ rotate: size === 'lg' ? '-4deg' : '0deg' }],
        },
        style,
      ]}
    >
      {size !== 'xs' && <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: dims.f * 0.62, color: palette.ink }}>NV</Text>}
      <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: dims.f, lineHeight: dims.f * 1.15, color: palette.ink }}>{level}</Text>
    </View>
  );
}

/** Chunky XP bar with hard shadow. */
export function XpBar({ value, max, color = palette.sunshine, height = 18, label }: { value: number; max: number; color?: string; height?: number; label?: string }) {
  const { theme } = useTheme();
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 1;
  return (
    <View style={{ gap: 4 }}>
      <View
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: Math.max(1, max), now: Math.min(value, max) }}
        style={{ height, borderRadius: height, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, overflow: 'hidden', boxShadow: `2px 2px 0px ${theme.colors.shadow}` }}
      >
        <View style={{ width: `${pct * 100}%`, height: '100%', backgroundColor: color, borderRightWidth: pct > 0 && pct < 1 ? 2 : 0, borderColor: theme.colors.border }} />
      </View>
      {label !== undefined && (
        <Text variant="tiny" muted>
          {label}
        </Text>
      )}
    </View>
  );
}

export const xpLabel = (into: number, need: number) => (need > 0 ? `${formatNumber(into)} / ${formatNumber(need)} XP` : '¡Nivel máximo! 👑');

/** Avatar with the equipped frame (colored ring blocks + corner emoji) and optional level badge. */
export function FramedAvatar({ uri, name, frame, size = 64, level }: { uri?: string | null; name?: string | null; frame?: string | null; size?: number; level?: number | null }) {
  const f = frame ? FRAME_STYLES[frame] : undefined;
  const pad = f ? Math.max(4, Math.round(size * 0.08)) : 0;
  const outer = size + pad * 2;
  return (
    <View style={{ width: outer, height: outer }}>
      {f && (
        <View
          style={{
            position: 'absolute',
            inset: 0,
            borderRadius: Math.round(outer / 3),
            borderWidth: 2,
            borderColor: palette.ink,
            overflow: 'hidden',
            flexDirection: 'row',
          }}
        >
          {f.colors.map((c, i) => (
            <View key={i} style={{ flex: 1, backgroundColor: c }} />
          ))}
        </View>
      )}
      <View style={{ position: 'absolute', left: pad, top: pad }}>
        <Avatar uri={uri} name={name} size={size} />
      </View>
      {f && <Text style={{ position: 'absolute', right: -4, top: -6, fontSize: Math.max(14, size * 0.28) }}>{f.emoji}</Text>}
      {level ? <LevelBadge level={level} size={size >= 80 ? 'sm' : 'xs'} style={{ position: 'absolute', left: -4, bottom: -4 }} /> : null}
    </View>
  );
}

/** A reward of the road (emoji tile + name + kind). */
export function RewardChip({ reward, locked, compact }: { reward: RewardDef; locked?: boolean; compact?: boolean }) {
  const { theme } = useTheme();
  const tint = reward.kind === 'chest' ? palette.sunshine : reward.kind === 'avatar' ? palette.sky : reward.kind === 'sticker_pack' ? palette.bubblegum : reward.kind === 'wallpaper' ? palette.mint : reward.kind === 'skin' ? palette.grape : reward.kind === 'title' ? palette.tangerine : palette.lime;
  return (
    <View
      style={{
        flexDirection: compact ? 'column' : 'row',
        alignItems: 'center',
        gap: compact ? 2 : 8,
        padding: compact ? 6 : 8,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: locked ? theme.colors.surfaceAlt : tint,
        opacity: locked ? 0.85 : 1,
        width: compact ? 92 : undefined,
      }}
    >
      <View style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 26 }}>{reward.emoji}</Text>
        {locked && (
          <View style={{ position: 'absolute', right: -4, bottom: -4, backgroundColor: theme.colors.surface, borderRadius: 10, borderWidth: 1.5, borderColor: theme.colors.border, padding: 2 }}>
            <Lock size={10} color={theme.colors.text} strokeWidth={3} />
          </View>
        )}
      </View>
      <View style={{ flexShrink: 1, alignItems: compact ? 'center' : 'flex-start' }}>
        <Text variant="tiny" numberOfLines={2} center={compact} color={locked ? theme.colors.text : palette.ink} style={{ fontFamily: 'Nunito_800ExtraBold' }}>
          {reward.name}
        </Text>
        {!compact && (
          <Text variant="tiny" color={locked ? theme.colors.textMuted : palette.ink2}>
            {rewardKindLabel[reward.kind]}
          </Text>
        )}
      </View>
    </View>
  );
}

/** Tiny lock tag for locked options in pickers ("🔒 Nv 12"). */
export function LockTag({ level }: { level: number }) {
  return (
    <View style={{ position: 'absolute', right: 2, top: 2, flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: palette.ink, borderRadius: 8, paddingHorizontal: 4, paddingVertical: 1 }} pointerEvents="none">
      <Lock size={9} color={palette.cream} strokeWidth={3} />
      <Text style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: 9, color: palette.cream }}>Nv {level}</Text>
    </View>
  );
}
