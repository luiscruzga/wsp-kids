import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { AppModal, Button, Card, EmptyState, Screen, SkeletonCard, Text, useToast } from '@/components/ui';
import { useFriendPets, useMyPets, usePetTrades, useProposeTrade } from '@/features/mascotas/api';
import { SPECIES_BY_ID } from '@/features/mascotas/catalog';
import { PetTile, PetView } from '@/features/mascotas/parts';
import { useFriends } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Pet } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

export default function FriendPets() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const friends = useFriends();
  const theirs = useFriendPets(id);
  const mine = useMyPets();
  const open = usePetTrades('pending');
  const propose = useProposeTrade();
  const [gridW, setGridW] = useState(0);
  const [want, setWant] = useState<Pet | null>(null);
  const [offer, setOffer] = useState<string | null>(null);

  const friend = friends.data?.find((f) => f.user.id === id)?.user;
  const name = friend?.displayName ?? 'tu amigo';
  const mySpecies = new Set((mine.data?.items ?? []).map((p) => p.species));
  const theirSpecies = new Set((theirs.data?.items ?? []).map((p) => p.species));
  const busy = new Set((open.data?.items ?? []).flatMap((t) => [t.offer?.id, t.want?.id]));
  /** What I can give: pets the friend doesn't have and that aren't in another open swap. */
  const canGive = (mine.data?.items ?? []).filter((p) => !theirSpecies.has(p.species) && !busy.has(p.id));
  const cols = gridW < 380 ? 3 : gridW < 560 ? 4 : gridW < 800 ? 6 : 8;
  const gap = 10;
  const tileW = gridW ? Math.floor((gridW - gap * (cols - 1)) / cols) : 0;
  const close = () => (setWant(null), setOffer(null));

  const send = async () => {
    if (!want || !offer || !id) return;
    try {
      await propose.mutateAsync({ toUserId: id, offerPetId: offer, wantPetId: want.id });
      toast.success('¡Propuesta enviada!', `Ahora ${name} tiene que decir si acepta.`);
      close();
      router.replace('/app/mascotas' as Href);
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  return (
    <Screen title={`Mascotas de ${name}`} subtitle="Toca una que te falte para proponer un cambio" back="/app/mascotas" maxWidth={1000}>
      <View onLayout={(e) => setGridW(e.nativeEvent.layout.width)} style={{ gap: 12 }}>
        {theirs.isLoading ? (
          <SkeletonCard height={200} />
        ) : theirs.isError ? (
          <EmptyState emoji="🙈" title="No pudimos ver este álbum" message="Solo puedes ver las mascotas de tus amigos aprobados." />
        ) : !theirs.data?.items.length ? (
          <EmptyState emoji="🥚" title={`${name} aún no tiene mascotas`} message="Cuando abra sus primeros huevos, las verás aquí." />
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }}>
            {tileW > 0 &&
              theirs.data.items.map((p) => {
                const s = SPECIES_BY_ID.get(p.species);
                if (!s) return null;
                const have = mySpecies.has(p.species);
                const taken = busy.has(p.id);
                return <PetTile key={p.id} species={s} pet={p} width={tileW} dimmed={have || taken} note={have ? 'Ya la tienes' : taken ? 'En otro cambio' : undefined} onPress={have || taken ? undefined : () => setWant(p)} />;
              })}
          </View>
        )}
      </View>

      <AppModal
        visible={!!want}
        onClose={close}
        title="Proponer intercambio"
        subtitle={want ? `Quieres a ${want.name || want.speciesName} de ${name}` : undefined}
        maxWidth={520}
        footer={<Button label="Enviar propuesta" full disabled={!offer || propose.isPending} onPress={send} />}
      >
        {want ? (
          <View style={{ gap: 12 }}>
            <Card tint={palette.sunshine} lift={0}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <PetView species={want.species} size={56} />
                <Text color={palette.ink} style={{ flex: 1 }}>
                  El cambio solo se hace si {name} acepta y los papás de los dos dicen que sí.
                </Text>
              </View>
            </Card>
            <Text variant="bodyBold">¿Cuál de las tuyas le das?</Text>
            {!canGive.length ? (
              <Text muted>No tienes mascotas que a {name} le falten. ¡Abre más huevos y vuelve!</Text>
            ) : (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {canGive.map((p) => {
                  const s = SPECIES_BY_ID.get(p.species);
                  return s ? <PetTile key={p.id} species={s} pet={p} width={96} selected={offer === p.id} onPress={() => setOffer(p.id)} /> : null;
                })}
              </View>
            )}
          </View>
        ) : null}
      </AppModal>
    </Screen>
  );
}
