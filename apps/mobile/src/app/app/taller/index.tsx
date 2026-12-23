import { router, type Href } from 'expo-router';
import { Copy, Pencil, Play, Plus, Sparkles, Trash2 } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Button, Card, EmptyState, IconButton, Screen, SectionTitle, Segmented, SkeletonList, Text, useDialog, useToast } from '@/components/ui';
import { FriendsCreations } from '@/features/creations/FriendsCreations';
import { ShareSwitch } from '@/features/creations/ShareSwitch';
import { fetchRemix, forgetLocal, rememberRemix, shareGame, syncChanged } from '@/features/creations/sync';
import { useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Creation } from '@/lib/api-types';
import { IdeaModal, GamePreview } from '@/features/taller/parts';
import { cleanText, defaultSpec, goalLabel, LIMITS, MECHANIC_INFO, normalizeSpec, type GameSpec } from '@/features/taller/spec';
import { deleteGame, duplicateGame, MAX_GAMES, saveGame, useTaller, type GameSource, type SavedGame } from '@/features/taller/store';
import { TEMPLATES } from '@/features/taller/templates';
import { formatNumber } from '@/lib/format';
import { palette } from '@/theme/tokens';

const play = (id: string) => router.push(`/app/taller/jugar?id=${id}` as Href);
const edit = (id: string) => router.push(`/app/taller/editor?id=${id}` as Href);

