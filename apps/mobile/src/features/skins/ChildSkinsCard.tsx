/** Parent view: every skin the child created (image-based ones flagged), like the image log. */
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { useChildSkins } from '@/hooks/queries';
import { formatDate } from '@/lib/format';

import { SkinTile } from './SkinTile';

export function ChildSkinsCard({ childId, childName }: { childId: string; childName: string }) {
  const [page, setPage] = useState(1);
  const q = useChildSkins(childId, page);
  const items = q.data?.items ?? [];
  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Skins del avatar 3D" subtitle={`Las que creó ${childName.split(' ')[0]}. Las hechas con fotos llevan 📷.`} />
        {q.isLoading ? (
          <SkeletonCard height={120} />
        ) : !items.length ? (
          <EmptyState emoji="🎨" title="Todavía no ha creado skins" />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {items.map((s) => (
              <SkinTile
                key={s.id}
                name={s.name}
                url={s.textureUrl}
                width={104}
                badge={s.source === 'image' ? '📷' : s.shared ? '🤝' : undefined}
                footer={
                  <Text variant="tiny" muted>
                    {formatDate(s.createdAt)}
                  </Text>
                }
              />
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
