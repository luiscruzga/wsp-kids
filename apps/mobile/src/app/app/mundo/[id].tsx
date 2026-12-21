import { router, useLocalSearchParams, type Href } from 'expo-router';

import { Button, EmptyState, PandiLoader, Screen } from '@/components/ui';
import { MundoEditor } from '@/features/mundo/Editor';
import { useMundo } from '@/features/mundo/store';
import { useActivity } from '@/features/presence/activity';

export default function MundoEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useMundo();
  const meta = store.worlds.find((w) => w.id === id);
  useActivity(meta ? { kind: 'playing', label: 'Mundo Pandi' } : null);
  if (!store.loaded) return <PandiLoader fullscreen />;
  if (!meta) {
    return (
      <Screen back="/app/mundo">
        <EmptyState emoji="🧱" title="Ese mundo no existe" message="Vuelve a tus mundos y elige otro." action={<Button label="Ir a mis mundos" onPress={() => router.replace('/app/mundo' as Href)} />} />
      </Screen>
    );
  }
  return <MundoEditor key={meta.id} meta={meta} />;
}
