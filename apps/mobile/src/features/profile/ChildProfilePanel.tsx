import { Check, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Badge, Button, Card, EmptyState, SectionTitle, SkeletonList, Text, useToast } from '@/components/ui';
import { usePendingProfileChanges, useProfileChanges, useResolveProfileChange } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildWithSettings, ProfileChange } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { presenceLine, statusLine, usePresenceMap } from '@/features/presence/presence';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const FIELD: Record<ProfileChange['field'], string> = { displayName: 'Nombre', status: 'Estado', bio: 'Descripción' };
const STATUS: Record<ProfileChange['status'], { label: string; tone: 'neutral' | 'danger' | 'success' | 'warning' | 'info' }> = {
  applied: { label: 'Cambiado', tone: 'neutral' },
  pending: { label: 'Pendiente', tone: 'warning' },
  approved: { label: 'Aprobado', tone: 'success' },
  rejected: { label: 'Rechazado', tone: 'neutral' },
  blocked: { label: 'Bloqueado por moderación', tone: 'danger' },
};

/** Parent view: what friends see of the kid, presence, pending name requests and the change history. */
export function ChildProfilePanel({ child }: { child: ChildWithSettings }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const [page, setPage] = useState(1);
  const changes = useProfileChanges(child.id, page);
  const resolve = useResolveProfileChange();
  const presence = usePresenceMap();
  const p = presence.get(child.id);
  const items = changes.data?.items ?? [];
  const pendingQ = usePendingProfileChanges();
  const pending = (pendingQ.data ?? []).filter((i) => i.childId === child.id);

  const decide = (id: string, approve: boolean) =>
    resolve.mutate(
      { id, approve },
      {
        onSuccess: () => toast.success(approve ? 'Nombre aprobado' : 'Solicitud rechazada'),
        onError: (e) => toast.error('No se pudo responder', errorMessage(e)),
      },
    );

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <SectionTitle title="Perfil que ven sus amigos" subtitle={presenceLine(child, p) || undefined} />
        <View style={{ gap: 4 }}>
          <Text variant="bodyBold">{child.displayName}</Text>
          <Text muted={!child.statusMessage}>{statusLine(child.statusMessage) ?? 'Sin estado'}</Text>
          <Text variant="small" muted>
            {child.bio || 'Sin descripción'}
          </Text>
        </View>

        {pending.map((r) => (
          <View key={r.id} style={{ gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceAlt }}>
            <Text variant="bodyBold">
              Quiere llamarse "{r.newValue}"
            </Text>
            <Text variant="small" muted>
              Ahora: {r.oldValue} · {formatDateTime(r.createdAt)}
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button label="Aprobar" icon={Check} size="sm" variant="mint" loading={resolve.isPending} onPress={() => decide(r.id, true)} />
              <Button label="Rechazar" icon={X} size="sm" variant="secondary" disabled={resolve.isPending} onPress={() => decide(r.id, false)} />
            </View>
          </View>
        ))}

        <Text variant="h3">Historial de cambios</Text>
        {changes.isLoading ? (
          <SkeletonList count={3} />
        ) : !items.length ? (
          <EmptyState emoji="📝" title="Sin cambios todavía" message="Aquí verás cuando cambie su nombre, estado o descripción." />
        ) : (
          <View style={{ gap: 8 }}>
            {items.map((r) => (
              <View key={r.id} style={{ gap: 2, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: c.borderSoft }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <Text variant="bodyBold">{FIELD[r.field]}</Text>
                  <Badge label={STATUS[r.status].label} tone={STATUS[r.status].tone} />
                  <Text variant="tiny" muted style={{ marginLeft: 'auto' }}>
                    {formatDateTime(r.createdAt)}
                  </Text>
                </View>
                <Text variant="small" muted numberOfLines={2}>
                  {r.oldValue || '—'} → {r.newValue || '(vacío)'}
                </Text>
                {r.decidedBy && (
                  <Text variant="tiny" muted>
                    Respondió {r.decidedBy.displayName}
                  </Text>
                )}
              </View>
            ))}
            {(changes.data?.totalPages ?? 1) > 1 && (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 }}>
                <Button icon={ChevronLeft} accessibilityLabel="Anterior" size="sm" variant="ghost" disabled={page <= 1} onPress={() => setPage((x) => x - 1)} />
                <Text variant="small">
                  {page} / {changes.data?.totalPages}
                </Text>
                <Button icon={ChevronRight} accessibilityLabel="Siguiente" size="sm" variant="ghost" disabled={page >= (changes.data?.totalPages ?? 1)} onPress={() => setPage((x) => x + 1)} />
              </View>
            )}
          </View>
        )}
      </View>
    </Card>
  );
}
