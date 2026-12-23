/** End-of-game card: stars/score for solo games, a podium for multiplayer. */
import { DoorOpen, RotateCcw, Users } from 'lucide-react-native';
import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInUp, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { arenaPlayers } from '../engine/arena';
import { fx } from '../fx';
import { CountUp, StarBurst, useJuicy } from '../fx/anim';
import type { GameDef, GameResult, GameSetup, PlayerProfile } from '../types';
import { Confetti } from './Confetti';
import { fmt, formatClock } from './kit';

function Podium({ players, ranking, reducedMotion }: { players: PlayerProfile[]; ranking: number[]; reducedMotion: boolean }) {
  const { theme } = useTheme();
  const order = [ranking[1], ranking[0], ranking[2]].map((idx, col) => ({ idx, place: [2, 1, 3][col] }));
  const heights: Record<number, number> = { 1: 96, 2: 70, 3: 52 };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8 }}>
        {order.map(({ idx, place }) =>
          idx === undefined ? (
            <View key={place} style={{ width: 92 }} />
          ) : (
            <Animated.View key={place} entering={reducedMotion ? FadeIn : FadeInUp.delay((3 - place) * 180).springify().damping(14).stiffness(220).mass(1)} style={{ width: 92, alignItems: 'center', gap: 4 }}>
              {place === 1 && <Text style={{ fontSize: 26, lineHeight: 30 }}>👑</Text>}
              <Text style={{ fontSize: 38, lineHeight: 44 }}>{players[idx].emoji}</Text>
              <Text variant="small" numberOfLines={1} center style={{ maxWidth: 90 }}>
                {players[idx].name}
              </Text>
              <View
                style={{
                  width: '100%',
                  height: heights[place],
                  borderTopLeftRadius: radius.md,
                  borderTopRightRadius: radius.md,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: players[idx].color,
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: `3px 3px 0px ${theme.colors.shadow}`,
                }}
              >
                <Text variant="h1" color={palette.ink}>
                  {place}°
                </Text>
              </View>
            </Animated.View>
          ),
        )}
      </View>
      {ranking.length > 3 && (
        <Text center muted variant="small">
          {ranking
            .slice(3)
            .map((idx, i) => `${i + 4}° ${players[idx].emoji} ${players[idx].name}`)
            .join('   ')}
        </Text>
      )}
    </View>
  );
}

function Stars({ n }: { n: number }) {
  useEffect(() => {
    const ts = [0, 1, 2].filter((i) => i < n).map((i) => setTimeout(() => fx.play('star', { pitch: 1 + i * 0.12 }), 300 + i * 180));
    return () => ts.forEach(clearTimeout);
  }, [n]);
  return (
    <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }} accessible accessibilityLabel={`${n} de 3 estrellas`}>
      {[0, 1, 2].map((i) => (
        <Animated.View key={i} entering={ZoomIn.delay(250 + i * 180).springify().damping(10).stiffness(220).mass(1)}>
          <Text style={{ fontSize: 40, lineHeight: 48, opacity: i < n ? 1 : 0.25 }}>⭐</Text>
        </Animated.View>
      ))}
    </View>
  );
}

