import { router } from 'expo-router';
import { Check, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, Card, EmptyState, Screen, SkeletonList, Text, TextField, useToast } from '@/components/ui';
import { post, useFriends } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Room } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, radius } from '@/theme/tokens';

const EMOJIS = ['🦄', '🎮', '🐶', '⚡', '🌈', '🍕', '🚀', '👾', '🌸', '🏆', '🐉', '⚽'];

export default function NewRoom() {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const friends = useFriends();
  const [selected, setSelected] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('🦄');
  const [color, setColor] = useState<string>(candy[1]);
  const [saving, setSaving] = useState(false);

  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const group = selected.length > 1;

  const create = async () => {
    if (!selected.length) return;
    setSaving(true);
    try {
      const room = await post<Room>('/v1/rooms', { memberIds: selected, name: group ? name.trim() || 'La pandilla' : undefined, emoji, color });
      router.replace(`/app/chats/${room.id}`);
    } catch (e) {
      toast.error('No se pudo crear', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen title="Nueva sala" subtitle="Solo aparecen amigos aprobados por tus papás" back maxWidth={720}>
      <Text variant="h3">¿Con quién?</Text>
      {friends.isLoading ? (
        <SkeletonList count={4} />
      ) : !friends.data?.length ? (
        <EmptyState emoji="🤝" title="Aún no tienes amigos aprobados" message="Comparte tu código de amistad con tus amigos para que sus papás y los tuyos los conecten." action={<Button label="Ver mi código" onPress={() => router.replace('/app/friends')} />} />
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
              </Pressable>
            );
          })}
        </View>
      )}

      {group && (
        <Card>
          <View style={{ gap: 14 }}>
            <TextField label="Nombre de la sala" placeholder="Ej: Los Bloxeros" value={name} onChangeText={setName} maxLength={40} />
            <Text variant="small">Emoji</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => setEmoji(e)} style={{ width: 46, height: 46, borderRadius: 14, borderWidth: 2, borderColor: emoji === e ? c.border : 'transparent', backgroundColor: emoji === e ? c.surfaceAlt : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 24 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
            <Text variant="small">Color</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {candy.map((col) => (
                <Pressable key={col} onPress={() => setColor(col)} accessibilityLabel={`Color ${col}`} style={{ width: 36, height: 36, borderRadius: 12, backgroundColor: col, borderWidth: color === col ? 3 : 2, borderColor: c.border, transform: [{ scale: color === col ? 1.12 : 1 }] }} />
              ))}
            </View>
          </View>
        </Card>
      )}

      <Button label={group ? 'Crear sala' : selected.length ? 'Abrir chat' : 'Elige al menos un amigo'} icon={Sparkles} size="lg" onPress={create} loading={saving} disabled={!selected.length} />
    </Screen>
  );
}
