/** "Ranking": friends leaderboards (weekly league, level, learning stars, per game) and "Retar". */
import { router } from 'expo-router';
import { Swords } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { AppModal, Button, Card, Chip, EmptyState, Segmented, SkeletonList, Text, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { LeaderboardBoard, LeaderboardEntry, PlayKind, Trophy, User } from '@/lib/api-types';
import { formatCountdown, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useDare, useLeaderboard, useTrophies } from '../api';
import { gameLabel } from '../cosmetics';
import { useLevel } from '../track';
import { FramedAvatar, LevelBadge, XpBar } from '../ui';

const BOARDS: { value: LeaderboardBoard; label: string }[] = [
  { value: 'week', label: 'Semana' },
  { value: 'level', label: 'Nivel' },
  { value: 'stars', label: 'Estrellas' },
  { value: 'game', label: 'Por juego' },
];

function valueText(board: LeaderboardBoard, e: LeaderboardEntry) {
  if (board === 'week') return `${formatNumber(e.value)} XP`;
  if (board === 'level') return `Nivel ${e.level}`;
  if (board === 'stars') return `${formatNumber(e.value)} ⭐`;
  return `${formatNumber(e.value)} pts`;
}

export function RankingTab() {
  const [board, setBoard] = useState<LeaderboardBoard>('week');
  const [game, setGame] = useState<{ kind: PlayKind; gameId: string } | null>(null);
  const [dareFor, setDareFor] = useState<User | null>(null);
  const trophies = useTrophies(1, 30);
  const playedWithBest = (trophies.data?.items ?? []).filter((t) => t.best !== null);
  useEffect(() => {
    if (board === 'game' && !game && playedWithBest[0]) setGame({ kind: playedWithBest[0].kind, gameId: playedWithBest[0].gameId });
  }, [board, game, playedWithBest]);
  const q = useLeaderboard(board, board === 'game' ? game : null);
  const lvl = useLevel();

  return (
    <View style={{ gap: 16 }}>
      <Segmented options={BOARDS} value={board} onChange={setBoard} />
      {board === 'week' && lvl.summary && <LeagueCard weekXp={lvl.summary.weekXp} league={lvl.summary.league} resetsAt={q.data?.resetsAt} />}
      {board === 'stars' && (
        <Text variant="small" muted>
          Estrellas ganadas esta semana en Aprender (1 a 3 por juego según tus respuestas correctas).
        </Text>
      )}
      {board === 'game' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {playedWithBest.length ? (
            playedWithBest.map((t) => {
              const g = gameLabel(t.kind, t.gameId);
              const sel = game?.gameId === t.gameId && game.kind === t.kind;
              return <Chip key={`${t.kind}:${t.gameId}`} label={`${g.emoji} ${g.title}`} selected={sel} onPress={() => setGame({ kind: t.kind, gameId: t.gameId })} />;
            })
          ) : (
            <Text variant="small" muted>
              Juega algo con puntaje en el Arcade para comparar récords 🎮
            </Text>
          )}
        </ScrollView>
      )}

      {q.isLoading ? (
        <SkeletonList count={5} />
      ) : !q.data?.items.length ? (
        <EmptyState emoji="🏁" title="Nadie en la pista todavía" message="¡Juega y reta a tus amigos para llenar el ranking!" />
      ) : (
        <Board entries={q.data.items} board={board} onDare={setDareFor} />
      )}
      <DareModal friend={dareFor} trophies={playedWithBest} preset={board === 'game' ? game : null} onClose={() => setDareFor(null)} />
    </View>
  );
}