export function ResultOverlay({
  def,
  setup,
  result,
  record,
  onAgain,
  onSetup,
  onExit,
  reducedMotion,
}: {
  def: GameDef;
  setup: GameSetup;
  result: GameResult;
  record: boolean;
  onAgain: () => void;
  onSetup: () => void;
  onExit: () => void;
  reducedMotion: boolean;
}) {
  const { theme } = useTheme();
  const players = def.arena ? arenaList(setup.players, result) : setup.players;
  const multi = players.length > 1 && !!result.ranking?.length;
  const winner = multi ? players[result.ranking![0]] : undefined;
  const humans = setup.players.filter((p) => !p.cpu).length;
  const celebrate = result.won || (multi && humans > 1 && !result.draw);

  const title = result.draw
    ? '¡Empate! 🤝'
    : multi && winner
      ? humans === 1 && !winner.cpu
        ? '¡Ganaste! 🎉'
        : `¡Ganó ${winner.name}!`
      : result.won
        ? '¡Lo lograste! 🎉'
        : '¡Buen intento! 💪';

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.colors.overlay, alignItems: 'center', justifyContent: 'center', padding: 16 }]}>
      {celebrate && <Confetti seed={setup.seed} reducedMotion={reducedMotion} />}
      <Animated.View
        entering={reducedMotion ? FadeIn : ZoomIn.springify().damping(15).stiffness(220).mass(1)}
        style={{
          width: '100%',
          maxWidth: 440,
          maxHeight: '100%',
          borderRadius: radius.xl,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
          boxShadow: `6px 6px 0px ${theme.colors.shadow}`,
          overflow: 'hidden',
        }}
      >
        <View style={{ backgroundColor: winner?.color ?? def.color, paddingVertical: 14, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: theme.colors.border, overflow: 'hidden' }}>
          {celebrate && <StarBurst size={320} color={palette.cream} reducedMotion={reducedMotion} />}
          <HeroEmoji emoji={winner && !result.draw ? winner.emoji : def.emoji} happy={celebrate} reducedMotion={reducedMotion} />
          <Text variant="h1" center color={palette.ink} accessibilityRole="header">
            {title}
          </Text>
        </View>
        <ScrollView contentContainerStyle={{ padding: 18, gap: 14 }}>
          {multi && !result.draw ? <Podium players={players} ranking={result.ranking!} reducedMotion={reducedMotion} /> : null}
          {!multi && result.stars !== undefined && <Stars n={result.stars} />}
          {result.summary && (
            <Text center variant="bodyBold">
              {result.summary}
            </Text>
          )}
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
            {result.time !== undefined && <Stat label="Tiempo" value={formatClock(result.time)} />}
            {result.score !== undefined && def.scoring !== 'wins' && <Stat label={def.arena ? 'Rondas' : 'Puntos'} value={fmt(result.score)} count={result.score} />}
          </View>
          {record && <RecordSound />}
          {record && (
            <Animated.View entering={ZoomIn.delay(400).springify()} style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine, transform: [{ rotate: '-3deg' }] }}>
              <Text variant="bodyBold" color={palette.ink}>
                🏆 ¡Nuevo récord!
              </Text>
            </Animated.View>
          )}
          <View style={{ gap: 10, marginTop: 4 }}>
            <Button label="Otra vez" icon={RotateCcw} size="lg" onPress={onAgain} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Cambiar" icon={Users} variant="secondary" onPress={onSetup} style={{ flex: 1 }} />
              <Button label="Salir" icon={DoorOpen} variant="secondary" onPress={onExit} style={{ flex: 1 }} />
            </View>
          </View>
        </ScrollView>
      </Animated.View>
    </View>
  );
}

function HeroEmoji({ emoji, happy, reducedMotion }: { emoji: string; happy: boolean; reducedMotion: boolean }) {
  const j = useJuicy({ idle: happy ? 'bob' : 'breathe', reducedMotion });
  useEffect(() => {
    const t = setTimeout(() => (happy ? j.jump(30) : j.wobble()), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Animated.Text style={[{ fontSize: 48, lineHeight: 58 }, j.style]}>{emoji}</Animated.Text>;
}

function Stat({ label, value, count }: { label: string; value: string; count?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt }}>
      <Text variant="tiny" muted>
        {label.toUpperCase()}
      </Text>
      {count !== undefined && count > 0 ? <CountUp value={count} format={fmt} onTick={() => fx.play('tick', { volume: 0.4 })} /> : <Text variant="h2">{value}</Text>}
    </View>
  );
}

/** Arena games always have 4 critters (team games up to 8) (bots fill empty seats); mirror ArenaHost's list. */
function arenaList(players: PlayerProfile[], result: GameResult): PlayerProfile[] {
  return (result.ranking?.length ?? 0) > players.length ? arenaPlayers(players, result.ranking!.length) : players;
}

function RecordSound() {
  useEffect(() => {
    const t = setTimeout(() => fx.play('levelup'), 500);
    return () => clearTimeout(t);
  }, []);
  return null;
}
