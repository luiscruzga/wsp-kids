/** Parent view: everything the child published (Taller games and Mundo Pandi worlds). */
import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { useChildCreations } from '@/hooks/queries';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export function ChildCreationsCard({ childId, childName }: { childId: string; childName: string }) {
  const { theme } = useTheme();
  const [page, setPage] = useState(1);
  const q = useChildCreations(childId, page);
  const items = q.data?.items ?? [];
  const first = childName.split(' ')[0];
  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Juegos y mundos publicados" subtitle={`Lo que ${first} creó y subió. Solo sus amistades aprobadas pueden ver lo compartido.`} />
        {q.isLoading ? (
          <SkeletonCard height={120} />
        ) : !items.length ? (
          <EmptyState emoji="🛠️" title="Todavía no ha publicado nada" />
        ) : (
          <View style={{ gap: 8 }}>
            {items.map((c) => (
              <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt }}>
                <View style={{ width: 48, height: 48, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {c.thumbUrl ? <Image source={{ uri: c.thumbUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontSize: 24, lineHeight: 30 }}>{c.emoji ?? (c.kind === 'game' ? '🎮' : '🧱')}</Text>}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyBold" numberOfLines={1}>
                    {c.title}
                  </Text>
                  <Text variant="tiny" muted numberOfLines={1}>
                    {c.kind === 'game' ? 'Juego del Taller' : `Mundo · ${formatNumber(c.blocks ?? 0)} bloques`} · {formatDate(c.updatedAt)} · {formatNumber(c.likeCount)} me gusta
                    {c.remixOfId ? ' · versión de otra creación' : ''}
                  </Text>
                </View>
                <Badge label={c.shared ? 'Compartido' : 'Privado'} tone={c.shared ? 'info' : 'neutral'} />
              </View>
            ))}
          </View>
        )}
        {(q.data?.totalPages ?? 1) > 1 && (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Anteriores" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
            <Button label="Más" size="sm" variant="secondary" disabled={page >= (q.data?.totalPages ?? 1)} onPress={() => setPage((p) => p + 1)} />
          </View>
        )}
      </View>
    </Card>
  );
}
