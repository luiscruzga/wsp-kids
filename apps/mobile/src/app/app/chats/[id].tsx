import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Palette, Phone, Video } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Composer } from '@/components/chat/Composer';
import { MessageList } from '@/components/chat/MessageList';
import { Avatar, AvatarStack, IconButton, PandiLoader, Text, useDialog, useToast } from '@/components/ui';
import { post, useMe, useMessages, useRoom, useSendMessage } from '@/hooks/queries';
import { ApiError, errorMessage } from '@/lib/api';
import type { Game } from '@/lib/api-types';
import { pickImage, uploadImage } from '@/lib/media';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { RoomSettings } from '@/features/rooms/RoomSettings';
import { WallpaperToneContext } from '@/components/chat/wallpaperTone';
import { ChatWallpaper, isDarkWallpaper } from '@/features/rooms/wallpapers';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function inQuietHours(s?: { quietHoursEnabled: boolean; quietStart: string; quietEnd: string }) {
  if (!s?.quietHoursEnabled) return false;
  const now = new Date();
  const mins = now.getHours() * 60 + now.getMinutes();
  const [sh, sm] = s.quietStart.split(':').map(Number);
  const [eh, em] = s.quietEnd.split(':').map(Number);
  const a = sh * 60 + sm;
  const b = eh * 60 + em;
  return a <= b ? mins >= a && mins < b : mins >= a || mins < b;
}

export default function ChatRoom() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const dialog = useDialog();
  const me = useMe();
  const room = useRoom(id);
  const msgs = useMessages(id);
  const send = useSendMessage(id, me.data);
  const settings = me.data?.settings;
  const lastCount = useRef(0);
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    if (msgs.messages.length !== lastCount.current) {
      lastCount.current = msgs.messages.length;
      post(`/v1/rooms/${id}/read`).catch(() => {});
    }
  }, [id, msgs.messages.length]);

  const handleError = async (e: unknown) => {
    if (e instanceof ApiError && e.code === 'quiet_hours') {
      await dialog.alert({ title: 'Hora de descansar 🌙', message: e.message, tone: 'info' });
    } else toast.error('No se envió', errorMessage(e));
  };

  const sendWith = (input: Parameters<typeof send.mutate>[0]) =>
    send.mutate(input, {
      onSuccess: (res) => {
        if (res.moderation.warning) toast.show({ title: 'Ups… 🙊', message: res.moderation.warning, tone: 'warning', duration: 5000 });
      },
      onError: handleError,
    });

  const onPickImage = async (camera: boolean) => {
    try {
      const img = await pickImage({ camera });
      if (!img) return;
      const clientId = uid();
      const media = await uploadImage(img, id);
      sendWith({ kind: 'image', mediaId: media.id, clientId, preview: { meta: { mediaUrl: img.uri, width: img.width, height: img.height } } });
    } catch (e) {
      handleError(e);
    }
  };

  const startCall = (kind: 'voice' | 'video') => router.push({ pathname: '/app/call/[id]', params: { id, kind } });

  if (room.isLoading) return <PandiLoader fullscreen />;
  if (!room.data) return <PandiLoader fullscreen caption={false} />;
  const r = room.data;
  const others = r.members.filter((m) => m.id !== me.data?.id);
  const title = r.kind === 'direct' ? (others[0]?.displayName ?? r.name) : r.name;
  const quiet = inQuietHours(settings);

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ paddingTop: insets.top, backgroundColor: c.surface, borderBottomWidth: 2, borderBottomColor: c.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
          <IconButton icon={ArrowLeft} label="Volver" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/app/chats'))} />
          {r.kind === 'direct' ? (
            <Avatar uri={others[0]?.avatarUrl} name={others[0]?.displayName} size={42} />
          ) : (
            <Pressable onPress={() => setCustom(true)} accessibilityRole="button" accessibilityLabel="Personalizar sala">
              <RoomIcon room={r} size={42} />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text variant="h3" numberOfLines={1}>
              {title}
            </Text>
            {r.kind === 'group' ? <AvatarStack users={others} size={18} max={6} /> : <Text variant="small" muted>Amigo aprobado ✓</Text>}
          </View>
          <IconButton icon={Palette} label="Fondo y personalizar" variant="ghost" onPress={() => setCustom(true)} />
          {settings?.canVoice !== false && <IconButton icon={Phone} label="Llamar" onPress={() => startCall('voice')} />}
          {settings?.canVideo !== false && <IconButton icon={Video} label="Videollamada" onPress={() => startCall('video')} />}
        </View>
        {r.activeCall && (
          <Pressable
            onPress={() => startCall(r.activeCall!.kind)}
            style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 8, backgroundColor: c.success, borderTopWidth: 2, borderTopColor: c.border }}
            accessibilityRole="button"
          >
            <Phone size={16} color="#0D2B25" />
            <Text variant="bodyBold" color="#0D2B25">
              Hay una llamada en curso · Toca para unirte
            </Text>
          </Pressable>
        )}
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <ChatWallpaper wallpaper={r.myWallpaper ?? r.wallpaper} />
        <View style={{ flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
          <WallpaperToneContext.Provider value={(r.myWallpaper ?? r.wallpaper) ? (isDarkWallpaper(r.myWallpaper ?? r.wallpaper) ? 'dark' : 'light') : null}>
            <MessageList messages={msgs.messages} meId={me.data?.id} loading={msgs.isLoading} onLoadOlder={msgs.loadOlder} />
          </WallpaperToneContext.Provider>
        </View>
        <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', borderRadius: radius.lg }}>
          <Composer
            canImages={settings?.canImages !== false}
            disabledReason={quiet ? `🌙 Chat en pausa hasta las ${settings?.quietEnd}. ¡A descansar!` : null}
            onSendText={(body) => sendWith({ kind: 'text', body, clientId: uid() })}
            onSendSticker={(sticker) => sendWith({ kind: 'sticker', sticker, clientId: uid() })}
            onSendGame={(g: Game) => sendWith({ kind: 'game', gameId: g.id, clientId: uid(), preview: { meta: { game: g } } })}
            onPickImage={onPickImage}
          />
        </View>
      </KeyboardAvoidingView>
      <RoomSettings room={r} visible={custom} onClose={() => setCustom(false)} />
    </View>
  );
}
