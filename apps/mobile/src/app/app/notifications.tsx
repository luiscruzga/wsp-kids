import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { AlertTriangle, Bell, CheckCheck, MessageCircle, Phone, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Button, EmptyState, Screen, SkeletonList, Text } from '@/components/ui';
import { post, useNotifications } from '@/hooks/queries';
import { formatDateTime } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const ICONS: Record<string, { Icon: typeof Bell; color: string }> = {
  alert: { Icon: AlertTriangle, color: palette.tangerine },
  sos: { Icon: AlertTriangle, color: palette.danger },
  message: { Icon: MessageCircle, color: palette.sky },
  call: { Icon: Phone, color: palette.mint },
  friend_request: { Icon: UserPlus, color: palette.sunshine },
};

export default function Notifications() {
  const { theme } = useTheme();
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const list = useNotifications(page);

  const markAll = async () => {
    await post('/v1/notifications/read', { all: true });
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['sync'] });
  };

  return (
    <Screen title="Avisos" actions={<Button label="Marcar leídos" icon={CheckCheck} size="sm" variant="secondary" onPress={markAll} />} maxWidth={760} refreshing={list.isRefetching} onRefresh={() => list.refetch()}>
      {list.isLoading ? (
        <SkeletonList count={6} avatar={40} />
      ) : !list.data?.items.length ? (
        <EmptyState emoji="🔔" title="Todo tranquilo" message="Aquí verás alertas, solicitudes y novedades." />
      ) : (
        <View style={{ gap: 8 }}>
          {list.data.items.map((n, i) => {
            const kind = Object.keys(ICONS).find((k) => n.type.startsWith(k)) ?? 'message';
            const { Icon, color } = ICONS[kind];
            return (
              <Animated.View key={n.id} entering={FadeInDown.delay(Math.min(i, 8) * 40)}>
                <Pressable
                  onPress={async () => {
                    if (!n.readAt) post('/v1/notifications/read', { ids: [n.id] }).then(() => qc.invalidateQueries({ queryKey: ['notifications'] }));
                    const url = n.data?.url;
                    if (typeof url === 'string') router.push(url as any);
                  }}
                  style={({ pressed }) => ({
                    flexDirection: 'row',
                    gap: 12,
                    padding: 14,
                    borderRadius: radius.lg,
                    borderWidth: 2,
                    borderColor: n.readAt ? theme.colors.borderSoft : theme.colors.border,
                    backgroundColor: n.readAt ? 'transparent' : theme.colors.surface,
                    boxShadow: n.readAt ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
                    transform: [{ scale: pressed ? 0.99 : 1 }],
                  })}
                >
                  <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                    <Icon size={20} color={palette.ink} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyBold">{n.title}</Text>
                    <Text variant="small" muted numberOfLines={3}>
                      {n.body}
                    </Text>
                    <Text variant="tiny" muted>
                      {formatDateTime(n.createdAt)}
                    </Text>
                  </View>
                  {!n.readAt && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: theme.colors.primary, marginTop: 6 }} />}
                </Pressable>
              </Animated.View>
            );
          })}
          {list.data.totalPages > 1 && (
            <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10 }}>
              <Button label="Anteriores" variant="secondary" size="sm" disabled={page >= list.data.totalPages} onPress={() => setPage(page + 1)} />
              <Button label="Recientes" variant="secondary" size="sm" disabled={page <= 1} onPress={() => setPage(page - 1)} />
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}
