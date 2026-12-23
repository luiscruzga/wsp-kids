/**
 * "📢 Comunicado" (adults, family chats): record up to 30 s or write a short text (Pandi reads it out loud).
 * It plays on every other member's phone, even if they are in another app, a game or a call.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Megaphone, Mic, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Button, Chip, IconButton, Text, TextField, useToast } from '@/components/ui';
import { post } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Message } from '@/lib/api-types';
import { uploadRecording } from '@/features/stickers/api';
import { VoiceRecorder, type VoiceClip } from '@/features/chat-extras/VoiceRecorder';
import { clock } from '@/features/chat-extras/VoiceMessage';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export const ANNOUNCEMENT_MAX_MS = 30_000;
const TEXT_MAX = 200;
const PRESETS = ['¡A comer! 🍽️', '¡Hora del baño! 🛁', 'Ya llegué 🏠', 'Hora de dormir 🌙', 'Vengan, por favor 🙏', '¡Nos vamos en 5 minutos! 🚗'];

export function AnnouncementComposer({ roomId, visible, onClose, names }: { roomId: string; visible: boolean; onClose: () => void; /** who will hear it */ names: string[] }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const qc = useQueryClient();
  const [text, setText] = useState('');
  const [clip, setClip] = useState<VoiceClip | null>(null);
  const [recording, setRecording] = useState(false);

  const send = useMutation({
    mutationFn: async () => {
      const media = clip ? await uploadRecording(clip.uri, clip.durationMs, roomId) : null;
      return post<{ message: Message }>(`/v1/rooms/${roomId}/announcements`, { ...(media ? { mediaId: media.id } : {}), ...(text.trim() ? { body: text.trim() } : {}) });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['messages', roomId] });
      qc.invalidateQueries({ queryKey: ['rooms'] });
      toast.success('📢 Comunicado enviado', 'Se va a escuchar en sus celulares');
      close();
    },
    onError: (e) => toast.error('No se envió el comunicado', errorMessage(e)),
  });

  const close = () => {
    setText('');
    setClip(null);
    setRecording(false);
    onClose();
  };
  const who = names.length ? names.join(', ') : 'tu familia';
  const ready = (!!clip || text.trim().length > 0) && !recording;

  return (
    <AppModal visible={visible} onClose={close} title="📢 Comunicado" subtitle={`Se escucha en voz alta en el celular de ${who}, aunque estén jugando o en una llamada.`} maxWidth={520}>
      <View style={{ gap: 14 }}>
        <View style={{ gap: 8 }}>
          <Text variant="bodyBold">Graba tu voz (hasta 30 s)</Text>
          {recording ? (
            <View style={{ borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, padding: 6 }}>
              <VoiceRecorder
                maxMs={ANNOUNCEMENT_MAX_MS}
                onDone={(cl) => {
                  setRecording(false);
                  if (cl) setClip(cl);
                }}
              />
            </View>
          ) : clip ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, padding: 10, backgroundColor: c.surfaceAlt }}>
              <Mic size={20} color={c.primary} />
              <Text variant="bodyBold" style={{ flex: 1 }}>
                Audio listo · {clock(clip.durationMs / 1000)}
              </Text>
              <IconButton icon={Trash2} label="Borrar el audio" variant="ghost" size={36} onPress={() => setClip(null)} />
            </View>
          ) : (
            <Button label="Grabar" icon={Mic} variant="secondary" onPress={() => setRecording(true)} />
          )}
        </View>
        <View style={{ gap: 8 }}>
          <Text variant="bodyBold">{clip ? 'Y si quieres, un texto' : 'O escríbelo y Pandi lo lee en voz alta'}</Text>
          <TextField value={text} onChangeText={(t) => setText(t.slice(0, TEXT_MAX))} placeholder="Ej: ¡A comer! La comida está servida" multiline maxLength={TEXT_MAX} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PRESETS.map((p) => (
              <Chip key={p} label={p} small onPress={() => setText(p)} />
            ))}
          </View>
        </View>
        <Button label="Enviar comunicado" icon={Megaphone} variant="sunshine" disabled={!ready} loading={send.isPending} onPress={() => send.mutate()} />
      </View>
    </AppModal>
  );
}
