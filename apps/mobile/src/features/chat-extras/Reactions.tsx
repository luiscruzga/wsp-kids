/**
 * Message reactions (like WhatsApp/Telegram): a quick row of emojis, a full picker (emojis, Pandi stickers and GIFs),
 * the chips under each bubble with how many people used each reaction, and a sheet with who reacted with what.
 */
import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Plus, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { AppModal, Avatar, Segmented, Skeleton, Text, TextField } from '@/components/ui';
import { EmojiPicker } from '@/features/emoji/EmojiPicker';
import { StickerArt } from '@/features/stickers/StickerArt';
import { get } from '@/lib/api';
import type { GifItem, ReactionGroup, ReactionKind, User } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export const QUICK_REACTIONS = ['❤️', '😂', '😮', '😢', '👍', '🙏'];
/** Pandi stickers accepted as reactions (same ids as the API). */
export const REACTION_STICKERS = ['wave', 'heart', 'lol', 'gg', 'party', 'cool', 'thumbs', 'star', 'fire', 'sleep', 'hug', 'wow'];

export type ReactionPick = { kind: ReactionKind; value: string };

/** Small picture of a reaction: the emoji, the sticker or the GIF. */
export function ReactionGlyph({ r, size = 18 }: { r: Pick<ReactionGroup, 'kind' | 'value' | 'url'>; size?: number }) {
  if (r.kind === 'emoji') return <Text style={{ fontSize: size, lineHeight: size * 1.25 }}>{r.value}</Text>;
  if (r.kind === 'sticker') return <StickerArt id={r.value} size={size + 4} animate={false} />;
  return <Image source={{ uri: r.url ?? `https://media.giphy.com/media/${r.value}/200w.webp` }} style={{ width: size + 8, height: size + 8, borderRadius: 6 }} contentFit="cover" autoplay />;
}

/** Row of quick emojis + "+" (opens the full picker). */
export function QuickReactions({ mine, onPick, onMore }: { mine?: ReactionPick | null; onPick: (r: ReactionPick) => void; onMore: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 6, borderRadius: radius.pill, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface }}>
      {QUICK_REACTIONS.map((e) => {
        const sel = mine?.kind === 'emoji' && mine.value === e;
        return (
          <Pressable
            key={e}
            onPress={() => onPick({ kind: 'emoji', value: e })}
            accessibilityRole="button"
            accessibilityLabel={sel ? `Quitar reacción ${e}` : `Reaccionar con ${e}`}
            style={({ pressed }) => ({ width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: sel ? palette.sunshine : 'transparent', transform: [{ scale: pressed ? 1.25 : 1 }] })}
          >
            <Text style={{ fontSize: 26, lineHeight: 32 }}>{e}</Text>
          </Pressable>
        );
      })}
      <Pressable onPress={onMore} accessibilityRole="button" accessibilityLabel="Más reacciones: emojis, stickers y GIFs" style={{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surfaceAlt, borderWidth: 2, borderColor: c.border }}>
        <Plus size={20} color={c.text} />
      </Pressable>
    </View>
  );
}

