import { router } from 'expo-router';
import { ArrowLeft, MessageCircle } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Button, Text, useToast } from '@/components/ui';
import { post, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Room, User } from '@/lib/api-types';
import { activityText, isOnline, presenceLine, statusExpiryText, statusLine, usePresenceMap } from '@/features/presence/presence';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

/** Card with a friend's (or any visible user's) name, status, bio and presence. */
export function ProfileDetails({ user }: { user: User }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const presence = usePresenceMap();
  const p = presence.get(user.id);
  const status = statusLine(user.statusMessage);
  const expiry = statusExpiryText(user.statusMessage);
  const act = activityText(p);
  const line = presenceLine(user, p);
  return (
    <View style={{ gap: 14, alignItems: 'center' }}>
      <View style={{ transform: [{ rotate: '-3deg' }] }}>
        <Avatar uri={user.avatarUrl} name={user.displayName} size={104} online={isOnline(user, p)} />
      </View>
      <View style={{ alignItems: 'center', gap: 2 }}>
        <Text variant="h2" center>
          {user.displayName}
        </Text>
        {!!user.username && (
          <Text variant="small" muted>
            @{user.username}
          </Text>
        )}
        {!!line && (
          <Text variant="small" color={act ? c.text : isOnline(user, p) ? c.success : c.textMuted} style={{ marginTop: 4 }}>
            {isOnline(user, p) && !act ? '🟢 ' : ''}
            {line}
          </Text>
        )}
      </View>
      {status && (
        <View
          style={{
            alignSelf: 'stretch',
            padding: 12,
            borderRadius: radius.lg,
            borderWidth: 2,
            borderColor: c.border,
            backgroundColor: palette.sunshine,
            transform: [{ rotate: '1deg' }],
          }}
        >
          <Text variant="tiny" color={palette.ink}>
            ESTADO
          </Text>
          <Text variant="bodyBold" color={palette.ink}>
            {status}
          </Text>
          {expiry && (
            <Text variant="tiny" color={palette.ink}>
              {expiry}
            </Text>
          )}
        </View>
      )}
      <View style={{ alignSelf: 'stretch', padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceAlt }}>
        <Text variant="tiny" muted>
          SOBRE MÍ
        </Text>
        <Text muted={!user.bio}>{user.bio || 'Todavía no escribe nada sobre sí.'}</Text>
      </View>
    </View>
  );
}

/**
 * Bottom sheet (phone) / dialog (wide) with a user's profile. With `members`, starts as a member list
 * (group chats) and opens a profile on tap.
 */
export function FriendProfileSheet({ user, members, visible, onClose, title }: { user?: User | null; members?: User[]; visible: boolean; onClose: () => void; title?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const me = useMe();
  const presence = usePresenceMap();
  const blocks = useKidBlocks();
  const [picked, setPicked] = useState<User | null>(null);
  const shown = picked ?? user ?? null;
  const isKid = me.data?.role === 'child';
  const canChat = isKid && shown && shown.id !== me.data?.id && shown.role === 'child' && !blocks.friend(shown.id);

  const close = () => {
    setPicked(null);
    onClose();
  };

  const chat = async (u: User) => {
    try {
      const room = await post<Room>('/v1/rooms', { memberIds: [u.id] });
      close();
      router.push(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo abrir el chat', errorMessage(e));
    }
  };

  const online = members ? members.filter((m) => isOnline(m, presence.get(m.id))).length : 0;

  return (
    <AppModal
      visible={visible}
      onClose={close}
      title={shown ? undefined : (title ?? 'Integrantes')}
      subtitle={!shown && members ? `${members.length} en la sala · ${online} en línea` : undefined}
      footer={
        shown && (members || canChat) ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {members && <Button label="Integrantes" icon={ArrowLeft} variant="secondary" onPress={() => setPicked(null)} style={{ flex: 1 }} />}
            {canChat && <Button label="Chatear" icon={MessageCircle} onPress={() => chat(shown)} style={{ flex: 1 }} />}
          </View>
        ) : undefined
      }
    >
      {shown ? (
        <ProfileDetails user={shown} />
      ) : (
        <View style={{ gap: 6 }}>
          {(members ?? []).map((m) => {
            const p = presence.get(m.id);
            const status = statusLine(m.statusMessage);
            const line = activityText(p) ?? status ?? presenceLine(m, p);
            return (
              <Pressable
                key={m.id}
                onPress={() => setPicked(m)}
                accessibilityRole="button"
                accessibilityLabel={`Ver perfil de ${m.displayName}`}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: pressed ? c.border : 'transparent', backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}
              >
                <Avatar uri={m.avatarUrl} name={m.displayName} size={44} online={isOnline(m, p)} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyBold" numberOfLines={1}>
                    {m.displayName}
                    {m.id === me.data?.id ? ' (tú)' : ''}
                  </Text>
                  {!!line && (
                    <Text variant="small" muted numberOfLines={1}>
                      {line}
                    </Text>
                  )}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </AppModal>
  );
}
