/** "Pausar y bloquear": app, chat, games, one friend or one chat. Each button applies right away (no "Guardar"). */
import { Lock, LockOpen, Pause, Play } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, Button, Card, SectionTitle, Text, useToast } from '@/components/ui';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { useChildRooms, useFriends, useUpdateChildSettings } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildSettings, ChildWithSettings, Room } from '@/lib/api-types';

type ListKey = 'blockedRoomIds' | 'blockedFriendIds';
type FlagKey = 'appBlocked' | 'chatBlocked' | 'gamesBlocked';

/** Name of a chat for the adult: a one-on-one chat is called like the other kid. */
export const roomTitle = (room: Room, childId: string) => (room.kind === 'direct' ? (room.members.find((m) => m.id !== childId)?.displayName ?? room.name) : room.name);

export function useBlockActions(child: ChildWithSettings) {
  const toast = useToast();
  const update = useUpdateChildSettings(child.id);
  const apply = (patch: Partial<ChildSettings>, done: string) =>
    update.mutate(patch, { onSuccess: () => toast.success(done), onError: (e) => toast.error('No se pudo cambiar', errorMessage(e)) });
  return {
    busy: update.isPending,
    setFlag: (key: FlagKey, on: boolean, done: string) => apply({ [key]: on }, done),
    toggleIn: (key: ListKey, id: string, name: string) => {
      const list = child.settings[key] ?? [];
      const on = list.includes(id);
      apply({ [key]: on ? list.filter((x) => x !== id) : [...list, id] }, on ? `${name}: desbloqueado` : `${name}: bloqueado`);
    },
  };
}

export function BlockButton({ blocked, name, disabled, onPress }: { blocked: boolean; name: string; disabled: boolean; onPress: () => void }) {
  return (
    <Button
      label={blocked ? 'Desbloquear' : 'Bloquear'}
      icon={blocked ? LockOpen : Lock}
      size="sm"
      variant={blocked ? 'mint' : 'secondary'}
      disabled={disabled}
      onPress={onPress}
      accessibilityLabel={`${blocked ? 'Desbloquear' : 'Bloquear'} ${name}`}
    />
  );
}

function Row({ left, title, detail, badge, action }: { left?: ReactNode; title: string; detail?: string; badge?: string | null; action: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {left}
      <View style={{ flex: 1, gap: 4, alignItems: 'flex-start' }}>
        <Text variant="bodyBold">{title}</Text>
        {!!detail && (
          <Text variant="small" muted>
            {detail}
          </Text>
        )}
        {!!badge && <Badge label={badge} tone="danger" />}
      </View>
      {action}
    </View>
  );
}

const FLAGS: { key: FlagKey; title: string; detail: string; off: string; on: string }[] = [
  { key: 'appBlocked', title: 'Toda la app', detail: 'Verá una pantalla de pausa. No podrá usar nada más de Pandi.', off: 'App pausada', on: 'App reactivada' },
  { key: 'chatBlocked', title: 'El chat', detail: 'Sin mensajes ni llamadas con sus amigos.', off: 'Chat pausado', on: 'Chat reactivado' },
  { key: 'gamesBlocked', title: 'Los juegos', detail: 'Arcade, Taller, Mundo, mascotas, tiendita y recomendaciones. Aprender sigue disponible.', off: 'Juegos pausados', on: 'Juegos reactivados' },
];

export function BlocksCard({ child }: { child: ChildWithSettings }) {
  const s = child.settings;
  const { busy, setFlag, toggleIn } = useBlockActions(child);
  const friends = useFriends(child.id);
  const rooms = useChildRooms(child.id);
  const chats = rooms.data?.filter((r) => !r.family) ?? [];
  return (
    <Card>
      <View style={{ gap: 16 }}>
        <SectionTitle title="Pausar y bloquear" subtitle="Se aplica al instante. El botón de ayuda y los chats y llamadas con su familia siempre funcionan." />
        {FLAGS.map((f) => {
          const on = !!s[f.key];
          return (
            <Row
              key={f.key}
              title={f.title}
              detail={f.detail}
              badge={on ? 'En pausa' : null}
              action={
                <Button
                  label={on ? 'Reactivar' : 'Pausar'}
                  icon={on ? Play : Pause}
                  size="sm"
                  variant={on ? 'mint' : 'secondary'}
                  disabled={busy}
                  onPress={() => setFlag(f.key, !on, on ? f.on : f.off)}
                  accessibilityLabel={`${on ? 'Reactivar' : 'Pausar'}: ${f.title}`}
                />
              }
            />
          );
        })}

        <SectionTitle title="Amigos" subtitle="Corta los mensajes y llamadas entre los dos, sin eliminar la amistad. En los grupos que comparten con más amigos se seguirán viendo: si quieres, bloquea también ese chat." />
        {!friends.data?.length && <Text muted>{friends.isLoading ? 'Cargando…' : 'Sin amigos todavía.'}</Text>}
        {friends.data?.map((f) => {
          const on = !!s.blockedFriendIds?.includes(f.user.id);
          return (
            <Row
              key={f.friendshipId}
              left={<Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={36} />}
              title={f.user.displayName}
              badge={on ? 'Bloqueado' : null}
              action={<BlockButton blocked={on} name={f.user.displayName} disabled={busy} onPress={() => toggleIn('blockedFriendIds', f.user.id, f.user.displayName)} />}
            />
          );
        })}

        <SectionTitle title="Chats" subtitle="No podrá leer, escribir ni llamar en ese chat" />
        {!chats.length && <Text muted>{rooms.isLoading ? 'Cargando…' : 'Aún no está en ninguna sala.'}</Text>}
        {chats.map((r) => {
          const on = !!s.blockedRoomIds?.includes(r.id);
          const name = roomTitle(r, child.id);
          return (
            <Row
              key={r.id}
              left={<RoomIcon room={r} size={36} />}
              title={name}
              detail={r.kind === 'group' ? 'Grupo' : 'Chat de a dos'}
              badge={on ? 'Bloqueado' : null}
              action={<BlockButton blocked={on} name={`el chat ${name}`} disabled={busy} onPress={() => toggleIn('blockedRoomIds', r.id, name)} />}
            />
          );
        })}
      </View>
    </Card>
  );
}
