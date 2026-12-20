import { Image } from 'expo-image';
import { Flag, Gamepad2, Megaphone, Phone, Play, Video } from 'lucide-react-native';
import { memo } from 'react';
import { Linking, Pressable, View } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';

import { Avatar, colorFor, Text } from '@/components/ui';
import { SourceBadge } from '@/features/games/GameTile';
import { CATEGORY_LABEL, type Game, type Message } from '@/lib/api-types';
import { formatTime } from '@/lib/format';
import { useWallpaperTone } from './wallpaperTone';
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
}

export const MessageBubble = memo(function MessageBubble({ message: m, mine, showSender, onImagePress, parentView }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const onDark = useWallpaperTone() === 'dark';
  const looseText = onDark ? { backgroundColor: 'rgba(20,16,40,0.55)', paddingHorizontal: 6, borderRadius: 6, overflow: 'hidden' as const } : null;

  if (m.kind === 'parent_notice') {
    return (
      <Animated.View entering={FadeInUp.springify().damping(15)} style={{ alignSelf: 'center', maxWidth: 460, width: '92%', marginVertical: 8 }}>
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
  const bubbleBg = isSticker ? 'transparent' : mine ? c.bubbleMine : m.kind === 'game' ? 'transparent' : c.bubbleOther;
  const fg = mine ? c.onPrimary : c.text;

  return (
    <Animated.View entering={m.pending ? FadeInUp.duration(160) : undefined} style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start', gap: 8, marginTop: showSender ? 10 : 3 }}>
      {!mine && (
        <View style={{ width: 32 }}>{showSender && <Avatar uri={m.sender?.avatarUrl} name={m.sender?.displayName} size={32} />}</View>
      )}
      <View style={{ maxWidth: '78%', alignItems: mine ? 'flex-end' : 'flex-start', gap: 3 }}>
        {showSender && !mine && (
          <Text variant="tiny" color={onDark ? '#fff' : colorFor(m.sender?.displayName) === palette.sunshine ? c.textMuted : colorFor(m.sender?.displayName)} style={[{ marginLeft: 4 }, looseText]}>
            {m.sender?.displayName}
          </Text>
        )}
        <View
          style={{
            backgroundColor: bubbleBg,
            borderWidth: isSticker || m.kind === 'game' ? 0 : 2,
            borderColor: m.flagged && parentView ? c.danger : c.border,
            borderRadius: radius.lg,
            borderBottomRightRadius: mine ? 6 : radius.lg,
            borderBottomLeftRadius: mine ? radius.lg : 6,
            padding: m.kind === 'text' ? 0 : 4,
            paddingHorizontal: m.kind === 'text' ? 14 : 4,
            paddingVertical: m.kind === 'text' ? 9 : 4,
            opacity: m.pending ? 0.65 : 1,
            boxShadow: isSticker || m.kind === 'game' ? undefined : `2px 2px 0px ${c.shadow}`,
          }}
        >
          {m.kind === 'text' && (
            <Text color={fg} selectable>
              {parentView && m.bodyOriginal ? m.bodyOriginal : m.body}
            </Text>
          )}
          {m.kind === 'text' && parentView && !!m.bodyOriginal && (
            <Text variant="tiny" color={c.textMuted} style={{ marginTop: 2 }}>
              Los demás vieron: {m.body}
            </Text>
          )}
          {m.kind === 'sticker' && <Text style={{ fontSize: 64, lineHeight: 76 }}>{STICKER_EMOJI[m.meta?.sticker ?? m.body ?? ''] ?? m.meta?.sticker ?? m.body}</Text>}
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
        </View>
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
          </Text>
        </View>
      </View>
    </Animated.View>
  );
});
