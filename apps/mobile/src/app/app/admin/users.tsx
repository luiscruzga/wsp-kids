import { useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Badge, DataTable, Screen, Select, Text, TextField, useDialog, useToast, type Column, type SortState } from '@/components/ui';
import { patch, useAdminUsers, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Role, User } from '@/lib/api-types';
import { formatChatStamp, formatDate } from '@/lib/format';

const ROLE_LABEL: Record<Role, string> = { admin: 'Admin', parent: 'Adulto', child: 'Peque' };

export default function AdminUsers() {
  const qc = useQueryClient();
  const toast = useToast();
  const dialog = useDialog();
  const me = useMe();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'createdAt', order: 'desc' });
  const [f, setF] = useState({ q: '', role: '', status: '' });
  const users = useAdminUsers({ ...f, page, pageSize, sort: sort.key, order: sort.order });
  const set = (k: keyof typeof f) => (v: string | null) => {
    setF((p) => ({ ...p, [k]: v ?? '' }));
    setPage(1);
  };

  const update = async (u: User, body: Partial<Pick<User, 'role' | 'status'>>) => {
    if (u.id === me.data?.id) return toast.error('No puedes cambiar tu propia cuenta aquí');
    if (body.status === 'suspended' && !(await dialog.confirm({ title: `¿Suspender a ${u.displayName}?`, message: 'No podrá entrar a Pandi hasta que lo reactives.', confirmLabel: 'Suspender', tone: 'danger' }))) return;
    try {
      await patch(`/v1/admin/users/${u.id}`, body);
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      toast.success('Usuario actualizado');
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  const columns: Column<User>[] = [
    {
      key: 'displayName',
      title: 'Usuario',
      width: 230,
      sortable: true,
      render: (u) => (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Avatar uri={u.avatarUrl} name={u.displayName} size={32} />
          <View style={{ flex: 1 }}>
            <Text variant="small" numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold' }}>
              {u.displayName}
            </Text>
            <Text variant="tiny" muted numberOfLines={1}>
              {u.email ?? `@${u.username}`}
            </Text>
          </View>
        </View>
      ),
    },
    {
      key: 'role',
      title: 'Rol',
      width: 150,
      sortable: true,
      render: (u) =>
        u.role === 'child' ? (
          <Badge label="Peque" tone="info" />
        ) : (
          <Select value={u.role} onChange={(v) => v && v !== u.role && update(u, { role: v as Role })} allowEmpty={false} options={[{ value: 'parent', label: 'Adulto' }, { value: 'admin', label: 'Admin' }]} />
        ),
    },
    {
      key: 'status',
      title: 'Estado',
      width: 150,
      render: (u) => (
        <Select
          value={u.status}
          onChange={(v) => v && v !== u.status && update(u, { status: v as User['status'] })}
          allowEmpty={false}
          options={[{ value: 'active', label: 'Activo' }, { value: 'suspended', label: 'Suspendido' }]}

        />
      ),
    },
    { key: 'friendCode', title: 'Código', width: 100, render: (u) => <Text variant="small">{u.friendCode ?? '—'}</Text> },
    { key: 'createdAt', title: 'Alta', width: 120, sortable: true, render: (u) => <Text variant="small">{formatDate(u.createdAt)}</Text> },
    { key: 'lastSeenAt', title: 'Última vez', width: 140, sortable: true, render: (u) => <Text variant="small">{u.lastSeenAt ? formatChatStamp(u.lastSeenAt) : '—'}</Text> },
  ];

  return (
    <Screen title="Usuarios" subtitle="Roles y estados (se sincronizan con Clerk)">
      <DataTable
        columns={columns}
        rows={users.data?.items ?? []}
        rowKey={(u) => u.id}
        loading={users.isFetching}
        page={page}
        pageSize={pageSize}
        total={users.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        sort={sort}
        onSortChange={setSort}
        filters={
          <>
            <TextField type="search" icon={Search} placeholder="Nombre, correo o usuario…" value={f.q} onChangeText={set('q')} containerStyle={{ width: 260 }} />
            <Select label="Rol" value={f.role} onChange={set('role')} options={Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label }))} style={{ width: 150 }} />
            <Select label="Estado" value={f.status} onChange={set('status')} options={[{ value: 'active', label: 'Activo' }, { value: 'suspended', label: 'Suspendido' }]} style={{ width: 150 }} />
          </>
        }
      />
    </Screen>
  );
}
