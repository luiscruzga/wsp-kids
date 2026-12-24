import { router } from 'expo-router';
import { MessageCirclePlus, Phone, Search, Video } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, AvatarStack, Button, EmptyState, SkeletonList, Text, TextField } from '@/components/ui';
import { SosButton } from '@/features/SosButton';
import { useMe, useRooms } from '@/hooks/queries';
import type { Room } from '@/lib/api-types';
import { formatChatStamp, formatNumber } from '@/lib/format';
import { buzzStyleOf } from '@/features/chat-extras/buzz-styles';
import { PLATFORMS } from '@/features/links/platforms';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { activityText, isOnline, statusLine, usePresenceMap } from '@/features/presence/presence';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

import { stickerPreview } from '@/features/stickers/catalog';
import { UserLevelBadge } from '@/features/progress/UserLevelBadge';

function preview(room: Room, meId?: string) {
  if (room.blocked) return '⏸️ En pausa por ahora';
  const m = room.lastMessage;
  if (!m) return 'Sala nueva · ¡saluda!';
  const who = m.sender?.id === meId ? 'Tú: ' : m.sender ? `${m.sender.displayName.split(' ')[0]}: ` : '';
  // chat extras
  if (m.deletedAt) return `${who}🚫 Mensaje eliminado`;
  if (m.kind === 'buzz') {
    const bs = buzzStyleOf(m.meta?.buzzStyle);
    return m.sender?.id === meId ? `${bs.emoji} ${bs.mine}` : `${bs.emoji} ¡${m.sender?.displayName.split(' ')[0] ?? 'Alguien'} ${bs.verb}!`;
  }
  if (m.kind === 'link') return `${who}🎬 ${m.meta?.link ? (m.meta.link.title ?? `Video de ${PLATFORMS[m.meta.link.platform].label}`) : m.body}`;
  if (m.kind === 'poll') return `${who}📊 ${m.body}`;
  if (m.kind === 'voice') return `${who}🎤 Audio`;
  if (m.kind === 'gif') return `${who}🎞️ GIF`;
  if (m.kind === 'announcement') return `${who}📢 ${m.body || 'Comunicado de voz'}`;
  if (m.kind === 'skin') return `${who}👕 Skin: ${m.body}`;
  if (m.kind === 'challenge_card') return `${who}🏆 ${m.body}`;
  if (m.kind === 'arcade') return `${who}🕹️ ${m.body}`;
  const body =
    m.kind === 'image' ? '📸 Foto' : m.kind === 'game' ? `🎮 ${m.meta?.game?.name ?? 'Juego'}` : m.kind === 'sticker' ? stickerPreview(m) : m.kind === 'parent_notice' ? '📣 Aviso de un adulto' : m.body;
  return `${who}${body}`;
}

