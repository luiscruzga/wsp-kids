import { router, useLocalSearchParams } from 'expo-router';
import { ArrowDown, ArrowLeft, ArrowUp, LogOut, Megaphone, MoreVertical, Palette, Phone, Search, Vibrate, Video, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Composer } from '@/components/chat/Composer';
import { MessageList, type MessageListHandle } from '@/components/chat/MessageList';
import { AppModal, Avatar, AvatarStack, Button, EmptyState, IconButton, PandiLoader, Text, useDialog, useToast } from '@/components/ui';
import { post, useMe, useMessages, useReactMessage, useRoom, useSendMessage } from '@/hooks/queries';
import { ReactorsSheet } from '@/features/chat-extras/Reactions';
import { ChatSearch } from '@/features/chat-extras/ChatSearch';
import { AnnouncementComposer } from '@/features/announcements/AnnouncementComposer';
import { uploadRecording } from '@/features/stickers/api';
import { retryAfterOf, useCreatePoll, useSendBuzz, type PollDraft } from '@/hooks/queries';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { useBuzzShake } from '@/features/chat-extras/buzz';
import { BuzzOverlay } from '@/features/chat-extras/BuzzOverlay';
import { BuzzPicker } from '@/features/chat-extras/BuzzPicker';
import type { BuzzStyleId } from '@/features/chat-extras/buzz-styles';
import { findSharedUrl } from '@/features/links/platforms';
import { MessageActions } from '@/features/chat-extras/MessageActions';
import { PollComposer } from '@/features/chat-extras/PollComposer';
import { ApiError, errorMessage } from '@/lib/api';
import type { Call, Game, Message, Room } from '@/lib/api-types';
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

/** Chat paused by the kid's adults: nothing to read or send until they open it again. */
function PausedChat({ room, meId }: { room: Room; meId?: string }) {
  const { theme } = useTheme();
  const friend = room.kind === 'direct' ? room.members.find((m) => m.id !== meId)?.displayName : null;
  return (
    <View style={{ flex: 1, justifyContent: 'center', backgroundColor: theme.colors.bg }}>
      <EmptyState
        emoji="⏸️"
        title={room.blocked === 'chat' ? 'El chat está en pausa' : `${friend ?? room.name} está en pausa`}
        message="Tus papás pausaron este chat por ahora. Si tienes dudas, conversa con ellos 💛"
        action={<Button label="Volver" icon={ArrowLeft} onPress={() => (router.canGoBack() ? router.back() : router.replace('/app/chats'))} />}
      />
    </View>
  );
}

export default function ChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const room = useRoom(id);
  if (room.data?.blocked) return <PausedChat room={room.data} meId={me.data?.id} />;
  return <ChatRoom />;
}

