import { router, useLocalSearchParams } from 'expo-router';
import { ArrowLeft, Palette, Phone, Vibrate, Video } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Composer } from '@/components/chat/Composer';
import { MessageList } from '@/components/chat/MessageList';
import { Avatar, AvatarStack, IconButton, PandiLoader, Text, useDialog, useToast } from '@/components/ui';
import { post, useMe, useMessages, useRoom, useSendMessage } from '@/hooks/queries';
import { retryAfterOf, useCreatePoll, useSendBuzz, type PollDraft } from '@/hooks/queries';
import { useBuzzShake } from '@/features/chat-extras/buzz';
import { BuzzOverlay } from '@/features/chat-extras/BuzzOverlay';
import { BuzzPicker } from '@/features/chat-extras/BuzzPicker';
import type { BuzzStyleId } from '@/features/chat-extras/buzz-styles';
import { findSharedUrl } from '@/features/links/platforms';
import { MessageActions } from '@/features/chat-extras/MessageActions';
import { PollComposer } from '@/features/chat-extras/PollComposer';
import { ApiError, errorMessage } from '@/lib/api';
import type { Call, Game, Message } from '@/lib/api-types';
import { formatNumber, formatTime } from '@/lib/format';
import { pickImage, uploadImage } from '@/lib/media';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { RoomSettings } from '@/features/rooms/RoomSettings';
import { isOnline, presenceLine, statusLine, usePresenceMap } from '@/features/presence/presence';
import { FriendProfileSheet } from '@/features/profile/FriendProfileSheet';
import { WallpaperToneContext } from '@/components/chat/wallpaperTone';
import { ChatWallpaper, isDarkWallpaper } from '@/features/rooms/wallpapers';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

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
  const [profileOpen, setProfileOpen] = useState(false);
  const presence = usePresenceMap();
  // ── chat extras: actions menu, polls, buzz, antispam cooldown ──
  const [actionMsg, setActionMsg] = useState<Message | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState<number | null>(null);
  const [restoreDraft, setRestoreDraft] = useState<{ text: string; key: number } | null>(null);
  const createPoll = useCreatePoll(id);
  const buzz = useSendBuzz(id);
  const shake = useBuzzShake(msgs.messages, me.data?.id, msgs.isSuccess);

  useEffect(() => {
    if (msgs.messages.length !== lastCount.current) {
      lastCount.current = msgs.messages.length;
      post(`/v1/rooms/${id}/read`).catch(() => {});
    }
  }, [id, msgs.messages.length]);

  const handleError = async (e: unknown, failedText?: string) => {
    const wait = retryAfterOf(e);
    if (e instanceof ApiError && e.code === 'slow_down' && wait) {
      setCooldownUntil(Date.now() + wait * 1000);
      if (failedText) setRestoreDraft({ text: failedText, key: Date.now() });
      if ((e.details as { muted?: boolean } | undefined)?.muted) toast.show({ title: 'Pausa antispam 🐢', message: e.message, tone: 'warning', duration: 6000 });
      return;
    }
    if (e instanceof ApiError && e.code === 'quiet_hours') {
      await dialog.alert({ title: 'Hora de descansar 🌙', message: e.message, tone: 'info' });
    } else toast.error('No se envió', errorMessage(e));
  };

  const sendWith = (input: Parameters<typeof send.mutate>[0]) =>
    send.mutate(input, {
      onSuccess: (res) => {
        if (res.moderation.warning) toast.show({ title: 'Ups… 🙊', message: res.moderation.warning, tone: 'warning', duration: 5000 });
      },
      onError: (e) => handleError(e, input.kind === 'text' ? input.body : undefined),
    });

  const onCreatePoll = async (p: PollDraft) => {
    try {
      const res = await createPoll.mutateAsync({ ...p, clientId: uid() });
      if (res.moderation.warning) toast.show({ title: 'Ups… 🙊', message: res.moderation.warning, tone: 'warning', duration: 5000 });
      return true;
    } catch (e) {
      handleError(e);
      return false;
    }
  };

  const [buzzPicker, setBuzzPicker] = useState(false);
  const onBuzz = (style: BuzzStyleId) =>
    buzz.mutate({ clientId: uid(), style }, {
      onSuccess: () => shake.play(style),
      onError: (e) => {
        const wait = retryAfterOf(e);
        if (wait) toast.show({ title: 'Espera un poquito 📳', message: errorMessage(e), tone: 'warning' });
        else handleError(e);
      },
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
  // family chats (kid ↔ their adults) are always open: no quiet hours, calls always allowed
  const family = r.family;
  const quiet = !family && inQuietHours(settings);
  const onlineCount = others.filter((m) => isOnline(m, presence.get(m.id))).length;

  return (
    <Animated.View style={[{ flex: 1, backgroundColor: c.bg }, shake.style]}>
      <View style={{ paddingTop: insets.top, backgroundColor: c.surface, borderBottomWidth: 2, borderBottomColor: c.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 }}>
          <IconButton icon={ArrowLeft} label="Volver" variant="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace('/app/chats'))} />
          {r.kind === 'direct' ? (
            <Pressable onPress={() => setProfileOpen(true)} accessibilityRole="button" accessibilityLabel={`Ver perfil de ${title}`}>
              <Avatar uri={others[0]?.avatarUrl} name={others[0]?.displayName} size={42} online={isOnline(others[0], presence.get(others[0]?.id))} />
            </Pressable>
          ) : (
            <Pressable onPress={() => setCustom(true)} accessibilityRole="button" accessibilityLabel="Personalizar sala">
              <RoomIcon room={r} size={42} />
            </Pressable>
          )}
          <View style={{ flex: 1 }}>
            <Text variant="h3" numberOfLines={1}>
              {title}
            </Text>
            {r.kind === 'group' ? (
              <Pressable onPress={() => setProfileOpen(true)} accessibilityRole="button" accessibilityLabel="Ver integrantes" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <AvatarStack users={others} size={18} max={6} />
                {onlineCount > 0 && (
                  <Text variant="tiny" color={c.success}>
                    {onlineCount} en línea
                  </Text>
                )}
              </Pressable>
            ) : (
              <Pressable onPress={() => setProfileOpen(true)} accessibilityRole="button" accessibilityLabel={`Ver perfil de ${title}`}>
                <Text variant="small" muted numberOfLines={1}>
                  {presenceLine(others[0], presence.get(others[0]?.id)) || statusLine(others[0]?.statusMessage) || (family ? 'Familia 🏠' : 'Amigo aprobado ✓')}
                </Text>
              </Pressable>
            )}
          </View>
          <IconButton icon={Palette} label="Fondo y personalizar" variant="ghost" onPress={() => setCustom(true)} />
          {settings?.canBuzz !== false && !quiet && <IconButton icon={Vibrate} label="Mandar un zumbido" variant="ghost" onPress={() => setBuzzPicker(true)} />}
          {(family || settings?.canVoice !== false) && <IconButton icon={Phone} label="Llamar" onPress={() => startCall('voice')} />}
          {(family || settings?.canVideo !== false) && <IconButton icon={Video} label="Videollamada" onPress={() => startCall('video')} />}
        </View>
        {r.activeCall && <ActiveCallBar call={r.activeCall} roomId={r.id} meId={me.data?.id} />}
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <ChatWallpaper wallpaper={r.myWallpaper ?? r.wallpaper} />
        <View style={{ flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
          <WallpaperToneContext.Provider value={(r.myWallpaper ?? r.wallpaper) ? (isDarkWallpaper(r.myWallpaper ?? r.wallpaper) ? 'dark' : 'light') : null}>
            <MessageList messages={msgs.messages} meId={me.data?.id} loading={msgs.isLoading} onLoadOlder={msgs.loadOlder} onActions={setActionMsg} />
          </WallpaperToneContext.Provider>
        </View>
        <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', borderRadius: radius.lg }}>
          <Composer
            canImages={settings?.canImages !== false}
            disabledReason={quiet ? `🌙 Chat en pausa hasta las ${settings?.quietEnd}. ¡A descansar!` : null}
            onSendText={(body) => {
              // a TikTok/Instagram/YouTube… link becomes a video card (adults, or kids whose adults turned it on)
              const url = findSharedUrl(body);
              if (url && (me.data?.role !== 'child' || settings?.canLinks)) sendWith({ kind: 'link', url, body, clientId: uid(), preview: { meta: null } });
              else sendWith({ kind: 'text', body, clientId: uid() });
            }}
            onSendSticker={({ preview, ...s }) =>
              sendWith({
                kind: 'sticker',
                ...s,
                clientId: uid(),
                preview: { meta: { sticker: s.sticker, stickerId: s.stickerId, stickerPackId: s.stickerPackId, soundId: s.soundId, voiceEffect: s.voiceEffect, mediaUrl: preview?.imageUrl, audioUrl: preview?.audioUrl, audioDurationMs: preview?.durationMs } },
              })
            }
            onSendGame={(g: Game) => sendWith({ kind: 'game', gameId: g.id, clientId: uid(), preview: { meta: { game: g } } })}
            onSendArcade={(g) => sendWith({ kind: 'arcade', arcadeId: g.id, body: `¡Juguemos ${g.title}!`, clientId: uid(), preview: { meta: { arcadeId: g.id } } })}
            onPickImage={onPickImage}
            onCreatePoll={() => setPollOpen(true)}
            onShareLink={me.data?.role !== 'child' || settings?.canLinks ? () => router.push({ pathname: '/app/share-link', params: { roomId: id } }) : undefined}
            cooldownUntil={cooldownUntil}
            restoreDraft={restoreDraft}
          />
        </View>
      </KeyboardAvoidingView>
      <RoomSettings room={r} visible={custom} onClose={() => setCustom(false)} />
      <FriendProfileSheet visible={profileOpen} onClose={() => setProfileOpen(false)} user={r.kind === 'direct' ? others[0] : undefined} members={r.kind === 'group' ? r.members : undefined} />
      <MessageActions message={actionMsg} meId={me.data?.id} onClose={() => setActionMsg(null)} />
      <PollComposer visible={pollOpen} onClose={() => setPollOpen(false)} onCreate={onCreatePoll} busy={createPoll.isPending} />
      {shake.overlay && <BuzzOverlay key={shake.overlay.key} style={shake.overlay.style} onImpact={shake.shake} onDone={shake.clearOverlay} />}
      <BuzzPicker visible={buzzPicker} onClose={() => setBuzzPicker(false)} onPick={onBuzz} />
    </Animated.View>
  );
}

/** "Videollamada en curso · 3 personas · Unirme": anyone in the chat can join while the call is going on. */
function ActiveCallBar({ call, roomId, meId }: { call: Call; roomId: string; meId?: string }) {
  const video = call.kind === 'video';
  const Icon = video ? Video : Phone;
  const n = call.participantCount;
  const mine = call.startedBy?.id === meId && n > 0;
  const who = n === 1 && call.startedBy ? `${call.startedBy.displayName} está ahí` : `${formatNumber(n)} ${n === 1 ? 'persona' : 'personas'}`;
  const join = () => router.push({ pathname: '/app/call/[id]', params: { id: roomId, kind: call.kind, callId: call.id } });
  return (
    <Pressable
      onPress={join}
      accessibilityRole="button"
      accessibilityLabel={`Unirme a la ${video ? 'videollamada' : 'llamada'}`}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 14, backgroundColor: palette.mint, borderTopWidth: 2, borderTopColor: palette.ink, opacity: pressed ? 0.85 : 1 })}
    >
      <Icon size={18} color={palette.ink} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
          {video ? 'Videollamada en curso' : 'Llamada en curso'}
        </Text>
        {n > 0 && (
          <Text variant="tiny" color={palette.ink} numberOfLines={1}>
            {who} · desde las {formatTime(call.startedAt)}
          </Text>
        )}
      </View>
      <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.ink }}>
        <Text variant="bodyBold" color={palette.cream}>
          {mine ? 'Volver' : 'Unirme'}
        </Text>
      </View>
    </Pressable>
  );
}