function RoomRow({ room, meId, index }: { room: Room; meId?: string; index: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const others = room.members.filter((m) => m.id !== meId);
  const title = room.kind === 'direct' ? (others[0]?.displayName ?? room.name) : room.name;
  const presence = usePresenceMap();
  const friendPresence = room.kind === 'direct' ? presence.get(others[0]?.id) : undefined;
  const subLine = room.kind === 'direct' ? (activityText(friendPresence) ?? statusLine(others[0]?.statusMessage)) : null;
  return (
    <Animated.View entering={FadeInDown.delay(Math.min(index, 10) * 40).springify().damping(16).stiffness(220).mass(1)}>
      <Pressable
        onPress={() => router.push(`/app/chats/${room.id}`)}
        accessibilityRole="button"
        accessibilityLabel={`Abrir chat ${title}`}
        style={({ pressed, hovered }: any) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          marginHorizontal: 12,
          marginVertical: 4,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderColor: hovered || pressed ? c.border : 'transparent',
          backgroundColor: pressed ? c.surfaceAlt : hovered ? c.surface : 'transparent',
        })}
      >
        {room.kind === 'direct' ? (
          <Avatar uri={others[0]?.avatarUrl} name={others[0]?.displayName} size={54} online={isOnline(others[0], friendPresence)} />
        ) : (
          <View style={{ transform: [{ rotate: '-4deg' }] }}>
            <RoomIcon room={room} size={54} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="bodyBold" numberOfLines={1} style={{ flexShrink: 1 }}>
              {title}
            </Text>
            {room.family ? (
              <View style={{ paddingHorizontal: 6, borderRadius: 8, backgroundColor: c.success, borderWidth: 1.5, borderColor: c.border }}>
                <Text variant="tiny" color="#0D2B25">
                  🏠 FAMILIA
                </Text>
              </View>
            ) : (
              room.kind === 'direct' && others[0]?.role === 'child' && <UserLevelBadge userId={others[0]?.id} />
            )}
            <View style={{ flex: 1 }} />
            <Text variant="tiny" color={room.unreadCount ? c.primary : c.textMuted}>
              {formatChatStamp(room.lastMessage?.createdAt ?? room.updatedAt)}
            </Text>
          </View>
          {!!subLine && (
            <Text variant="tiny" color={friendPresence?.activity ? c.primary : c.textMuted} numberOfLines={1}>
              {subLine}
            </Text>
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {room.activeCall && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, borderRadius: 8, backgroundColor: c.success }}>
                {room.activeCall.kind === 'video' ? <Video size={11} color="#0D2B25" /> : <Phone size={11} color="#0D2B25" />}
                <Text variant="tiny" color="#0D2B25">
                  {room.activeCall.kind === 'video' ? 'EN VIDEOLLAMADA' : 'EN LLAMADA'}
                  {room.activeCall.participantCount > 1 ? ` · ${formatNumber(room.activeCall.participantCount)}` : ''}
                </Text>
              </View>
            )}
            <Text variant="small" muted={!room.unreadCount} numberOfLines={1} style={{ flex: 1 }}>
              {preview(room, meId)}
            </Text>
            {room.unreadCount > 0 && (
              <View style={{ minWidth: 24, height: 24, borderRadius: 12, paddingHorizontal: 6, backgroundColor: c.primary, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                <Text variant="tiny" color={c.onPrimary}>
                  {room.unreadCount}
                </Text>
              </View>
            )}
          </View>
          {room.kind === 'group' && others.length > 0 && (
            <View style={{ marginTop: 4 }}>
              <AvatarStack users={others} size={20} />
            </View>
          )}
        </View>
      </Pressable>
    </Animated.View>
  );
}

export default function Chats() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const rooms = useRooms();
  const [q, setQ] = useState('');
  const isKid = me.data?.role === 'child';
  // kids: friends (and family, one-on-one); adults: a chat with each of their kids
  const canCreate = !isKid || me.data?.settings?.canCreateRooms !== false || (me.data?.parents?.length ?? 0) > 0;

  const filtered = useMemo(() => {
    const list = rooms.data ?? [];
    const s = q.trim().toLowerCase();
    return s ? list.filter((r) => r.name.toLowerCase().includes(s) || r.members.some((m) => m.displayName.toLowerCase().includes(s))) : list;
  }, [rooms.data, q]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      <View style={{ paddingHorizontal: 16, paddingTop: 12, gap: 12, width: '100%', maxWidth: 860, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar uri={me.data?.avatarUrl} name={me.data?.displayName} size={46} />
          <View style={{ flex: 1 }}>
            <Text variant="small" muted>
              ¡Hola, {me.data?.displayName.split(' ')[0]}! 👋
            </Text>
            <Text variant="h1">Tus chats</Text>
          </View>
          {isKid && <SosButton compact />}
        </View>
        <TextField type="search" icon={Search} placeholder={isKid ? 'Buscar sala o amigo' : 'Buscar chat'} value={q} onChangeText={setQ} />
      </View>
      {rooms.isLoading ? (
        <SkeletonList count={7} avatar={54} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(r) => r.id}
          renderItem={({ item, index }) => <RoomRow room={item} meId={me.data?.id} index={index} />}
          contentContainerStyle={{ paddingVertical: 8, paddingBottom: 120, width: '100%', maxWidth: 860, alignSelf: 'center' }}
          refreshControl={<RefreshControl refreshing={rooms.isRefetching} onRefresh={() => void rooms.refetch()} tintColor={theme.colors.primary} />}
          ListEmptyComponent={
            <EmptyState
              emoji="🫧"
              title={q ? 'Nada por aquí' : 'Aún no tienes chats'}
              message={q ? 'Prueba con otro nombre.' : isKid ? 'Crea una sala con tus amigos aprobados o escríbele a tu familia.' : 'Escríbele o llama a tus peques. Ellos también pueden escribirte cuando quieran.'}
              action={canCreate && !q ? <Button label={isKid ? 'Crear sala' : 'Nuevo chat'} icon={MessageCirclePlus} onPress={() => router.push('/app/chats/new')} /> : undefined}
            />
          }
        />
      )}
      {canCreate && (
        <View style={{ position: 'absolute', right: 20, bottom: 20 }}>
          <Button label={isKid ? 'Nueva sala' : 'Nuevo chat'} icon={MessageCirclePlus} size="lg" onPress={() => router.push('/app/chats/new')} />
        </View>
      )}
    </View>
  );
}
