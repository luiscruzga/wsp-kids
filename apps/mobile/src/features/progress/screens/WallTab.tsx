/** "Muro": achievements shared by me and my friends, with fixed emoji reactions and preset cheers. */
import { useInfiniteQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AppModal, Button, EmptyState, IconButton, SkeletonList, Text, useDialog, useToast } from '@/components/ui';
import { get, errorMessage } from '@/lib/api';
import type { Paginated, WallPost } from '@/lib/api-types';
import { formatRelativePast } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useDeletePost, useReact } from '../api';
import { achievementText, cheerText, WALL_CHEERS, WALL_EMOJIS } from '../cosmetics';
import { FramedAvatar, LevelBadge } from '../ui';
import { ShareAchievements } from './MyLevelTab';

const PAGE = 12;

export function WallTab() {
  const q = useInfiniteQuery({
    queryKey: ['progress', 'wall', 'feed'],
    queryFn: ({ pageParam }) => get<Paginated<WallPost>>('/v1/wall', { page: pageParam, pageSize: PAGE }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.totalPages ? last.page + 1 : undefined),
  });
  const posts = q.data?.pages.flatMap((p) => p.items) ?? [];
  const [reacting, setReacting] = useState<WallPost | null>(null);

  return (
    <View style={{ gap: 18 }}>
      <ShareAchievements compact />
      {q.isLoading ? (
        <SkeletonList count={4} />
      ) : !posts.length ? (
        <EmptyState emoji="🧱" title="El muro está tranquilo" message="Cuando tú o tus amigos compartan logros, aparecerán aquí. ¡Sé el primero!" />
      ) : (
        <View style={{ gap: 12 }}>
          {posts.map((p, i) => (
            <PostCard key={p.id} post={p} index={i} onReact={() => setReacting(p)} />
          ))}
          {q.hasNextPage && <Button label="Ver más" variant="secondary" loading={q.isFetchingNextPage} onPress={() => q.fetchNextPage()} />}
        </View>
      )}
      <ReactionPicker post={reacting} onClose={() => setReacting(null)} />
    </View>
  );
}

function PostCard({ post, index, onReact }: { post: WallPost; index: number; onReact: () => void }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const del = useDeletePost();
  const dialog = useDialog();
  const toast = useToast();
  const t = achievementText(post, post.mine);
  const name = post.mine ? 'Tú' : (post.user?.displayName ?? 'Amigo');

  return (
    <Animated.View entering={reduced ? undefined : FadeInDown.delay(Math.min(index, 8) * 50)}>
      <View style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, boxShadow: `4px 4px 0px ${theme.colors.shadow}`, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 }}>
          <FramedAvatar uri={post.user?.avatarUrl} name={post.user?.displayName} frame={post.frame} size={40} />
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="bodyBold" numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              <LevelBadge level={post.level} size="xs" />
            </View>
            <Text variant="tiny" muted>
              {formatRelativePast(post.createdAt)}
            </Text>
          </View>
          {post.mine && (
            <IconButton
              icon={Trash2}
              label="Quitar del muro"
              size={34}
              onPress={async () => {
                if (!(await dialog.confirm({ title: '¿Quitar del muro?', message: 'Tus amigos ya no lo verán. Lo puedes volver a compartir cuando quieras.', confirmLabel: 'Quitar', tone: 'danger' }))) return;
                try {
                  await del.mutateAsync(post.id);
                } catch (e) {
                  toast.error('No se pudo quitar', errorMessage(e));
                }
              }}
            />
          )}
        </View>
        <View style={{ marginHorizontal: 12, padding: 14, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: t.color, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 40 }}>{t.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text variant="h3" color={palette.ink}>
              {t.title}
            </Text>
            {t.detail ? (
              <Text variant="small" color={palette.ink2}>
                {t.detail}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, padding: 12 }}>
          {post.reactions.map((r) => (
            <View
              key={r.reaction}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: post.myReaction === r.reaction ? palette.sunshine : theme.colors.surfaceAlt }}
            >
              <Text variant="small" color={post.myReaction === r.reaction ? palette.ink : theme.colors.text}>
                {r.label ?? r.reaction} {r.count > 1 ? r.count : ''}
              </Text>
            </View>
          ))}
          {!post.mine && <Button label={post.myReaction ? 'Cambiar reacción' : '¡Reaccionar!'} size="sm" variant={post.myReaction ? 'ghost' : 'sunshine'} onPress={onReact} />}
        </View>
      </View>
    </Animated.View>
  );
}

function ReactionPicker({ post, onClose }: { post: WallPost | null; onClose: () => void }) {
  const { theme } = useTheme();
  const react = useReact();
  const toast = useToast();
  const pick = async (reaction: string | null) => {
    if (!post) return;
    try {
      await react.mutateAsync({ postId: post.id, reaction });
      onClose();
    } catch (e) {
      toast.error('No se pudo reaccionar', errorMessage(e));
    }
  };
  return (
    <AppModal visible={!!post} onClose={onClose} title="Reacciona" subtitle="Elige un emoji o un ánimo para tu amigo">
      <View style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
          {WALL_EMOJIS.map((e) => (
            <Pressable
              key={e}
              onPress={() => pick(e)}
              accessibilityRole="button"
              accessibilityLabel={`Reaccionar con ${e}`}
              style={({ pressed }) => ({ width: 56, height: 56, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: post?.myReaction === e ? palette.sunshine : theme.colors.surface, transform: [{ scale: pressed ? 0.9 : 1 }] })}
            >
              <Text style={{ fontSize: 30 }}>{e}</Text>
            </Pressable>
          ))}
        </View>
        <View style={{ gap: 8 }}>
          {WALL_CHEERS.map((c) => (
            <Button key={c.id} label={cheerText(c.id)} variant={post?.myReaction === c.id ? 'sunshine' : 'secondary'} full onPress={() => pick(c.id)} />
          ))}
        </View>
        {post?.myReaction && <Button label="Quitar mi reacción" variant="ghost" onPress={() => pick(null)} />}
      </View>
    </AppModal>
  );
}
