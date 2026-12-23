import { useLocalSearchParams, useIsFocused } from 'expo-router';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { Avatar, Card, EmptyState, Screen, SkeletonCard, Text } from '@/components/ui';
import { useTycoonCatalog, useUserTycoon } from '@/features/tiendita/api';
import { StageSteps } from '@/features/tiendita/parts';
import { ShopScene } from '@/features/tiendita/Scene';
import { formatNumber } from '@/lib/format';
import { palette } from '@/theme/tokens';

/** A friend's shop, read-only (no coins: those are private). */
export default function FriendTienditaScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const reduced = useReducedMotion();
  // the street stops when another screen covers it
  const focused = useIsFocused();
  const catalog = useTycoonCatalog().data;
  const q = useUserTycoon(id);
  const state = q.data;
  const first = state?.owner?.displayName.split(' ')[0];

  return (
    <Screen title={first ? `Tiendita de ${first}` : 'Tiendita'} subtitle="Solo para mirar 👀" back="/app/tiendita" maxWidth={900} refreshing={q.isRefetching} onRefresh={() => q.refetch()}>
      {q.isError ? (
        <EmptyState emoji="🙈" title="No encontramos esa tiendita" message="Solo puedes visitar las tienditas de tus amigos." />
      ) : !catalog || !state ? (
        <>
          <SkeletonCard height={80} />
          <SkeletonCard height={300} />
        </>
      ) : (
        <>
          <Card tint={palette.sunshine}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar uri={state.owner?.avatarUrl} name={state.owner?.displayName} size={52} />
              <View style={{ flex: 1 }}>
                <Text variant="h3" color={palette.ink} numberOfLines={1}>
                  {state.name ?? catalog.shops.find((s) => s.id === state.shop)?.name}
                </Text>
                <Text variant="small" color={palette.ink}>
                  ⭐ Popularidad {formatNumber(state.popularity)} · {state.owned.length} de {state.total} mejoras
                </Text>
              </View>
            </View>
          </Card>
          <ShopScene catalog={catalog} state={state} reducedMotion={!!reduced || !focused} />
          <StageSteps catalog={catalog} stage={state.stage} />
          {!state.owned.length && <EmptyState emoji="🛒" title={`${first ?? 'Tu amigo'} recién parte con su carrito`} message="¡Vuelve pronto a ver cómo crece!" />}
        </>
      )}
    </Screen>
  );
}
