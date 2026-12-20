/** Original "sticker" playing card: cream face, ink outline, candy suits; panda-dot back. */
import type { ReactNode } from 'react';
import { Pressable, View, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { cardName, rankLabel, rankOf, suitOf, SUIT_SYMBOLS, type CardId } from './deck';

export const SUIT_COLORS = [palette.danger, palette.tangerine, palette.grape, palette.ink] as const;
export const CARD_RATIO = 1.42;

export function SuitGlyph({ suit, size }: { suit: number; size: number }) {
  return <Text style={{ fontSize: size, lineHeight: size * 1.15, color: SUIT_COLORS[suit] }}>{SUIT_SYMBOLS[suit]}</Text>;
}

export interface CardViewProps {
  card: CardId;
  width: number;
  faceDown?: boolean;
  selected?: boolean;
  /** Visually lifted (playable). */
  lifted?: boolean;
  dim?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  label?: string;
  style?: StyleProp<ViewStyle>;
  /** Compact layout for stacked columns (rank + suit only on top strip). */
  compact?: boolean;
}

export function CardView({ card, width, faceDown, selected, lifted, dim, onPress, onLongPress, label, style, compact }: CardViewProps) {
  const { theme } = useTheme();
  const h = Math.round(width * CARD_RATIO);
  const r = Math.max(5, width * 0.12);
  const hidden = faceDown || card < 0;
  const shadow = theme.colors.shadow;
  const body = hidden ? (
    <View style={{ flex: 1, margin: Math.max(2, width * 0.06), borderRadius: r * 0.7, borderWidth: 1.5, borderColor: palette.cream, backgroundColor: palette.sky, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      <View style={{ position: 'absolute', top: '12%', left: '14%', width: width * 0.12, height: width * 0.12, borderRadius: width, backgroundColor: palette.sunshine }} />
      <View style={{ position: 'absolute', bottom: '14%', right: '16%', width: width * 0.12, height: width * 0.12, borderRadius: width, backgroundColor: palette.bubblegum }} />
      <Text style={{ fontSize: width * 0.38, lineHeight: width * 0.46 }}>🐼</Text>
    </View>
  ) : (
    (() => {
      const s = suitOf(card);
      const rk = rankOf(card);
      const col = SUIT_COLORS[s];
      const rankSize = Math.max(11, Math.round(width * (compact ? 0.36 : 0.3)));
      return (
        <View style={{ flex: 1, padding: Math.max(2, width * 0.06) }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 1 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: rankSize, lineHeight: rankSize * 1.1, color: col }}>{rankLabel(rk)}</Text>
            <Text style={{ fontSize: rankSize * 0.8, lineHeight: rankSize * 1.05, color: col }}>{SUIT_SYMBOLS[s]}</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {rk === 8 && !compact ? (
              <View style={{ alignItems: 'center' }}>
                <SuitGlyph suit={s} size={width * 0.42} />
                <Text style={{ fontSize: width * 0.16, lineHeight: width * 0.2 }}>✨</Text>
              </View>
            ) : (
              <SuitGlyph suit={s} size={width * (compact ? 0.42 : 0.5)} />
            )}
          </View>
        </View>
      );
    })()
  );
  const lift = lifted ? -Math.round(width * 0.16) : 0;
  const content = (
    <View
      style={[
        {
          width,
          height: h,
          borderRadius: r,
          borderWidth: selected ? 3 : 2,
          borderColor: selected ? palette.tangerine : palette.ink,
          backgroundColor: hidden ? palette.paper : palette.cream,
          boxShadow: `2px 2px 0px ${shadow}`,
          opacity: dim ? 0.55 : 1,
          transform: [{ translateY: lift }],
        },
        style,
      ]}
    >
      {body}
    </View>
  );
  if (!onPress && !onLongPress) {
    return (
      <View accessible accessibilityLabel={label ?? (hidden ? 'Carta boca abajo' : cardName(card))}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? (hidden ? 'Carta boca abajo' : cardName(card))}
      accessibilityState={{ selected, disabled: dim }}
      style={({ pressed }) => ({ transform: [{ translateY: pressed ? 2 : 0 }] })}
    >
      {content}
    </Pressable>
  );
}

/** Empty pile slot (dashed outline). */
export function CardSlot({ width, label, children, onPress, highlight }: { width: number; label: string; children?: ReactNode; onPress?: () => void; highlight?: boolean }) {
  const { theme } = useTheme();
  const inner = (
    <View
      style={{
        width,
        height: Math.round(width * CARD_RATIO),
        borderRadius: Math.max(5, width * 0.12),
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: highlight ? palette.tangerine : theme.colors.textMuted,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: highlight ? theme.colors.notice : 'transparent',
      }}
    >
      {children}
    </View>
  );
  if (!onPress) return inner;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      {inner}
    </Pressable>
  );
}
