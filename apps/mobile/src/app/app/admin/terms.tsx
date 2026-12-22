import { useQueryClient } from '@tanstack/react-query';
import { ListPlus, Plus, Search, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Badge, Button, Card, DataTable, IconButton, Screen, Segmented, Select, Switch, Text, TextField, useDialog, useToast, type Column, type SortState } from '@/components/ui';
import { del, patch, post, useAdminTermPacks, useAdminTerms } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { CATEGORY_LABEL, SEVERITY_LABEL, type AlertCategory, type ModerationTerm, type TermPack } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

const CATS = Object.entries(CATEGORY_LABEL)
  .filter(([k]) => k !== 'sos')
  .map(([value, label]) => ({ value: value as AlertCategory, label }));

export default function AdminTerms() {
  const qc = useQueryClient();
  const toast = useToast();
  const dialog = useDialog();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'term', order: 'asc' });
  const [f, setF] = useState({ q: '', category: '' });
  const terms = useAdminTerms({ ...f, page, pageSize, sort: sort.key, order: sort.order });
  const packs = useAdminTermPacks();
  const [importing, setImporting] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [n, setN] = useState({ term: '', category: 'profanity' as AlertCategory, severity: 'medium' as ModerationTerm['severity'] });

  const refresh = () => qc.invalidateQueries({ queryKey: ['admin', 'terms'] });
  const upd = async (t: ModerationTerm, body: Partial<ModerationTerm>) => {
    try {
      await patch(`/v1/admin/terms/${t.id}`, body);
      refresh();
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  const columns: Column<ModerationTerm>[] = [
    { key: 'term', title: 'Término', width: 220, sortable: true, render: (t) => <Text variant="small" style={{ fontFamily: 'Nunito_800ExtraBold' }}>{t.term}</Text> },
    { key: 'category', title: 'Categoría', width: 190, sortable: true, render: (t) => <Badge label={CATEGORY_LABEL[t.category] ?? t.category} /> },
    {
      key: 'severity',
      title: 'Severidad',
      width: 260,
      sortable: true,
      render: (t) => (
        <Segmented value={t.severity} onChange={(severity) => upd(t, { severity })} options={(['low', 'medium', 'high'] as const).map((value) => ({ value, label: SEVERITY_LABEL[value] }))} />
      ),
    },
    { key: 'enabled', title: 'Activo', width: 100, render: (t) => <Switch value={t.enabled} onChange={(enabled) => upd(t, { enabled })} /> },
    {
      key: 'actions',
      title: '',
      width: 60,
      render: (t) => (
        <IconButton
          icon={Trash2}
          label="Eliminar"
          size={32}
          onPress={async () => {
            if (!(await dialog.confirm({ title: `¿Eliminar “${t.term}”?`, confirmLabel: 'Eliminar', tone: 'danger' }))) return;
            await del(`/v1/admin/terms/${t.id}`);
            refresh();
          }}
        />
      ),
    },
  ];

  const importPack = async (p: TermPack) => {
    const ok = await dialog.confirm({
      title: `¿Agregar ${formatNumber(p.missing)} palabras?`,
      message: `${p.description} Después puedes editarlas, apagarlas o borrarlas una por una.`,
      confirmLabel: 'Agregar',
    });
    if (!ok) return;
    setImporting(p.id);
    const r = await post<{ added: number; skipped: number }>('/v1/admin/terms/import', { pack: p.id }).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    setImporting(null);
    if (!r.ok) {
      toast.error('No se pudo', errorMessage(r.e));
      return;
    }
    toast.success(r.v.added ? `Se agregaron ${formatNumber(r.v.added)} palabras` : 'Ya estaban todas');
    refresh();
  };

  return (
    <Screen title="Palabras moderadas" subtitle="Se suman a la lista base (español de Chile, español neutro e inglés)" actions={<Button label="Agregar" icon={Plus} size="sm" onPress={() => setAdding(true)} />}>
      {(packs.data?.items ?? []).map((p) => (
        <Card key={p.id} tint={p.missing ? palette.sunshine : undefined} style={{ marginBottom: 12 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 220, gap: 2 }}>
              <Text variant="bodyBold" color={p.missing ? palette.ink : undefined}>
                {p.title}
              </Text>
              <Text variant="small" color={p.missing ? palette.ink : undefined} muted={!p.missing}>
                {p.missing ? `${formatNumber(p.missing)} de ${formatNumber(p.count)} palabras aún no están en tu lista. ${p.description}` : `Las ${formatNumber(p.count)} palabras ya están cargadas ✅`}
              </Text>
            </View>
            {p.missing > 0 && <Button label="Agregar lista" icon={ListPlus} size="sm" variant="secondary" loading={importing === p.id} onPress={() => importPack(p)} />}
          </View>
        </Card>
      ))}
      <DataTable
        columns={columns}
        rows={terms.data?.items ?? []}
        rowKey={(t) => t.id}
        loading={terms.isFetching}
        page={page}
        pageSize={pageSize}
        total={terms.data?.total ?? 0}
        onPageChange={setPage}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPage(1);
        }}
        sort={sort}
        onSortChange={setSort}
        emptyTitle="Sin términos personalizados"
        emptyMessage="La lista base siempre está activa. Agrega aquí palabras locales o nuevas jergas."
        filters={
          <>
            <TextField type="search" icon={Search} placeholder="Buscar…" value={f.q} onChangeText={(q) => { setF((p) => ({ ...p, q })); setPage(1); }} containerStyle={{ width: 220 }} />
            <Select label="Categoría" value={f.category} onChange={(category) => { setF((p) => ({ ...p, category })); setPage(1); }} options={CATS} style={{ width: 200 }} />
          </>
        }
      />
      <AppModal visible={adding} onClose={() => setAdding(false)} title="Agregar término" subtitle="Se compara sin tildes, mayúsculas ni trucos tipo 'p.u.t.4'." maxWidth={460}>
        <TextField label="Palabra o frase" value={n.term} onChangeText={(term) => setN((p) => ({ ...p, term }))} maxLength={60} autoCapitalize="none" />
        <Select label="Categoría" value={n.category} onChange={(c) => c && setN((p) => ({ ...p, category: c }))} allowEmpty={false} options={CATS} />
        <View style={{ gap: 6 }}>
          <Text variant="small">Severidad</Text>
          <Segmented value={n.severity} onChange={(severity) => setN((p) => ({ ...p, severity }))} options={(['low', 'medium', 'high'] as const).map((value) => ({ value, label: SEVERITY_LABEL[value] }))} />
        </View>
        <Button
          label="Agregar"
          icon={Plus}
          disabled={n.term.trim().length < 2}
          onPress={async () => {
            try {
              await post('/v1/admin/terms', { ...n, term: n.term.trim() });
              refresh();
              setN((p) => ({ ...p, term: '' }));
              setAdding(false);
              toast.success('Término agregado');
            } catch (e) {
              toast.error('No se pudo', errorMessage(e));
            }
          }}
        />
      </AppModal>
    </Screen>
  );
}