/** Full picker: emojis, Pandi stickers, GIFs. */
export function ReactionPicker({ onPick }: { onPick: (r: ReactionPick) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [tab, setTab] = useState<ReactionKind>('emoji');
  const [q, setQ] = useState('');
  const gifs = useQuery({
    queryKey: ['gifs', q.trim()],
    queryFn: ({ signal }) => get<{ enabled: boolean; items: GifItem[] }>('/v1/gifs', { q: q.trim() }, signal),
    enabled: tab === 'gif',
    staleTime: 10 * 60_000,
  });
  return (
    <View style={{ gap: 10 }}>
      <Segmented
        options={[
          { value: 'emoji', label: '😀 Emojis' },
          { value: 'sticker', label: '🐼 Stickers' },
          { value: 'gif', label: '🤣 GIFs' },
        ]}
        value={tab}
        onChange={setTab}
      />
      {tab === 'emoji' && <EmojiPicker height={300} onInsert={(e) => onPick({ kind: 'emoji', value: e })} onSendAnimated={(e) => onPick({ kind: 'emoji', value: e })} />}
      {tab === 'sticker' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {REACTION_STICKERS.map((id) => (
            <Pressable key={id} onPress={() => onPick({ kind: 'sticker', value: id })} accessibilityRole="button" accessibilityLabel={`Reaccionar con el sticker ${id}`} style={({ pressed }) => ({ padding: 6, borderRadius: radius.md, borderWidth: 2, borderColor: c.borderSoft, backgroundColor: c.surface, transform: [{ scale: pressed ? 0.92 : 1 }] })}>
              <StickerArt id={id} size={64} animate={false} />
            </Pressable>
          ))}
        </View>
      )}
      {tab === 'gif' && (
        <View style={{ gap: 10 }}>
          <TextField type="search" icon={Search} placeholder="Busca un GIF…" value={q} onChangeText={setQ} />
          {gifs.data && !gifs.data.enabled ? (
            <Text muted center style={{ padding: 16 }}>
              Los GIFs aún no están activados. Mientras, prueba con emojis o stickers ✨
            </Text>
          ) : (
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
              {gifs.isLoading
                ? Array.from({ length: 9 }, (_, i) => <Skeleton key={i} width={96} height={96} radius={radius.md} />)
                : gifs.data?.items.map((g) => (
                    <Pressable key={g.id} onPress={() => onPick({ kind: 'gif', value: g.id })} accessibilityRole="button" accessibilityLabel={g.title || 'GIF'} style={{ width: 96, height: 96, borderRadius: radius.md, overflow: 'hidden', borderWidth: 2, borderColor: c.border }}>
                      <Image source={{ uri: g.previewUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" autoplay />
                    </Pressable>
                  ))}
            </ScrollView>
          )}
          {gifs.data?.enabled && (
            <Text variant="tiny" muted center>
              GIFs con tecnología GIPHY
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

/** Chips under a bubble: 😂 3 · 👍 1 · [GIF] 1. Tap: react the same / take mine back. Long press: who reacted. */
export function ReactionChips({ reactions, mine, onToggle, onDetails }: { reactions: ReactionGroup[]; mine: boolean; onToggle?: (g: ReactionGroup) => void; onDetails?: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  if (!reactions.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, justifyContent: mine ? 'flex-end' : 'flex-start', marginTop: -6, paddingHorizontal: 6 }}>
      {reactions.map((g) => (
        <Pressable
          key={`${g.kind}:${g.value}`}
          onPress={() => (onToggle ? onToggle(g) : onDetails?.())}
          onLongPress={onDetails}
          delayLongPress={300}
          accessibilityRole="button"
          accessibilityLabel={`${g.kind === 'emoji' ? g.value : g.kind === 'gif' ? 'GIF' : 'Sticker'}: ${g.count} ${g.count === 1 ? 'reacción' : 'reacciones'}${g.mine ? ', incluida la tuya' : ''}`}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 3,
            minHeight: 26,
            paddingHorizontal: 7,
            borderRadius: radius.pill,
            borderWidth: 2,
            borderColor: g.mine ? palette.tangerine : c.border,
            backgroundColor: g.mine ? palette.sunshine : c.surface,
            boxShadow: `1px 1px 0px ${c.shadow}`,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          })}
        >
          <ReactionGlyph r={g} size={15} />
          {g.count > 1 && (
            <Text variant="tiny" color={g.mine ? palette.ink : c.text}>
              {formatNumber(g.count)}
            </Text>
          )}
        </Pressable>
      ))}
    </View>
  );
}

/** Who reacted with what (tabs per type, like WhatsApp). */
export function ReactorsSheet({ reactions, members, meId, onClose, onRemoveMine }: { reactions: ReactionGroup[] | null; members: User[]; meId?: string; onClose: () => void; onRemoveMine: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [tab, setTab] = useState<string>('all');
  if (!reactions) return null;
  const total = reactions.reduce((a, g) => a + g.count, 0);
  const rows = reactions.filter((g) => tab === 'all' || `${g.kind}:${g.value}` === tab).flatMap((g) => g.userIds.map((u) => ({ g, user: members.find((m) => m.id === u) })));
  return (
    <AppModal visible onClose={onClose} title="Reacciones" maxWidth={440}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {[{ key: 'all', label: `Todas ${formatNumber(total)}` }, ...reactions.map((g) => ({ key: `${g.kind}:${g.value}`, g }))].map((t) => {
          const sel = tab === t.key;
          return (
            <Pressable key={t.key} onPress={() => setTab(t.key)} accessibilityRole="tab" accessibilityState={{ selected: sel }} style={{ flexDirection: 'row', gap: 4, alignItems: 'center', paddingHorizontal: 10, height: 34, borderRadius: radius.pill, borderWidth: 2, borderColor: c.border, backgroundColor: sel ? palette.sunshine : c.surface }}>
              {'g' in t && t.g ? (
                <>
                  <ReactionGlyph r={t.g} size={16} />
                  <Text variant="small" color={sel ? palette.ink : c.text}>
                    {formatNumber(t.g.count)}
                  </Text>
                </>
              ) : (
                <Text variant="small" color={sel ? palette.ink : c.text}>
                  {'label' in t ? t.label : ''}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      <View style={{ gap: 6, marginTop: 8 }}>
        {rows.map(({ g, user }, i) => {
          const isMe = user?.id === meId || (!user && g.userIds[0] === meId);
          return (
            <Pressable key={`${g.kind}:${g.value}:${i}`} disabled={!isMe} onPress={onRemoveMine} accessibilityRole={isMe ? 'button' : undefined} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
              <Avatar uri={user?.avatarUrl} name={user?.displayName ?? '?'} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyBold">{isMe ? 'Tú' : (user?.displayName ?? 'Alguien que salió del chat')}</Text>
                {isMe && (
                  <Text variant="tiny" muted>
                    Toca para quitar tu reacción
                  </Text>
                )}
              </View>
              <ReactionGlyph r={g} size={22} />
            </Pressable>
          );
        })}
      </View>
    </AppModal>
  );
}
