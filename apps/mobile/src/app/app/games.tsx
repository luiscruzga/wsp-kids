import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Flame, HandCoins, Plus, Search, Sparkles } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';

import { AppModal, Badge, Button, Card, Chip, EmptyState, MoneyField, Screen, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { AddGameModal } from '@/features/games/AddGameModal';
import { resultFromGame, SOURCE_META, useGameSearch, useTrending, type SearchSource, type TrendingSource } from '@/features/games/api';
import { GameTile } from '@/features/games/GameTile';
import { get, post, useGames, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { GameResult, PurchaseRequest } from '@/lib/api-types';
import { formatCLP, formatDate } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const PLATFORMS = [
  { value: '', label: 'Todos' },
  { value: 'roblox', label: 'Roblox' },
  { value: 'minecraft', label: 'Minecraft' },
  { value: 'mobile', label: 'Celular' },
  { value: 'pc', label: 'PC' },
  { value: 'console', label: 'Consola' },
  { value: 'other', label: 'Otros' },
];

const SEARCH_SOURCES: { value: SearchSource; label: string }[] = [
  { value: 'all', label: 'Todo' },
  { value: 'roblox', label: '🟥 Roblox' },
  { value: 'steam', label: '🎮 Steam' },
  { value: 'appstore', label: '📱 Celular' },
  { value: 'pandi', label: '🐼 Pandi' },
];

const TRENDING: { source: TrendingSource; title: string; subtitle: string }[] = [
  { source: 'pandi', title: 'Lo más recomendado en Pandi', subtitle: 'Lo que más comparte la pandilla' },
  { source: 'roblox', title: 'En tendencia en Roblox', subtitle: 'Experiencias populares aptas para peques' },
  { source: 'steam', title: 'Top en Steam', subtitle: 'Para jugar en el compu' },
  { source: 'appstore', title: 'Top en celular', subtitle: 'Juegos para teléfono y tablet' },
];

function PurchaseModal({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const toast = useToast();
  const qc = useQueryClient();
  const [item, setItem] = useState('');
  const [amount, setAmount] = useState<number | null>(null);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (!item.trim() || !amount) return;
    setSaving(true);
    const body = { item: item.trim(), amountClp: amount, note: note.trim() || undefined };
    try {
      await post('/v1/purchase-requests', body);
      toast.success('¡Pedido enviado!', 'Tus papás recibirán tu solicitud.');
      qc.invalidateQueries({ queryKey: ['my-purchases'] });
      setItem('');
      setAmount(null);
      setNote('');
      onClose();
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    }
    setSaving(false);
  };
  return (
    <AppModal visible={visible} onClose={onClose} title="Pedir permiso para comprar" subtitle="Tus papás decidirán. ¡Nunca compres sin preguntar!" maxWidth={460}>
      <TextField label="¿Qué quieres comprar?" placeholder="Ej: 400 Robux, pase VIP…" value={item} onChangeText={setItem} maxLength={80} />
      <MoneyField label="¿Cuánto cuesta? (pesos)" value={amount} onChangeValue={setAmount} max={500000} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {[1990, 4990, 9990, 19990].map((v) => (
          <Chip key={v} label={formatCLP(v)} selected={amount === v} onPress={() => setAmount(v)} small />
        ))}
      </View>
      <TextField label="¿Por qué? (opcional)" multiline value={note} onChangeText={setNote} maxLength={200} />
      <Button label="Enviar a mis papás" icon={HandCoins} onPress={submit} loading={saving} disabled={!item.trim() || !amount} />
    </AppModal>
  );
}


function useTileWidth() {
  const { width } = useWindowDimensions();
  // 2 columns on phones, fixed size on bigger screens
  return width < 600 ? Math.floor((Math.min(width, 600) - 16 * 2 - 14) / 2) : 220;
}

function Row({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 6, paddingRight: 16 }}>
      {children}
    </ScrollView>
  );
}

function TrendingRow({ source, title, subtitle, onImport }: { source: TrendingSource; title: string; subtitle: string; onImport: (g: GameResult) => void }) {
  const { theme } = useTheme();
  const q = useTrending(source);
  if (q.isError || (q.isSuccess && !q.data.length)) return null;
  return (
    <View style={{ gap: 4 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 22 }}>{SOURCE_META[source].emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text variant="h3">{title}</Text>
          <Text variant="small" muted>
            {subtitle}
          </Text>
        </View>
        {source !== 'pandi' && <Flame size={20} color={theme.colors.primary} />}
      </View>
      <Row>
        {q.isLoading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={200} height={200} radius={radius.lg} />)
          : q.data!.map((g, i) => (
              <Animated.View key={g.id} entering={FadeInRight.delay(Math.min(i, 8) * 50).springify().damping(16).stiffness(220).mass(1)}>
                <GameTile game={g} width={200} rank={i < 3 ? i + 1 : undefined} action={!g.inCatalog ? <AddToPandi onPress={() => onImport(g)} /> : undefined} />
              </Animated.View>
            ))}
      </Row>
    </View>
  );
}

function AddToPandi({ onPress, label = 'Agregar a Pandi' }: { onPress: () => void; label?: string }) {
  return <Button label={label} icon={Plus} size="sm" variant="sunshine" onPress={onPress} />;
}

