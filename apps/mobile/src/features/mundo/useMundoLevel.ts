import { useEffect, useState } from 'react';

import { useLevel } from '@/features/progress/track';
import { useMe } from '@/hooks/queries';
import { prefs } from '@/lib/storage';

const key = (userId: string) => `mundo/level/${userId}`;

/**
 * Level used for unlocks: the kid's level. The best one seen is remembered PER KID (siblings can
 * share a device), so unlocks keep working offline. `null` = adult → everything is free.
 * While the profile is still loading we answer level 1 (locked), never "everything free".
 */
export function useMundoLevel(): number | null {
  const me = useMe();
  const { level, isKid } = useLevel();
  const userId = me.data?.id;
  const [seen, setSeen] = useState(1);

  useEffect(() => {
    setSeen(1);
    if (!userId) return;
    let alive = true;
    prefs
      .get(key(userId))
      .then((v) => {
        if (alive) setSeen((s) => Math.max(s, Number(v) || 1));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    if (!isKid || !userId || !level || level <= seen) return;
    setSeen(level);
    prefs.set(key(userId), String(level)).catch(() => {});
  }, [isKid, userId, level, seen]);

  if (!me.data) return 1;
  if (!isKid) return null;
  return Math.max(level ?? 1, seen);
}

export const HOW_TO_LEVEL_UP = 'Sube de nivel haciendo tus tareas, jugando trivias en Aprender y completando desafíos.';
