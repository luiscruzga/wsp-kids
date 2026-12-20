/**
 * "Compartir rápido": an image arrives from Android's share sheet (e.g. a Roblox screenshot
 * taken with the system screenshot button → Share → Pandi), or is picked here, and the kid
 * sends it to a room in two taps. Rooms with an active call are listed first.
 */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { ImagePlus, Phone, Send } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, EmptyState, Screen, Text, TextField, useToast } from '@/components/ui';
import { takePendingShare } from '@/features/share-store';
import { post, useMe, useRooms } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { pickImage, prepareImage, uploadImage, type PreparedImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export default function QuickShare() {
  const { theme } = useTheme();
  const toast = useToast();
  const me = useMe();
  const rooms = useRooms();
  const [img, setImg] = useState<PreparedImage | null>(null);
  const [caption, setCaption] = useState('');
  const [target, setTarget] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const uri = takePendingShare();
    if (uri) prepareImage(uri).then(setImg).catch(() => toast.error('No pudimos abrir la imagen'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sorted = [...(rooms.data ?? [])].sort((a, b) => Number(!!b.activeCall) - Number(!!a.activeCall));

  const send = async () => {
    if (!img || !target) return;
    setSending(true);
    try {
      const media = await uploadImage(img, target);
      await post(`/v1/rooms/${target}/messages`, { kind: 'image', mediaId: media.id, body: caption.trim() || undefined, clientId: `qs-${Date.now()}` });
      toast.success('¡Enviado!');
      router.replace(`/app/chats/${target}`);
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    } finally {
      setSending(false);
    }
  };

  if (me.data?.role !== 'child') return <EmptyState emoji="📸" title="Solo para peques" />;
  if (me.data.settings?.canImages === false) return <EmptyState emoji="🙈" title="Las imágenes están desactivadas" message="Tus papás pueden activarlas desde su panel." />;

  return (
    <Screen title="Compartir captura" subtitle="Elige a qué chat enviarla" back="/app/chats" maxWidth={720}>
      {img ? (
        <Image source={{ uri: img.uri }} style={{ width: '100%', aspectRatio: img.width / img.height, maxHeight: 360, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border }} contentFit="contain" />
      ) : (
        <Button label="Elegir imagen de la galería" icon={ImagePlus} variant="secondary" size="lg" onPress={async () => setImg(await pickImage())} />
      )}
      <TextField label="Mensaje (opcional)" placeholder="¡Mira mi récord! 🏆" value={caption} onChangeText={setCaption} maxLength={200} />
      <Text variant="h3">Enviar a…</Text>
      <View style={{ gap: 8 }}>
        {sorted.map((r) => {
          const sel = target === r.id;
          const others = r.members.filter((m) => m.id !== me.data?.id);
          return (
            <Pressable
              key={r.id}
              onPress={() => setTarget(r.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: sel }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: sel ? theme.colors.border : theme.colors.borderSoft, backgroundColor: sel ? theme.colors.surfaceAlt : theme.colors.surface, boxShadow: sel ? `3px 3px 0px ${theme.colors.shadow}` : undefined }}
            >
              {r.kind === 'direct' ? <Avatar uri={others[0]?.avatarUrl} name={others[0]?.displayName} size={40} /> : <Text style={{ fontSize: 28 }}>{r.emoji}</Text>}
              <Text variant="bodyBold" style={{ flex: 1 }}>
                {r.kind === 'direct' ? others[0]?.displayName : r.name}
              </Text>
              {r.activeCall && (
                <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
                  <Phone size={14} color={theme.colors.success} />
                  <Text variant="tiny" color={theme.colors.success}>
                    LLAMADA ACTUAL
                  </Text>
                </View>
              )}
            </Pressable>
          );
        })}
      </View>
      <Button label="Enviar" icon={Send} size="lg" onPress={send} loading={sending} disabled={!img || !target} />
    </Screen>
  );
}
