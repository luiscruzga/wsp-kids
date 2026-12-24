/**
 * "Compartir video": a link arrives from another app (TikTok, Instagram, YouTube… → Compartir → Pandi) or is pasted here
 * (also from the chat's "+" menu). Shows the preview and sends it as a video card to the chosen chat.
 */
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Link2, Send } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, Button, EmptyState, Screen, SkeletonCard, Text, TextField, useToast } from '@/components/ui';
import { LinkCard } from '@/features/links/LinkCard';
import { findSharedUrl, PLATFORMS } from '@/features/links/platforms';
import { RoomIcon } from '@/features/rooms/RoomIcon';
import { takePendingLink } from '@/features/share-store';
import { get, post, useMe, useRooms } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { LinkPreview, Message } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export default function ShareLink() {
  const { theme } = useTheme();
  const toast = useToast();
  const me = useMe();
  const rooms = useRooms();
  const params = useLocalSearchParams<{ roomId?: string; t?: string }>();
  const [text, setText] = useState('');
  const [caption, setCaption] = useState('');
  const [target, setTarget] = useState<string | null>(params.roomId ?? null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const shared = takePendingLink();
    if (shared) setText(shared);
    if (params.roomId) setTarget(params.roomId);
  }, [params.roomId, params.t]);

  const url = findSharedUrl(text);
  const preview = useQuery({
    queryKey: ['link-preview', url],
    queryFn: () => get<LinkPreview>('/v1/links/preview', { url: url! }),
    enabled: !!url,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const allowed = me.data?.role !== 'child' || me.data?.settings?.canLinks === true;
  if (me.data && !allowed)
    return (
      <Screen title="Compartir video" back="/app/chats" maxWidth={720}>
        <EmptyState emoji="🎬" title="Todavía no puedes compartir videos" message="Pídele a tus papás que activen “Compartir videos y links” en su panel." />
      </Screen>
    );

  const send = async () => {
    if (!url || !target || !preview.data) return;
    setSending(true);
    const body = { kind: 'link', url, body: caption.trim() || undefined, clientId: `sl-${Date.now()}` };
    try {
      await post(`/v1/rooms/${target}/messages`, body);
      toast.success('¡Enviado! 🎬');
      router.replace(`/app/chats/${target}`);
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    }
    setSending(false);
  };

  const fake: Message | null = preview.data
    ? ({ id: 'preview', roomId: target ?? '', sender: me.data ?? null, kind: 'link', body: '', meta: { link: preview.data }, flagged: false, flagCategories: [], createdAt: new Date().toISOString() } as Message)
    : null;

  return (
    <Screen title="Compartir video" subtitle={`${Object.values(PLATFORMS).map((p) => p.label).join(', ')}`} back="/app/chats" maxWidth={720}>
      <TextField type="url" label="Link del video" icon={Link2} placeholder="https://www.tiktok.com/@…" value={text} onChangeText={setText} autoFocus={!text} />
      {!!text.trim() && !url && (
        <Text variant="small" muted>
          Solo se pueden compartir videos de TikTok, Instagram, YouTube, Spotify o Roblox.
        </Text>
      )}
      {url && preview.isLoading && <SkeletonCard />}
      {url && preview.isError && <Text variant="small" color={theme.colors.danger}>{errorMessage(preview.error)}</Text>}
      {fake && (
        <View style={{ alignItems: 'center' }}>
          <LinkCard message={fake} mine={false} />
        </View>
      )}
      <TextField label="Mensaje (opcional)" placeholder="¡Mira este video! 😂" value={caption} onChangeText={setCaption} maxLength={200} />
      <Text variant="h3">Enviar a…</Text>
      <View style={{ gap: 8 }}>
        {(rooms.data ?? []).filter((r) => !r.blocked).map((r) => {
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
              {r.kind === 'direct' ? <Avatar uri={others[0]?.avatarUrl} name={others[0]?.displayName} size={40} /> : <RoomIcon room={r} size={40} />}
              <Text variant="bodyBold" style={{ flex: 1 }}>
                {r.kind === 'direct' ? others[0]?.displayName : r.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Button label="Enviar" icon={Send} size="lg" onPress={send} loading={sending} disabled={!preview.data || !target} />
    </Screen>
  );
}
