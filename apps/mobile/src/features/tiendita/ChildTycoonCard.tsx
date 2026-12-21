/** Parent view: how the child's shop is going and where the coins came from (chores, homework, learning). */
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Card, EmptyState, SectionTitle, SkeletonCard, Text } from '@/components/ui';
import { formatNumber } from '@/lib/format';

import { useChildTycoon, useTycoonCatalog } from './api';
import { shopLine } from './parts';
import { ShopScene } from './Scene';

export function ChildTycoonCard({ childId, childName }: { childId: string; childName: string }) {
  const reduced = useReducedMotion();
  const catalog = useTycoonCatalog().data;
  const q = useChildTycoon(childId);
  const state = q.data;
  const first = childName.split(' ')[0];
  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Mi tiendita" subtitle={`El negocio de ${first} crece solo con monedas ganadas por tareas, deberes y juegos de Aprender. No hay dinero real.`} />
        {q.isError ? (
          <EmptyState emoji="🏪" title="No se pudo cargar la tiendita" />
        ) : !catalog || !state ? (
          <SkeletonCard height={160} />
        ) : (
          <>
            <Text variant="bodyBold">{shopLine(catalog, state)}</Text>
            <ShopScene catalog={catalog} state={state} reducedMotion={!!reduced} maxHeight={240} />
            {state.coins && (
              <View style={{ gap: 4 }}>
                <Text variant="small" muted>
                  Monedas: {formatNumber(state.coins.balance)} disponibles · {formatNumber(state.coins.earned)} ganadas · {formatNumber(state.coins.spent)} gastadas
                </Text>
                {state.coins.breakdown
                  .filter((b) => b.source !== 'welcome')
                  .map((b) => (
                    <View key={b.source} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Text variant="small">
                        {b.emoji} {b.label}
                      </Text>
                      <Text variant="small" muted>
                        {formatNumber(b.count)} · {formatNumber(b.coins)} monedas
                      </Text>
                    </View>
                  ))}
              </View>
            )}
          </>
        )}
      </View>
    </Card>
  );
}
