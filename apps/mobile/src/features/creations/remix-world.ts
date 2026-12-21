/** "Hacer mi versión" of a friend's world: copies its blocks into a new local world and opens the editor. */
import { router, type Href } from 'expo-router';
import { useState } from 'react';

import { useToast } from '@/components/ui';
import { BLOCKS } from '@/features/mundo/blocks';
import { deserialize, serialize } from '@/features/mundo/logic';
import { cleanName, createWorld, MAX_NAME, MAX_WORLDS, saveWorld } from '@/features/mundo/store';
import { errorMessage } from '@/lib/api';
import type { WorldData } from '@/lib/api-types';
import { fetchRemix, rememberRemix } from './sync';

export function useRemixWorld() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (creationId: string) => {
    if (busy) return;
    setBusy(creationId);
    try {
      const r = await fetchRemix(creationId);
      const world = deserialize((r.data as WorldData | null)?.blocks, BLOCKS.length);
      const suffix = r.title.length + 13 <= MAX_NAME ? ' (mi versión)' : ' (mío)';
      const id = createWorld(cleanName(`${r.title.slice(0, MAX_NAME - suffix.length).trim()}${suffix}`));
      if (!id) {
        toast.show({ title: 'Ya tienes muchos mundos', message: `Puedes guardar hasta ${MAX_WORLDS}. Borra uno para copiar este.` });
        return;
      }
      saveWorld(id, serialize(world), world.size);
      rememberRemix(id, r.remixOfId);
      toast.success('¡Copia lista!', 'Ahora constrúyele lo que quieras.');
      router.push(`/app/mundo/${id}` as Href);
    } catch (e) {
      toast.error('No se pudo copiar', errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}
