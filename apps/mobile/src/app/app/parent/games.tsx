/**
 * "Juegos de mis peques": what each kid plays in Pandi (Arcade, Aprender, games in calls and party games): time per day,
 * most played games (with "Probar" to play them yourself) and every play, paginated.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { Play } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AreaChart, Donut, StatTile } from '@/components/charts';
import { Badge, Button, Card, Chip, DataTable, EmptyState, Screen, Segmented, Select, SkeletonCard, Text, type Column, type SortState } from '@/components/ui';
import { gameLabel } from '@/features/progress/cosmetics';
import { useChildren, usePlayReport, usePlays } from '@/hooks/queries';
import type { PlayKind, PlayRow } from '@/lib/api-types';
import { formatDate, formatDateTime, formatDuration, formatNumber } from '@/lib/format';
import { palette } from '@/theme/tokens';

const KIND: Record<PlayKind, { label: string; emoji: string; color: string }> = {
  arcade: { label: 'Arcade', emoji: '🕹️', color: palette.tangerine },
  learn: { label: 'Aprender', emoji: '🧠', color: palette.mint },
  call: { label: 'En llamada', emoji: '📹', color: palette.sky },
  party: { label: 'Fiesta', emoji: '🎉', color: palette.bubblegum },
};

const SUBJECT: Record<string, string> = { mat: 'Matemática', len: 'Lenguaje', cie: 'Ciencias', his: 'Historia', ing: 'Inglés' };

function tryGame(kind: PlayKind, gameId: string) {
  if (kind === 'arcade' || kind === 'party') router.push(`/app/arcade/${gameId.split(':')[0]}` as never);
  else if (kind === 'learn') router.push('/app/learn');
  else router.push('/app/arcade');
}

export default function ParentGames() {
  const params = useLocalSearchParams<{ childId?: string }>();
  const children = useChildren();
  const [childId, setChildId] = useState<string | null>(params.childId ?? null);
  const [days, setDays] = useState<'7' | '30'>('7');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState>({ key: 'playedAt', order: 'desc' });
  const [kind, setKind] = useState<PlayKind | ''>('');

  useEffect(() => {
    if (!childId && children.data?.length) setChildId(children.data[0]!.id);
  }, [childId, children.data]);

  const report = usePlayReport(childId, Number(days) as 7 | 30);
  const list = usePlays(childId, { page, pageSize, order: sort.order, kind });
  const child = children.data?.find((c) => c.id === childId);
  const r = report.data;

  const columns: Column<PlayRow>[] = [
    {
      key: 'game',
      title: 'Juego',
      width: 230,
      render: (p) => {
        const g = gameLabel(p.kind, p.gameId);
        return (
          <Text variant="small" numberOfLines={1}>
            {g.emoji} {g.title}
            {p.kind === 'learn' && p.category ? ` · ${SUBJECT[p.category] ?? p.category}` : ''}
          </Text>
        );
      },
    },
    { key: 'kind', title: 'Dónde', width: 120, render: (p) => <Badge label={`${KIND[p.kind].emoji} ${KIND[p.kind].label}`} /> },
    {
      key: 'result',
      title: 'Resultado',
      width: 150,
      render: (p) => (
        <Text variant="small">
          {p.total ? `${formatNumber(p.correct ?? 0)}/${formatNumber(p.total)} correctas` : p.won === true ? '🏆 Ganó' : p.won === false ? 'Perdió' : p.score !== null ? `${formatNumber(p.score)} pts` : '—'}
          {p.stars ? ` · ${'⭐'.repeat(Math.min(3, p.stars))}` : ''}
        </Text>
      ),
    },
    { key: 'duration', title: 'Duración', width: 100, align: 'right', render: (p) => <Text variant="small">{formatDuration(Math.max(1, Math.round(p.durationSec / 60)))}</Text> },
    { key: 'playedAt', title: 'Cuándo', width: 160, sortable: true, render: (p) => <Text variant="small">{formatDateTime(p.playedAt)}</Text> },
  ];

  if (children.data && !children.data.length) return <Screen title="Juegos"><EmptyState emoji="🧒" title="Aún no tienes peques" message="Cuando agregues a un peque, aquí verás a qué juega." /></Screen>;

  return (
    <Screen title="Juegos de mis peques" subtitle="Qué juegan, cuánto rato y cómo les va. También puedes probarlos tú." maxWidth={1100}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
        {(children.data ?? []).map((c) => (
          <Chip key={c.id} label={c.displayName} selected={c.id === childId} onPress={() => (setChildId(c.id), setPage(1))} />
        ))}
        <View style={{ flex: 1 }} />
        <Segmented options={[{ value: '7', label: 'Semana' }, { value: '30', label: 'Mes' }]} value={days} onChange={setDays} />
      </View>

      {!r ? (
        <SkeletonCard />
      ) : !r.totals.plays ? (
        <Card>
          <EmptyState emoji="🎲" title={`${child?.displayName ?? 'Tu peque'} no ha jugado en estos días`} message="Cuando juegue en el Arcade o en Aprender, aquí verás el detalle." />
          <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Button label="Probar el Arcade" icon={Play} variant="secondary" onPress={() => router.push('/app/arcade')} />
            <Button label="Probar Aprender" icon={Play} variant="secondary" onPress={() => router.push('/app/learn')} />
          </View>
        </Card>
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <StatTile label="Tiempo jugando" value={formatDuration(r.totals.minutes)} emoji="⏱️" tint={palette.sunshine} />
            <StatTile label="Partidas" value={formatNumber(r.totals.plays)} emoji="🎮" tint={palette.tangerine} />
            <StatTile label={`Días que jugó (de ${r.days})`} value={formatNumber(r.totals.daysActive)} emoji="📅" tint={palette.sky} />
            <StatTile label={r.totals.accuracy !== null ? 'Respuestas correctas' : 'Partidas ganadas'} value={r.totals.accuracy !== null ? `${r.totals.accuracy}%` : formatNumber(r.totals.wins)} emoji={r.totals.accuracy !== null ? '🧠' : '🏆'} tint={palette.mint} />
          </View>

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flex: 2, minWidth: 300, gap: 8 }}>
              <Text variant="h3">Minutos por día</Text>
              <AreaChart data={r.byDay.map((d) => ({ x: formatDate(d.day).slice(0, 5), y: d.minutes.arcade + d.minutes.learn + d.minutes.call + d.minutes.party }))} label="min" />
              <Text variant="tiny" muted>
                Del {formatDate(r.from)} al {formatDate(r.to)}
              </Text>
            </Card>
            <Card style={{ flex: 1, minWidth: 260, gap: 8, alignItems: 'center' }}>
              <Text variant="h3" style={{ alignSelf: 'flex-start' }}>
                Dónde juega
              </Text>
              <Donut data={r.byKind.filter((k) => k.minutes || k.plays).map((k) => ({ label: `${KIND[k.kind].emoji} ${KIND[k.kind].label}`, value: Math.max(k.minutes, 1), color: KIND[k.kind].color }))} centerLabel="min" centerValue={formatNumber(r.totals.minutes)} />
            </Card>
          </View>

          <Card style={{ gap: 10 }}>
            <Text variant="h3">Sus juegos favoritos</Text>
            {r.topGames.map((g) => {
              const def = gameLabel(g.kind, g.gameId);
              return (
                <View key={`${g.kind}:${g.gameId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 }}>
                  <View style={{ width: 44, height: 44, borderRadius: 12, borderWidth: 2, borderColor: palette.ink, backgroundColor: KIND[g.kind].color, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 22, lineHeight: 28 }}>{def.emoji}</Text>
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyBold" numberOfLines={1}>
                      {def.title} <Text variant="tiny" muted>· {KIND[g.kind].label}</Text>
                    </Text>
                    <Text variant="tiny" muted numberOfLines={2}>
                      {formatNumber(g.plays)} {g.plays === 1 ? 'partida' : 'partidas'} · {formatDuration(Math.max(1, g.minutes))}
                      {g.accuracy !== null ? ` · ${g.accuracy}% correctas` : g.wins ? ` · ${formatNumber(g.wins)} ${g.wins === 1 ? 'ganada' : 'ganadas'}` : ''}
                      {g.bestScore !== null && g.accuracy === null ? ` · récord ${formatNumber(g.bestScore)}` : ''} · última vez {formatDateTime(g.lastPlayedAt)}
                    </Text>
                  </View>
                  <Button label="Probar" icon={Play} size="sm" variant="secondary" onPress={() => tryGame(g.kind, g.gameId)} />
                </View>
              );
            })}
          </Card>
        </>
      )}

      {!!childId && (
        <>
          <Text variant="h3">Todas las partidas</Text>
          <DataTable
            columns={columns}
            rows={list.data?.items ?? []}
            rowKey={(p) => p.id}
            loading={list.isLoading}
            page={page}
            pageSize={pageSize}
            total={list.data?.total ?? 0}
            onPageChange={setPage}
            onPageSizeChange={(n) => (setPageSize(n), setPage(1))}
            sort={sort}
            onSortChange={(s) => (setSort(s), setPage(1))}
            filters={
              <Select
                label="Dónde"
                value={kind}
                options={[{ value: '' as const, label: 'Todo' }, ...(Object.keys(KIND) as PlayKind[]).map((k) => ({ value: k, label: `${KIND[k].emoji} ${KIND[k].label}` }))]}
                onChange={(v) => (setKind(v as PlayKind | ''), setPage(1))}
              />
            }
            emptyTitle="Sin partidas"
            emptyMessage="Aquí aparecerá cada juego que termine."
          />
        </>
      )}
    </Screen>
  );
}
