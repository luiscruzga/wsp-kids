import { router, type Href } from 'expo-router';
import { Check, GraduationCap, Heart, Repeat, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AppModal, Avatar, Button, Card, EmptyState, Screen, Segmented, SkeletonCard, SkeletonList, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useMyPets, useOpenEgg, usePatchPet, usePetSummary, usePetTrades, useTradeAction } from '@/features/mascotas/api';
import { PET_SPECIES, RARITIES, RARITY, SPECIES_BY_ID } from '@/features/mascotas/catalog';
import { HatchModal } from '@/features/mascotas/HatchModal';
import { Egg, PetTile, PetView, RarityTag, StarsPill } from '@/features/mascotas/parts';
import { TradeCard } from '@/features/mascotas/TradeCard';
import { useActivity } from '@/features/presence/activity';
import { useFriends, useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { EggDef, EggId, EggResult, Pet, PetTrade } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';

type Tab = 'album' | 'huevos' | 'cambios';

export default function Mascotas() {
  const me = useMe();
  const reduced = useReducedMotion();
  const toast = useToast();
  const summary = usePetSummary();
  const pets = useMyPets();
  const open = useOpenEgg();
  const [tab, setTab] = useState<Tab>('album');
  const [gridW, setGridW] = useState(0);
  const [hatch, setHatch] = useState<EggResult | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  useActivity({ kind: 'playing', label: 'Mascotas' });

  if (me.data && me.data.role !== 'child') {
    return (
      <Screen title="Mascotas" back="/app">
        <EmptyState emoji="🐾" title="Esto es de los peques" message="Las mascotas las coleccionan los peques. Puedes revisar los intercambios en el panel familiar." action={<Button label="Ver intercambios" onPress={() => router.replace('/app/parent/trades' as Href)} />} />
      </Screen>
    );
  }

  const mine = new Map((pets.data?.items ?? []).map((p) => [p.species, p]));
  const balance = summary.data?.stars.balance ?? 0;
  const left = summary.data ? Math.max(0, summary.data.dailyEggs - summary.data.openedToday) : 0;
  const cols = gridW < 380 ? 3 : gridW < 560 ? 4 : gridW < 800 ? 6 : 8;
  const gap = 10;
  const tileW = gridW ? Math.floor((gridW - gap * (cols - 1)) / cols) : 0;

  const openEgg = async (egg: EggId) => {
    try {
      setHatch(await open.mutateAsync(egg));
    } catch (e) {
      toast.error('No se pudo abrir', errorMessage(e));
    }
  };
  const lastEgg = hatch ? summary.data?.eggs.find((e) => e.id === hatch.egg) : undefined;
  const detailPet = detail ? pets.data?.items.find((p) => p.id === detail) : undefined;

  return (
    <Screen title="Mascotas" subtitle="Colecciónalas con tus estrellas de Aprender 🐾" back="/app/arcade" maxWidth={1000} actions={<StarsPill balance={balance} />}>
      <Segmented value={tab} onChange={setTab} options={[{ value: 'album', label: 'Álbum' }, { value: 'huevos', label: 'Huevos' }, { value: 'cambios', label: 'Intercambios' }]} />

      {tab === 'album' && (
        <View style={{ gap: 14 }} onLayout={(e) => setGridW(e.nativeEvent.layout.width)}>
          {pets.isLoading || !summary.data ? (
            <SkeletonCard height={220} />
          ) : (
            <>
              <Card tint={palette.sunshine} lift={4}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Text style={{ fontSize: 40, lineHeight: 48 }}>📒</Text>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text variant="h3" color={palette.ink}>
                      Tienes {mine.size} de {PET_SPECIES.length} mascotas
                    </Text>
                    <View style={{ height: 12, borderRadius: 6, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
                      <View style={{ width: `${(mine.size / PET_SPECIES.length) * 100}%`, height: '100%', backgroundColor: palette.tangerine }} />
                    </View>
                  </View>
                  {mine.size === 0 ? <Button label="Abrir un huevo" size="sm" onPress={() => setTab('huevos')} /> : null}
                </View>
              </Card>
              {RARITIES.map((r) => {
                const list = PET_SPECIES.filter((s) => s.rarity === r);
                const have = list.filter((s) => mine.has(s.id)).length;
                return (
                  <View key={r} style={{ gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ width: 14, height: 14, borderRadius: 4, borderWidth: 2, borderColor: palette.ink, backgroundColor: RARITY[r].color }} />
                      <Text variant="h3">
                        {RARITY[r].emoji} {RARITY[r].label}
                      </Text>
                      <Text variant="small" muted>
                        {have} de {list.length}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
                      {tileW > 0 &&
                        list.map((s, i) => {
                          const pet = mine.get(s.id);
                          return (
                            <Animated.View key={s.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 10) * 40).springify().damping(16).stiffness(220).mass(1)}>
                              <PetTile species={s} pet={pet} width={tileW} onPress={pet ? () => setDetail(pet.id) : undefined} />
                            </Animated.View>
                          );
                        })}
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </View>
      )}

      {tab === 'huevos' && (
        <View style={{ gap: 14 }}>
          {!summary.data ? (
            <SkeletonCard height={200} />
          ) : (
            <>
              <Card lift={3}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <Text style={{ fontSize: 34, lineHeight: 42 }}>⭐</Text>
                  <View style={{ flex: 1, minWidth: 200, gap: 2 }}>
                    <Text variant="bodyBold">Las estrellas se ganan jugando en Aprender</Text>
                    <Text variant="small" muted>
                      Cada juego de repaso te da hasta 3 estrellas. Hoy puedes abrir {left} {left === 1 ? 'huevo' : 'huevos'} más.
                    </Text>
                  </View>
                  <Button label="Ir a Aprender" icon={GraduationCap} size="sm" variant="secondary" onPress={() => router.push('/app/learn' as Href)} />
                </View>
              </Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
                {summary.data.eggs.map((egg, i) => (
                  <Animated.View key={egg.id} entering={reduced ? undefined : FadeInDown.delay(i * 70).springify().damping(15).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 240 }}>
                    <EggCard egg={egg} balance={balance} left={left} busy={open.isPending} onOpen={() => openEgg(egg.id)} />
                  </Animated.View>
                ))}
              </View>
              <Text variant="small" muted center>
                Si te sale una mascota repetida, la que ya tienes sube de nivel. Aquí nada se compra con plata.
              </Text>
            </>
          )}
        </View>
      )}

      {tab === 'cambios' && <Trades meId={me.data?.id} />}

      <HatchModal result={hatch} onClose={() => setHatch(null)} canAgain={!!lastEgg && balance >= lastEgg.price && left > 0 && !open.isPending} onAgain={hatch ? () => openEgg(hatch.egg) : undefined} />
      <PetDetail pet={detailPet} maxLevel={summary.data?.maxLevel ?? 10} onClose={() => setDetail(null)} onTrade={() => (setDetail(null), setTab('cambios'))} />
    </Screen>
  );
}

function EggCard({ egg, balance, left, busy, onOpen }: { egg: EggDef; balance: number; left: number; busy: boolean; onOpen: () => void }) {
  const missing = Math.max(0, egg.price - balance);
  return (
    <Card lift={4}>
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Egg id={egg.id} size={96} />
        <Text variant="h3" center>
          {egg.name}
        </Text>
        <View style={{ alignSelf: 'stretch', gap: 4 }}>
          {RARITIES.map((r) => (
            <View key={r} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 12, height: 12, borderRadius: 4, borderWidth: 2, borderColor: palette.ink, backgroundColor: RARITY[r].color }} />
              <Text variant="small" style={{ flex: 1 }}>
                {RARITY[r].label}
              </Text>
              <Text variant="small" muted>
                {egg.odds[r]} de cada 100
              </Text>
            </View>
          ))}
        </View>
        <Button label={left <= 0 ? 'Mañana hay más' : missing ? `Te faltan ${missing} ⭐` : `Abrir por ${egg.price} ⭐`} full disabled={busy || left <= 0 || missing > 0} variant={missing || left <= 0 ? 'secondary' : 'primary'} onPress={onOpen} />
      </View>
    </Card>
  );
}

function PetDetail({ pet, maxLevel, onClose, onTrade }: { pet: Pet | undefined; maxLevel: number; onClose: () => void; onTrade: () => void }) {
  const toast = useToast();
  const patch = usePatchPet();
  const [name, setName] = useState<string | null>(null);
  const s = pet ? SPECIES_BY_ID.get(pet.species) : undefined;
  const value = name ?? pet?.name ?? '';
  const close = () => (setName(null), onClose());
  const save = async (body: { name?: string | null; favorite?: boolean }) => {
    if (!pet) return;
    const renamed = body.name !== undefined;
    const msg = body.name ? `Ahora se llama ${body.name}` : 'Volvió a su nombre original';
    try {
      await patch.mutateAsync({ id: pet.id, ...body });
      if (renamed) {
        toast.success('¡Listo!', msg);
        setName(null);
      }
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };
  return (
    <AppModal visible={!!pet} onClose={close} title={pet?.name || s?.name} subtitle={pet?.name ? s?.name : undefined} maxWidth={420}>
      {pet && s ? (
        <View style={{ gap: 12, alignItems: 'center' }}>
          <View style={{ width: 150, height: 150, borderRadius: radius.xl, borderWidth: 2, borderColor: palette.ink, backgroundColor: RARITY[pet.rarity].color, alignItems: 'center', justifyContent: 'center' }}>
            <PetView species={pet.species} size={120} mood={pet.favorite ? 'love' : 'happy'} />
          </View>
          <RarityTag rarity={pet.rarity} />
          <View style={{ alignSelf: 'stretch', gap: 4 }}>
            <Text variant="small" muted center>
              Nivel {pet.level} de {maxLevel} · {pet.source === 'trade' ? 'Llegó por un intercambio' : 'Salió de un huevo'}
            </Text>
            <View style={{ height: 12, borderRadius: 6, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, overflow: 'hidden' }}>
              <View style={{ width: `${(pet.level / maxLevel) * 100}%`, height: '100%', backgroundColor: palette.mint }} />
            </View>
          </View>
          <View style={{ alignSelf: 'stretch' }}>
            <TextField label="Ponle un nombre" type="name" value={value} onChangeText={setName} maxLength={20} placeholder={s.name} returnKeyType="done" onSubmitEditing={() => save({ name: value.trim() || null })} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {name !== null && value.trim() !== (pet.name ?? '') ? <Button label="Guardar nombre" size="sm" variant="mint" disabled={patch.isPending} onPress={() => save({ name: value.trim() || null })} /> : null}
            <Button label={pet.favorite ? 'Favorita' : 'Marcar favorita'} icon={Heart} size="sm" variant={pet.favorite ? 'sunshine' : 'secondary'} disabled={patch.isPending} onPress={() => save({ favorite: !pet.favorite })} />
            <Button label="Intercambiar" icon={Repeat} size="sm" variant="secondary" onPress={() => (setName(null), onTrade())} />
          </View>
        </View>
      ) : null}
    </AppModal>
  );
}

function Trades({ meId }: { meId: string | undefined }) {
  const toast = useToast();
  const dialog = useDialog();
  const friends = useFriends();
  const trades = usePetTrades('all');
  const act = useTradeAction();
  const run = async (t: PetTrade, action: 'accept' | 'reject' | 'cancel') => {
    if (action === 'accept' && !(await dialog.confirm({ title: '¿Aceptas el intercambio?', message: `Le das ${t.want?.name || t.want?.speciesName} y recibes ${t.offer?.name || t.offer?.speciesName}. Después lo tienen que aprobar los papás.`, confirmLabel: '¡Sí, acepto!' }))) return;
    const msg = action === 'accept' ? '¡Aceptado! Ahora les toca a los papás' : action === 'reject' ? 'Listo, tu mascota se queda contigo' : 'Intercambio cancelado';
    try {
      await act.mutateAsync({ id: t.id, action });
      toast.success(msg);
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };
  return (
    <View style={{ gap: 14 }}>
      <Card lift={3}>
        <View style={{ gap: 10 }}>
          <Text variant="h3">Mira las mascotas de tus amigos</Text>
          <Text variant="small" muted>
            Elige un amigo, mira su álbum y proponle un cambio. Solo se hace si tu amigo acepta y los papás de los dos dicen que sí.
          </Text>
          {friends.isLoading ? (
            <SkeletonList count={2} />
          ) : !friends.data?.length ? (
            <Text muted>Cuando tengas amigos aprobados, aparecerán aquí.</Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4, paddingRight: 6 }}>
              {friends.data.map((f) => (
                <Card key={f.user.id} lift={2} padded={false} onPress={() => router.push(`/app/mascotas/amigo/${f.user.id}` as Href)} accessibilityLabel={`Ver las mascotas de ${f.user.displayName}`}>
                  <View style={{ alignItems: 'center', gap: 4, padding: 10, width: 96 }}>
                    <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={48} />
                    <Text variant="small" numberOfLines={1}>
                      {f.user.displayName}
                    </Text>
                  </View>
                </Card>
              ))}
            </ScrollView>
          )}
        </View>
      </Card>
      {trades.isLoading ? (
        <SkeletonCard />
      ) : !trades.data?.items.length ? (
        <EmptyState emoji="🤝" title="Aún no hay intercambios" message="Cuando propongas o te propongan un cambio, lo verás aquí." />
      ) : (
        trades.data.items.map((t) => (
          <TradeCard key={t.id} trade={t}>
            {t.status === 'pending' && t.to?.id === meId && !t.toKidOk ? (
              <>
                <Button label="No, gracias" icon={X} size="sm" variant="secondary" disabled={act.isPending} onPress={() => run(t, 'reject')} />
                <Button label="Aceptar" icon={Check} size="sm" variant="mint" disabled={act.isPending} onPress={() => run(t, 'accept')} />
              </>
            ) : null}
            {t.status === 'pending' && t.to?.id === meId && t.toKidOk ? <Button label="Ya no quiero" size="sm" variant="secondary" disabled={act.isPending} onPress={() => run(t, 'reject')} /> : null}
            {t.status === 'pending' && t.from?.id === meId ? <Button label="Cancelar" size="sm" variant="secondary" disabled={act.isPending} onPress={() => run(t, 'cancel')} /> : null}
          </TradeCard>
        ))
      )}
    </View>
  );
}
