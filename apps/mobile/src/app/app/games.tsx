import { HandCoins, Search } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { GameCard } from '@/components/chat/MessageBubble';
import { AppModal, Badge, Button, Card, Chip, EmptyState, MoneyField, Screen, Skeleton, Text, TextField, useToast } from '@/components/ui';
import { get, post, useGames, useMe, useTrendingGames } from '@/hooks/queries';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { errorMessage } from '@/lib/api';
import type { PurchaseRequest } from '@/lib/api-types';
import { formatCLP, formatDate } from '@/lib/format';
import { radius } from '@/theme/tokens';

const PLATFORMS = [
  { value: '', label: 'Todos' },
  { value: 'roblox', label: 'Roblox' },
  { value: 'minecraft', label: 'Minecraft' },
  { value: 'mobile', label: 'Celular' },
  { value: 'console', label: 'Consola' },
  { value: 'pc', label: 'PC' },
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
    try {
      await post('/v1/purchase-requests', { item: item.trim(), amountClp: amount, note: note.trim() || undefined });
      toast.success('¡Pedido enviado!', 'Tus papás recibirán tu solicitud.');
      qc.invalidateQueries({ queryKey: ['my-purchases'] });
      setItem('');
      setAmount(null);
      setNote('');
      onClose();
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    } finally {
      setSaving(false);
    }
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

export default function Games() {
  const me = useMe();
  const [q, setQ] = useState('');
  const [platform, setPlatform] = useState('');
  const [buy, setBuy] = useState(false);
  const trending = useTrendingGames();
  const games = useGames({ q, platform, pageSize: 30, sort: 'recommendCount', order: 'desc' });
  const purchases = useQuery({ queryKey: ['my-purchases'], queryFn: async () => (await get<{ items: PurchaseRequest[] }>('/v1/purchase-requests')).items, enabled: me.data?.role === 'child' });

  return (
    <Screen
      title="Juegos"
      subtitle="Los favoritos de la pandilla"
      maxWidth={1100}
      actions={me.data?.role === 'child' ? <Button label="Pedir compra" icon={HandCoins} size="sm" variant="sunshine" onPress={() => setBuy(true)} /> : undefined}
    >
      <Text variant="h2">🔥 En tendencia</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 6, paddingRight: 8 }}>
        {trending.isLoading
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} width={250} height={210} radius={radius.md} />)
          : trending.data?.map((g, i) => (
              <Animated.View key={g.id} entering={FadeInDown.delay(i * 60).springify()} style={{ transform: [{ rotate: `${i % 2 ? 1.5 : -1.5}deg` }] }}>
                <GameCard game={g} />
              </Animated.View>
            ))}
      </ScrollView>

      <TextField type="search" icon={Search} placeholder="Buscar juego…" value={q} onChangeText={setQ} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {PLATFORMS.map((p) => (
          <Chip key={p.value} label={p.label} selected={platform === p.value} onPress={() => setPlatform(p.value)} />
        ))}
      </ScrollView>
      {games.isLoading ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} width={220} height={200} radius={radius.md} />
          ))}
        </View>
      ) : !games.data?.items.length ? (
        <EmptyState emoji="🕹️" title="Sin juegos" message="Prueba otra búsqueda o recomiéndalo desde un chat escribiéndolo a mano." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, justifyContent: 'flex-start' }}>
          {games.data.items.map((g) => (
            <View key={g.id} style={{ gap: 4 }}>
              <GameCard game={g} compact />
              {g.recommendCount > 0 && (
                <Text variant="tiny" muted style={{ marginLeft: 4 }}>
                  Recomendado {g.recommendCount} {g.recommendCount === 1 ? 'vez' : 'veces'}
                </Text>
              )}
            </View>
          ))}
        </View>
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
    </Screen>
  );
}
