import { router } from 'expo-router';
import { Check, Pencil, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Card, EmptyState, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { post, useFriends, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Friend, Room } from '@/lib/api-types';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { FamilyGroupCard } from '@/features/family/FamilyGroupCard';
import { IconPicker } from '@/features/rooms/IconPicker';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, radius } from '@/theme/tokens';

const EMOJIS = ['🦄', '🎮', '👾', '😂', '🗿', '🔥', '🌈', '🍕', '🚀', '🏆', '🐉', '⚽'];

export default function NewRoom() {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const kidFriends = useFriends();
  const blocks = useKidBlocks();
  // adults: one-on-one chats with each of their kids (GET /v1/friends needs childId for them)
  const friends = isKid
    ? { isLoading: kidFriends.isLoading, data: kidFriends.data?.filter((f) => f.family || !blocks.friend(f.user.id)) }
    : { isLoading: me.isLoading, data: (me.data?.children ?? []).map((k): Friend => ({ friendshipId: k.id, user: k, since: k.createdAt, family: true })) };
  const canGroup = isKid && me.data?.settings?.canCreateRooms !== false;
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🦄');
  const [iconUrl, setIconUrl] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [color, setColor] = useState<string>(candy[1]);
  const [saving, setSaving] = useState(false);

  const familyIds = new Set(friends.data?.filter((f) => f.family).map((f) => f.user.id));
  // family chats are one-on-one: picking a family member (or not being able to make groups) replaces the selection
  const toggle = (id: string) =>
    setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : !canGroup || familyIds.has(id) || s.some((x) => familyIds.has(x)) ? [id] : [...s, id]));
  const group = selected.length > 1;

  const create = async () => {
    if (!selected.length) return;
    setSaving(true);
    const body = { memberIds: selected, name: group ? name.trim() || 'La pandilla' : undefined, emoji, color, ...(group && iconUrl ? { iconUrl } : {}) };
    try {
      const room = await post<Room>('/v1/rooms', body);
      router.replace(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo crear', errorMessage(e));
    }
    setSaving(false);
  };

  return (
    <Screen
      title={isKid ? 'Nueva sala' : 'Nuevo chat'}
      subtitle={isKid ? 'Tu familia y tus amigos aprobados por tus papás' : 'Elige a uno de tus peques para escribirle o llamarlo'}
      back
      maxWidth={720}
    >
      <FamilyGroupCard />
      <Text variant="h3">¿Con quién?</Text>
      {friends.isLoading ? (
        <SkeletonList count={4} />
      ) : !friends.data?.length ? (
        isKid ? (
          <EmptyState emoji="🤝" title="Aún no tienes amigos aprobados" message="Comparte tu código de amistad con tus amigos para que sus papás y los tuyos los conecten." action={<Button label="Ver mi código" onPress={() => router.replace('/app/friends')} />} />
        ) : (
          <EmptyState emoji="👧🧒" title="Aún no tienes peques" message="Agrega a tu peque desde el panel para poder escribirle." action={<Button label="Ir al panel" onPress={() => router.replace('/app/parent')} />} />
        )
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {friends.data.map((f) => {
            const sel = selected.includes(f.user.id);
            return (
              <Pressable
                key={f.user.id}
                onPress={() => toggle(f.user.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: sel }}
                accessibilityLabel={f.user.displayName}
                style={({ pressed }) => ({
                  width: 104,
                  alignItems: 'center',
                  gap: 6,
                  padding: 10,
                  borderRadius: radius.lg,
                  borderWidth: 2,
                  borderColor: sel ? c.border : c.borderSoft,
                  backgroundColor: sel ? c.surfaceAlt : c.surface,
                  boxShadow: sel ? `3px 3px 0px ${c.shadow}` : undefined,
                  transform: [{ scale: pressed ? 0.95 : 1 }],
                })}
              >
                <View>
                  <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={56} />
                  {sel && (
                    <View style={{ position: 'absolute', right: -6, top: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: c.success, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                      <Check size={14} color="#0D2B25" strokeWidth={3} />
                    </View>
                  )}
                </View>
                <Text variant="small" numberOfLines={1}>
                  {f.user.displayName}
                </Text>
                {isKid && f.family && (
                  <Text variant="tiny" muted>
                    🏠 Familia
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      )}

      {group && (
        <Card>
          <View style={{ gap: 14 }}>
            <TextField label="Nombre de la sala" placeholder="Ej: Los Bloxeros" value={name} onChangeText={setName} maxLength={40} />
            <Text variant="small">Ícono</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel="Elegir ícono">
                <RoomIcon room={{ emoji, color, iconUrl }} size={72} />
                <View style={{ position: 'absolute', right: -6, bottom: -6, width: 26, height: 26, borderRadius: 13, backgroundColor: c.primary, borderWidth: 2, borderColor: c.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Pencil size={12} color="#fff" />
                </View>
              </Pressable>
              <View style={{ flex: 1, gap: 8 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {EMOJIS.map((e) => (
                    <Pressable
                      key={e}
                      onPress={() => {
                        setEmoji(e);
                        setIconUrl(null);
                      }}
                      accessibilityLabel={`Emoji ${e}`}
                      style={{ width: 40, height: 40, borderRadius: 12, borderWidth: 2, borderColor: !iconUrl && emoji === e ? c.border : 'transparent', backgroundColor: !iconUrl && emoji === e ? c.surfaceAlt : 'transparent', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <Text style={{ fontSize: 22 }}>{e}</Text>
                    </Pressable>
                  ))}
                </View>
                <Button label="Más íconos: juegos, memes, GIFs" size="sm" variant="secondary" onPress={() => setPickerOpen(true)} />
              </View>
            </View>
            <IconPicker
              visible={pickerOpen}
              onClose={() => setPickerOpen(false)}
              value={{ emoji, iconUrl }}
              onChange={(v) => {
                if (v.emoji) setEmoji(v.emoji);
                setIconUrl(v.iconUrl);
              }}
            />
            <Text variant="small">Color</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {candy.map((col) => (
                <Pressable key={col} onPress={() => setColor(col)} accessibilityLabel={`Color ${col}`} style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: col, borderWidth: color === col ? 3 : 2, borderColor: c.border, transform: [{ scale: color === col ? 1.12 : 1 }] }} />
              ))}
            </View>
          </View>
        </Card>
      )}

      <Button label={group ? 'Crear sala' : selected.length ? 'Abrir chat' : isKid ? 'Elige al menos un amigo' : 'Elige a un peque'} icon={Sparkles} size="lg" onPress={create} loading={saving} disabled={!selected.length} />
    </Screen>
  );
}
