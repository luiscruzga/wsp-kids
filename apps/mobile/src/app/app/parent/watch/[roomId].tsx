/**
 * Incognito room view for parents: read-only, not listed as a member, doesn't mark messages
 * as read. Parents can listen to an active call (hidden participant) or post an adult notice.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, EyeOff, Headphones, Megaphone } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MessageList } from '@/components/chat/MessageList';
import { NOTICE_TEXT } from '@/components/chat/MessageBubble';
import { AppModal, AvatarStack, Button, Chip, IconButton, Text, TextField, useToast } from '@/components/ui';
import { useQueries, useQueryClient } from '@tanstack/react-query';

import { get, post, useChildren, useMessages } from '@/hooks/queries';
import type { Room } from '@/lib/api-types';
import { errorMessage } from '@/lib/api';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';

const PRESETS = [
  { value: 'no_bad_words', label: '🙊 Sin malas palabras' },
  { value: 'mature_topic', label: '🔞 Tema de grandes' },
  { value: 'be_kind', label: '🤝 Respeto' },
  { value: 'personal_info', label: '🔒 Datos personales' },
  { value: 'bedtime', label: '🌙 A dormir' },
  { value: 'custom', label: '✏️ Escribir' },
] as const;

/** There's no parent "room detail" endpoint: find the room among the children's rooms (cached). */
function useRoomForParent(roomId: string) {
  const children = useChildren();
  const results = useQueries({
    queries: (children.data ?? []).map((c) => ({
      queryKey: ['parent', 'child-rooms', c.id],
      queryFn: async () => (await get<{ items: Room[] }>(`/v1/parent/children/${c.id}/rooms`)).items,
      refetchInterval: 10_000,
    })),
  });
  const room = results.flatMap((r) => r.data ?? []).find((r) => r.id === roomId);
  return { data: room };
}

export default function WatchRoom() {
  const { roomId } = useLocalSearchParams<{ roomId: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const qc = useQueryClient();
  const room = useRoomForParent(roomId);
  const msgs = useMessages(roomId, { parent: true });
  const [notice, setNotice] = useState(false);
  const [preset, setPreset] = useState<(typeof PRESETS)[number]['value']>('no_bad_words');
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const sendNotice = async () => {
    setSending(true);
    const body = { preset, text: preset === 'custom' ? text.trim() : undefined };
    try {
      await post(`/v1/parent/rooms/${roomId}/notice`, body);
      toast.success('Aviso enviado a la sala 📣');
      setNotice(false);
      setText('');
      msgs.poll();
      qc.invalidateQueries({ queryKey: ['parent'] });
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    }
    setSending(false);
  };

  const r = room.data;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: theme.colors.surface, borderBottomWidth: 2, borderBottomColor: theme.colors.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
          <IconButton icon={ArrowLeft} label="Volver" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/app/parent'))} />
          {r ? <RoomIcon room={r} size={40} /> : <Text style={{ fontSize: 26 }}>💬</Text>}
          <View style={{ flex: 1 }}>
            <Text variant="h3" numberOfLines={1}>
              {r?.name ?? 'Sala'}
            </Text>
            {r && <AvatarStack users={r.members} size={18} max={6} />}
          </View>
          {r?.activeCall && <Button label="Escuchar" icon={Headphones} size="sm" variant="mint" onPress={() => router.push({ pathname: '/app/call/[id]', params: { id: roomId, listen: r.activeCall!.id } })} />}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 6, backgroundColor: palette.grape, borderTopWidth: 2, borderTopColor: theme.colors.border }}>
          <EyeOff size={15} color="#fff" />
          <Text variant="small" color="#fff">
            Modo incógnito: los peques no te ven ni saben que estás leyendo
          </Text>
        </View>
      </View>
      <View style={{ flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
        <MessageList messages={msgs.messages} loading={msgs.isLoading} onLoadOlder={msgs.loadOlder} parentView />
      </View>
      <View style={{ padding: 12, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 2, borderTopColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
        <Button label="Enviar un aviso a la sala" icon={Megaphone} variant="sunshine" onPress={() => setNotice(true)} full />
      </View>
      <AppModal visible={notice} onClose={() => setNotice(false)} title="Aviso de un adulto" subtitle="Aparecerá destacado para todos en la sala, sin mostrar tu nombre." maxWidth={480}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PRESETS.map((p) => (
            <Chip key={p.value} label={p.label} selected={preset === p.value} onPress={() => setPreset(p.value)} />
          ))}
        </View>
        {preset === 'custom' ? (
          <TextField label="Tu mensaje" multiline value={text} onChangeText={setText} maxLength={240} placeholder="Ej: Chicos, recuerden que mañana hay colegio 🙂" />
        ) : (
          <View style={{ padding: 12, borderRadius: 14, borderWidth: 2, borderStyle: 'dashed', borderColor: theme.colors.border, backgroundColor: theme.colors.notice }}>
            <Text variant="bodyBold">{NOTICE_TEXT[preset]}</Text>
          </View>
        )}
        <Button label="Enviar aviso" icon={Megaphone} onPress={sendNotice} loading={sending} disabled={preset === 'custom' && text.trim().length < 3} />
      </AppModal>
    </View>
  );
}
