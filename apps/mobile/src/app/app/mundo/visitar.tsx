import { router, useLocalSearchParams, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import { Button, EmptyState, PandiLoader, Screen, useToast } from '@/components/ui';
import { reportPlay } from '@/features/creations/sync';
import { holderName, startRun, useConquer, useConquestWorlds, useWorldFlag } from '@/features/mundo/walk/api';
import { WalkGame } from '@/features/mundo/walk/WalkGame';
import { useActivity } from '@/features/presence/activity';
import { useCreation } from '@/hooks/queries';
import { ApiError } from '@/lib/api';
import type { WorldData } from '@/lib/api-types';
import { parseTarget } from '@/features/mundo/logic';

const hub = '/app/mundo/explorar' as Href;

/** Walk into a shared world and race for its flag: /app/mundo/visitar?id=<creation id> */
export default function MundoConquerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const toast = useToast();
  const q = useCreation(id);
  const c = q.data?.kind === 'world' ? q.data : undefined;
  const flag = useWorldFlag(id, !!c?.shared);
  const worlds = useConquestWorlds(1, 50);
  const conquer = useConquer();
  const [conquered, setConquered] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [improved, setImproved] = useState(false);
  const run = useRef<string | null>(null);
  useActivity(c ? { kind: 'playing', label: 'Mundo Pandi' } : null);

  const counted = useRef<string | null>(null);
  useEffect(() => {
    if (!c || c.mine || counted.current === c.id) return;
    counted.current = c.id;
    void reportPlay(c.id);
  }, [c]);
  useEffect(() => setConquered(false), [id]);

  // every attempt is a run the server times too (offline: you can play, but the time isn't saved)
  const canConquer = !!c?.shared;
  useEffect(() => {
    run.current = null;
    if (!id || !canConquer) return;
    let alive = true;
    startRun(id)
      .then((r) => alive && (run.current = r.runId))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [id, canConquer, attempt]);

  if (q.isLoading) return <PandiLoader fullscreen />;
  if (!c) {
    return (
      <Screen back="/app/mundo/explorar">
        <EmptyState
          emoji="🧱"
          title="Ese mundo ya no está"
          message="Puede que tu amigo lo haya dejado de compartir."
          action={<Button label="Explorar otros mundos" onPress={() => router.replace(hub)} />}
        />
      </Screen>
    );
  }

  // the next door: the following world in the explore list (wraps around)
  const list = (worlds.data?.items ?? []).filter((w) => w.id !== c.id);
  const at = (worlds.data?.items ?? []).findIndex((w) => w.id === c.id);
  const nextWorld = list.length ? list[(at < 0 ? 0 : at) % list.length]! : null;
  const f = flag.data?.flag ?? null;

  return (
    <WalkGame
      key={c.id}
      worldId={c.id}
      name={c.title}
      owner={c.mine ? undefined : `de ${c.owner?.displayName ?? 'un amigo'}`}
      serialized={(c.data as WorldData | undefined)?.blocks ?? ''}
      back="/app/mundo/explorar"
      record={
        f
          ? {
              name: `${f.club ? `${f.club.emoji} ` : ''}${holderName(f)}`,
              timeMs: f.timeMs,
              mine: f.mine,
            }
          : null
      }
      conquered={conquered}
      serverBest={c.shared ? (flag.data?.myBestMs ?? null) : undefined}
      improved={improved}
      next={
        nextWorld
          ? {
              name: nextWorld.title,
              go: () => router.replace(`/app/mundo/visitar?id=${nextWorld.id}` as Href),
            }
          : null
      }
      portalName={(target) => {
        const t = parseTarget(target);
        return t?.kind === 'shared' ? (worlds.data?.items ?? []).find((w) => w.id === t.id)?.title : undefined;
      }}
      onPortal={(target) => {
        const t = parseTarget(target);
        return t?.kind === 'shared' && t.id !== c.id ? () => router.replace(`/app/mundo/visitar?id=${t.id}` as Href) : null;
      }}
      onRestart={() => {
        setConquered(false);
        setImproved(false);
        setAttempt((a) => a + 1);
      }}
      onFinish={(r) => {
        if (!c.shared) return;
        const runId = run.current;
        run.current = null;
        if (!runId) return void toast.error('No pudimos guardar tu tiempo', 'Revisa tu conexión y juega otra vez.');
        conquer.mutate(
          { id: c.id, runId, timeMs: r.timeMs },
          {
            onSuccess: (res) => {
              setConquered(res.conquered);
              setImproved(res.improved);
            },
            onError: (e) =>
              toast.error(
                'Ese tiempo no se guardó',
                // the server explains rejected runs in kid words; a bad body (400) only happens to a modified app
                e instanceof ApiError && e.status === 409
                  ? e.message
                  : e instanceof ApiError && e.status === 400
                    ? 'Ese tiempo no vale. ¡Juega el recorrido de nuevo!'
                    : 'Revisa tu conexión y prueba otra vez.',
              ),
          },
        );
      }}
    />
  );
}
