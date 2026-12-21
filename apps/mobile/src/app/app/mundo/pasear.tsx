import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useState } from 'react';

import { Button, EmptyState, PandiLoader, Screen, useToast } from '@/components/ui';
import { localTarget, parseTarget } from '@/features/mundo/logic';
import { readWorld, useMundo } from '@/features/mundo/store';
import { useConquestWorlds } from '@/features/mundo/walk/api';
import { WalkGame } from '@/features/mundo/walk/WalkGame';
import { useActivity } from '@/features/presence/activity';

/** Walk around one of my own worlds: /app/mundo/pasear?id=…[&from=<portal target of the world I came from>] */
export default function MundoWalkScreen() {
  const { id, from } = useLocalSearchParams<{ id: string; from?: string }>();
  const store = useMundo();
  const toast = useToast();
  const friends = useConquestWorlds(1, 50);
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
  const nameOf = (target: string) => {
    const t = parseTarget(target);
    if (!t) return undefined;
    return t.kind === 'local' ? store.worlds.find((w) => w.id === t.id)?.name : friends.data?.items.find((c) => c.id === t.id)?.title;
  };
  return (
    <WalkGame
      key={meta.id}
      worldId={meta.id}
      name={meta.name}
      serialized={data ?? ''}
      back={`/app/mundo/${meta.id}`}
      arrivalFrom={from}
      portalName={nameOf}
      onPortal={(target) => {
        const t = parseTarget(target);
        if (t?.kind === 'local' && store.worlds.some((w) => w.id === t.id)) return () => router.replace(`/app/mundo/pasear?id=${t.id}&from=${localTarget(meta.id)}` as Href);
        if (t?.kind === 'shared') return () => router.replace(`/app/mundo/visitar?id=${t.id}` as Href);
        toast.show({ title: 'Ese mundo ya no está', message: 'Cambia el destino del portal en el editor. 🌀' });
        return null;
      }}
    />
  );
}
