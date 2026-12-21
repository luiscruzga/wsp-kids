/**
 * Mounted once in the app layout. Sends queued plays (on start, when the app comes back and every
 * minute), refreshes progress queries and shows "+XP" toasts and the level-up celebration.
 */
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { useToast } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import type { XpResult } from '@/lib/api-types';
import { LevelUpCelebration, type LevelUpInfo } from './LevelUpCelebration';
import { flushPlays, onProgress, progressKeys, setProgressEnabled } from './track';

export function ProgressHost() {
  const me = useMe();
  const qc = useQueryClient();
  const toast = useToast();
  const [celebrate, setCelebrate] = useState<LevelUpInfo | null>(null);
  const role = me.data?.role;

  useEffect(() => {
    if (!role) return;
    setProgressEnabled(role === 'child');
    if (role !== 'child') return;
    void flushPlays();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void flushPlays();
    });
    const t = setInterval(() => void flushPlays(), 60_000);
    return () => {
      sub.remove();
      clearInterval(t);
    };
  }, [role]);

  useEffect(() => {
    const handleXp = (xp: XpResult, extra?: { challenges?: number }) => {
      qc.invalidateQueries({ queryKey: progressKeys.all });
      if (xp.levelUps.length) {
        setCelebrate((prev) => ({
          from: prev?.from ?? xp.before.level,
          to: xp.after.level,
          rewards: [...(prev?.rewards ?? []), ...xp.levelUps.flatMap((u) => u.rewards)],
        }));
        return;
      }
      if (extra?.challenges) {
        toast.show({ title: '¡Desafío completado! 🎯', message: 'Toca para reclamar tu premio', tone: 'success', onPress: () => router.push('/app/logros?tab=desafios' as never) });
      } else if (xp.gained > 0) {
        toast.show({ title: `+${xp.gained} XP ⚡`, message: `Nivel ${xp.after.level} · faltan ${Math.max(0, xp.after.xpForNext - xp.after.xpIntoLevel)} XP`, tone: 'info', duration: 2200 });
      }
    };
    return onProgress((e) => {
      if (e.type === 'report') handleXp(e.report.xp, { challenges: e.report.challengesCompleted });
      else handleXp(e.xp);
    });
  }, [qc, toast]);

  return <LevelUpCelebration info={celebrate} onClose={() => setCelebrate(null)} />;
}
