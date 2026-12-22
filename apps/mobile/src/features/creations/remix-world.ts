/** "Hacer mi versión" of a friend's world: copies its blocks into a new local world and opens the editor. */
import { router, type Href } from 'expo-router';
import { useState } from 'react';

import { useToast } from '@/components/ui';
import { BLOCKS } from '@/features/mundo/blocks';
import { deserialize, serialize, withoutPortals } from '@/features/mundo/logic';
import { cleanName, createWorld, MAX_NAME, MAX_WORLDS } from '@/features/mundo/store';
import { errorMessage } from '@/lib/api';
import type { WorldData } from '@/lib/api-types';
import { fetchRemix, rememberRemix } from './sync';

async function remixWorld(creationId: string, toast: ReturnType<typeof useToast>) {
  try {
    const r = await fetchRemix(creationId);
    // a friend's portals lead to their worlds: the copy keeps the blocks only
    const world = withoutPortals(deserialize((r.data as WorldData | null)?.blocks, BLOCKS.length));
    const suffix = r.title.length + 13 <= MAX_NAME ? ' (mi versión)' : ' (mío)';
    const id = createWorld(cleanName(`${r.title.slice(0, MAX_NAME - suffix.length).trim()}${suffix}`), { serialized: serialize(world), blocks: world.size });
    if (!id) {
      toast.show({ title: 'Ya tienes muchos mundos', message: `Puedes guardar hasta ${MAX_WORLDS}. Borra uno para copiar este.` });
      return;
    }
    rememberRemix(id, r.remixOfId);
    toast.success('¡Copia lista!', 'Ahora constrúyele lo que quieras.');
    router.push(`/app/mundo/${id}` as Href);
  } catch (e) {
    toast.error('No se pudo copiar', errorMessage(e));
  }
}

export function useRemixWorld() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (creationId: string) => {
    if (busy) return;
    setBusy(creationId);
    await remixWorld(creationId, toast);
    setBusy(null);
  };
  return { busy, run };
}