export default function Games() {
  const me = useMe();
  const toast = useToast();
  const qc = useQueryClient();
  const tileW = useTileWidth();
  const [q, setQ] = useState('');
  const [source, setSource] = useState<SearchSource>('all');
  const [platform, setPlatform] = useState('');
  const [pageSize, setPageSize] = useState(24);
  const [buy, setBuy] = useState(false);
  const [add, setAdd] = useState(false);
  const searching = q.trim().length >= 2;
  const search = useGameSearch(q, source, searching);
  const catalog = useGames({ platform, pageSize, sort: 'recommendCount', order: 'desc' });
  const purchases = useQuery({ queryKey: ['my-purchases'], queryFn: async () => (await get<{ items: PurchaseRequest[] }>('/v1/purchase-requests')).items, enabled: me.data?.role === 'child' });

  const importGame = async (g: GameResult) => {
    try {
      await post('/v1/games/import', { source: g.source, externalId: g.externalId });
      toast.success(`¡${g.name} agregado!`, 'Ahora puedes recomendarlo en tus chats.');
      qc.invalidateQueries({ queryKey: ['games'] });
    } catch (e) {
      toast.error('No se pudo agregar', errorMessage(e));
    }
  };

  const failed = Object.entries(search.data?.sources ?? {})
    .filter(([, v]) => v === 'error')
    .map(([k]) => SOURCE_META[k]?.label ?? k);

  return (
    <Screen
      title="Juegos"
      subtitle="Descubre, busca y recomienda"
      maxWidth={1180}
      actions={
        <>
          <Button label="Agregar juego" icon={Plus} size="sm" variant="secondary" onPress={() => setAdd(true)} />
          {me.data?.role === 'child' && <Button label="Pedir compra" icon={HandCoins} size="sm" variant="sunshine" onPress={() => setBuy(true)} />}
        </>
      }
    >
      <TextField type="search" icon={Search} placeholder="Busca en Roblox, Steam, celular…" value={q} onChangeText={setQ} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SEARCH_SOURCES.map((s) => (
          <Chip key={s.value} label={s.label} selected={source === s.value} onPress={() => setSource(s.value)} />
        ))}
      </ScrollView>

      {searching ? (
        <View style={{ gap: 12 }}>
          {!!failed.length && (
            <Text variant="small" muted>
              No pudimos buscar en {failed.join(', ')} ahora. Intenta de nuevo en un rato.
            </Text>
          )}
          {search.isLoading ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} width={tileW} height={tileW * 0.56 + 110} radius={radius.lg} />
              ))}
            </View>
          ) : !search.data?.items.length ? (
            <EmptyState emoji="🔎" title="No lo encontramos" message="Puede que no exista o que no sea apto para peques. ¿Lo agregas tú?" action={<Button label={`Agregar “${q.trim()}”`} icon={Plus} onPress={() => setAdd(true)} />} />
          ) : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, opacity: search.isFetching ? 0.6 : 1 }}>
                {search.data.items.map((g, i) => (
                  <Animated.View key={g.id} entering={FadeInDown.delay(Math.min(i, 10) * 35)}>
                    <GameTile game={g} width={tileW} action={!g.inCatalog ? <AddToPandi onPress={() => importGame(g)} /> : undefined} />
                  </Animated.View>
                ))}
              </View>
              <Card tint={undefined}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <Sparkles size={22} />
                  <Text style={{ flex: 1, minWidth: 180 }}>¿No ves el que buscas? Agrégalo con su nombre, link y una imagen.</Text>
                  <Button label="Agregar juego" icon={Plus} size="sm" onPress={() => setAdd(true)} />
                </View>
              </Card>
            </>
          )}
        </View>
      ) : (
        <>
          {TRENDING.map((t) => (
            <TrendingRow key={t.source} {...t} onImport={importGame} />
          ))}

          <Text variant="h2">Todos los juegos de Pandi</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {PLATFORMS.map((p) => (
              <Chip key={p.value} label={p.label} selected={platform === p.value} onPress={() => setPlatform(p.value)} />
            ))}
          </ScrollView>
          {catalog.isLoading ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
              {Array.from({ length: 6 }, (_, i) => (
                <Skeleton key={i} width={tileW} height={tileW * 0.56 + 110} radius={radius.lg} />
              ))}
            </View>
          ) : !catalog.data?.items.length ? (
            <EmptyState emoji="🕹️" title="Sin juegos aquí" message="Prueba otra plataforma o agrega uno." />
          ) : (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {catalog.data.items.map((g) => (
                  <GameTile key={g.id} game={resultFromGame(g)} width={tileW} />
                ))}
              </View>
              {catalog.data.total > catalog.data.items.length && (
                <Button label="Ver más juegos" variant="secondary" loading={catalog.isFetching} onPress={() => setPageSize((n) => Math.min(n + 24, 50))} disabled={pageSize >= 50} />
              )}
            </>
          )}
        </>
      )}

      {!!purchases.data?.length && (
        <>
          <Text variant="h2">Mis pedidos</Text>
          {purchases.data.map((p) => (
            <Card key={p.id} lift={2}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyBold">{p.item}</Text>
                  <Text variant="small" muted>
                    {formatCLP(p.amountClp)} · {formatDate(p.createdAt)}
                  </Text>
                </View>
                <Badge label={p.status === 'pending' ? 'Esperando' : p.status === 'approved' ? 'Aprobado' : 'No esta vez'} tone={p.status === 'pending' ? 'warning' : p.status === 'approved' ? 'success' : 'danger'} />
              </View>
            </Card>
          ))}
        </>
      )}
      <PurchaseModal visible={buy} onClose={() => setBuy(false)} />
      <AddGameModal visible={add} onClose={() => setAdd(false)} initialName={searching ? q.trim() : ''} onAdded={() => qc.invalidateQueries({ queryKey: ['games'] })} />
    </Screen>
  );
}
