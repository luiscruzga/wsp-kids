/** Original colorful card: a candy block with a cream sticker. Each color has its own shape, so color isn't the only clue. */
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { colorOf, kindOf, PLUS2, PLUS4, REVERSE, SKIP, WILD, type Carta } from './logic';

export const COLORS = [palette.tangerine, palette.sunshine, palette.mint, palette.sky] as const;
export const COLOR_NAMES = ['naranjo', 'amarillo', 'verde', 'celeste'] as const;
export const SHAPES = ['●', '▲', '■', '★'] as const;
export const RATIO = 1.45;

export const kindLabel = (k: number) => (k < 10 ? String(k) : k === SKIP ? '✋' : k === REVERSE ? '🔄' : k === PLUS2 ? '+2' : k === PLUS4 ? '+4' : '🌈');
export function cartaName(c: Carta) {
  if (c < 0) return 'Carta boca abajo';
  const k = kindOf(c);
  if (k === WILD) return 'Arcoíris';
  if (k === PLUS4) return 'Arcoíris +4';
  return `${k < 10 ? k : k === SKIP ? 'Alto' : k === REVERSE ? 'Cambio de sentido' : 'Más 2'} ${COLOR_NAMES[colorOf(c)]}`;
}

export function CartaView({ card, width, lifted, dim, onPress, label }: { card: Carta; width: number; lifted?: boolean; dim?: boolean; onPress?: () => void; label?: string }) {
  const r = Math.max(4, width * 0.16);
  const k = card < 0 ? -1 : kindOf(card);
  const color = card < 0 ? palette.grape : colorOf(card) >= 0 ? COLORS[colorOf(card)] : palette.ink2;
  const big = width * 0.46;
  const small = Math.max(8, width * 0.22);
  const body = (
    <View
      style={{
        width,
        height: Math.round(width * RATIO),
        borderRadius: r,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: color,
        boxShadow: `2px 2px 0px ${palette.ink}`,
        transform: [{ translateY: lifted ? -Math.round(width * 0.16) : 0 }],
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {card >= 100 && (
        <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, flexDirection: 'row', flexWrap: 'wrap' }}>
          {COLORS.map((x) => (
            <View key={x} style={{ width: '50%', height: '50%', backgroundColor: x }} />
          ))}
        </View>
      )}
      <View style={{ width: width * 0.72, height: width * 0.72, borderRadius: width * 0.2, borderWidth: width > 40 ? 2 : 1, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: big, lineHeight: big * 1.25, color: palette.ink }}>{card < 0 ? '🐼' : kindLabel(k)}</Text>
      </View>
      {card >= 0 && card < 100 && (
        <>
          <Text style={{ position: 'absolute', left: width * 0.08, top: width * 0.02, fontSize: small, lineHeight: small * 1.3, color: palette.ink }}>{SHAPES[colorOf(card)]}</Text>
          <Text style={{ position: 'absolute', right: width * 0.08, bottom: width * 0.02, fontSize: small, lineHeight: small * 1.3, color: palette.ink }}>{SHAPES[colorOf(card)]}</Text>
        </>
      )}
      {/* a veil instead of opacity: overlapping cards must not show through */}
      {dim && <View style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: palette.cream, opacity: 0.55 }} />}
    </View>
  );
  if (!onPress)
    return (
      <View accessible accessibilityLabel={label ?? cartaName(card)}>
        {body}
      </View>
    );
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? cartaName(card)}>
      {body}
    </Pressable>
  );
}
