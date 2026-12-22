/**
 * The kid's filter collection: their own creations and the ones friends gave them. Used by the
 * "Mis filtros" screen and inside the call (to pick one). Creating/editing opens the studio.
 */
import { Gift, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { AppModal, Button, EmptyState, IconButton, SkeletonList, Text, useDialog, useToast } from '@/components/ui';
import { useCallFilters, useDeleteFilter } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { CallFilter } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { FilterStudio } from './FilterStudio';
import { recipeLabel, type Recipe } from './recipe';
import { ShareFilterModal } from './ShareFilterModal';

export function useFilterStudio(camera = false) {
  const [state, setState] = useState<{ initial: CallFilter | null; base?: Recipe } | null>(null);
  const element = (
    <AppModal visible={!!state} onClose={() => setState(null)} title={state?.initial?.mine ? 'Editar filtro' : 'Crea tu filtro'} subtitle="Arma tu cara más graciosa con las piezas de Pandi." maxWidth={560}>
      {state && <FilterStudio initial={state.initial} base={state.base} camera={camera} onDone={() => setState(null)} onCancel={() => setState(null)} />}
    </AppModal>
  );
  return { open: (initial: CallFilter | null = null, base?: Recipe) => setState({ initial, base }), element };
}

/** Grid of filters. `onPick` (call) selects one; otherwise each card has edit/share/delete. */
export function MyFilters({ onPick, activeId, compact }: { onPick?: (f: CallFilter) => void; activeId?: string | null; compact?: boolean }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const list = useCallFilters('all');
  const remove = useDeleteFilter();
  const dialog = useDialog();
  const toast = useToast();
  // inside a call the camera is busy: the studio shows the drawn preview only
  const studio = useFilterStudio(!onPick);
  const [sharing, setSharing] = useState<CallFilter | null>(null);

  const ask = async (f: CallFilter) => {
    const ok = await dialog.confirm({
      title: f.mine ? '¿Borrar este filtro?' : '¿Quitar este filtro?',
      message: f.mine ? (f.sharedCount ? 'También desaparecerá para los amigos a quienes se lo regalaste.' : 'No se puede deshacer.') : `Es un regalo de ${f.owner?.displayName ?? 'un amigo'}.`,
      confirmLabel: f.mine ? 'Borrar' : 'Quitar',
      tone: 'danger',
    });
    if (ok) remove.mutate(f.id, { onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  };

  const items = list.data?.items ?? [];
  const size = compact ? 72 : 96;

  return (
    <View style={{ gap: 12 }}>
      {list.isLoading ? (
        <SkeletonList count={2} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: compact ? 10 : 14 }}>
          <Pressable
            onPress={() => studio.open()}
            accessibilityRole="button"
            accessibilityLabel="Crear un filtro"
            style={({ pressed }) => ({ width: size, alignItems: 'center', gap: 4, transform: [{ scale: pressed ? 0.94 : 1 }] })}
          >
            <View style={{ width: size - 10, height: size - 10, borderRadius: radius.lg, borderWidth: 2, borderStyle: 'dashed', borderColor: compact ? palette.moon : theme.colors.border, alignItems: 'center', justifyContent: 'center' }}>
              <Plus size={28} color={compact ? palette.moon : theme.colors.text} />
            </View>
            <Text variant="tiny" center color={compact ? palette.moon : undefined}>
              Crear
            </Text>
          </Pressable>
          {items.map((f, i) => {
            const active = activeId === f.id;
            return (
              <Animated.View key={f.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 40)} style={{ width: size, alignItems: 'center', gap: 4 }}>
                <Pressable
                  onPress={() => (onPick ? onPick(f) : studio.open(f.mine ? f : null, f.mine ? undefined : f.recipe))}
                  accessibilityRole="button"
                  accessibilityLabel={`${recipeLabel(f.recipe)}${f.owner ? `, regalo de ${f.owner.displayName}` : ''}`}
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => ({
                    width: size - 10,
                    height: size - 10,
                    borderRadius: radius.lg,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? palette.tangerine : compact ? palette.night3 : palette.bubblegum,
                    borderWidth: active ? 3 : 2,
                    borderColor: active ? palette.sunshine : palette.ink,
                    boxShadow: pressed ? undefined : `3px 3px 0px ${palette.ink}`,
                    transform: [{ translateY: pressed ? 2 : 0 }],
                  })}
                >
                  <Text style={{ fontSize: compact ? 30 : 40, lineHeight: compact ? 36 : 48 }}>{f.cover}</Text>
                  {!f.mine && (
                    <View style={{ position: 'absolute', right: -6, top: -6, width: 24, height: 24, borderRadius: 12, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
                      <Gift size={13} color={palette.ink} />
                    </View>
                  )}
                </Pressable>
                <Text variant="tiny" center numberOfLines={2} color={compact ? palette.moon : undefined}>
                  {f.owner ? `De ${f.owner.displayName}` : recipeLabel(f.recipe)}
                </Text>
                {!onPick && (
                  <View style={{ flexDirection: 'row', gap: 2 }}>
                    {f.mine && <IconButton icon={Pencil} label="Editar filtro" size={30} variant="ghost" onPress={() => studio.open(f)} />}
                    {f.mine && <IconButton icon={Gift} label="Regalar filtro" size={30} variant="ghost" onPress={() => setSharing(f)} />}
                    <IconButton icon={Trash2} label={f.mine ? 'Borrar filtro' : 'Quitar filtro'} size={30} variant="ghost" color={palette.danger} onPress={() => ask(f)} />
                  </View>
                )}
              </Animated.View>
            );
          })}
        </View>
      )}
      {!list.isLoading && !items.length && !compact && (
        <EmptyState emoji="🎭" title="Todavía no tienes filtros" message="Crea uno con ojos gigantes, sombreros locos o lo que se te ocurra." action={<Button label="Crear mi primer filtro" onPress={() => studio.open()} />} />
      )}
      {studio.element}
      <ShareFilterModal filter={sharing} onClose={() => setSharing(null)} />
    </View>
  );
}
