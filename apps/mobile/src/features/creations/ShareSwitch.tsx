/** "Compartir con amigos" switch for a local game or world. Uploads / removes the published copy. */
import { useState } from 'react';

import { Switch, useToast } from '@/components/ui';
import { creationKeys } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { CreationKind } from '@/lib/api-types';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { unshare, useShareLinks } from './sync';

async function toggleShare(next: boolean, share: () => Promise<unknown>, kind: CreationKind, localId: string, toast: ReturnType<typeof useToast>, qc: QueryClient) {
  try {
    if (next) {
      await share();
      toast.success('¡Compartido!', 'Tus amigos ya pueden verlo 🤝');
    } else {
      await unshare(kind, localId);
      toast.show({ title: 'Ya no se comparte', message: 'Sigue guardado solo para ti.' });
    }
    void qc.invalidateQueries({ queryKey: creationKeys.all });
  } catch (e) {
    const status = (e as { status?: number })?.status ?? 0;
    toast.error(status === 0 ? 'Sin conexión' : 'No se pudo compartir', status === 0 ? 'Prueba de nuevo cuando tengas internet.' : errorMessage(e));
  }
}

export function ShareSwitch({ kind, localId, share, compact }: { kind: CreationKind; localId: string; /** uploads the current local version */ share: () => Promise<unknown>; /** short label for narrow cards */ compact?: boolean }) {
  const links = useShareLinks();
  const toast = useToast();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const on = !!links[kind][localId];

  const toggle = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    await toggleShare(next, () => share(), kind, localId, toast, qc);
    setBusy(false);
  };

  return <Switch value={on} onChange={(v) => void toggle(v)} disabled={busy || !links.loaded} label={compact ? 'Compartir' : 'Compartir con amigos'} description={on && !compact ? 'Tus amigos pueden verlo y hacer su versión' : undefined} />;
}
