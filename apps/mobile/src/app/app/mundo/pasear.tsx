import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, EmptyState, PandiLoader, Screen } from '@/components/ui';
import { readWorld, useMundo } from '@/features/mundo/store';
import { WalkGame } from '@/features/mundo/walk/WalkGame';
import { useActivity } from '@/features/presence/activity';

/** Walk around one of my own worlds: /app/mundo/pasear?id=… */
export default function MundoWalkScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const store = useMundo();
  const meta = store.worlds.find((w) => w.id === id);
  const [data, setData] = useState<string | null | undefined>(undefined);
  useActivity(meta ? { kind: 'playing', label: 'Mundo Pandi' } : null);
  useEffect(() => {
    if (!meta) return;
    let alive = true;
    readWorld(meta.id).then((s) => alive && setData(s ?? ''));
    return () => {
      alive = false;
    };
  }, [meta]);
  if (!store.loaded || (meta && data === undefined)) return <PandiLoader fullscreen />;
  if (!meta) {
    return (
      <Screen back="/app/mundo">
        <EmptyState emoji="🧱" title="Ese mundo no existe" message="Vuelve a tus mundos y elige otro." action={<Button label="Ir a mis mundos" onPress={() => router.replace('/app/mundo' as Href)} />} />
      </Screen>
    );
  }
  return <WalkGame key={meta.id} worldId={meta.id} name={meta.name} serialized={data ?? ''} back={`/app/mundo/${meta.id}`} />;
}
