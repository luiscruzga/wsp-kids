/** Small building blocks of Mascotas: the pet drawing, album tiles, tags and the egg. */
import { Heart, Lock } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { Critter, type Mood } from '@/features/arcade/characters';
import type { Pet, PetRarity } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { EGG_COLOR, RARITY, SPECIES_BY_ID, type PetSpecies } from './catalog';

/** The pet itself. `silhouette` = a pet the kid doesn't have yet (shape only). */
export function PetView({ species, size = 72, mood = 'happy', silhouette = false }: { species: string; size?: number; mood?: Mood; silhouette?: boolean }) {
  const s = SPECIES_BY_ID.get(species);
  if (!s) return <Text style={{ fontSize: size * 0.6, lineHeight: size }}>🐾</Text>;
  if (silhouette) {
    return (
      <View style={{ opacity: 0.22 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Critter size={size} look={{ ...s.look, color: palette.ink, accent: palette.ink, pattern: 'none' }} mood="sleepy" blink shadow={false} />
      </View>
    );
  }
  return <Critter size={size} look={s.look} mood={mood} shadow={false} />;
}

export function RarityTag({ rarity, small }: { rarity: PetRarity; small?: boolean }) {
  const r = RARITY[rarity];
  return (
    <View style={{ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: small ? 6 : 10, paddingVertical: small ? 1 : 3, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: r.color }}>
      <Text variant="tiny" color={palette.ink}>
        {r.emoji} {r.label}
      </Text>
    </View>
  );
}

export function StarsPill({ balance }: { balance: number }) {
  return (
    <View accessible accessibilityLabel={`Tienes ${balance} estrellas`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.sunshine, boxShadow: `3px 3px 0px ${palette.ink}` }}>
      <Text style={{ fontSize: 18, lineHeight: 22 }}>⭐</Text>
      <Text variant="h3" color={palette.ink}>
        {formatNumber(balance)}
      </Text>
    </View>
  );
}

/** Album tile: an owned pet (tap for details) or the silhouette of a missing one. */
export function PetTile({ species, pet, width, onPress, selected, dimmed, note }: { species: PetSpecies; pet?: Pet; width: number; onPress?: () => void; selected?: boolean; dimmed?: boolean; note?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const owned = !!pet;
  const r = RARITY[species.rarity];
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={owned ? `${pet?.name || species.name}, ${r.label}, nivel ${pet?.level}` : `Mascota ${r.label} por descubrir`}
      style={({ pressed }) => ({
        width,
        alignItems: 'center',
        gap: 2,
        paddingVertical: 8,
        paddingHorizontal: 4,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: selected ? palette.tangerine : c.border,
        borderStyle: owned ? 'solid' : 'dashed',
        backgroundColor: owned ? c.surface : c.surfaceAlt,
        opacity: dimmed ? 0.45 : 1,
        boxShadow: owned ? `${pressed ? 1 : 3}px ${pressed ? 1 : 3}px 0px ${selected ? palette.tangerine : c.shadow}` : undefined,
        transform: [{ translateX: pressed && owned ? 2 : 0 }, { translateY: pressed && owned ? 2 : 0 }],
      })}
    >
      <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 6, borderTopLeftRadius: radius.lg - 3, borderTopRightRadius: radius.lg - 3, backgroundColor: r.color, opacity: owned ? 1 : 0.4 }} />
      <View style={{ height: width * 0.62, justifyContent: 'center', marginTop: 4 }}>
        <PetView species={species.id} size={width * 0.6} silhouette={!owned} />
      </View>
      <Text variant="small" numberOfLines={1} style={{ maxWidth: width - 10 }} color={owned ? c.text : c.textMuted}>
        {owned ? pet?.name || species.name : '???'}
      </Text>
      <Text variant="tiny" muted numberOfLines={1}>
        {note ?? (owned ? `Nivel ${pet?.level}` : r.label)}
      </Text>
      {owned && pet?.favorite ? (
        <View style={{ position: 'absolute', right: 6, top: 10 }}>
          <Heart size={14} color={palette.danger} fill={palette.danger} />
        </View>
      ) : null}
      {!owned ? (
        <View style={{ position: 'absolute', right: 6, top: 10 }}>
          <Lock size={12} color={c.textMuted} />
        </View>
      ) : null}
    </Pressable>
  );
}

/** A chunky sticker egg. */
export function Egg({ id, size = 84 }: { id: string; size?: number }) {
  const color = EGG_COLOR[id] ?? palette.mint;
  const w = size * 0.78;
  const spot = (left: number, top: number, d: number, bg: string) => <View style={{ position: 'absolute', left: w * left, top: size * top, width: d, height: d, borderRadius: d / 2, backgroundColor: bg, opacity: 0.85 }} />;
  return (
    <View style={{ width: w, height: size, borderTopLeftRadius: w * 0.55, borderTopRightRadius: w * 0.55, borderBottomLeftRadius: w * 0.5, borderBottomRightRadius: w * 0.5, borderWidth: 3, borderColor: palette.ink, backgroundColor: color, overflow: 'hidden', boxShadow: `3px 4px 0px ${palette.ink}` }}>
      {spot(0.14, 0.2, size * 0.2, palette.cream)}
      {spot(0.58, 0.36, size * 0.16, palette.cream)}
      {spot(0.26, 0.62, size * 0.14, palette.cream)}
      {id === 'cometa' ? spot(0.62, 0.12, size * 0.12, palette.sunshine) : null}
      {id === 'brillante' ? spot(0.6, 0.66, size * 0.12, palette.tangerine) : null}
      <View style={{ position: 'absolute', left: w * 0.12, top: size * 0.1, width: w * 0.16, height: size * 0.3, borderRadius: w * 0.1, backgroundColor: palette.paper, opacity: 0.45, transform: [{ rotate: '18deg' }] }} />
    </View>
  );
}
