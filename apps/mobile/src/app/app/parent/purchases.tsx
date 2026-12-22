import { useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Avatar, Badge, Button, Card, EmptyState, Screen, Segmented, SkeletonCard, Text, TextField, useToast } from '@/components/ui';
import { patch, useChildren, usePurchaseRequests } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { PurchaseRequest } from '@/lib/api-types';
import { formatCLP, formatDateTime } from '@/lib/format';

export default function Purchases() {
  const toast = useToast();
  const qc = useQueryClient();
  const [status, setStatus] = useState<'pending' | 'approved' | 'rejected'>('pending');
  const list = usePurchaseRequests(status);
  const children = useChildren();
  const [decide, setDecide] = useState<{ p: PurchaseRequest; status: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');

  const confirm = async () => {
    if (!decide) return;
    const body = { status: decide.status, note: note.trim() || undefined };
    const done = decide.status === 'approved' ? 'Compra aprobada' : 'Compra rechazada';
    try {
      await patch(`/v1/parent/purchase-requests/${decide.p.id}`, body);
      toast.success(done);
      qc.invalidateQueries({ queryKey: ['parent', 'purchases'] });
      setDecide(null);
      setNote('');
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  return (
    <Screen title="Compras" subtitle="Tus peques te piden permiso antes de gastar" maxWidth={820}>
      <Segmented value={status} onChange={setStatus} options={[{ value: 'pending', label: 'Pendientes' }, { value: 'approved', label: 'Aprobadas' }, { value: 'rejected', label: 'Rechazadas' }]} />
      {list.isLoading ? (
        <SkeletonCard />
      ) : !list.data?.length ? (
        <EmptyState emoji="🪙" title="Nada por aquí" message="Cuando pidan permiso para comprar algo, aparecerá aquí." />
      ) : (
        list.data.map((p) => {
          const budget = children.data?.find((c) => c.id === p.child.id)?.settings.monthlyBudgetClp ?? 0;
          return (
            <Card key={p.id} lift={3}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                <Avatar uri={p.child.avatarUrl} name={p.child.displayName} size={48} />
                <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
                  <Text variant="bodyBold">
                    {p.child.displayName} quiere: {p.item}
                  </Text>
                  <Text variant="h2">{formatCLP(p.amountClp)}</Text>
                  {budget > 0 && p.amountClp > budget && <Badge label={`Supera el presupuesto mensual (${formatCLP(budget)})`} tone="warning" />}
                  {p.note && <Text variant="small" muted>“{p.note}”</Text>}
                  <Text variant="tiny" muted>
                    {formatDateTime(p.createdAt)}
                  </Text>
                </View>
                {p.status === 'pending' ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button label="No" icon={X} size="sm" variant="secondary" onPress={() => setDecide({ p, status: 'rejected' })} />
                    <Button label="Sí" icon={Check} size="sm" variant="mint" onPress={() => setDecide({ p, status: 'approved' })} />
                  </View>
                ) : (
                  <Badge label={p.status === 'approved' ? 'Aprobada' : 'Rechazada'} tone={p.status === 'approved' ? 'success' : 'danger'} />
                )}
              </View>
            </Card>
          );
        })
      )}
      <AppModal visible={!!decide} onClose={() => setDecide(null)} title={decide?.status === 'approved' ? 'Aprobar compra' : 'Rechazar compra'} maxWidth={420}>
        <Text>
          {decide?.p.item} · {decide ? formatCLP(decide.p.amountClp) : ''}
        </Text>
        <TextField label="Mensaje para tu peque (opcional)" multiline value={note} onChangeText={setNote} placeholder={decide?.status === 'approved' ? '¡Disfrútalo! 🎉' : 'Esta vez no, conversemos 💛'} maxLength={200} />
        <Button label="Confirmar" onPress={confirm} variant={decide?.status === 'approved' ? 'mint' : 'danger'} />
      </AppModal>
    </Screen>
  );
}
