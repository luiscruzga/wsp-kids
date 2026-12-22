import type { LocalVideoTrack } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useToast } from '@/components/ui';
import { hasVideoFilter, NO_FILTERS, type FilterSelection } from './catalog';
import { createVideoFilterEngine, type VideoFilterEngine } from './engine';

/** Keeps the kid's filter choice applied to the local camera track (web engine, or the Android native module). */
export function useVideoFilters(track: LocalVideoTrack | undefined) {
  const toast = useToast();
  const [engine] = useState<VideoFilterEngine>(() => createVideoFilterEngine());
  const [sel, setSel] = useState<FilterSelection>(NO_FILTERS);
  const [loading, setLoading] = useState(false);
  const selRef = useRef(sel);
  const reqRef = useRef(0);

  useEffect(() => () => engine.dispose(), [engine]);

  // Camera republished (new track object): put the processor back.
  useEffect(() => {
    if (track && hasVideoFilter(selRef.current)) engine.apply(track, selRef.current).catch(() => {});
  }, [engine, track]);

  const choose = useCallback(
    async (patch: Partial<FilterSelection>) => {
      if (!engine.supported) return;
      const prev = selRef.current;
      const next = { ...prev, ...patch };
      selRef.current = next;
      setSel(next);
      const req = ++reqRef.current;
      const needsModel = (patch.face && patch.face !== 'none') || (patch.bg && patch.bg !== 'none') || !!patch.recipe;
      if (needsModel) setLoading(true);
      const failed = await engine.apply(track, next).then(
        () => false,
        () => true,
      );
      if (failed) {
        if (req === reqRef.current) {
          const fallback = { ...prev, ...(patch.face ? { face: 'none' as const } : {}), ...(patch.bg ? { bg: 'none' as const } : {}), ...(patch.recipe ? { recipe: null, recipeId: null } : {}) };
          selRef.current = fallback;
          setSel(fallback);
          engine.apply(track, fallback).catch(() => {});
          toast.show({ title: 'Ups, el filtro no cargó 🙈', message: 'Revisa tu internet e inténtalo otra vez.', tone: 'error' });
        }
      }
      if (req === reqRef.current) setLoading(false);
    },
    [engine, track, toast],
  );

  return { supported: engine.supported, full: engine.supported && Platform.OS === 'web', sel, loading, choose };
}