export default function TallerHub() {
  const store = useTaller();
  const dialog = useDialog();
  const toast = useToast();
  const reduced = useReducedMotion();
  const [ideaOpen, setIdeaOpen] = useState(false);
  const isKid = useMe().data?.role === 'child';
  const [tab, setTab] = useState<'mine' | 'friends'>('mine');
  const [remixing, setRemixing] = useState<string | null>(null);

  // shared games that changed on this device go up again (silent; retried next time when offline)
  useEffect(() => {
    if (isKid && store.loaded) void syncChanged({ games: store.games });
  }, [isKid, store.loaded, store.games]);

  /** "Hacer mi versión": copies a friend's game into this kid's library and opens the editor. */
  const remix = async (c: Creation) => {
    if (remixing) return;
    setRemixing(c.id);
    try {
      const r = await fetchRemix(c.id);
      const spec = normalizeSpec(r.data);
      const suffix = ' (mi versión)';
      const g = create({ ...spec, title: cleanText(`${spec.title.slice(0, LIMITS.title - suffix.length).trim()}${suffix}`, LIMITS.title, spec.title) }, 'manual');
      if (g) {
        rememberRemix(g.id, r.remixOfId);
        toast.success('¡Copia lista!', 'Ahora cámbiala como quieras.');
        edit(g.id);
      }
    } catch (e) {
      toast.error('No se pudo copiar', errorMessage(e));
    }
    setRemixing(null);
  };

  /** Saves a new game in the library, or explains why it can't. */
  const create = (spec: GameSpec, source: GameSource): SavedGame | null => {
    const g = saveGame(spec, { source });
    if (!g) toast.show({ title: 'Tu taller está lleno', message: `Puedes guardar hasta ${MAX_GAMES} juegos. Borra uno para crear otro.` });
    return g;
  };

  const remove = async (g: SavedGame) => {
    if (!(await dialog.confirm({ title: `¿Borrar "${g.spec.title}"?`, message: 'No se puede recuperar después.', confirmLabel: 'Borrar', cancelLabel: 'No, dejarlo', tone: 'danger' }))) return;
    deleteGame(g.id);
    forgetLocal('game', g.id);
    toast.success('Juego borrado');
  };

  return (
    <Screen title="Taller de juegos" subtitle="Inventa, edita y juega tus propios juegos 🛠️" maxWidth={1000} back="/app/arcade">
      <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <Card tint={palette.grape} lift={5} onPress={() => setIdeaOpen(true)} accessibilityLabel="Crear un juego con IA" style={{ flexGrow: 1, flexBasis: 280 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 44, lineHeight: 52 }}>🤖</Text>
            <View style={{ flex: 1 }}>
              <Text variant="h2" color={palette.cream}>
                Crear con IA
              </Text>
              <Text variant="small" color={palette.cream}>
                Cuenta tu idea y aparece tu juego
              </Text>
            </View>
            <Sparkles color={palette.cream} size={26} />
          </View>
        </Card>
        <Card
          tint={palette.mint}
          lift={5}
          accessibilityLabel="Crear un juego desde cero"
          style={{ flexGrow: 1, flexBasis: 280 }}
          onPress={() => {
            const g = create(defaultSpec('atrapa'), 'manual');
            if (g) edit(g.id);
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 44, lineHeight: 52 }}>🧩</Text>
            <View style={{ flex: 1 }}>
              <Text variant="h2" color={palette.ink}>
                Crear desde cero
              </Text>
              <Text variant="small" color={palette.ink}>
                Elige todo tú: héroe, cosas y reglas
              </Text>
            </View>
            <Plus color={palette.ink} size={26} />
          </View>
        </Card>
      </Animated.View>

      {isKid && (
        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { value: 'mine', label: 'Mis juegos' },
            { value: 'friends', label: 'De mis amigos' },
          ]}
        />
      )}
      {tab === 'friends' && <FriendsCreations kind="game" remixing={remixing} onRemix={(c) => void remix(c)} onOpen={(c) => router.push(`/app/taller/jugar?creacion=${c.id}` as Href)} />}

      {tab === 'mine' && <SectionTitle title="Mis juegos" subtitle={store.games.length ? `${store.games.length} de ${MAX_GAMES}` : undefined} />}
      {tab !== 'mine' ? null : !store.loaded ? (
        <SkeletonList count={2} />
      ) : store.games.length === 0 ? (
        <EmptyState emoji="🛠️" title="Todavía no hay juegos" message="Crea el primero con IA, desde cero o partiendo de una plantilla de abajo." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {store.games.map((g, i) => (
            <Animated.View key={g.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 50).springify().damping(16).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 300, maxWidth: 494 }}>
              <Card lift={4}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <GamePreview spec={g.spec} />
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <Text variant="h3" numberOfLines={1}>
                      {g.spec.emoji} {g.spec.title}
                    </Text>
                    <Text variant="small" muted numberOfLines={1}>
                      {MECHANIC_INFO[g.spec.mechanic].title} · {goalLabel(g.spec)}
                    </Text>
                    <Text variant="tiny" muted numberOfLines={1}>
                      {g.plays ? `Récord ${formatNumber(g.best)} · ${'⭐'.repeat(g.stars) || 'sin estrellas aún'}` : g.source === 'ia' ? 'Hecho con IA · ¡sin estrenar!' : '¡Sin estrenar!'}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6 }}>
                      <Button label="Jugar" icon={Play} size="sm" onPress={() => play(g.id)} />
                      <IconButton icon={Pencil} label={`Editar ${g.spec.title}`} size={38} onPress={() => edit(g.id)} />
                      <IconButton
                        icon={Copy}
                        label={`Duplicar ${g.spec.title}`}
                        size={38}
                        variant="ghost"
                        onPress={() => {
                          if (duplicateGame(g.id)) toast.success('¡Copia lista!');
                          else toast.show({ title: 'Tu taller está lleno', message: 'Borra un juego para poder copiar otro.' });
                        }}
                      />
                      <IconButton icon={Trash2} label={`Borrar ${g.spec.title}`} size={38} variant="ghost" onPress={() => remove(g)} />
                    </View>
                  </View>
                </View>
                {isKid && (
                  <View style={{ marginTop: 10 }}>
                    <ShareSwitch kind="game" localId={g.id} share={() => shareGame(g)} />
                  </View>
                )}
              </Card>
            </Animated.View>
          ))}
        </View>
      )}

      {tab === 'mine' && <SectionTitle title="Plantillas" subtitle="Juégalas o úsalas para partir tu propio juego" />}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, paddingBottom: 8, display: tab === 'mine' ? 'flex' : 'none' }}>
        {TEMPLATES.map((t, i) => (
          <Animated.View key={t.title} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 45).springify().damping(16).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 300, maxWidth: 494 }}>
            <Card lift={3}>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <GamePreview spec={t} size={84} />
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text variant="h3" numberOfLines={1}>
                    {t.emoji} {t.title}
                  </Text>
                  <Text variant="small" muted numberOfLines={2}>
                    {MECHANIC_INFO[t.mechanic].title} · {t.messages.start}
                  </Text>
                  <View style={{ flexDirection: 'row', gap: 6, marginTop: 6 }}>
                    <Button label="Probar" icon={Play} size="sm" variant="secondary" onPress={() => router.push(`/app/taller/jugar?plantilla=${i}` as Href)} />
                    <Button
                      label="Usar"
                      icon={Pencil}
                      size="sm"
                      variant="sunshine"
                      onPress={() => {
                        const g = create(t, 'plantilla');
                        if (g) edit(g.id);
                      }}
                    />
                  </View>
                </View>
              </View>
            </Card>
          </Animated.View>
        ))}
      </View>

      <IdeaModal
        visible={ideaOpen}
        onClose={() => setIdeaOpen(false)}
        onResult={(r) => {
          const g = create(r.spec, 'ia');
          if (g) play(g.id);
        }}
      />
    </Screen>
  );
}
