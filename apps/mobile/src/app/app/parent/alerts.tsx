import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CheckCheck, CheckCircle2, Eye, MapPin, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Linking, View } from 'react-native';

import { Avatar, Badge, Button, DataTable, DateField, IconButton, Screen, Select, Text, TextField, useToast, type Column, type SortState } from '@/components/ui';
import { patch, post, useAlerts, useChildren } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { CATEGORY_LABEL, SEVERITY_LABEL, type Alert } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';
import { mapsUrl } from '@/lib/location';

const STATUS_LABEL = { new: 'Nueva', seen: 'Vista', resolved: 'Resuelta' } as const;

export default function AlertsScreen() {
  const toast = useToast();
  const qc = useQueryClient();
  const children = useChildren();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'createdAt', order: 'desc' });
  const [f, setF] = useState({ childId: '', category: '', severity: '', status: '', from: null as string | null, to: null as string | null, q: '' });
  const alerts = useAlerts({ ...f, page, pageSize, sort: sort.key, order: sort.order });
  const set = (k: keyof typeof f) => (v: any) => {
    setF((p) => ({ ...p, [k]: v ?? '' }));
    setPage(1);
  };

  const mark = async (a: Alert, status: 'seen' | 'resolved') => {
    try {
      await patch(`/v1/parent/alerts/${a.id}`, { status });
      qc.invalidateQueries({ queryKey: ['parent'] });
    } catch (e) {
      toast.error('No se pudo actualizar', errorMessage(e));
    }
  };

  const columns: Column<Alert>[] = [
    { key: 'createdAt', title: 'Fecha', width: 160, sortable: true, render: (a) => <Text variant="small">{formatDateTime(a.createdAt, true)}</Text> },
    {
      key: 'child',
      title: 'Peque',
      width: 150,
      render: (a) => (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Avatar uri={a.child.avatarUrl} name={a.child.displayName} size={28} />
          <Text variant="small" numberOfLines={1}>
            {a.child.displayName}
          </Text>
        </View>
      ),
    },
    { key: 'sender', title: 'Lo dijo', width: 130, render: (a) => <Text variant="small">{a.meta?.senderName ?? '—'}</Text> },
    { key: 'category', title: 'Categoría', width: 160, sortable: true, render: (a) => <Badge label={CATEGORY_LABEL[a.category]} tone={a.category === 'sos' ? 'danger' : 'neutral'} /> },
    { key: 'severity', title: 'Severidad', width: 110, sortable: true, render: (a) => <Badge label={SEVERITY_LABEL[a.severity]} tone={a.severity === 'high' ? 'danger' : a.severity === 'medium' ? 'warning' : 'info'} /> },
    {
      key: 'excerpt',
      title: 'Mensaje',
      width: 280,
      render: (a) => (
        <View>
          <Text variant="small" numberOfLines={2}>
            “{a.excerpt}”
          </Text>
          {a.matchedTerms.length > 0 && (
            <Text variant="tiny" muted numberOfLines={1}>
              {a.matchedTerms.join(', ')}
            </Text>
          )}
        </View>
      ),
    },
    { key: 'room', title: 'Sala', width: 140, render: (a) => <Text variant="small">{a.roomName ?? '—'}</Text> },
    { key: 'status', title: 'Estado', width: 110, sortable: true, render: (a) => <Badge label={STATUS_LABEL[a.status]} tone={a.status === 'new' ? 'danger' : a.status === 'resolved' ? 'success' : 'neutral'} /> },
    {
      key: 'actions',
      title: 'Acciones',
      width: 150,
      render: (a) => (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {a.roomId && <IconButton icon={Eye} label="Ver sala" size={34} onPress={() => { mark(a, 'seen'); router.push(`/app/parent/watch/${a.roomId}`); }} />}
          {a.meta?.lat != null && <IconButton icon={MapPin} label="Ver ubicación" size={34} onPress={() => Linking.openURL(mapsUrl(a.meta!.lat!, a.meta!.lng!))} />}
          {a.status !== 'resolved' && <IconButton icon={CheckCircle2} label="Marcar resuelta" size={34} onPress={() => mark(a, 'resolved')} />}
        </View>
      ),
    },
  ];

  return (
    <Screen
      title="Alertas"
      subtitle="Todo lo que Pandi detectó en las salas de tus peques"
      actions={
        <Button
          label="Marcar vistas"
          icon={CheckCheck}
          size="sm"
          variant="secondary"
          onPress={async () => {
            await post('/v1/parent/alerts/mark-all-seen', f.childId ? { childId: f.childId } : {});
            qc.invalidateQueries({ queryKey: ['parent'] });
            qc.invalidateQueries({ queryKey: ['sync'] });
          }}
        />
      }
    >
      <DataTable
        columns={columns}
        rows={alerts.data?.items ?? []}
        rowKey={(a) => a.id}
        loading={alerts.isFetching}
        page={page}
        pageSize={pageSize}
        total={alerts.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        sort={sort}
        onSortChange={setSort}
        emptyTitle="Sin alertas"
        emptyMessage="No hay alertas con estos filtros. ¡Buenas noticias!"
        filters={
          <>
            <TextField type="search" icon={Search} placeholder="Buscar texto…" value={f.q} onChangeText={set('q')} containerStyle={{ width: 220 }} />
            <Select label="Peque" value={f.childId} onChange={set('childId')} options={(children.data ?? []).map((c) => ({ value: c.id, label: c.displayName }))} style={{ width: 160 }} />
            <Select label="Categoría" value={f.category} onChange={set('category')} options={Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value, label }))} style={{ width: 180 }} />
            <Select label="Severidad" value={f.severity} onChange={set('severity')} options={Object.entries(SEVERITY_LABEL).map(([value, label]) => ({ value, label }))} style={{ width: 140 }} />
            <Select label="Estado" value={f.status} onChange={set('status')} options={Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label }))} style={{ width: 140 }} />
            <View style={{ width: 170 }}>
              <DateField label="Desde" value={f.from} onChange={set('from')} max={new Date()} />
            </View>
            <View style={{ width: 170 }}>
              <DateField label="Hasta" value={f.to} onChange={set('to')} max={new Date()} />
            </View>
          </>
        }
      />
    </Screen>
  );
}
