/** Game cards for the hub and the pack page: character art, "Nuevo" badge, what the game uses. */
import { View } from 'react-native';

import { Card, Segmented, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { GAMES, QTYPE_LABEL, type GameId } from '../games';
import { PACE_OPTIONS } from '../pace';
import { usePace } from '../usePace';
import { CAST, CritterArt } from './Critters';

export function GameArt({ id, size = 54 }: { id: GameId; size?: number }) {
  const { theme } = useTheme();
  const m = GAMES[id];
  return (
    <View style={{ width: size, height: size, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: m.color, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {m.character ? <CritterArt look={CAST[m.character].look} mood="happy" size={size * 0.9} /> : <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.64 }}>{m.emoji}</Text>}
      {m.character && <Text style={{ position: 'absolute', right: 1, bottom: -2, fontSize: size * 0.3, lineHeight: size * 0.38 }}>{m.emoji}</Text>}
    </View>
  );
}

export function NewBadge() {
  return (
    <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.tangerine, transform: [{ rotate: '-4deg' }] }}>
      <Text variant="tiny" color={palette.paper}>
        NUEVO
      </Text>
    </View>
  );
}

/** Row card (pack page). */
export function GameRowCard({ id, onPress, showTypes = true }: { id: GameId; onPress: () => void; showTypes?: boolean }) {
  const m = GAMES[id];
  const types = m.supports.length ? m.supports.map((t) => QTYPE_LABEL[t]).join(' · ') : m.subject === 'matematicas' ? 'Dinero y vuelto' : '';
  return (
    <Card lift={3} onPress={onPress} accessibilityLabel={`Jugar ${m.title}${m.isNew ? ', nuevo' : ''}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <GameArt id={id} />
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <Text variant="bodyBold">{m.title}</Text>
          {m.isNew && <NewBadge />}
        </View>
        <Text variant="small" muted>
          {m.blurb}
          {m.players ? ` · 👫 ${m.players}` : ''}
        </Text>
        {showTypes && !!types && (
          <Text variant="tiny" muted numberOfLines={1}>
            {types}
          </Text>
        )}
      </View>
    </Card>
  );
}

/** Tall card (hub showcase row). */
export function GameTile({ id, onPress, width = 150 }: { id: GameId; onPress: () => void; width?: number }) {
  const m = GAMES[id];
  return (
    <Card lift={3} onPress={onPress} accessibilityLabel={`${m.title}: ${m.blurb}`} padded={false} style={{ width, overflow: 'hidden' }}>
      <View style={{ backgroundColor: m.color, alignItems: 'center', paddingTop: 10, borderBottomWidth: 2, borderColor: palette.ink }}>
        {m.character ? <CritterArt look={CAST[m.character].look} mood="happy" size={84} /> : <Text style={{ fontSize: 56, lineHeight: 84 }}>{m.emoji}</Text>}
        <View style={{ position: 'absolute', top: 6, left: 6 }}>{m.isNew && <NewBadge />}</View>
        <Text style={{ position: 'absolute', top: 4, right: 8, fontSize: 24, lineHeight: 30 }}>{m.emoji}</Text>
      </View>
      <View style={{ padding: 10, gap: 2 }}>
        <Text variant="bodyBold" numberOfLines={1}>
          {m.title}
        </Text>
        <Text variant="tiny" muted numberOfLines={2}>
          {m.blurb}
        </Text>
      </View>
    </Card>
  );
}

/** "Velocidad" picker for the kid (stored per kid on this device). */
export function PacePicker() {
  const { id, set } = usePace();
  const opt = PACE_OPTIONS.find((p) => p.value === id)!;
  return (
    <View style={{ gap: 6 }}>
      <Segmented value={id} onChange={(v) => set(v)} options={PACE_OPTIONS.map((p) => ({ value: p.value, label: `${p.emoji} ${p.label}` }))} />
      <Text variant="small" muted>
        {opt.emoji} {opt.blurb}. En Memorice tienes {id === 'calm' ? '5' : id === 'normal' ? '3,5' : '2'} segundos para mirar las tarjetas.
      </Text>
    </View>
  );
}
