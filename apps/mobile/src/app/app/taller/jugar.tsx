import { router, useLocalSearchParams, type Href } from 'expo-router';

import { Button, EmptyState, PandiLoader, Screen } from '@/components/ui';
import { HomeworkGate } from '@/features/school/HomeworkGate';
import { TallerPlayer } from '@/features/taller/Player';
import { saveGame, useTaller } from '@/features/taller/store';
import { TEMPLATES } from '@/features/taller/templates';

const hub = '/app/taller' as Href;

/** Plays a saved game (`?id=`) or a template (`?plantilla=<index>`). */
export default function TallerPlayScreen() {
  const params = useLocalSearchParams<{ id?: string; plantilla?: string; from?: string }>();
  const store = useTaller();
  const exit = () => (router.canGoBack() ? router.back() : router.replace(hub));

  const saved = params.id ? store.games.find((g) => g.id === params.id) : undefined;
  const template = params.plantilla !== undefined ? TEMPLATES[Number(params.plantilla)] : undefined;
  const spec = saved?.spec ?? template;

  if (params.id && !store.loaded) return <PandiLoader fullscreen />;
  if (!spec) {
    return (
      <Screen back="/app/taller">
        <EmptyState emoji="🛠️" title="Ese juego ya no está" message="Vuelve al Taller y elige otro." action={<Button label="Ir al Taller" onPress={() => router.replace(hub)} />} />
      </Screen>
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
