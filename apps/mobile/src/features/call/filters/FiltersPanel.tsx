/**
 * "Filtros" bottom panel inside the call. Not a modal, so the kid keeps seeing their own video
 * while trying filters. Rows: Graciosas (ready-made recipes), Mis filtros (made in the studio or
 * gifts), Caras and Fondos (web only), Colores, and Marcos (everywhere).
 */
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { Easing, SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { IconButton, Segmented, Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { OVERLAYS, type OverlayId } from '../overlays/catalog';
import { BG_FILTERS, COLOR_FILTERS, FACE_FILTERS, type FilterItem, type FilterSelection } from './catalog';
import { MyFilters } from './MyFilters';
import { PRESETS, renderPlan, RECIPE_COLORS } from './recipe';

type Tab = 'graciosas' | 'mios' | 'caras' | 'colores' | 'fondos' | 'marcos';

const PRESET_ITEMS: FilterItem[] = [{ id: 'none', label: 'Sin filtro', emoji: '🚫' }, ...PRESETS.map((p) => ({ id: p.id, label: p.label, emoji: p.emoji }))];

export function FiltersPanel({
  onClose,
  supported,
  full,
  sel,
  loading,
  onChoose,
  overlay,
  onOverlay,
  camOn,
}: {
  onClose: () => void;
  /** Recipes and colors work (web, or Android with the native module). */
  supported: boolean;
  /** Hand-drawn faces and backgrounds too (web). */
  full: boolean;
  sel: FilterSelection;
  loading: boolean;
  onChoose: (patch: Partial<FilterSelection>) => void;
  overlay: OverlayId;
  onOverlay: (id: OverlayId) => void;
  camOn: boolean;
}) {
  const [tab, setTab] = useState<Tab>(supported ? 'graciosas' : 'marcos');
  const tabs: { value: Tab; label: string }[] = [
    ...(supported
      ? [
          { value: 'graciosas' as const, label: 'Graciosas' },
          { value: 'mios' as const, label: 'Míos' },
        ]
      : []),
    ...(full ? [{ value: 'caras' as const, label: 'Caras' }] : []),
    ...(supported ? [{ value: 'colores' as const, label: 'Colores' }] : []),
    ...(full ? [{ value: 'fondos' as const, label: 'Fondos' }] : []),
    { value: 'marcos', label: 'Marcos' },
  ];
  const presetActive = sel.recipeId?.startsWith('preset:') ? sel.recipeId.slice(7) : 'none';
  const colorItems = full ? COLOR_FILTERS : COLOR_FILTERS.filter((c) => (RECIPE_COLORS as readonly string[]).includes(c.id));
  const clearRecipe = { recipeId: null, recipe: null } as const;

  const row = <T extends string>(items: readonly FilterItem<T>[], active: T, pick: (id: T) => void, disabled = false) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingVertical: 6 }}>
      {items.map((it) => (
        <FilterBubble key={it.id} item={it} active={it.id === active} disabled={disabled} onPress={() => pick(it.id)} />
      ))}
    </ScrollView>
  );

  return (
    <Animated.View
      entering={SlideInDown.duration(240).easing(Easing.out(Easing.cubic))}
      exiting={SlideOutDown.duration(160)}
      style={{ marginHorizontal: 12, marginBottom: 6, backgroundColor: palette.night2, borderRadius: radius.xl, borderWidth: 2, borderColor: palette.ink, boxShadow: '4px 4px 0px #000', paddingTop: 12, paddingBottom: 10, gap: 8, maxWidth: 760, alignSelf: 'center', width: '100%' }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 }}>
        <Text variant="h3" color={palette.moon} style={{ flex: 1 }}>
          ✨ Filtros
        </Text>
        {loading && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <ActivityIndicator color={palette.sunshine} size="small" />
            <Text variant="tiny" color={palette.sunshine}>
              PREPARANDO LA MAGIA…
            </Text>
          </View>
        )}
        <IconButton icon={X} label="Cerrar filtros" onPress={onClose} size={36} variant="ghost" color={palette.moon} />
      </View>
      {tabs.length > 1 && (
        <View style={{ paddingHorizontal: 16 }}>
          <Segmented options={tabs} value={tab} onChange={setTab} />
        </View>
      )}
      {!camOn && tab !== 'marcos' && (
        <Text variant="small" color="#A49DBB" style={{ paddingHorizontal: 16 }}>
          Enciende tu cámara para usar los filtros 📷
        </Text>
      )}
      {tab === 'graciosas' &&
        row(
          PRESET_ITEMS,
          presetActive,
          (id) => {
            const p = PRESETS.find((x) => x.id === id);
            onChoose(!p || id === presetActive ? clearRecipe : { face: 'none', recipeId: `preset:${id}`, recipe: renderPlan(p.recipe) });
          },
          !camOn,
        )}
      {tab === 'mios' && (
        <View style={{ paddingHorizontal: 16, opacity: camOn ? 1 : 0.5 }} pointerEvents={camOn ? 'auto' : 'none'}>
          <MyFilters
            compact
            activeId={sel.recipeId?.startsWith('mine:') ? sel.recipeId.slice(5) : null}
            onPick={(f) => onChoose(sel.recipeId === `mine:${f.id}` ? clearRecipe : { face: 'none', recipeId: `mine:${f.id}`, recipe: renderPlan(f.recipe) })}
          />
        </View>
      )}
      {tab === 'caras' && row(FACE_FILTERS, sel.face, (face) => onChoose({ face, ...(face !== 'none' ? clearRecipe : {}) }), !camOn)}
      {tab === 'colores' && row(colorItems, sel.color, (color) => onChoose({ color }), !camOn)}
      {tab === 'fondos' && row(BG_FILTERS, sel.bg, (bg) => onChoose({ bg }), !camOn)}
      {tab === 'marcos' && row(OVERLAYS, overlay, onOverlay)}
      {!supported && Platform.OS !== 'web' && (
        <Text variant="small" color="#A49DBB" style={{ paddingHorizontal: 16 }}>
          Este celular no puede usar filtros de cara 😕 ¡Prueba los marcos!
        </Text>
      )}
      {!supported && Platform.OS === 'web' && (
        <Text variant="small" color="#A49DBB" style={{ paddingHorizontal: 16 }}>
          Este navegador no puede usar filtros de cara. ¡Prueba los marcos! 🖼️
        </Text>
      )}
    </Animated.View>
  );
}

function FilterBubble<T extends string>({ item, active, disabled, onPress }: { item: FilterItem<T>; active: boolean; disabled?: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={item.label}
      accessibilityState={{ selected: active, disabled }}
      style={({ pressed }) => ({ alignItems: 'center', width: 72, gap: 4, opacity: disabled ? 0.4 : 1, transform: [{ scale: pressed ? 0.92 : active ? 1.05 : 1 }] })}
    >
      <View
        style={{
          width: 62,
          height: 62,
          borderRadius: 31,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: active ? palette.tangerine : palette.night3,
          borderWidth: active ? 3 : 2,
          borderColor: active ? palette.sunshine : palette.ink2,
          boxShadow: active ? `3px 3px 0px ${palette.ink}` : undefined,
        }}
      >
        <Text style={{ fontSize: 28, lineHeight: 34 }}>{item.emoji}</Text>
      </View>
      <Text variant="tiny" color={active ? palette.sunshine : palette.moon} center numberOfLines={2}>
        {item.label}
      </Text>
    </Pressable>
  );
}
