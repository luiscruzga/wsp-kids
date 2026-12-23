import { router } from 'expo-router';
import { Eye, Search } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, DataTable, DateField, IconButton, Screen, Select, Switch, Text, TextField, type Column, type SortState } from '@/components/ui';
import { ChildProfilePanel } from '@/features/profile/ChildProfilePanel';
import { useChildren, useParentMessages } from '@/hooks/queries';
import { CATEGORY_LABEL, type Message } from '@/lib/api-types';
import { formatDateTime } from '@/lib/format';

const KIND_LABEL: Record<string, string> = { text: 'Texto', image: 'Imagen', game: 'Juego', sticker: 'Sticker', system: 'Sistema', parent_notice: 'Aviso adulto', call: 'Llamada', skin: 'Skin', voice: 'Audio', link: 'Video', poll: 'Encuesta', arcade: 'Arcade', buzz: 'Zumbido' };

export default function Activity() {
  const children = useChildren();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'createdAt', order: 'desc' });
  const [f, setF] = useState({ childId: '', flagged: false, q: '', from: null as string | null, to: null as string | null, kind: '' });
  const msgs = useParentMessages({ childId: f.childId, flagged: f.flagged || undefined, q: f.q, from: f.from, to: f.to, kind: f.kind, page, pageSize, sort: sort.key, order: sort.order });
  const set = (k: keyof typeof f) => (v: any) => {
    setF((p) => ({ ...p, [k]: v ?? '' }));
    setPage(1);
  };

  const columns: Column<Message>[] = [
    { key: 'createdAt', title: 'Fecha', width: 165, sortable: true, render: (m) => <Text variant="small">{formatDateTime(m.createdAt, true)}</Text> },
    { key: 'room', title: 'Sala', width: 150, sortable: true, render: (m) => <Text variant="small" numberOfLines={1}>{m.roomName ?? '—'}</Text> },
    {
      key: 'sender',
      title: 'Remitente',
      width: 160,
      sortable: true,
      render: (m) => (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <Avatar uri={m.sender?.avatarUrl} name={m.sender?.displayName ?? 'Sistema'} size={26} />
          <Text variant="small" numberOfLines={1}>
            {m.sender?.displayName ?? 'Sistema'}
          </Text>
        </View>
      ),
    },
    {
      key: 'body',
      title: 'Mensaje',
      width: 340,
      render: (m) => (
        <View>
          <Text variant="small" numberOfLines={3}>
            {m.kind === 'game' ? `🎮 ${m.meta?.game?.name ?? ''}` : m.kind === 'image' ? '📸 Imagen' : m.kind === 'voice' ? '🎤 Audio (escúchalo en el chat)' : m.kind === 'gif' ? '🎞️ GIF' : m.bodyOriginal ?? m.body}
          </Text>
          {m.bodyOriginal && (
            <Text variant="tiny" muted>
              Los demás vieron: {m.body}
            </Text>
          )}
        </View>
      ),
    },
    { key: 'kind', title: 'Tipo', width: 110, render: (m) => <Badge label={KIND_LABEL[m.kind] ?? m.kind} /> },
    {
      key: 'flagged',
      title: 'Alerta',
      width: 170,
      sortable: true,
      render: (m) => (m.flagged ? <Badge label={m.flagCategories.map((c) => CATEGORY_LABEL[c] ?? c).join(', ') || 'Marcado'} tone="danger" /> : <Text variant="small" muted>—</Text>),
    },
    { key: 'open', title: '', width: 60, render: (m) => <IconButton icon={Eye} label="Abrir sala" size={32} onPress={() => router.push(`/app/parent/watch/${m.roomId}`)} /> },
  ];

  return (
    <Screen title="Actividad" subtitle="Registro de mensajes en las salas de tus peques">
      <DataTable
        columns={columns}
        rows={msgs.data?.items ?? []}
        rowKey={(m) => m.id}
        loading={msgs.isFetching}
        page={page}
        pageSize={pageSize}
        total={msgs.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        sort={sort}
        onSortChange={setSort}
        filters={
          <>
            <TextField type="search" icon={Search} placeholder="Buscar palabra…" value={f.q} onChangeText={set('q')} containerStyle={{ width: 220 }} />
            <Select label="Peque" value={f.childId} onChange={set('childId')} options={(children.data ?? []).map((c) => ({ value: c.id, label: c.displayName }))} style={{ width: 160 }} />
            <Select label="Tipo" value={f.kind} onChange={set('kind')} options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} style={{ width: 150 }} />
            <View style={{ width: 170 }}>
              <DateField label="Desde" value={f.from} onChange={set('from')} max={new Date()} />
            </View>
            <View style={{ width: 170 }}>
              <DateField label="Hasta" value={f.to} onChange={set('to')} max={new Date()} />
            </View>
            <View style={{ paddingBottom: 10 }}>
              <Switch label="Solo marcados" value={f.flagged} onChange={set('flagged')} />
            </View>
          </>
        }
      />
      {(children.data ?? [])
        .filter((ch) => !f.childId || ch.id === f.childId)
        .map((ch) => (
          <ChildProfilePanel key={ch.id} child={ch} />
        ))}
    </Screen>
  );
}
