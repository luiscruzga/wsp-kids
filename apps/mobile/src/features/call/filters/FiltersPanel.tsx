/**
 * "Filtros" bottom panel inside the call. Not a modal, so the kid keeps seeing their own video
 * while trying filters. Rows: Caras, Colores, Fondos (web) and Marcos (everywhere).
 */
import { X } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { IconButton, Segmented, Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { OVERLAYS, type OverlayId } from '../overlays/catalog';
import { BG_FILTERS, COLOR_FILTERS, FACE_FILTERS, type FilterItem, type FilterSelection } from './catalog';

type Tab = 'caras' | 'colores' | 'fondos' | 'marcos';

export function FiltersPanel({
  onClose,
  supported,
  sel,
  loading,
  onChoose,
  overlay,
  onOverlay,
  camOn,
}: {
  onClose: () => void;
  supported: boolean;
  sel: FilterSelection;
  loading: boolean;
  onChoose: (patch: Partial<FilterSelection>) => void;
  overlay: OverlayId;
  onOverlay: (id: OverlayId) => void;
  camOn: boolean;
}) {
  const [tab, setTab] = useState<Tab>(supported ? 'caras' : 'marcos');
  const tabs: { value: Tab; label: string }[] = supported
    ? [
        { value: 'caras', label: 'Caras' },
        { value: 'colores', label: 'Colores' },
        { value: 'fondos', label: 'Fondos' },
        { value: 'marcos', label: 'Marcos' },
      ]
    : [{ value: 'marcos', label: 'Marcos' }];

  const row = <T extends string>(items: readonly FilterItem<T>[], active: T, pick: (id: T) => void, disabled = false) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingHorizontal: 16, paddingVertical: 6 }}>
      {items.map((it) => (
        <FilterBubble key={it.id} item={it} active={it.id === active} disabled={disabled} onPress={() => pick(it.id)} />
      ))}
    </ScrollView>
  );

  return (
    <Animated.View
      entering={SlideInDown.springify().damping(18)}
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
      {tab === 'caras' && row(FACE_FILTERS, sel.face, (face) => onChoose({ face }), !camOn)}
      {tab === 'colores' && row(COLOR_FILTERS, sel.color, (color) => onChoose({ color }), !camOn)}
      {tab === 'fondos' && row(BG_FILTERS, sel.bg, (bg) => onChoose({ bg }), !camOn)}
      {tab === 'marcos' && row(OVERLAYS, overlay, onOverlay)}
      {!supported && Platform.OS !== 'web' && (
        <Text variant="small" color="#A49DBB" style={{ paddingHorizontal: 16 }}>
          Los filtros de cara llegan pronto a Android 🐼 Mientras, ¡prueba los marcos!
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