function ChatRoom() {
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
  const blocks = useKidBlocks();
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
  // ── replies, reactions, unread divider, jumps and search ──
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [reactorsOf, setReactorsOf] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [away, setAway] = useState(false);
  const [unreadFrom, setUnreadFrom] = useState<string | null | undefined>(undefined);
  const [unreadPill, setUnreadPill] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const { width: screenW } = useWindowDimensions();
  const qc = useQueryClient();
  const listRef = useRef<MessageListHandle>(null);
  const react = useReactMessage(id, me.data?.id);

  // freeze where the unread messages started when the chat opened (reading it moves lastReadAt)
  useEffect(() => {
    if (unreadFrom !== undefined || !room.data) return;
    setUnreadFrom(room.data.unreadCount > 0 ? (room.data.myLastReadAt ?? null) : null);
    setUnreadPill(room.data.unreadCount > 6 ? room.data.unreadCount : 0);
  }, [room.data, unreadFrom]);

  const flash = (msgId: string) => {
    setHighlightId(msgId);
    setTimeout(() => setHighlightId((h) => (h === msgId ? null : h)), 2500);
  };
  /** Loads older pages if needed and scrolls to a message (reply quote, search result). */
  const jumpTo = async (msgId: string) => {
    const ok = await msgs.loadUntil((all) => all.some((m) => m.id === msgId));
    if (!ok) return toast.show({ title: 'Ese mensaje es muy antiguo', message: 'Sube un poco más en el chat para encontrarlo.', tone: 'info' });
    setTimeout(() => {
      listRef.current?.scrollToMessage(msgId);
      flash(msgId);
    }, 80);
  };
  const jumpToUnread = async () => {
    setUnreadPill(0);
    if (!unreadFrom) return;
    const t = new Date(unreadFrom).getTime();
    await msgs.loadUntil((all) => all.some((m) => new Date(m.createdAt).getTime() <= t));
    setTimeout(() => listRef.current?.scrollToUnread(), 80);
  };
  const onReact = (m: Message, r: { kind: 'emoji' | 'sticker' | 'gif'; value: string } | null) =>
    react.mutate(r ? { messageId: m.id, ...r } : { messageId: m.id, remove: true }, { onError: (e) => toast.error('No se pudo reaccionar', errorMessage(e)) });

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

  const sendWith = (raw: Parameters<typeof send.mutate>[0]) => {
    // replying: the quote goes with whatever is sent next (text, sticker, photo, audio…)
    const q = replyTo;
    const input = q ? { ...raw, replyToId: q.id, preview: { ...raw.preview, replyTo: { id: q.id, deleted: false, senderId: q.sender?.id ?? null, senderName: q.sender?.displayName ?? null, kind: q.kind, preview: q.kind === 'text' ? q.body : q.kind === 'voice' ? '🎤 Audio' : q.kind === 'image' ? '📷 Imagen' : q.kind === 'gif' ? '🎞️ GIF' : q.body || '💬 Mensaje' } } } : raw;
    if (q) setReplyTo(null);
    listRef.current?.scrollToBottom();
    return send.mutate(input, {
      onSuccess: (res) => {
        if (res.moderation.warning) toast.show({ title: 'Ups… 🙊', message: res.moderation.warning, tone: 'warning', duration: 5000 });
      },
      onError: (e) => handleError(e, input.kind === 'text' ? input.body : undefined),
    });
  };

  const onSendVoice = async (clip: { uri: string; durationMs: number }) => {
    try {
      const media = await uploadRecording(clip.uri, clip.durationMs, id);
      sendWith({ kind: 'voice', mediaId: media.id, clientId: uid(), preview: { meta: { mediaUrl: media.url, audioDurationMs: clip.durationMs } } });
    } catch (e) {
      handleError(e);
    }
  };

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

  const leaveGroup = async () => {
    setMenuOpen(false);
    const ok = await dialog.confirm({ title: '¿Salir del grupo?', message: 'Ya no verás los mensajes nuevos. Para volver, alguien del grupo te tiene que agregar.', confirmLabel: 'Salir', tone: 'danger' });
    if (!ok) return;
    try {
      await post(`/v1/rooms/${id}/leave`);
      qc.invalidateQueries({ queryKey: ['rooms'] });
      toast.success('Saliste del grupo 👋');
      router.replace('/app/chats');
    } catch (e) {
      toast.error('No pudiste salir', errorMessage(e));
    }
  };

  if (room.isLoading) return <PandiLoader fullscreen />;
  if (!room.data) return <PandiLoader fullscreen caption={false} />;
  const r = room.data;
  const others = r.members.filter((m) => m.id !== me.data?.id);
  const title = r.kind === 'direct' ? (others[0]?.displayName ?? r.name) : r.name;
  // family chats (kid ↔ their adults) are always open: no quiet hours, calls always allowed
  const family = r.family;
  const quiet = !family && inQuietHours(settings);
  const onlineCount = others.filter((m) => isOnline(m, presence.get(m.id))).length;
  // phones: only call + video + "⋯" in the header (the title and "en línea" need the room)
  const narrow = screenW < 600;
  const canBuzz = settings?.canBuzz !== false && !quiet;
  const canLeave = r.kind === 'group' && !r.familyGroup;
  // comunicados ("drop in"): adults in family chats
  const canAnnounce = family && me.data?.role !== 'child';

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
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text variant="h3" numberOfLines={1}>
              {title}
            </Text>
            {r.kind === 'group' ? (
              <Pressable onPress={() => setProfileOpen(true)} accessibilityRole="button" accessibilityLabel="Ver integrantes" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0, overflow: 'hidden' }}>
                <AvatarStack users={others} size={18} max={narrow ? 3 : 6} />
                {onlineCount > 0 && (
                  <Text variant="tiny" color={c.success} numberOfLines={1} style={{ flexShrink: 1 }}>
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
          {!narrow && (
            <>
              <IconButton icon={Search} label="Buscar en el chat" variant="ghost" onPress={() => setSearchOpen(true)} />
              <IconButton icon={Palette} label="Fondo y personalizar" variant="ghost" onPress={() => setCustom(true)} />
              {canBuzz && <IconButton icon={Vibrate} label="Mandar un zumbido" variant="ghost" onPress={() => setBuzzPicker(true)} />}
            </>
          )}
          {(family || settings?.canVoice !== false) && <IconButton icon={Phone} label="Llamar" size={narrow ? 40 : undefined} onPress={() => startCall('voice')} />}
          {(family || settings?.canVideo !== false) && <IconButton icon={Video} label="Videollamada" size={narrow ? 40 : undefined} onPress={() => startCall('video')} />}
          {canAnnounce && !narrow && <IconButton icon={Megaphone} label="Mandar un comunicado" variant="ghost" onPress={() => setAnnounceOpen(true)} />}
          {(narrow || canLeave || canAnnounce) && <IconButton icon={MoreVertical} label="Más opciones del chat" variant="ghost" size={narrow ? 40 : undefined} onPress={() => setMenuOpen(true)} />}
        </View>
        {r.activeCall && <ActiveCallBar call={r.activeCall} roomId={r.id} meId={me.data?.id} />}
      </View>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }} keyboardVerticalOffset={0}>
        <ChatWallpaper wallpaper={r.myWallpaper ?? r.wallpaper} />
        <View style={{ flex: 1, width: '100%', maxWidth: 900, alignSelf: 'center' }}>
          <WallpaperToneContext.Provider value={(r.myWallpaper ?? r.wallpaper) ? (isDarkWallpaper(r.myWallpaper ?? r.wallpaper) ? 'dark' : 'light') : null}>
            <MessageList
              listRef={listRef}
              messages={msgs.messages}
              meId={me.data?.id}
              loading={msgs.isLoading}
              onLoadOlder={msgs.loadOlder}
              onActions={setActionMsg}
              onToggleReaction={(m, g) => onReact(m, g.mine ? null : { kind: g.kind, value: g.value })}
              onReactionDetails={(m) => setReactorsOf(m.id)}
              onQuotePress={jumpTo}
              highlightId={highlightId}
              unreadFrom={unreadFrom ?? null}
              onAwayFromBottom={setAway}
            />
          </WallpaperToneContext.Provider>
          {unreadPill > 0 && (
            <Pressable onPress={jumpToUnread} accessibilityRole="button" accessibilityLabel={`Ir a los ${unreadPill} mensajes no leídos`} style={{ position: 'absolute', top: 10, alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: radius.pill, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: `2px 2px 0px ${palette.ink}` }}>
              <ArrowUp size={16} color={palette.ink} />
              <Text variant="bodyBold" color={palette.ink}>
                {formatNumber(unreadPill)} no leídos
              </Text>
            </Pressable>
          )}
          {away && (
            <Pressable onPress={() => listRef.current?.scrollToBottom()} accessibilityRole="button" accessibilityLabel="Ir a los mensajes más nuevos" style={{ position: 'absolute', right: 14, bottom: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: c.border, backgroundColor: c.surface, boxShadow: `2px 2px 0px ${c.shadow}` }}>
              <ArrowDown size={20} color={c.text} />
            </Pressable>
          )}
        </View>
        <View style={{ width: '100%', maxWidth: 900, alignSelf: 'center', borderRadius: radius.lg }}>
          <Composer
            canImages={settings?.canImages !== false}
            canGames={!blocks.games}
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
            replyTo={replyTo}
            onCancelReply={() => setReplyTo(null)}
            onSendVoice={family || settings?.canVoice !== false ? onSendVoice : undefined}
            onSendGif={settings?.canImages !== false ? (g, q) => sendWith({ kind: 'gif', gifId: g.id, gifQuery: q, clientId: uid(), preview: { meta: { gif: { id: g.id, url: g.url, width: g.width, height: g.height, title: g.title } } } }) : undefined}
            onAnnounce={canAnnounce ? () => setAnnounceOpen(true) : undefined}
          />
        </View>
      </KeyboardAvoidingView>
      <RoomSettings room={r} visible={custom} onClose={() => setCustom(false)} />
      <FriendProfileSheet visible={profileOpen} onClose={() => setProfileOpen(false)} user={r.kind === 'direct' ? others[0] : undefined} members={r.kind === 'group' ? r.members : undefined} />
      <MessageActions message={actionMsg} meId={me.data?.id} onClose={() => setActionMsg(null)} onReply={setReplyTo} onReact={onReact} />
      <ReactorsSheet
        reactions={reactorsOf ? (msgs.messages.find((m) => m.id === reactorsOf)?.reactions ?? null) : null}
        members={r.members}
        meId={me.data?.id}
        onClose={() => setReactorsOf(null)}
        onRemoveMine={() => {
          const m = msgs.messages.find((x) => x.id === reactorsOf);
          if (m) onReact(m, null);
          setReactorsOf(null);
        }}
      />
      <AppModal visible={menuOpen} onClose={() => setMenuOpen(false)} title={title} maxWidth={420}>
        <View style={{ gap: 10 }}>
          {narrow && <MenuRow icon={Search} label="Buscar en el chat" onPress={() => (setMenuOpen(false), setSearchOpen(true))} />}
          {narrow && <MenuRow icon={Palette} label="Fondo y personalizar" onPress={() => (setMenuOpen(false), setCustom(true))} />}
          {narrow && canBuzz && <MenuRow icon={Vibrate} label="Mandar un zumbido" onPress={() => (setMenuOpen(false), setBuzzPicker(true))} />}
          {canAnnounce && <MenuRow icon={Megaphone} label="📢 Mandar un comunicado" onPress={() => (setMenuOpen(false), setAnnounceOpen(true))} />}
          {canLeave && <MenuRow icon={LogOut} label="Salir del grupo" danger onPress={leaveGroup} />}
        </View>
      </AppModal>
      {canAnnounce && <AnnouncementComposer roomId={id} visible={announceOpen} onClose={() => setAnnounceOpen(false)} names={others.map((m) => m.displayName)} />}
      <ChatSearch roomId={id} visible={searchOpen} onClose={() => setSearchOpen(false)} onPick={(m) => (setSearchOpen(false), jumpTo(m.id))} />
      <PollComposer visible={pollOpen} onClose={() => setPollOpen(false)} onCreate={onCreatePoll} busy={createPoll.isPending} />
      {shake.overlay && <BuzzOverlay key={shake.overlay.key} style={shake.overlay.style} onImpact={shake.shake} onDone={shake.clearOverlay} />}
      <BuzzPicker visible={buzzPicker} onClose={() => setBuzzPicker(false)} onPick={onBuzz} />
    </Animated.View>
  );
}

function MenuRow({ icon: Icon, label, onPress, danger }: { icon: LucideIcon; label: string; onPress: () => void; danger?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: pressed ? c.surfaceAlt : c.surface })}
    >
      <Icon size={20} color={danger ? c.danger : c.text} />
      <Text variant="bodyBold" color={danger ? c.danger : undefined}>
        {label}
      </Text>
    </Pressable>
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
