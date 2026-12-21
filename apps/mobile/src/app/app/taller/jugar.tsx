import { router, useLocalSearchParams, type Href } from 'expo-router';

import { Button, EmptyState, PandiLoader, Screen } from '@/components/ui';
import { reportPlay } from '@/features/creations/sync';
import { HomeworkGate } from '@/features/school/HomeworkGate';
import { normalizeSpec } from '@/features/taller/spec';
import { useCreation } from '@/hooks/queries';
import { TallerPlayer } from '@/features/taller/Player';
import { saveGame, useTaller } from '@/features/taller/store';
import { TEMPLATES } from '@/features/taller/templates';

const hub = '/app/taller' as Href;

/** Plays a saved game (`?id=`), a template (`?plantilla=<index>`) or a friend's shared game (`?creacion=<id>`). */
export default function TallerPlayScreen() {
  const params = useLocalSearchParams<{ id?: string; plantilla?: string; from?: string; creacion?: string }>();
  const shared = useCreation(params.creacion);
  const store = useTaller();
  const exit = () => (router.canGoBack() ? router.back() : router.replace(hub));

  const saved = params.id ? store.games.find((g) => g.id === params.id) : undefined;
  const template = params.plantilla !== undefined ? TEMPLATES[Number(params.plantilla)] : undefined;
  const friendGame = shared.data?.kind === 'game' && shared.data.data ? normalizeSpec(shared.data.data) : undefined;
  const spec = saved?.spec ?? template ?? friendGame;

  if ((params.id && !store.loaded) || (params.creacion && shared.isLoading)) return <PandiLoader fullscreen />;
  if (!spec) {
    return (
      <Screen back="/app/taller">
        <EmptyState emoji="🛠️" title="Ese juego ya no está" message="Vuelve al Taller y elige otro." action={<Button label="Ir al Taller" onPress={() => router.replace(hub)} />} />
      </Screen>
    );
  }

  if (friendGame && params.creacion) {
    const id = params.creacion;
    return (
      <HomeworkGate key={id} game={spec.title}>
        <TallerPlayer spec={spec} onExit={exit} onResult={(r) => void reportPlay(id, r.score)} />
      </HomeworkGate>
    );
  }

  const onEdit = () => {
    if (saved && params.from === 'editor' && router.canGoBack()) return router.back();
    if (saved) return router.replace(`/app/taller/editor?id=${saved.id}` as Href);
    const g = saveGame(spec, { source: 'plantilla' });
    router.replace((g ? `/app/taller/editor?id=${g.id}` : '/app/taller') as Href);
  };

  return (
    <HomeworkGate key={saved?.id ?? `p${params.plantilla}`} game={spec.title}>
      <TallerPlayer spec={spec} gameId={saved?.id} onExit={exit} onEdit={onEdit} />
    </HomeworkGate>
  );
}
