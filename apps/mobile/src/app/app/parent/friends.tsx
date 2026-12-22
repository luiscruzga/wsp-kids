import { useQueryClient } from '@tanstack/react-query';
import { Check, Hash, UserPlus, UserX, X } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, Button, Card, EmptyState, Screen, SectionTitle, Select, SkeletonCard, Text, TextField, useDialog, useToast } from '@/components/ui';
import { del, post, useChildren, useFriendRequests, useFriends } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildWithSettings, FriendRequest } from '@/lib/api-types';
import { formatDate } from '@/lib/format';
import { palette } from '@/theme/tokens';

function RequestCard({ r }: { r: FriendRequest }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const act = async (action: 'approve' | 'reject') => {
    setBusy(action);
    const done = action === 'approve' ? '¡Amistad aprobada! 🎉' : 'Solicitud rechazada';
    try {
      await post(`/v1/parent/friend-requests/${r.id}/${action}`);
      toast.success(done);
      qc.invalidateQueries({ queryKey: ['parent'] });
      qc.invalidateQueries({ queryKey: ['friends'] });
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
    setBusy(null);
  };
  const mine = r.direction === 'incoming' ? r.target : r.requester;
  const other = r.direction === 'incoming' ? r.requester : r.target;
  return (
    <Card lift={3}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Avatar uri={mine.avatarUrl} name={mine.displayName} size={44} />
          <Text style={{ fontSize: 20, marginHorizontal: 6 }}>🤝</Text>
          <Avatar uri={other.avatarUrl} name={other.displayName} size={44} />
        </View>
        <View style={{ flex: 1, minWidth: 180 }}>
          <Text variant="bodyBold">
            {mine.displayName} y {other.displayName}
          </Text>
          <Text variant="small" muted>
            {r.direction === 'incoming' ? `Lo pidió ${r.requestedByParent?.displayName ?? 'otra familia'}` : 'Esperando a la otra familia'} · {formatDate(r.createdAt)}
          </Text>
        </View>
        {r.status !== 'pending' ? (
          <Badge label={r.status === 'approved' ? 'Aprobada' : 'Rechazada'} tone={r.status === 'approved' ? 'success' : 'danger'} />
        ) : r.direction === 'incoming' ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Rechazar" icon={X} size="sm" variant="secondary" loading={busy === 'reject'} onPress={() => act('reject')} />
            <Button label="Aprobar" icon={Check} size="sm" variant="mint" loading={busy === 'approve'} onPress={() => act('approve')} />
          </View>
        ) : (
          <Badge label="Pendiente" tone="warning" />
        )}
      </View>
    </Card>
  );
}

function ChildFriends({ child }: { child: ChildWithSettings }) {
  const friends = useFriends(child.id);
  const dialog = useDialog();
  const toast = useToast();
  const qc = useQueryClient();
  return (
    <Card>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Avatar uri={child.avatarUrl} name={child.displayName} size={36} />
          <Text variant="h3" style={{ flex: 1 }}>
            Amigos de {child.displayName}
          </Text>
          <Badge label={`Código ${child.friendCode}`} tone="info" />
        </View>
        {!friends.data?.length ? (
          <Text muted>Sin amigos todavía.</Text>
        ) : (
          friends.data.map((f) => (
            <View key={f.friendshipId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={32} />
              <Text style={{ flex: 1 }}>{f.user.displayName}</Text>
              <Text variant="small" muted>
                desde {formatDate(f.since)}
              </Text>
              <Button
                icon={UserX}
                size="sm"
                variant="ghost"
                accessibilityLabel={`Quitar a ${f.user.displayName}`}
                onPress={async () => {
                  if (!(await dialog.confirm({ title: `¿Quitar a ${f.user.displayName}?`, message: 'Ya no podrán escribirse ni llamarse.', confirmLabel: 'Quitar', tone: 'danger' }))) return;
                  try {
                    await del(`/v1/parent/friendships/${f.friendshipId}`);
                    qc.invalidateQueries({ queryKey: ['friends'] });
                    toast.success('Amistad eliminada');
                  } catch (e) {
                    toast.error('No se pudo', errorMessage(e));
                  }
                }}
              />
            </View>
          ))
        )}
      </View>
    </Card>
  );
}

export default function ParentFriends() {
  const toast = useToast();
  const qc = useQueryClient();
  const children = useChildren();
  const requests = useFriendRequests();
  const [childId, setChildId] = useState('');
  const [code, setCode] = useState('');
  const [sending, setSending] = useState(false);
  const pending = requests.data?.filter((r) => r.status === 'pending') ?? [];
  const decided = requests.data?.filter((r) => r.status !== 'pending').slice(0, 10) ?? [];

  const send = async () => {
    const cid = childId || children.data?.[0]?.id;
    if (!cid || code.length < 4) return;
    setSending(true);
    const res = await post<FriendRequest>('/v1/parent/friend-requests', { childId: cid, friendCode: code.trim().toUpperCase() }).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (res.ok) {
      const approved = res.v.status === 'approved';
      toast.success(approved ? '¡Ya son amigos!' : 'Solicitud enviada', approved ? undefined : 'La otra familia debe aprobarla.');
      setCode('');
      qc.invalidateQueries({ queryKey: ['parent'] });
      qc.invalidateQueries({ queryKey: ['friends'] });
    } else {
      toast.error('No se pudo enviar', errorMessage(res.e));
    }
    setSending(false);
  };

  return (
    <Screen title="Amistades" subtitle="Solo se conectan peques cuyas familias aprueban">
      <Card tint={palette.mint}>
        <View style={{ gap: 12 }}>
          <Text variant="h3" color={palette.ink}>
            Agregar un amigo con su código
          </Text>
          <Text color={palette.ink2}>Pídele a la otra familia el código de amistad de su peque (aparece en su app, sección Amigos).</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
            {(children.data?.length ?? 0) > 1 && (
              <Select label="Para" value={childId} onChange={setChildId} allowEmpty={false} options={(children.data ?? []).map((c) => ({ value: c.id, label: c.displayName }))} placeholder={children.data?.[0]?.displayName} style={{ width: 170 }} />
            )}
            <TextField label="Código" icon={Hash} type="username" placeholder="ABC123" value={code} onChangeText={(t) => setCode(t.toUpperCase())} maxLength={8} autoCapitalize="characters" containerStyle={{ width: 180 }} />
            <Button label="Enviar solicitud" icon={UserPlus} onPress={send} loading={sending} disabled={code.length < 4 || !children.data?.length} />
          </View>
        </View>
      </Card>

      <SectionTitle title={`Pendientes (${pending.length})`} />
      {requests.isLoading ? <SkeletonCard /> : pending.length ? pending.map((r) => <RequestCard key={r.id} r={r} />) : <EmptyState emoji="📭" title="Nada pendiente" />}

      {children.data?.map((c) => <ChildFriends key={c.id} child={c} />)}

      {decided.length > 0 && (
        <>
          <SectionTitle title="Historial" />
          {decided.map((r) => (
            <RequestCard key={r.id} r={r} />
          ))}
        </>
      )}
    </Screen>
  );
}
