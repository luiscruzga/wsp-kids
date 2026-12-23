/** "De mis amigos": shared games / worlds of approved friends, with author, like and "Hacer mi versión". */
import { Image } from 'expo-image';
import { Copy, Eye, Play } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Avatar, Button, Card, EmptyState, SkeletonList, Text } from '@/components/ui';
import { useCreations, useLikeCreation } from '@/hooks/queries';
import type { Creation, CreationKind } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';
import { LikeButton } from './LikeButton';

const COPY = {
  game: { open: 'Jugar', icon: Play, empty: 'Cuando un amigo comparta un juego del Taller, aparece aquí.', emoji: '🎮', count: (c: Creation) => `${formatNumber(c.playCount)} ${c.playCount === 1 ? 'partida' : 'partidas'}` },
  world: { open: 'Ver', icon: Eye, empty: 'Cuando un amigo comparta un mundo, aparece aquí.', emoji: '🧱', count: (c: Creation) => `${formatNumber(c.blocks ?? 0)} bloques` },
} as const;

export function FriendsCreations({ kind, onOpen, onRemix, remixing }: { kind: CreationKind; onOpen: (c: Creation) => void; onRemix: (c: Creation) => void; remixing?: string | null }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(1);
  const q = useCreations('friends', kind, page);
  const like = useLikeCreation();
  const copy = COPY[kind];
  const items = q.data?.items ?? [];

  if (q.isLoading) return <SkeletonList count={3} />;
  if (q.isError) return <EmptyState emoji="📡" title="No pudimos cargar" message="Revisa tu conexión y prueba de nuevo." action={<Button label="Reintentar" variant="secondary" onPress={() => void q.refetch()} />} />;
  if (!items.length) return <EmptyState emoji="🤝" title="Todavía no hay nada por aquí" message={copy.empty} />;

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {items.map((c, i) => (
          <Animated.View key={c.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 50).springify().damping(16).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 300, maxWidth: 494 }}>
            <Card lift={4}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ width: 92, height: 92, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: candy[i % candy.length], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {c.thumbUrl ? <Image source={{ uri: c.thumbUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontSize: 44, lineHeight: 52 }}>{c.emoji ?? copy.emoji}</Text>}
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <Text variant="h3" numberOfLines={1}>
                    {c.title}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Avatar uri={c.owner?.avatarUrl} name={c.owner?.displayName} size={22} />
                    <Text variant="small" muted numberOfLines={1} style={{ flex: 1 }}>
                      de {c.owner?.displayName ?? 'un amigo'} · {copy.count(c)}
                      {c.remixOfId ? ' · versión' : ''}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 4 }}>
                    <Button label={copy.open} icon={copy.icon} size="sm" onPress={() => onOpen(c)} />
                    <Button label="Hacer mi versión" icon={Copy} size="sm" variant="secondary" loading={remixing === c.id} onPress={() => onRemix(c)} />
                    <LikeButton liked={c.liked} count={c.likeCount} label={c.title} onToggle={(next) => like.mutate({ id: c.id, like: next })} />
                  </View>
                </View>
              </View>
            </Card>
          </Animated.View>
        ))}
      </View>
      {(q.data?.totalPages ?? 1) > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Button label="Anteriores" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
          <Text variant="small" color={theme.colors.textMuted}>
            {page} de {q.data?.totalPages}
          </Text>
          <Button label="Más" size="sm" variant="secondary" disabled={page >= (q.data?.totalPages ?? 1)} onPress={() => setPage((p) => p + 1)} />
        </View>
      )}
    </View>
  );
}
