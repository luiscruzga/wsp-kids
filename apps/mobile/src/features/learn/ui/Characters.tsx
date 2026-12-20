/** Original characters for "Aventura": SVG blob monsters and the kid's hero. */
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, Path } from 'react-native-svg';

import { Avatar, Text } from '@/components/ui';
import { palette } from '@/theme/tokens';

export const HATS: { id: string; emoji: string; label: string; price: number }[] = [
  { id: 'cap', emoji: '🧢', label: 'Jockey', price: 30 },
  { id: 'bow', emoji: '🎀', label: 'Rosita', price: 30 },
  { id: 'cowboy', emoji: '🤠', label: 'Vaquero', price: 60 },
  { id: 'grad', emoji: '🎓', label: 'Birrete', price: 80 },
  { id: 'tophat', emoji: '🎩', label: 'Sombrero de copa', price: 100 },
  { id: 'crown', emoji: '👑', label: 'Corona', price: 200 },
];

export const HERO_COLORS: { id: string; color: string; label: string; price: number }[] = [
  { id: 'tangerine', color: palette.tangerine, label: 'Mandarina', price: 0 },
  { id: 'sky', color: palette.sky, label: 'Cielo', price: 20 },
  { id: 'mint', color: palette.mint, label: 'Menta', price: 20 },
  { id: 'bubblegum', color: palette.bubblegum, label: 'Chicle', price: 40 },
  { id: 'grape', color: palette.grape, label: 'Uva', price: 40 },
  { id: 'lime', color: palette.lime, label: 'Limón', price: 60 },
];

export function Monster({ color, badge, size = 140, boss, hurt, defeated }: { color: string; badge: string; size?: number; boss?: boolean; hurt?: number; defeated?: boolean }) {
  const reduced = useReducedMotion();
  const bob = useSharedValue(0);
  const shake = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    bob.value = withRepeat(withSequence(withTiming(1, { duration: 900 }), withTiming(0, { duration: 900 })), -1);
  }, [bob, reduced]);
  useEffect(() => {
    if (reduced || !hurt) return;
    shake.value = withSequence(withTiming(1, { duration: 60 }), withTiming(-1, { duration: 60 }), withTiming(1, { duration: 60 }), withTiming(0, { duration: 60 }));
  }, [hurt, reduced, shake]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateY: -bob.value * 6 }, { translateX: shake.value * 10 }, { scale: defeated ? 0.6 : 1 }],
    opacity: defeated ? 0.35 : 1,
  }));
  const s = size;
  return (
    <Animated.View style={[{ width: s, height: s * 1.05, alignItems: 'center' }, style]} accessibilityLabel="Monstruo">
      <Svg width={s} height={s} viewBox="0 0 100 100">
        <Path d="M50 8 C78 8 92 30 92 58 C92 82 78 94 50 94 C22 94 8 82 8 58 C8 30 22 8 50 8 Z" fill={color} stroke={palette.ink} strokeWidth={3} />
        {boss && <Path d="M18 30 L10 12 L28 22 Z M82 30 L90 12 L72 22 Z" fill={color} stroke={palette.ink} strokeWidth={3} strokeLinejoin="round" />}
        <Ellipse cx={36} cy={48} rx={9} ry={11} fill={palette.paper} stroke={palette.ink} strokeWidth={2.5} />
        <Ellipse cx={64} cy={48} rx={9} ry={11} fill={palette.paper} stroke={palette.ink} strokeWidth={2.5} />
        <Circle cx={defeated ? 36 : 38} cy={50} r={4.5} fill={palette.ink} />
        <Circle cx={defeated ? 64 : 66} cy={50} r={4.5} fill={palette.ink} />
        {defeated ? (
          <Path d="M38 74 Q50 66 62 74" stroke={palette.ink} strokeWidth={3} fill="none" strokeLinecap="round" />
        ) : (
          <Path d="M36 68 Q50 82 64 68" stroke={palette.ink} strokeWidth={3} fill={palette.ink} strokeLinecap="round" />
        )}
        {boss && !defeated && <Path d="M42 70 L45 75 L48 71 M52 71 L55 75 L58 70" stroke={palette.paper} strokeWidth={2} fill="none" />}
        <Ellipse cx={24} cy={62} rx={5} ry={3} fill={palette.bubblegum} opacity={0.6} />
        <Ellipse cx={76} cy={62} rx={5} ry={3} fill={palette.bubblegum} opacity={0.6} />
      </Svg>
      <Text style={{ position: 'absolute', top: -s * 0.08, fontSize: s * 0.26, lineHeight: s * 0.32 }}>{badge}</Text>
    </Animated.View>
  );
}

export function Hero({ avatarUrl, name, color, hat, size = 88 }: { avatarUrl?: string | null; name?: string | null; color?: string | null; hat?: string | null; size?: number }) {
  const hatEmoji = HATS.find((h) => h.id === hat)?.emoji;
  return (
    <View style={{ width: size, height: size + size * 0.25, alignItems: 'center', justifyContent: 'flex-end' }}>
      <View style={{ padding: 4, borderRadius: size, backgroundColor: color ?? palette.tangerine, borderWidth: 2, borderColor: palette.ink }}>
        {avatarUrl ? <Avatar uri={avatarUrl} name={name} size={size - 12} /> : <Text style={{ fontSize: size * 0.55, lineHeight: size * 0.7, width: size - 12, textAlign: 'center' }}>🦸</Text>}
      </View>
      {hatEmoji && <Text style={{ position: 'absolute', top: -size * 0.06, fontSize: size * 0.4, lineHeight: size * 0.48 }}>{hatEmoji}</Text>}
    </View>
  );
}
