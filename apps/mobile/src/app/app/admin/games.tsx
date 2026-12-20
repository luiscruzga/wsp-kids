import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Pencil, Plus, Search, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppModal, Badge, Button, DataTable, IconButton, NumberField, Screen, Select, Switch, Text, TextField, useDialog, useToast, type Column, type SortState } from '@/components/ui';
import { del, patch, post, useAdminGames } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Game } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';

const PLATFORMS = [
  { value: 'roblox', label: 'Roblox' },
  { value: 'minecraft', label: 'Minecraft' },
  { value: 'mobile', label: 'Celular' },
  { value: 'pc', label: 'PC' },
  { value: 'console', label: 'Consola' },
  { value: 'other', label: 'Otro' },
] as const;
type Platform = Game['platform'];

const empty = { name: '', platform: 'roblox' as Platform, url: '', thumbnailUrl: '', genre: '', minAge: null as number | null, description: '', robloxPlaceId: '', isCurated: true };

function GameForm({ game, visible, onClose }: { game: Game | null; visible: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState(empty);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setV(
      game
        ? { name: game.name, platform: game.platform, url: game.url ?? '', thumbnailUrl: game.thumbnailUrl ?? '', genre: game.genre ?? '', minAge: game.minAge, description: game.description ?? '', robloxPlaceId: game.robloxPlaceId ?? '', isCurated: game.isCurated }
        : empty,
    );
  }, [visible, game]);
  const set = <K extends keyof typeof empty>(k: K) => (val: (typeof empty)[K]) => setV((p) => ({ ...p, [k]: val }));

  const save = async () => {
    setSaving(true);
    const body = { ...v, url: v.url || null, thumbnailUrl: v.thumbnailUrl || null, genre: v.genre || null, description: v.description || null, robloxPlaceId: v.robloxPlaceId || null };
    try {
      if (game) await patch(`/v1/admin/games/${game.id}`, body);
      else await post('/v1/admin/games', body);
      qc.invalidateQueries({ queryKey: ['admin', 'games'] });
      qc.invalidateQueries({ queryKey: ['games'] });
      toast.success('Juego guardado');
      onClose();
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppModal visible={visible} onClose={onClose} title={game ? 'Editar juego' : 'Nuevo juego'} footer={<><Button label="Cancelar" variant="ghost" onPress={onClose} /><Button label="Guardar" onPress={save} loading={saving} disabled={v.name.trim().length < 2} /></>}>
      <TextField label="Nombre" value={v.name} onChangeText={set('name')} maxLength={80} />
      <Select label="Plataforma" value={v.platform} onChange={(p) => p && set('platform')(p)} allowEmpty={false} options={[...PLATFORMS]} />
      {v.platform === 'roblox' && <TextField label="Roblox Place ID" type="number" value={v.robloxPlaceId} onChangeText={set('robloxPlaceId')} />}
      <TextField label="Enlace" type="url" value={v.url} onChangeText={set('url')} placeholder="https://…" />
      <TextField label="Imagen (URL)" type="url" value={v.thumbnailUrl} onChangeText={set('thumbnailUrl')} placeholder="https://…" />
      <TextField label="Género" value={v.genre} onChangeText={set('genre')} placeholder="Aventura, carreras…" />
      <NumberField label="Edad mínima" value={v.minAge} onChangeValue={set('minAge')} max={18} suffix="años" />
      <TextField label="Descripción" multiline value={v.description} onChangeText={set('description')} maxLength={300} />
      <Switch label="Destacado (curado por Pandi)" value={v.isCurated} onChange={set('isCurated')} />
    </AppModal>
  );
}

export default function AdminGames() {
  const qc = useQueryClient();
  const toast = useToast();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'recommendCount', order: 'desc' });
  const [f, setF] = useState({ q: '', platform: '' });
  const [edit, setEdit] = useState<Game | null | undefined>(undefined);
  const games = useAdminGames({ ...f, page, pageSize, sort: sort.key, order: sort.order });

  const remove = async (g: Game) => {
    if (!(await dialog.confirm({ title: `¿Eliminar ${g.name}?`, message: 'Los mensajes que ya lo recomendaron mostrarán una tarjeta vacía.', confirmLabel: 'Eliminar', tone: 'danger' }))) return;
    try {
      await del(`/v1/admin/games/${g.id}`);
      qc.invalidateQueries({ queryKey: ['admin', 'games'] });
      toast.success('Juego eliminado');
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  const columns: Column<Game>[] = [
    {
      key: 'name',
      title: 'Juego',
      width: 260,
      sortable: true,
      render: (g) => (
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Image source={g.thumbnailUrl ? { uri: g.thumbnailUrl } : undefined} style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: '#ffc83d' }} />
          <Text variant="small" numberOfLines={2} style={{ flex: 1, fontFamily: 'Nunito_800ExtraBold' }}>
            {g.name}
          </Text>
        </View>
      ),
    },
    { key: 'platform', title: 'Plataforma', width: 120, sortable: true, render: (g) => <Badge label={PLATFORMS.find((p) => p.value === g.platform)?.label ?? g.platform} /> },
    { key: 'genre', title: 'Género', width: 130, render: (g) => <Text variant="small">{g.genre ?? '—'}</Text> },
    { key: 'minAge', title: 'Edad', width: 80, render: (g) => <Text variant="small">{g.minAge ? `${g.minAge}+` : '—'}</Text> },
    { key: 'recommendCount', title: 'Recomendado', width: 130, sortable: true, align: 'right', render: (g) => <Text variant="small">{formatNumber(g.recommendCount)}</Text> },
    { key: 'isCurated', title: 'Curado', width: 90, render: (g) => (g.isCurated ? <Badge label="Sí" tone="success" /> : <Text variant="small" muted>No</Text>) },
    {
      key: 'actions',
      title: '',
      width: 100,
      render: (g) => (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <IconButton icon={Pencil} label="Editar" size={32} onPress={() => setEdit(g)} />
          <IconButton icon={Trash2} label="Eliminar" size={32} onPress={() => remove(g)} />
        </View>
      ),
    },
  ];

  return (
    <Screen title="Juegos" subtitle="Catálogo que ven los peques" actions={<Button label="Nuevo" icon={Plus} size="sm" onPress={() => setEdit(null)} />}>
      <DataTable
        columns={columns}
        rows={games.data?.items ?? []}
        rowKey={(g) => g.id}
        loading={games.isFetching}
        page={page}
        pageSize={pageSize}
        total={games.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        sort={sort}
        onSortChange={setSort}
        filters={
          <>
            <TextField type="search" icon={Search} placeholder="Buscar…" value={f.q} onChangeText={(q) => { setF((p) => ({ ...p, q })); setPage(1); }} containerStyle={{ width: 240 }} />
            <Select label="Plataforma" value={f.platform} onChange={(platform) => { setF((p) => ({ ...p, platform })); setPage(1); }} options={[...PLATFORMS]} style={{ width: 160 }} />
          </>
        }
      />
      <GameForm game={edit ?? null} visible={edit !== undefined} onClose={() => setEdit(undefined)} />
    </Screen>
  );
}
