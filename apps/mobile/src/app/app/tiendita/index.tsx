import { router, type Href, useIsFocused } from 'expo-router';
import { GraduationCap, ListChecks, Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AppModal, Avatar, Button, Card, Chip, EmptyState, IconButton, Screen, SectionTitle, SkeletonCard, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useActivity } from '@/features/presence/activity';
import { useBuyTycoonItem, useTycoon, useTycoonCatalog, useUpdateTycoon } from '@/features/tiendita/api';
import { CelebrationLayer, type Celebration } from '@/features/tiendita/Celebrate';
import { CATEGORY_LABEL, itemStatus, nextExpansion, thingsOwned, tokenColor } from '@/features/tiendita/logic';
import { Coins, ItemTile, StageSteps } from '@/features/tiendita/parts';
import { ShopScene } from '@/features/tiendita/Scene';
import { useFriends, useMe } from '@/hooks/queries';
import { ApiError } from '@/lib/api';
import type { TycoonCategory, TycoonItem } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const TABS: TycoonCategory[] = ['puesto', 'maquina', 'deco', 'ayudante'];
const NAME_MAX = 30;

export default function TienditaScreen() {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  // the street stops when another screen covers it
  const focused = useIsFocused();
  const me = useMe();
  const catalogQ = useTycoonCatalog();
  const q = useTycoon();
  const friends = useFriends();
  const buy = useBuyTycoonItem();
  const update = useUpdateTycoon();
  const dialog = useDialog();
  const toast = useToast();
  const [tab, setTab] = useState<TycoonCategory>('puesto');
  const [party, setParty] = useState<Celebration | null>(null);
  const [editing, setEditing] = useState<{ name: string; shop: string } | null>(null);
  const [buying, setBuying] = useState<string | null>(null);
  useActivity({ kind: 'playing', label: 'Mi tiendita' });

  const catalog = catalogQ.data;
  const state = q.data;

  if (me.data && me.data.role !== 'child') {
    return (
      <Screen title="Mi tiendita" back="/app/arcade">
        <EmptyState emoji="🏪" title="La tiendita es de los peques" message="Aquí cada peque hace crecer su negocio con las monedas que gana por sus tareas, deberes y juegos de Aprender." />
      </Screen>
    );
  }
  if (!catalog || !state || !state.coins) {
    return (
      <Screen title="Mi tiendita" subtitle="Tu negocio crece con tus tareas 🪙" back="/app/arcade" maxWidth={980}>
        {q.isError || catalogQ.isError ? (
          <EmptyState emoji="🌧️" title="No pudimos abrir tu tiendita" message="Revisa tu conexión y prueba de nuevo." action={<Button label="Reintentar" onPress={() => (q.refetch(), catalogQ.refetch())} />} />
        ) : (
          <>
            <SkeletonCard height={90} />
            <SkeletonCard height={300} />
            <SkeletonCard height={160} />
          </>
        )}
      </Screen>
    );
  }

  const coins = state.coins;
  const shop = catalog.shops.find((s) => s.id === state.shop) ?? catalog.shops[0]!;
  const expansion = nextExpansion(catalog, state);
  const have = thingsOwned(catalog, state.owned);
  const list = catalog.items.filter((i) => i.category === tab);

  const purchase = async (item: TycoonItem) => {
    const ok = await dialog.confirm({ title: `¿Comprar ${item.emoji} ${item.name}?`, message: `Cuesta ${formatNumber(item.cost)} monedas. Te quedarán ${formatNumber(coins.balance - item.cost)}.`, confirmLabel: '¡Comprar!' });
    if (!ok) return;
    setBuying(item.id);
    const res = await buy.mutateAsync(item.id).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (res.ok) {
      const r = res.v;
      const stageName = r.state.stageName;
      setParty({ id: Date.now(), emoji: r.stageUp ? (catalog.stages[r.state.stage]?.emoji ?? '🎉') : item.emoji, title: r.stageUp ? `¡Tu negocio ahora es: ${stageName}!` : `¡${item.name}!`, big: r.stageUp });
    } else {
      toast.error('No se pudo comprar', res.e instanceof ApiError ? res.e.message : 'Prueba de nuevo en un ratito.');
      q.refetch();
    }
    setBuying(null);
  };

  const toggleHidden = (id: string) => {
    const hidden = state.hidden.includes(id) ? state.hidden.filter((x) => x !== id) : [...state.hidden, id];
    update.mutate({ layout: { hidden } }, { onError: () => toast.error('No se pudo guardar') });
  };

  const saveEdit = async () => {
    if (!editing) return;
    const body = { shop: editing.shop, name: editing.name.trim() ? editing.name.trim() : null };
    const res = await update.mutateAsync(body).then(
      () => ({ ok: true as const }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (!res.ok) {
      toast.error('No se pudo guardar', res.e instanceof ApiError ? res.e.message : undefined);
      return;
    }
    setEditing(null);
    toast.success('¡Listo! Tu tiendita quedó actualizada');
  };

  const expStatus = expansion ? itemStatus(catalog, state, expansion) : null;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        title="Mi tiendita"
        subtitle="Tu negocio crece con tus tareas 🪙"
        back="/app/arcade"
        maxWidth={980}
        refreshing={q.isRefetching}
        onRefresh={() => q.refetch()}
        actions={<IconButton icon={Pencil} label="Cambiar nombre o tipo de negocio" onPress={() => setEditing({ name: state.name ?? '', shop: state.shop })} />}
      >
        <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)}>
          <Card tint={palette.sunshine} lift={5}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, justifyContent: 'space-between' }}>
              <View style={{ gap: 2 }}>
                <Text variant="tiny" color={palette.ink}>
                  TUS MONEDAS
                </Text>
                <Coins n={coins.balance} size="lg" />
              </View>
              <View style={{ gap: 4, alignItems: 'flex-end', flexShrink: 1 }}>
                <Text variant="bodyBold" color={palette.ink}>
                  ⭐ Popularidad {formatNumber(state.popularity)}
                </Text>
                <Text variant="small" color={palette.ink}>
                  {state.owned.length} de {state.total} mejoras
                </Text>
              </View>
            </View>
          </Card>
        </Animated.View>

        <Animated.View entering={reduced ? undefined : FadeInDown.delay(70).springify().damping(16).stiffness(220).mass(1)} style={{ gap: 8 }}>
          <ShopScene catalog={catalog} state={state} reducedMotion={!!reduced || !focused} />
          <StageSteps catalog={catalog} stage={state.stage} />
        </Animated.View>

        {expansion && expStatus && (
          <Card tint={tokenColor(shop.color)}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 58, height: 58, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-4deg' }] }}>
                <Text style={{ fontSize: 32, lineHeight: 40 }}>{expansion.emoji}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
                <Text variant="tiny" color={palette.ink}>
                  SIGUIENTE AMPLIACIÓN
                </Text>
                <Text variant="h3" color={palette.ink}>
                  {expansion.name}
                </Text>
                <View style={{ height: 12, borderRadius: 6, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, (have / (expansion.needsItems ?? 1)) * 100)}%`, height: '100%', backgroundColor: palette.mint }} />
                </View>
                <Text variant="small" color={palette.ink}>
                  {have >= (expansion.needsItems ?? 0) ? '¡Ya tienes suficientes cosas!' : `Cosas en tu tiendita: ${have} de ${expansion.needsItems}`}
                </Text>
              </View>
              {expStatus.kind === 'ready' ? (
                <Button label={`Ampliar · ${formatNumber(expansion.cost)} 🪙`} variant="secondary" loading={buying === expansion.id} onPress={() => purchase(expansion)} />
              ) : (
                <View style={{ alignItems: 'flex-end', gap: 2 }}>
                  <Coins n={expansion.cost} />
                  <Text variant="tiny" color={palette.ink}>
                    {expStatus.kind === 'poor' ? `Te faltan ${formatNumber(expStatus.missing)}` : expStatus.kind === 'locked' ? expStatus.why : ''}
                  </Text>
                </View>
              )}
            </View>
          </Card>
        )}
        {!expansion && (
          <Card tint={palette.mint}>
            <Text variant="h3" color={palette.ink} center>
              🏰 ¡Tu negocio ya es una Gran tienda!
            </Text>
          </Card>
        )}

        <View style={{ gap: 10 }}>
          <SectionTitle title="Mejoras" subtitle="Cada mejora atrae más clientes felices" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {TABS.map((t) => {
              const all = catalog.items.filter((i) => i.category === t);
              return <Chip key={t} label={`${CATEGORY_LABEL[t]} ${all.filter((i) => state.owned.includes(i.id)).length}/${all.length}`} selected={tab === t} onPress={() => setTab(t)} />;
            })}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {list.map((item, i) => {
              const status = itemStatus(catalog, state, item);
              return (
                <Animated.View key={item.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 10) * 45).springify().damping(16).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 140, maxWidth: 220 }}>
                  <ItemTile item={item} status={status} hidden={state.hidden.includes(item.id)} busy={buying === item.id} onBuy={() => purchase(item)} onToggle={status.kind === 'owned' ? () => toggleHidden(item.id) : undefined} />
                </Animated.View>
              );
            })}
          </View>
        </View>

        <Card>
          <View style={{ gap: 10 }}>
            <SectionTitle title="¿Cómo gano monedas? 🪙" subtitle="Solo haciendo cosas buenas: no se ganan esperando ni se compran." />
            {catalog.earn.map((e) => {
              const mine = coins.breakdown.find((b) => b.source === e.source);
              return (
                <View key={e.source} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 40, height: 40, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 20, lineHeight: 26 }}>{e.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold">
                      {e.label}: +{e.coins} 🪙
                    </Text>
                    <Text variant="small" muted>
                      {e.hint}
                    </Text>
                  </View>
                  <Text variant="small" muted>
                    {mine?.count ? `Llevas ${formatNumber(mine.coins)}` : 'Aún nada'}
                  </Text>
                </View>
              );
            })}
            <Text variant="small" muted>
              Has ganado {formatNumber(coins.earned)} monedas en total y gastado {formatNumber(coins.spent)}.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button label="Ir a Aprender" icon={GraduationCap} onPress={() => router.push('/app/learn' as Href)} />
              <Button label="Ver mis tareas" icon={ListChecks} variant="secondary" onPress={() => router.push('/app/time' as Href)} />
            </View>
          </View>
        </Card>

        {!!friends.data?.length && (
          <View style={{ gap: 8 }}>
            <SectionTitle title="Tienditas de mis amigos" subtitle="Pasa a mirar cómo va su negocio" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingBottom: 6, paddingRight: 6 }}>
              {friends.data.map((f) => (
                <Pressable
                  key={f.user.id}
                  onPress={() => router.push(`/app/tiendita/${f.user.id}` as Href)}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver la tiendita de ${f.user.displayName}`}
                  style={{ alignItems: 'center', gap: 4, padding: 10, width: 104, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, boxShadow: `3px 3px 0px ${theme.colors.shadow}` }}
                >
                  <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={48} />
                  <Text variant="small" numberOfLines={1} style={{ fontFamily: 'Nunito_800ExtraBold' }}>
                    {f.user.displayName.split(' ')[0]}
                  </Text>
                  <Text variant="tiny" muted>
                    🏪 Visitar
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        )}
      </Screen>

      <CelebrationLayer item={party} reducedMotion={!!reduced} onDone={() => setParty(null)} />

      <AppModal
        visible={!!editing}
        onClose={() => setEditing(null)}
        title="Tu tiendita"
        subtitle="Ponle nombre y elige qué vende"
        maxWidth={460}
        footer={<Button label="Guardar" full loading={update.isPending} onPress={saveEdit} />}
      >
        <TextField label="Nombre del negocio" placeholder={shop.name} value={editing?.name ?? ''} onChangeText={(name) => setEditing((e) => (e ? { ...e, name } : e))} maxLength={NAME_MAX} returnKeyType="done" onSubmitEditing={saveEdit} />
        <Text variant="bodyBold">¿Qué vende?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {catalog.shops.map((s) => (
            <Chip key={s.id} label={`${editing?.shop === s.id ? '✓ ' : ''}${s.emoji} ${s.name}`} color={tokenColor(s.color)} selected={editing?.shop === s.id} onPress={() => setEditing((e) => (e ? { ...e, shop: s.id } : e))} />
          ))}
        </View>
        <Text variant="small" muted>
          Cambiar de negocio es gratis y no pierdes nada.
        </Text>
      </AppModal>
    </View>
  );
}
