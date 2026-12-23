import { Image } from 'expo-image';
import { Flag, Gamepad2, Megaphone, MoreHorizontal, Phone, Play, Video } from 'lucide-react-native';
import { memo, useState } from 'react';
import { Linking, Platform, Pressable, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { Avatar, colorFor, Text } from '@/components/ui';
import { SourceBadge } from '@/features/games/GameTile';
import { StickerMessage } from '@/features/stickers/StickerMessage';
import { CATEGORY_LABEL, type Game, type Message } from '@/lib/api-types';
import { formatTime } from '@/lib/format';
import { useWallpaperTone } from './wallpaperTone';
import { animatedEmojiUrl, bigEmojiCount } from '@/features/emoji/big-emoji';
import { hasActions } from '@/features/chat-extras/MessageActions';
import { PollCard } from '@/features/chat-extras/PollCard';
import { SkinCard } from '@/features/skins/SkinCard';
import { DareCard } from '@/features/progress/DareCard';
import { ArcadeCard } from '@/features/arcade/ui/ArcadeCard';
import { buzzStyleOf } from '@/features/chat-extras/buzz-styles';
import { LinkCard } from '@/features/links/LinkCard';
import { ReactionChips } from '@/features/chat-extras/Reactions';
import { VoiceMessage } from '@/features/chat-extras/VoiceMessage';
import { GifMessage } from '@/features/gifs/GifPicker';
import { AnnouncementMessage } from '@/features/announcements/AnnouncementMessage';
import type { ReactionGroup, ReplyQuote } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

/** Sticker ids accepted by the API (docs/api-contract.md) → emoji. */
export const STICKER_EMOJI: Record<string, string> = { wave: '👋', heart: '❤️', lol: '😂', gg: '🏆', party: '🥳', cool: '😎', thumbs: '👍', star: '⭐', fire: '🔥', sleep: '😴', hug: '🫶', wow: '🤩' };

export const NOTICE_TEXT: Record<string, string> = {
  no_bad_words: 'En esta sala no se dicen malas palabras. ¡Hablemos con cariño! 💛',
  mature_topic: 'Ese tema es de grandes. Mejor hablemos de otra cosa 🙂',
  be_kind: 'Recuerden tratarse con respeto. Todos somos amigos aquí 🤝',
  bedtime: 'Ya es hora de descansar. ¡Mañana siguen jugando! 🌙',
  personal_info: 'No compartan direcciones, teléfonos ni contraseñas 🔒',
};

export function gameUrl(g: Game): string | null {
  if (g.url) return g.url;
  if (g.robloxPlaceId) return `https://www.roblox.com/games/${g.robloxPlaceId}`;
  return null;
}

export function GameCard({ game, compact }: { game: Game; compact?: boolean }) {
  const { theme } = useTheme();
  const url = gameUrl(game);
  return (
    <View style={{ width: compact ? 220 : 250, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, overflow: 'hidden' }}>
      <View style={{ height: 110, backgroundColor: colorFor(game.name), alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderColor: palette.ink }}>
        {game.thumbnailUrl ? (
          <Image source={{ uri: game.thumbnailUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
        ) : (
          <Gamepad2 size={44} color={palette.ink} strokeWidth={2} />
        )}
        <SourceBadge source={game.source ?? 'pandi'} platform={game.platform} />
        {!!(game.minAge || game.contentRating) && (
          <View style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1.5, borderColor: palette.ink, paddingHorizontal: 6 }}>
            <Text variant="tiny" color={palette.ink}>
              {game.contentRating ?? `${game.minAge}+`}
            </Text>
          </View>
        )}
      </View>
      <View style={{ padding: 10, gap: 6 }}>
        <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
          {game.name}
        </Text>
        {!!game.genre && (
          <Text variant="small" color={palette.ink2} numberOfLines={1}>
            {game.genre}
          </Text>
        )}
        {url && (
          <Pressable
            onPress={() => Linking.openURL(url)}
            accessibilityRole="link"
            accessibilityLabel={`Jugar ${game.name}`}
            style={({ pressed }) => ({ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: radius.sm, backgroundColor: palette.ink, transform: [{ scale: pressed ? 0.96 : 1 }] })}
          >
            <Play size={15} color="#fff" fill="#fff" />
            <Text variant="small" color="#fff">
              Jugar
            </Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

interface Props {
  message: Message;
  mine: boolean;
  showSender: boolean;
  onImagePress?: (url: string) => void;
  parentView?: boolean;
  // chat extras
  meId?: string;
  /** long-press (native) / right-click or "⋯" (web) → action sheet */
  onActions?: (m: Message) => void;
  /** tap on a reaction chip (same reaction / take mine back) */
  onToggleReaction?: (m: Message, g: ReactionGroup) => void;
  /** long-press on the chips: who reacted */
  onReactionDetails?: (m: Message) => void;
  /** tap on the quoted message of a reply: jump to it */
  onQuotePress?: (id: string) => void;
  /** briefly highlighted (search result / jump to a reply) */
  highlighted?: boolean;
}

/** Quoted message inside a reply bubble. */
function Quote({ q, mine, onPress }: { q: ReplyQuote; mine: boolean; onPress?: (id: string) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const color = colorFor(q.senderName ?? '?');
  return (
    <Pressable
      onPress={q.deleted ? undefined : () => onPress?.(q.id)}
      accessibilityRole="button"
      accessibilityLabel={`Responde a ${q.senderName ?? 'un mensaje'}: ${q.preview}`}
      style={{ flexDirection: 'row', gap: 8, alignItems: 'center', borderRadius: radius.sm, overflow: 'hidden', backgroundColor: mine ? 'rgba(255,247,236,0.28)' : c.surfaceAlt, marginBottom: 6, minWidth: 140 }}
    >
      <View style={{ width: 4, alignSelf: 'stretch', backgroundColor: mine ? palette.cream : color }} />
      <View style={{ flex: 1, paddingVertical: 5, paddingRight: 8 }}>
        <Text variant="tiny" color={mine ? c.onPrimary : color === palette.sunshine ? c.textMuted : color} numberOfLines={1}>
          {q.senderName ?? 'Mensaje'}
        </Text>
        <Text variant="small" color={mine ? c.onPrimary : c.textMuted} numberOfLines={2} style={q.deleted ? { fontStyle: 'italic' } : undefined}>
          {q.preview}
        </Text>
      </View>
      {!!q.mediaUrl && <Image source={{ uri: q.mediaUrl }} style={{ width: 40, height: 40 }} contentFit="cover" />}
    </Pressable>
  );
}

export const MessageBubble = memo(function MessageBubble({ message: m, mine, showSender, onImagePress, parentView, meId, onActions, onToggleReaction, onReactionDetails, onQuotePress, highlighted }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [hover, setHover] = useState(false);
  const onDark = useWallpaperTone() === 'dark';
  const looseText = onDark ? { backgroundColor: 'rgba(20,16,40,0.55)', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' as const } : null;

  if (m.kind === 'parent_notice') {
    return (
      <Animated.View entering={FadeInUp.springify().damping(15).stiffness(220).mass(1)} style={{ alignSelf: 'center', maxWidth: 460, width: '92%', marginVertical: 8 }}>
        <View style={{ flexDirection: 'row', gap: 10, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderStyle: 'dashed', borderColor: c.border, backgroundColor: c.notice }}>
          <Megaphone size={22} color={c.text} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="tiny">AVISO DE UN ADULTO</Text>
            <Text variant="bodyBold">{m.meta?.noticePreset && m.meta.noticePreset !== 'custom' ? NOTICE_TEXT[m.meta.noticePreset] ?? m.body : m.body}</Text>
          </View>
        </View>
      </Animated.View>
    );
  }

  // ── chat extras: buzz pill ──
  if (m.kind === 'buzz' && (!m.deletedAt || parentView)) {
    const who = m.sender?.displayName ?? 'Alguien';
    const bs = buzzStyleOf(m.meta?.buzzStyle);
    return (
      <Animated.View entering={FadeInUp.springify().damping(12).stiffness(220).mass(1)} style={{ alignSelf: 'center', marginVertical: 6 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: bs.color, borderWidth: 2, borderColor: palette.ink, boxShadow: `2px 2px 0px ${palette.ink}`, transform: [{ rotate: '-1.5deg' }] }}>
          <Text variant="bodyBold" color={palette.ink}>
            {bs.emoji} {mine ? `¡${bs.mine}!` : `¡${who} ${parentView ? bs.verb.replace(/^te /, '') : bs.verb}!`}
          </Text>
          <Text variant="tiny" color={palette.ink}>
            {formatTime(m.createdAt)}
            {parentView && m.deletedAt ? ' · eliminado' : ''}
          </Text>
        </View>
      </Animated.View>
    );
  }

  if (m.kind === 'system' || m.kind === 'call') {
    const Icon = m.meta?.callKind === 'video' ? Video : Phone;
    return (
      <View style={{ alignSelf: 'center', flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.borderSoft, marginVertical: 6 }}>
        {m.kind === 'call' && <Icon size={13} color={c.textMuted} />}
        <Text variant="small" muted>
          {m.body} · {formatTime(m.createdAt)}
        </Text>
      </View>
    );
  }

  const isSticker = m.kind === 'sticker';
  // ── chat extras: deleted / big emoji / poll ──
  const deletedForKid = !!m.deletedAt && !parentView;
  const bigEmoji = m.kind === 'text' && !deletedForKid ? bigEmojiCount(m.body) : 0;
  const animatedUrl = bigEmoji === 1 ? animatedEmojiUrl(m.body.trim()) : null;
  const bare = (isSticker || m.kind === 'gif' || m.kind === 'announcement' || m.kind === 'game' || m.kind === 'skin' || m.kind === 'challenge_card' || m.kind === 'arcade' || (m.kind === 'link' && !!m.meta?.link) || bigEmoji > 0) && !deletedForKid;
  const bubbleBg = bare ? 'transparent' : m.kind === 'poll' && !deletedForKid ? c.surface : mine ? c.bubbleMine : m.kind === 'game' ? 'transparent' : c.bubbleOther;
  const fg = mine ? c.onPrimary : c.text;
  const actions = !parentView && onActions && hasActions(m) ? () => onActions(m) : undefined;

  return (
    <Animated.View entering={m.pending ? FadeInUp.duration(160) : undefined} style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 8, marginTop: showSender ? 10 : 3, borderRadius: radius.md, backgroundColor: highlighted ? 'rgba(255,200,61,0.35)' : 'transparent' }}>
      {!mine && (
        <View style={{ width: 32 }}>{showSender && <Avatar uri={m.sender?.avatarUrl} name={m.sender?.displayName} size={32} />}</View>
      )}
      <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start', gap: 3 }}>
        {showSender && !mine && (
          <Text variant="tiny" color={onDark ? '#fff' : colorFor(m.sender?.displayName) === palette.sunshine ? c.textMuted : colorFor(m.sender?.displayName)} style={[{ marginLeft: 4 }, looseText]}>
            {m.sender?.displayName}
          </Text>
        )}
        <View style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'center', gap: 4 }}>
        <Pressable
          onLongPress={actions}
          // web only (react-native-web forwards it): right-click opens the menu
          {...({
            onContextMenu: actions
              ? (e: { preventDefault?: () => void }) => {
                  e.preventDefault?.();
                  actions();
                }
              : undefined,
          } as object)}
          onHoverIn={actions ? () => setHover(true) : undefined}
          onHoverOut={actions ? () => setHover(false) : undefined}
          delayLongPress={350}
          accessibilityHint={actions ? 'Mantén presionado para ver opciones' : undefined}
          style={{
            backgroundColor: bubbleBg,
            borderWidth: bare ? 0 : 2,
            borderColor: m.flagged && parentView ? c.danger : c.border,
            borderRadius: radius.lg,
            borderBottomRightRadius: mine ? 6 : radius.lg,
            borderBottomLeftRadius: mine ? radius.lg : 6,
            padding: m.kind === 'text' ? 0 : 4,
            paddingHorizontal: m.kind === 'text' ? 14 : 4,
            paddingVertical: m.kind === 'text' ? 9 : 4,
            opacity: m.pending ? 0.65 : 1,
            boxShadow: bare ? undefined : `2px 2px 0px ${c.shadow}`,
          }}
        >
          {deletedForKid ? (
            <Text color={fg} style={{ fontStyle: 'italic', opacity: 0.85, paddingHorizontal: m.kind === 'text' ? 0 : 10, paddingVertical: m.kind === 'text' ? 0 : 5 }}>
              🚫 {mine ? 'Eliminaste este mensaje' : 'Mensaje eliminado'}
            </Text>
          ) : (
            <>
          {!!m.replyTo && <Quote q={m.replyTo} mine={mine} onPress={onQuotePress} />}
          {parentView && !!m.deletedAt && (
            <Text variant="tiny" color={c.danger} style={{ paddingHorizontal: m.kind === 'text' ? 0 : 8 }}>
              🗑️ ELIMINADO PARA TODOS
            </Text>
          )}
          {m.kind === 'text' && bigEmoji > 0 ? (
            animatedUrl ? (
              <Image source={{ uri: animatedUrl }} style={{ width: 96, height: 96 }} contentFit="contain" accessibilityLabel={m.body} />
            ) : (
              <Text style={{ fontSize: bigEmoji === 1 ? 56 : 42, lineHeight: bigEmoji === 1 ? 68 : 52 }}>{m.body.trim()}</Text>
            )
          ) : m.kind === 'text' && (
            <Text color={fg} selectable={Platform.OS === 'web'}>
              {parentView && m.bodyOriginal ? m.bodyOriginal : m.body}
            </Text>
          )}
          {m.kind === 'text' && parentView && !!m.bodyOriginal && (
            <Text variant="tiny" color={c.textMuted} style={{ marginTop: 2 }}>
              Los demás vieron: {m.body}
            </Text>
          )}
          {m.kind === 'sticker' && <StickerMessage message={m} mine={mine} parentView={parentView} />}
          {m.kind === 'voice' && <VoiceMessage message={m} mine={mine} />}
          {m.kind === 'gif' && !!m.meta?.gif && !deletedForKid && <GifMessage gif={m.meta.gif} />}
          {m.kind === 'announcement' && !deletedForKid && <AnnouncementMessage message={m} mine={mine} />}
          {m.kind === 'image' && m.meta?.mediaUrl && (
            <Pressable onPress={() => onImagePress?.(m.meta!.mediaUrl!)} accessibilityLabel="Ver imagen">
              <Image
                source={{ uri: m.meta.mediaUrl }}
                style={{ width: 230, height: Math.min(320, 230 * ((m.meta.height ?? 3) / (m.meta.width ?? 4))), borderRadius: radius.md }}
                contentFit="cover"
                transition={200}
              />
            </Pressable>
          )}
          {m.kind === 'image' && !!m.body && (
            <Text color={fg} style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
              {m.body}
            </Text>
          )}
          {m.kind === 'game' && m.meta?.game && <GameCard game={m.meta.game} />}
          {m.kind === 'skin' && !deletedForKid && <SkinCard message={m} mine={mine} parentView={parentView} />}
          {m.kind === 'challenge_card' && !deletedForKid && <DareCard message={m} mine={mine} parentView={parentView} />}
          {m.kind === 'arcade' && !deletedForKid && <ArcadeCard message={m} mine={mine} parentView={parentView} />}
          {m.kind === 'link' && !!m.meta?.link && !deletedForKid && <LinkCard message={m} mine={mine} />}
          {m.kind === 'poll' && <PollCard message={m} meId={meId} parentView={parentView} />}
          {parentView && !!m.edits?.length && (
            <View style={{ marginTop: 6, gap: 2, borderTopWidth: 1.5, borderTopColor: c.borderSoft, paddingTop: 4, paddingHorizontal: m.kind === 'text' ? 0 : 8 }}>
              {m.edits.map((e, i) => (
                <Text key={i} variant="tiny" color={mine ? c.onPrimary : c.textMuted}>
                  ✏️ Antes ({formatTime(e.at)}): {e.bodyOriginal ?? e.body}
                </Text>
              ))}
            </View>
          )}
            </>
          )}
        </Pressable>
        {actions && Platform.OS === 'web' && (
          <Pressable
            onPress={actions}
            onHoverIn={() => setHover(true)}
            accessibilityRole="button"
            accessibilityLabel="Opciones del mensaje"
            style={{ width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: c.surface, borderWidth: 1.5, borderColor: c.borderSoft, opacity: hover ? 1 : 0 }}
          >
            <MoreHorizontal size={16} color={c.text} />
          </Pressable>
        )}
        </View>
        {!!m.reactions?.length && !deletedForKid && (
          <ReactionChips reactions={m.reactions} mine={mine} onToggle={parentView || !onToggleReaction ? undefined : (g) => onToggleReaction(m, g)} onDetails={onReactionDetails ? () => onReactionDetails(m) : undefined} />
        )}
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 4 }}>
          {m.flagged && (mine || parentView) && (
            <View style={{ flexDirection: 'row', gap: 3, alignItems: 'center' }}>
              <Flag size={11} color={c.danger} />
              <Text variant="tiny" color={c.danger}>
                {parentView ? m.flagCategories.map((k) => CATEGORY_LABEL[k] ?? k).join(', ') || 'Marcado' : 'Tus papás recibieron un aviso'}
              </Text>
            </View>
          )}
          <Text variant="tiny" muted={!onDark} color={onDark ? '#EDE9FF' : undefined} style={looseText}>
            {m.pending ? 'enviando…' : formatTime(m.createdAt)}
            {m.editedAt && !deletedForKid ? ' · editado' : ''}
          </Text>
        </View>
      </View>
    </Animated.View>
  );
});
