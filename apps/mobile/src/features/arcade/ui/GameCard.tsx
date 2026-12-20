import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { GameStats } from '../store';
import type { GameDef } from '../types';
import { fmt, formatClock } from './kit';

/** Short player-count badges: "👤 1", "🤖 vs compu", "👥 2–4 por turnos", "🎉 1–4 fiesta". */
export function playerBadges(def: GameDef): string[] {
  const out: string[] = [];
  if (def.category === 'fiesta') return [`🎉 1–${def.maxPlayers} fiesta`];
  if (def.modes.includes('solo')) out.push('👤 1');
  if (def.modes.includes('vs-cpu')) out.push('🤖 vs compu');
  if (def.modes.includes('turnos')) out.push(`👥 ${Math.max(2, def.minPlayers)}–${def.maxPlayers} por turnos`);
  if (def.modes.includes('local-multi')) out.push(`🎉 1–${def.maxPlayers} a la vez`);
  return out;
}

export function bestLabel(def: GameDef, stats?: GameStats): string | null {
  if (!stats || !stats.plays) return null;
  const key = stats.lastKey && stats.best[stats.lastKey] !== undefined ? stats.lastKey : Object.keys(stats.best)[0];
  const best = key ? stats.best[key] : undefined;
  if (def.scoring === 'time' && best !== undefined) return `⏱ ${formatClock(best)}`;
  if (def.scoring !== 'wins' && def.scoring !== 'time' && best !== undefined && best > 0) return `🏆 ${fmt(best)}`;
  if (stats.wins) return `🏆 ${fmt(stats.wins)} ${stats.wins === 1 ? 'victoria' : 'victorias'}`;
  return `🎮 ${fmt(stats.plays)} ${stats.plays === 1 ? 'partida' : 'partidas'}`;
}

export function GameCard({ def, width, stats, saved, onPress, onContinue }: { def: GameDef; width: number; stats?: GameStats; saved?: boolean; onPress: () => void; onContinue?: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const best = bestLabel(def, stats);
  const art = Math.min(64, width * 0.34);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${def.title}. ${def.tagline}. ${playerBadges(def).join(', ')}${best ? `. ${best}` : ''}`}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        width,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: c.border,
        backgroundColor: c.surface,
        overflow: 'hidden',
        transform: [{ translateX: pressed ? 4 : hovered ? -1 : 0 }, { translateY: pressed ? 4 : hovered ? -1 : 0 }, { rotate: hovered ? '-1deg' : '0deg' }],
        boxShadow: pressed ? undefined : `${hovered ? 5 : 4}px ${hovered ? 5 : 4}px 0px ${c.shadow}`,
      })}
    >
      <View style={{ backgroundColor: def.color, height: art + 34, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: c.border }}>
        <Text style={{ fontSize: art, lineHeight: art * 1.2, transform: [{ rotate: '-6deg' }] }}>{def.emoji}</Text>
        {saved && (
          <View style={{ position: 'absolute', top: 8, right: 8, paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
            <Text variant="tiny" color={palette.ink}>
              EN CURSO
            </Text>
          </View>
        )}
      </View>
      <View style={{ padding: 10, gap: 4, flexGrow: 1 }}>
        <Text variant="h3" numberOfLines={1}>
          {def.title}
        </Text>
        <Text variant="small" muted numberOfLines={2}>
          {def.tagline}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 2 }}>
          {playerBadges(def).map((b) => (
            <View key={b} style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, borderWidth: 1.5, borderColor: c.border, backgroundColor: c.surfaceAlt }}>
              <Text variant="tiny">{b}</Text>
            </View>
          ))}
        </View>
        {best && (
          <Text variant="small" style={{ marginTop: 2 }}>
            {best}
          </Text>
        )}
        {saved && onContinue && (
          <Pressable
            onPress={onContinue}
            accessibilityRole="button"
            accessibilityLabel={`Continuar ${def.title}`}
            style={({ pressed }) => ({ marginTop: 4, alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, backgroundColor: palette.mint, transform: [{ scale: pressed ? 0.95 : 1 }] })}
          >
            <Text variant="small" color={palette.ink}>
              ▶ Continuar
            </Text>
          </Pressable>
        )}
      </View>
    </Pressable>
  );
}
