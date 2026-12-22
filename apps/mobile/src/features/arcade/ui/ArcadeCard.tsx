/**
 * Chat card for an Arcade game (message kind 'arcade', "¡Juguemos!"): anyone in the chat opens the game right away,
 * and board games that sync over calls (Mesa) can also be played together in a video call of the same room.
 * "Pinta y Adivina" opens the call's "Dibuja y adivina", where everyone types the answer on their own phone.
 */
import { router } from 'expo-router';
import { Play, Video } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { TABLETOP_IDS } from '@/features/call/games/logic/mesa';
import type { Message } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';
import { gameById } from '../registry';

export function ArcadeCard({ message, mine, parentView }: { message: Message; mine: boolean; parentView?: boolean }) {
  const id = message.meta?.arcadeId;
  const def = gameById(id);
  const drawTogether = id === 'pinta-adivina';
  const together = !!id && (TABLETOP_IDS.includes(id) || drawTogether);
  const canPlay = !parentView;
  const color = def?.color ?? palette.sky;

  const play = () => router.push(def ? (`/app/arcade/${def.id}` as never) : ('/app/arcade' as never));
  const playTogether = () => router.push({ pathname: '/app/call/[id]', params: { id: message.roomId, kind: 'video', games: drawTogether ? 'dibujo' : '1' } });

  return (
    <View style={{ width: 240, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: color, borderBottomWidth: 2, borderColor: palette.ink }}>
        <Text style={{ fontSize: 36, lineHeight: 44 }}>{def?.emoji ?? '🕹️'}</Text>
        <View style={{ flex: 1 }}>
          <Text variant="tiny" color={palette.ink}>
            {mine ? 'INVITASTE A JUGAR' : '¡JUGUEMOS!'}
          </Text>
          <Text variant="h3" color={palette.ink} numberOfLines={1}>
            {def?.title ?? 'Arcade de Pandi'}
          </Text>
        </View>
      </View>
      <View style={{ padding: 12, gap: 8 }}>
        {!!def?.tagline && (
          <Text variant="small" color={palette.ink2} numberOfLines={2}>
            {def.tagline}
          </Text>
        )}
        {canPlay && <CardButton label="¡Jugar!" icon={Play} onPress={play} dark />}
        {canPlay && together && <CardButton label="Jugar juntos en llamada" icon={Video} onPress={playTogether} />}
      </View>
    </View>
  );
}

function CardButton({ label, icon: Icon, onPress, dark }: { label: string; icon: typeof Play; onPress: () => void; dark?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        gap: 6,
        alignItems: 'center',
        justifyContent: 'center',
        height: 38,
        borderRadius: radius.sm,
        borderWidth: 2,
        borderColor: palette.ink,
        backgroundColor: dark ? palette.ink : palette.mint,
        transform: [{ scale: pressed ? 0.96 : 1 }],
      })}
    >
      <Icon size={16} color={dark ? palette.cream : palette.ink} />
      <Text variant="bodyBold" color={dark ? palette.cream : palette.ink}>
        {label}
      </Text>
    </Pressable>
  );
}
