import { Image } from 'expo-image';
import { Gamepad2, Play, Users } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { colorFor, Text } from '@/components/ui';
import type { GameResult } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { reportExternalGame } from '@/features/presence/activity';
import { useMe } from '@/hooks/queries';
import { useHomeworkGate } from '@/features/school/HomeworkGate';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { PLATFORM_LABEL, SOURCE_META } from './api';

export function SourceBadge({ source, platform }: { source: GameResult['source']; platform: GameResult['platform'] }) {
  const meta = source === 'pandi' || source === 'manual' ? { label: PLATFORM_LABEL[platform], color: palette.ink } : SOURCE_META[source];
  return (
    <View style={{ position: 'absolute', top: 8, left: 8, backgroundColor: meta.color, borderRadius: 8, borderWidth: 1.5, borderColor: '#fff', paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text variant="tiny" color="#fff">
        {meta.label.toUpperCase()}
      </Text>
    </View>
  );
}

/** Store-style game card with cover art. `action` replaces the default "Jugar" button. */
export function GameTile({ game, width = 220, onPress, action, rank }: { game: GameResult; width?: number; onPress?: () => void; action?: ReactNode; rank?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const rating = game.contentRating ?? (game.minAge ? `${game.minAge}+` : null);
  const isKid = useMe().data?.role === 'child';
  const gate = useHomeworkGate();
  const isStore = game.source === 'steam' || game.source === 'appstore';
  const open = () => {
    // "Jugando Roblox: Adopt Me!" for friends (up to 2 h or until the kid comes back). Store links are not "playing".
    if (isKid && !isStore) reportExternalGame(game.platform === 'roblox' || game.platform === 'minecraft' ? PLATFORM_LABEL[game.platform] : null, game.name);
    void Linking.openURL(game.url!);
  };
  // "¿Ya estudiaste?" first when school duties are coming (store pages are not "playing").
  const play = () => (isStore ? open() : void gate.guard(open, game.name));
  return (
    <>
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={game.name}
      style={({ pressed, hovered }: any) => ({
        width,
        borderRadius: radius.lg,
        borderWidth: 2,
        borderColor: c.border,
        backgroundColor: c.surface,
        overflow: 'hidden',
        boxShadow: `${hovered ? 6 : 4}px ${hovered ? 6 : 4}px 0px ${c.shadow}`,
        transform: [{ translateY: hovered ? -3 : 0 }, { scale: pressed ? 0.97 : 1 }],
      })}
    >
      <View style={{ height: Math.round(width * 0.56), backgroundColor: colorFor(game.name), alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderColor: c.border }}>
        {game.thumbnailUrl ? (
          <Image source={{ uri: game.thumbnailUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} cachePolicy="memory-disk" recyclingKey={game.id} />
        ) : (
          <View style={{ alignItems: 'center', gap: 4 }}>
            <Gamepad2 size={42} color={palette.ink} strokeWidth={2} />
            <Text variant="small" color={palette.ink} numberOfLines={1} style={{ paddingHorizontal: 10 }}>
              {game.name}
            </Text>
          </View>
        )}
        <SourceBadge source={game.source} platform={game.platform} />
        {!!rating && (
          <View style={{ position: 'absolute', top: 8, right: 8, backgroundColor: '#fff', borderRadius: 8, borderWidth: 1.5, borderColor: palette.ink, paddingHorizontal: 6 }}>
            <Text variant="tiny" color={palette.ink}>
              {rating}
            </Text>
          </View>
        )}
        {rank != null && (
          <View style={{ position: 'absolute', bottom: -2, left: 8, backgroundColor: palette.sunshine, borderTopLeftRadius: 10, borderTopRightRadius: 10, borderWidth: 2, borderBottomWidth: 0, borderColor: palette.ink, paddingHorizontal: 8 }}>
            <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 18, color: palette.ink }}>#{rank}</Text>
          </View>
        )}
      </View>
      <View style={{ padding: 10, gap: 6 }}>
        <Text variant="bodyBold" numberOfLines={1}>
          {game.name}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 18 }}>
          {!!game.genre && (
            <Text variant="small" muted numberOfLines={1} style={{ flexShrink: 1 }}>
              {game.genre}
            </Text>
          )}
          {!!game.playerCount && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Users size={12} color={c.success} />
              <Text variant="tiny" color={c.success}>
                {formatNumber(game.playerCount)}
              </Text>
            </View>
          )}
          {!game.playerCount && !!game.recommendCount && (
            <Text variant="tiny" muted>
              ⭐ {formatNumber(game.recommendCount)}
            </Text>
          )}
        </View>
        {action ??
          (game.url ? (
            <Pressable
              onPress={play}
              accessibilityRole="link"
              accessibilityLabel={`Jugar ${game.name}`}
              style={({ pressed }) => ({ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', height: 36, borderRadius: radius.sm, backgroundColor: palette.ink, transform: [{ scale: pressed ? 0.96 : 1 }] })}
            >
              <Play size={15} color="#fff" fill="#fff" />
              <Text variant="small" color="#fff">
                {game.source === 'steam' || game.source === 'appstore' ? 'Ver en la tienda' : 'Jugar'}
              </Text>
            </Pressable>
          ) : null)}
      </View>
    </Pressable>
    {gate.element}
    </>
  );
}
