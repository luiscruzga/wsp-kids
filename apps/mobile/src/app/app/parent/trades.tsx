import { Check, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, Screen, Segmented, SkeletonCard, Text, useDialog, useToast } from '@/components/ui';
import { useParentPetTrades, useParentTradeDecision } from '@/features/mascotas/api';
import { TradeCard } from '@/features/mascotas/TradeCard';
import { errorMessage } from '@/lib/api';
import type { ParentPetTrade, PetTradeStatus } from '@/lib/api-types';

export default function ParentTrades() {
  const toast = useToast();
  const dialog = useDialog();
  const [status, setStatus] = useState<Extract<PetTradeStatus, 'pending' | 'done' | 'rejected'>>('pending');
  const [page, setPage] = useState(1);
  const list = useParentPetTrades(status, page);
  const decide = useParentTradeDecision();

  const run = async (t: ParentPetTrade, action: 'approve' | 'reject') => {
    const a = t.from?.displayName ?? 'Un peque';
    const b = t.to?.displayName ?? 'su amigo';
    const ok = await dialog.confirm(
      action === 'approve'
        ? { title: 'Aprobar intercambio', message: `${a} entrega ${t.offer?.name || t.offer?.speciesName} y recibe ${t.want?.name || t.want?.speciesName} de ${b}. Son mascotas del juego: no hay dinero ni compras.`, confirmLabel: 'Aprobar' }
        : { title: 'No aprobar', message: 'Cada mascota se queda con su dueño. Les avisaremos a los peques con un mensaje amable.', confirmLabel: 'No aprobar', tone: 'danger' },
    );
    if (!ok) return;
    const res = await decide.mutateAsync({ id: t.id, action }).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (!res.ok) {
      toast.error('No se pudo', errorMessage(res.e));
      return;
    }
    const r = res.v;
    toast.success(action === 'reject' ? 'Intercambio no aprobado' : r.status === 'done' ? 'Listo: las mascotas cambiaron de casa' : r.status === 'cancelled' ? 'Una mascota ya no estaba disponible' : 'Aprobado. Falta la otra familia');
  };

  const data = list.data;
  return (
    <Screen title="Intercambios de mascotas" subtitle="Tus peques cambian mascotas del juego con sus amigos, con tu aprobación" maxWidth={820}>
      <Card lift={0}>
        <Text variant="small" muted>
          Las mascotas se consiguen con estrellas ganadas en Aprender. No tienen valor en dinero y no se pueden comprar. Un intercambio solo ocurre cuando ambos peques están de acuerdo y un adulto de cada familia lo aprueba.
        </Text>
      </Card>
      <Segmented
        value={status}
        onChange={(v) => (setStatus(v), setPage(1))}
        options={[
          { value: 'pending', label: 'Por revisar' },
          { value: 'done', label: 'Hechos' },
          { value: 'rejected', label: 'No aprobados' },
        ]}
      />
      {list.isLoading ? (
        <SkeletonCard />
      ) : !data?.items.length ? (
        <EmptyState emoji="🐾" title="Nada por aquí" message={status === 'pending' ? 'Cuando tus peques quieran intercambiar una mascota, aparecerá aquí.' : 'Todavía no hay intercambios en esta lista.'} />
      ) : (
        <>
          {data.items.map((t) => (
            <TradeCard key={t.id} trade={t} adult>
              {t.status === 'pending' && !t.toKidOk ? (
                <Text variant="small" muted>
                  {t.to?.displayName ?? 'El otro peque'} todavía no responde. Podrás aprobar cuando acepte.
                </Text>
              ) : null}
              {t.needsMyApproval ? (
                <>
                  <Button label="No por ahora" icon={X} size="sm" variant="secondary" disabled={decide.isPending} onPress={() => run(t, 'reject')} />
                  <Button label="Aprobar" icon={Check} size="sm" variant="mint" disabled={decide.isPending} onPress={() => run(t, 'approve')} />
                </>
              ) : t.status === 'pending' && t.toKidOk ? (
                <>
                  <Text variant="small" muted>
                    Ya aprobaste. Falta la otra familia.
                  </Text>
                  <Button label="Retirar y no aprobar" size="sm" variant="secondary" disabled={decide.isPending} onPress={() => run(t, 'reject')} />
                </>
              ) : null}
            </TradeCard>
          ))}
          {data.totalPages > 1 ? (
            <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 12 }}>
              <Button label="Anterior" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
              <Text variant="small" muted>
                {page} de {data.totalPages}
              </Text>
              <Button label="Siguiente" size="sm" variant="secondary" disabled={page >= data.totalPages} onPress={() => setPage((p) => p + 1)} />
            </View>
          ) : null}
        </>
      )}
    </Screen>
  );
}