function LeagueCard({ weekXp, league, resetsAt }: { weekXp: number; league: NonNullable<ReturnType<typeof useLevel>['summary']>['league']; resetsAt?: string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const left = resetsAt ? Math.max(0, (new Date(resetsAt).getTime() - now) / 1000) : 0;
  const days = Math.floor(left / 86_400);
  return (
    <Card tint={palette.mint}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Text style={{ fontSize: 44 }}>{league.emoji}</Text>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="h3" color={palette.ink}>
            {league.name}
          </Text>
          {league.nextAt !== null ? (
            <>
              <XpBar value={weekXp - league.minXp} max={league.nextAt - league.minXp} color={palette.sunshine} height={14} />
              <Text variant="tiny" color={palette.ink2}>
                {formatNumber(Math.max(0, league.nextAt - weekXp))} XP para la {league.nextName}
              </Text>
            </>
          ) : (
            <Text variant="small" color={palette.ink2}>
              ¡Estás en la liga más alta! 🌟
            </Text>
          )}
          <Text variant="tiny" color={palette.ink2}>
            La liga se reinicia el lunes · quedan {days > 0 ? `${days} ${days === 1 ? 'día' : 'días'}` : formatCountdown(left)} · el podio gana un cofre 🎁
          </Text>
        </View>
      </View>
    </Card>
  );
}

const PODIUM_COLORS = [palette.sunshine, palette.sky, palette.bubblegum];
const MEDALS = ['🥇', '🥈', '🥉'];

function Board({ entries, board, onDare }: { entries: LeaderboardEntry[]; board: LeaderboardBoard; onDare: (u: User) => void }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const top = entries.filter((e) => e.rank <= 3).slice(0, 3);
  const rest = entries.filter((e) => !top.includes(e));
  // podium order: 2nd, 1st, 3rd
  const podium = [top[1], top[0], top[2]].filter(Boolean) as LeaderboardEntry[];
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8 }}>
        {podium.map((e) => {
          const h = e.rank === 1 ? 130 : e.rank === 2 ? 104 : 86;
          return (
            <Animated.View key={e.user.id} entering={reduced ? undefined : ZoomIn.delay(e.rank * 120).springify()} style={{ alignItems: 'center', gap: 6, flex: 1, maxWidth: 150 }}>
              <FramedAvatar uri={e.user.avatarUrl} name={e.user.displayName} frame={e.frame} size={e.rank === 1 ? 64 : 52} level={e.level} />
              <Text variant="small" numberOfLines={1}>
                {e.me ? 'Tú' : e.user.displayName}
              </Text>
              <View style={{ width: '100%', height: h, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: PODIUM_COLORS[e.rank - 1], alignItems: 'center', paddingTop: 8, gap: 2 }}>
                <Text style={{ fontSize: 28 }}>{MEDALS[e.rank - 1]}</Text>
                <Text variant="tiny" color={palette.ink} center>
                  {valueText(board, e)}
                </Text>
              </View>
            </Animated.View>
          );
        })}
      </View>
      {[...top, ...rest].map((e, i) => (
        <Animated.View key={e.user.id} entering={reduced ? undefined : FadeInDown.delay(i * 40)}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 10,
              borderRadius: radius.lg,
              borderWidth: 2,
              borderColor: theme.colors.border,
              backgroundColor: e.me ? palette.sunshine : theme.colors.surface,
            }}
          >
            <Text variant="h3" color={e.me ? palette.ink : theme.colors.text} style={{ width: 32, textAlign: 'center' }}>
              {e.rank <= 3 ? MEDALS[e.rank - 1] : e.rank}
            </Text>
            <FramedAvatar uri={e.user.avatarUrl} name={e.user.displayName} frame={e.frame} size={38} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text variant="bodyBold" numberOfLines={1} color={e.me ? palette.ink : theme.colors.text} style={{ flexShrink: 1 }}>
                  {e.me ? 'Tú' : e.user.displayName}
                </Text>
                <LevelBadge level={e.level} size="xs" />
                {e.league && <Text style={{ fontSize: 14 }}>{e.league.emoji}</Text>}
              </View>
              <Text variant="small" color={e.me ? palette.ink2 : theme.colors.textMuted}>
                {valueText(board, e)}
              </Text>
            </View>
            {!e.me && <Button icon={Swords} label="Retar" size="sm" variant="secondary" onPress={() => onDare(e.user)} />}
          </View>
        </Animated.View>
      ))}
    </View>
  );
}

function DareModal({ friend, trophies, preset, onClose }: { friend: User | null; trophies: Trophy[]; preset: { kind: PlayKind; gameId: string } | null; onClose: () => void }) {
  const { theme } = useTheme();
  const dare = useDare();
  const toast = useToast();
  const send = async (t: { kind: PlayKind; gameId: string }) => {
    if (!friend) return;
    try {
      const r = await dare.mutateAsync({ friendId: friend.id, kind: t.kind, gameId: t.gameId });
      toast.show({ title: '¡Reto enviado! 🏆', message: `${friend.displayName} lo verá en el chat`, tone: 'success', onPress: () => router.push(`/app/chats/${r.roomId}` as never) });
      onClose();
    } catch (e) {
      toast.error('No se pudo enviar el reto', errorMessage(e));
    }
  };
  const list = preset ? [...trophies.filter((t) => t.gameId === preset.gameId && t.kind === preset.kind), ...trophies.filter((t) => !(t.gameId === preset.gameId && t.kind === preset.kind))] : trophies;
  return (
    <AppModal visible={!!friend} onClose={onClose} title={friend ? `Retar a ${friend.displayName}` : 'Retar'} subtitle="Elige uno de tus récords. ¿Podrá superarlo? 😎">
      {list.length ? (
        <View style={{ gap: 8 }}>
          {list.map((t) => {
            const g = gameLabel(t.kind, t.gameId);
            return (
              <Pressable
                key={`${t.kind}:${t.gameId}`}
                onPress={() => send(t)}
                disabled={dare.isPending}
                accessibilityRole="button"
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, transform: [{ scale: pressed ? 0.97 : 1 }] })}
              >
                <Text style={{ fontSize: 26 }}>{g.emoji}</Text>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyBold">{g.title}</Text>
                  <Text variant="small" muted>
                    Mi récord: {formatNumber(t.best ?? 0)} pts
                  </Text>
                </View>
                <Swords size={18} color={theme.colors.text} />
              </Pressable>
            );
          })}
        </View>
      ) : (
        <EmptyState emoji="🎮" title="Aún no tienes récords" message="Juega en el Arcade y vuelve para retar a tus amigos." />
      )}
    </AppModal>
  );
}
