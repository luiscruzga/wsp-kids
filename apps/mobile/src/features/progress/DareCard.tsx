/** Chat card for "Retar" (message kind 'challenge_card'): beat my score in a game. */
import { router } from 'expo-router';
import { Swords } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import type { Message } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { palette, radius } from '@/theme/tokens';
import { gameLabel } from './cosmetics';

export function DareCard({ message, mine, parentView }: { message: Message; mine: boolean; parentView?: boolean }) {
  const dare = message.meta?.dare;
  if (!dare) return null;
  const g = gameLabel(dare.kind, dare.gameId);
  const canPlay = !mine && !parentView && (dare.kind === 'arcade' || dare.kind === 'party' || dare.kind === 'learn');
  const go = () => {
    if (dare.kind === 'learn') router.push('/app/learn' as never);
    else router.push(`/app/arcade/${dare.gameId}` as never);
  };
  return (
    <View style={{ width: 230, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: palette.tangerine, borderBottomWidth: 2, borderColor: palette.ink }}>
        <Text style={{ fontSize: 34 }}>🏆</Text>
        <View style={{ flex: 1 }}>
          <Text variant="tiny" color={palette.ink}>
            {mine ? 'RETASTE A TU AMIGO' : '¡TE RETARON!'}
          </Text>
          <Text variant="h3" color={palette.ink} numberOfLines={1}>
            {g.emoji} {g.title}
          </Text>
        </View>
      </View>
      <View style={{ padding: 12, gap: 8 }}>
        <Text variant="bodyBold" color={palette.ink}>
          {mine ? `¿Podrá superar tus ${formatNumber(dare.score)} puntos?` : `¿Puedes superar ${formatNumber(dare.score)} puntos?`}
        </Text>
        {canPlay && (
          <Pressable
            onPress={go}
            accessibilityRole="button"
            accessibilityLabel={`Aceptar reto de ${g.title}`}
            style={({ pressed }) => ({ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 38, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.ink, transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            <Swords size={16} color={palette.cream} />
            <Text variant="bodyBold" color={palette.cream}>
              ¡Acepto el reto!
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}
