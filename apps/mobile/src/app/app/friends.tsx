import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Copy, MessageCircle, Share2 } from 'lucide-react-native';
import { Share, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Avatar, Button, Card, EmptyState, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { post, useFriends, useMe } from '@/hooks/queries';
import type { Room } from '@/lib/api-types';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export default function Friends() {
  const { theme } = useTheme();
  const toast = useToast();
  const me = useMe();
  const friends = useFriends();
  const code = me.data?.friendCode ?? '······';

  const share = async () => {
    const msg = `¡Hola! Mi código de amistad en Pandi es ${code}. Pídele a tu mamá o papá que lo agregue 💛`;
    try {
      await Share.share({ message: msg });
    } catch {
      await Clipboard.setStringAsync(code);
    }
  };

  const chat = async (userId: string) => {
    const room = await post<Room>('/v1/rooms', { memberIds: [userId] });
    router.push(`/app/chats/${room.id}`);
  };

  return (
    <Screen title="Amigos" subtitle="Tu pandilla aprobada por tus papás" maxWidth={820} refreshing={friends.isRefetching} onRefresh={() => friends.refetch()}>
      <Card tint={palette.sunshine} lift={6}>
        <View style={{ gap: 10, alignItems: 'center' }}>
          <Text variant="tiny" color={palette.ink}>
            TU CÓDIGO DE AMISTAD
          </Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {code.split('').map((ch, i) => (
              <Animated.View
                key={i}
                entering={FadeInDown.delay(i * 70).springify()}
                style={{ width: 44, height: 56, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', transform: [{ rotate: `${(i % 2 ? 1 : -1) * 3}deg` }] }}
              >
                <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 28, color: palette.ink }}>{ch}</Text>
              </Animated.View>
            ))}
          </View>
          <Text center color={palette.ink2}>
            Dale este código a tu amigo o amiga. Sus papás lo escriben en su panel y los tuyos lo aprueban. ¡Así nadie desconocido entra!
          </Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              label="Copiar"
              icon={Copy}
              variant="secondary"
              onPress={async () => {
                await Clipboard.setStringAsync(code);
                toast.success('Código copiado');
              }}
            />
            <Button label="Compartir" icon={Share2} onPress={share} />
          </View>
        </View>
      </Card>

      <Text variant="h2">Mis amigos ({friends.data?.length ?? 0})</Text>
      {friends.isLoading ? (
        <SkeletonList count={4} />
      ) : !friends.data?.length ? (
        <EmptyState emoji="🤝" title="Todavía no hay amigos" message="Cuando tus papás aprueben a alguien, aparecerá aquí." />
      ) : (
        <View style={{ gap: 10 }}>
          {friends.data.map((f, i) => (
            <Animated.View key={f.friendshipId} entering={FadeInDown.delay(i * 50)}>
              <Card lift={3}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={52} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold">{f.user.displayName}</Text>
                    <Text variant="small" muted>
                      Amigos desde {formatDate(f.since)}
                    </Text>
                  </View>
                  <Button label="Chatear" icon={MessageCircle} size="sm" onPress={() => chat(f.user.id)} />
                </View>
              </Card>
            </Animated.View>
          ))}
        </View>
      )}
      <View style={{ height: 1, backgroundColor: theme.colors.borderSoft }} />
    </Screen>
  );
}
