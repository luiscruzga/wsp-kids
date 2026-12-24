import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { Copy, MessageCircle, Phone, Share2, Video } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Share, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Avatar, Button, Card, EmptyState, Screen, SkeletonList, Text, useToast } from '@/components/ui';
import { post, useFriends, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Room, User } from '@/lib/api-types';
import { activityText, isOnline, presenceLine, statusLine, usePresenceMap } from '@/features/presence/presence';
import { FriendProfileSheet } from '@/features/profile/FriendProfileSheet';
import { formatDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { UserLevelBadge } from '@/features/progress/UserLevelBadge';
import { FamilyGroupCard } from '@/features/family/FamilyGroupCard';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { useFamilyChat } from '@/features/family/useFamilyChat';

export default function Friends() {
  const { theme } = useTheme();
  const toast = useToast();
  const me = useMe();
  const friends = useFriends();
  const code = me.data?.friendCode ?? '······';
  const presence = usePresenceMap();
  const [profile, setProfile] = useState<User | null>(null);
  const familyChat = useFamilyChat();
  const blocks = useKidBlocks();
  const family = friends.data?.filter((f) => f.family) ?? [];
  const pals = friends.data?.filter((f) => !f.family) ?? [];

  const share = async () => {
    const msg = `¡Hola! Mi código de amistad en Pandi es ${code}. Pídele a tu mamá o papá que lo agregue 💛`;
    try {
      await Share.share({ message: msg });
    } catch {
      await Clipboard.setStringAsync(code);
    }
  };

  const chat = async (userId: string) => {
    try {
      const room = await post<Room>('/v1/rooms', { memberIds: [userId] });
      router.push(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo abrir el chat', errorMessage(e));
    }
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

      {family.length > 0 && (
        <>
          <Text variant="h2">Mi familia 🏠</Text>
          <FamilyGroupCard />
          <View style={{ gap: 10 }}>
            {family.map((f, i) => (
              <Animated.View key={f.friendshipId} entering={FadeInDown.delay(i * 50)}>
                <Card lift={3} tint={palette.mint}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <View style={{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={52} online={isOnline(f.user, presence.get(f.user.id))} />
                      <View style={{ flex: 1 }}>
                        <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
                          {f.user.displayName}
                        </Text>
                        <Text variant="tiny" color={palette.ink2} numberOfLines={1}>
                          Siempre puedes hablarle, a cualquier hora 💛
                        </Text>
                      </View>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button label="Chatear" icon={MessageCircle} size="sm" variant="secondary" loading={familyChat.busy === `${f.user.id}:chat`} onPress={() => familyChat.chat(f.user.id)} />
                      <Button label="Llamar" icon={Phone} size="sm" variant="secondary" loading={familyChat.busy === `${f.user.id}:voice`} onPress={() => familyChat.call(f.user.id, 'voice')} />
                      <Button label="Video" icon={Video} size="sm" loading={familyChat.busy === `${f.user.id}:video`} onPress={() => familyChat.call(f.user.id, 'video')} />
                    </View>
                  </View>
                </Card>
              </Animated.View>
            ))}
          </View>
        </>
      )}

      <Text variant="h2">Mis amigos ({pals.length})</Text>
      {friends.isLoading ? (
        <SkeletonList count={4} />
      ) : !pals.length ? (
        <EmptyState emoji="🤝" title="Todavía no hay amigos" message="Cuando tus papás aprueben a alguien, aparecerá aquí." />
      ) : (
        <View style={{ gap: 10 }}>
          {pals.map((f, i) => (
            <Animated.View key={f.friendshipId} entering={FadeInDown.delay(i * 50)}>
              <Card lift={3}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Pressable
                    onPress={() => setProfile(f.user)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ver perfil de ${f.user.displayName}`}
                    style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={52} online={isOnline(f.user, presence.get(f.user.id))} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text variant="bodyBold" style={{ flexShrink: 1 }}>{f.user.displayName}</Text>
                        <UserLevelBadge userId={f.user.id} />
                      </View>
                      {(() => {
                        const p = presence.get(f.user.id);
                        const act = activityText(p);
                        const status = statusLine(f.user.statusMessage);
                        return (
                          <>
                            {!!(act || status) && (
                              <Text variant="small" color={act ? theme.colors.primary : undefined} numberOfLines={1}>
                                {act ?? status}
                              </Text>
                            )}
                            <Text variant="tiny" muted numberOfLines={1}>
                              {act ? (status ?? `Amigos desde ${formatDate(f.since)}`) : presenceLine(f.user, p) || `Amigos desde ${formatDate(f.since)}`}
                            </Text>
                          </>
                        );
                      })()}
                    </View>
                  </Pressable>
                  <Button label={blocks.friend(f.user.id) ? 'En pausa' : 'Chatear'} icon={MessageCircle} size="sm" disabled={blocks.friend(f.user.id)} onPress={() => chat(f.user.id)} />
                </View>
              </Card>
            </Animated.View>
          ))}
        </View>
      )}
      <View style={{ height: 1, backgroundColor: theme.colors.borderSoft }} />
      <FriendProfileSheet visible={!!profile} user={profile} onClose={() => setProfile(null)} />
    </Screen>
  );
}
