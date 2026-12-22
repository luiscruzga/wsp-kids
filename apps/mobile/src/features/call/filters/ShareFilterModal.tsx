/** "Regalar filtro": pick approved friends; the filter shows up in their collection. */
import { Check } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Button, EmptyState, SkeletonList, Text, useToast } from '@/components/ui';
import { useFilterShares, useFriends, useShareFilter } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { CallFilter } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export function ShareFilterModal({ filter, onClose }: { filter: CallFilter | null; onClose: () => void }) {
  const { theme } = useTheme();
  const toast = useToast();
  const friends = useFriends();
  const shares = useFilterShares(filter?.id);
  const share = useShareFilter();
  const [picked, setPicked] = useState<string[]>([]);
  const given = new Set(shares.data?.userIds ?? []);

  const close = () => {
    setPicked([]);
    onClose();
  };
  const send = () => {
    if (!filter || !picked.length) return;
    share.mutate(
      { id: filter.id, userIds: picked },
      {
        onSuccess: (r) => {
          toast.success(r.shared === 1 ? '¡Filtro regalado! 🎁' : `¡Regalaste tu filtro a ${r.shared} amigos! 🎁`);
          close();
        },
        onError: (e) => toast.error('No se pudo regalar', errorMessage(e)),
      },
    );
  };

  return (
    <AppModal
      visible={!!filter}
      onClose={close}
      title={`Regalar ${filter?.cover ?? ''}`}
      subtitle="Elige a quién se lo regalas. Lo podrán usar en sus videollamadas."
      footer={
        <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
          <Button label="Cancelar" variant="ghost" onPress={close} />
          <Button label="Regalar 🎁" onPress={send} disabled={!picked.length} loading={share.isPending} />
        </View>
      }
    >
      {friends.isLoading || shares.isLoading ? (
        <SkeletonList count={3} />
      ) : !friends.data?.length ? (
        <EmptyState emoji="🫂" title="Aún no tienes amigos en Pandi" message="Cuando tengas amistades aprobadas podrás regalarles tus filtros." />
      ) : (
        <View style={{ gap: 8 }}>
          {friends.data.map((f) => {
            const done = given.has(f.user.id);
            const on = picked.includes(f.user.id);
            return (
              <Pressable
                key={f.user.id}
                disabled={done}
                onPress={() => setPicked((p) => (on ? p.filter((x) => x !== f.user.id) : [...p, f.user.id]))}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on || done, disabled: done }}
                accessibilityLabel={f.user.displayName}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: on ? palette.sunshine : theme.colors.surface, opacity: done ? 0.6 : 1 }}
              >
                <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={36} />
                <Text variant="bodyBold" color={on ? palette.ink : undefined} style={{ flex: 1 }} numberOfLines={1}>
                  {f.user.displayName}
                </Text>
                {done ? (
                  <Text variant="tiny" muted>
                    Ya lo tiene
                  </Text>
                ) : (
                  <View style={{ width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: on ? palette.mint : theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
                    {on && <Check size={16} color={palette.ink} strokeWidth={3} />}
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      )}
    </AppModal>
  );
}
