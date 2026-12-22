/** "Mi nivel": level card, chests, reward road, cosmetics to equip, trophies and achievements to share. */
import { Check } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View, type ScrollViewInstance } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Button, Card, EmptyState, SectionTitle, SkeletonCard, Text, useToast } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { RewardDef } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useAchievements, useEquip, useRoad, useShareAchievement, useTrophies } from '../api';
import { ChestModal } from '../ChestModal';
import { achievementText, gameLabel } from '../cosmetics';
import { useLevel } from '../track';
import { FramedAvatar, LevelBadge, RewardChip, XpBar, xpLabel } from '../ui';

export function MyLevelTab() {
  const me = useMe();
  const lvl = useLevel();
  const [chestOpen, setChestOpen] = useState(false);
  const s = lvl.summary;

  if (!s) return <SkeletonCard height={220} />;
  return (
    <View style={{ gap: 18 }}>
      <Card tint={palette.sunshine}>
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
          <FramedAvatar uri={me.data?.avatarUrl} name={me.data?.displayName} frame={s.frame} size={84} />
          <View style={{ flex: 1, minWidth: 200, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <LevelBadge level={s.level} size="md" />
              <View style={{ flexShrink: 1 }}>
                <Text variant="h2" color={palette.ink} numberOfLines={1}>
                  {me.data?.displayName}
                </Text>
                <Text variant="small" color={palette.ink2}>
                  {s.title ? `${s.title.emoji} ${s.title.name}` : 'Elige un título más abajo ✨'}
                  {s.badge ? `  ·  ${s.badge.emoji}` : ''}
                </Text>
              </View>
            </View>
            <XpBar value={s.xpIntoLevel} max={s.xpForNext} color={palette.tangerine} />
            <Text variant="tiny" color={palette.ink2}>
              {xpLabel(s.xpIntoLevel, s.xpForNext)} · {formatNumber(s.xp)} XP en total
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
          <Stat emoji={s.league.emoji} label={s.league.name} value={`${formatNumber(s.weekXp)} XP esta semana`} tint={palette.mint} />
          <Stat emoji="🏆" label="Trofeos" value={formatNumber(s.trophies)} tint={palette.sky} />
          <Stat emoji="🔥" label="Racha" value={`${s.streak} ${s.streak === 1 ? 'día' : 'días'}`} tint={palette.bubblegum} />
          <Stat emoji="⚡" label="Hoy" value={`${formatNumber(s.todayPlayXp)} / ${formatNumber(s.dailyPlayCap)} XP de juegos`} tint={palette.paper} />
        </View>
      </Card>

      {s.chestIds.length > 0 && (
        <Card tint={palette.grape} onPress={() => setChestOpen(true)} accessibilityLabel="Abrir cofres">
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Text style={{ fontSize: 40 }}>🎁</Text>
            <View style={{ flex: 1 }}>
              <Text variant="h3" color={palette.cream}>
                {s.chestIds.length === 1 ? '¡Tienes un cofre sorpresa!' : `¡Tienes ${s.chestIds.length} cofres sorpresa!`}
              </Text>
              <Text variant="small" color={palette.cream}>
                Ábrelos para ganar marcos, insignias o XP
              </Text>
            </View>
            <Button label="Abrir" variant="sunshine" size="sm" onPress={() => setChestOpen(true)} />
          </View>
        </Card>
      )}
      <ChestModal chestIds={s.chestIds} visible={chestOpen} onClose={() => setChestOpen(false)} />

      <RewardRoad level={s.level} />
      <Cosmetics unlocked={s.unlocked} equipped={{ title: s.title?.ref ?? null, frame: s.frame, badge: s.badge?.ref ?? null }} />
      <Trophies />
      <ShareAchievements />
    </View>
  );
}

function Stat({ emoji, label, value, tint }: { emoji: string; label: string; value: string; tint: string }) {
  return (
    <View style={{ flexGrow: 1, minWidth: 140, flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: tint }}>
      <Text style={{ fontSize: 22 }}>{emoji}</Text>
      <View style={{ flexShrink: 1 }}>
        <Text variant="tiny" color={palette.ink2}>
          {label}
        </Text>
        <Text variant="small" color={palette.ink} numberOfLines={2}>
          {value}
        </Text>
      </View>
    </View>
  );
}

const NODE_W = 132;

function RewardRoad({ level }: { level: number }) {
  const { theme } = useTheme();
  const road = useRoad();
  const ref = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!road.data) return;
    const idx = Math.max(0, road.data.items.findIndex((i) => i.level > level) - 1);
    const t = setTimeout(() => ref.current?.scrollTo({ x: Math.max(0, idx * (NODE_W + 10) - 20), animated: true }), 300);
    return () => clearTimeout(t);
  }, [road.data, level]);
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle title="🛤️ Camino de premios" subtitle="Cada nivel te regala algo. ¡Sigue jugando y aprendiendo!" />
      {road.isLoading ? (
        <SkeletonCard height={150} />
      ) : (
        <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 6, paddingRight: 16 }}>
          {(road.data?.items ?? []).map((item) => {
            const reached = item.level <= level;
            const next = item.level === level + 1;
            return (
              <View
                key={item.level}
                style={{
                  width: NODE_W,
                  padding: 8,
                  gap: 6,
                  borderRadius: radius.lg,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: reached ? palette.mint : next ? palette.sunshine : theme.colors.surface,
                  boxShadow: next ? `4px 4px 0px ${theme.colors.shadow}` : undefined,
                  opacity: reached || next ? 1 : 0.9,
                }}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <LevelBadge level={item.level} size="xs" />
                  <Text variant="tiny" color={reached || next ? palette.ink : theme.colors.textMuted}>
                    {reached ? '✓ Logrado' : next ? '¡El próximo!' : `${formatNumber(item.xpRequired)} XP`}
                  </Text>
                </View>
                {item.rewards.map((r, i) => (
                  <RewardChip key={`${r.ref}-${i}`} reward={r} locked={!reached} />
                ))}
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}

function Cosmetics({ unlocked, equipped }: { unlocked: string[]; equipped: { title: string | null; frame: string | null; badge: string | null } }) {
  const { theme } = useTheme();
  const road = useRoad();
  const equip = useEquip();
  const toast = useToast();
  const owned = new Set(unlocked);
  const all = road.data?.cosmetics ?? [];
  const groups: { key: 'title' | 'frame' | 'badge'; label: string }[] = [
    { key: 'title', label: 'Títulos' },
    { key: 'frame', label: 'Marcos' },
    { key: 'badge', label: 'Insignias' },
  ];
  const onPick = async (key: 'title' | 'frame' | 'badge', r: RewardDef) => {
    const removing = equipped[key] === r.ref;
    const body = { [key]: removing ? null : r.ref };
    const msg = removing ? 'Listo, lo quitaste' : `¡Te pusiste ${r.name}! ${r.emoji}`;
    try {
      await equip.mutateAsync(body);
      toast.success(msg);
    } catch (e) {
      toast.error('No se pudo cambiar', errorMessage(e));
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle title="👑 Mis premios" subtitle="Toca para usarlos en tu perfil (tus amigos los ven)" />
      {groups.map((g) => {
        const mine = all.filter((r) => r.kind === g.key && owned.has(r.ref));
        return (
          <View key={g.key} style={{ gap: 6 }}>
            <Text variant="bodyBold">{g.label}</Text>
            {mine.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {mine.map((r) => {
                  const on = equipped[g.key] === r.ref;
                  return (
                    <Pressable
                      key={r.ref}
                      onPress={() => onPick(g.key, r)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: radius.md,
                        borderWidth: 2,
                        borderColor: theme.colors.border,
                        backgroundColor: on ? palette.sunshine : theme.colors.surface,
                        transform: [{ scale: pressed ? 0.96 : 1 }],
                        boxShadow: on ? `2px 2px 0px ${theme.colors.shadow}` : undefined,
                      })}
                    >
                      <Text style={{ fontSize: 18 }}>{r.emoji}</Text>
                      <Text variant="small" color={on ? palette.ink : theme.colors.text}>
                        {r.name}
                      </Text>
                      {on && <Check size={14} color={palette.ink} strokeWidth={3} />}
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <Text variant="small" muted>
                Todavía no tienes. ¡Aparecen en el camino de premios y en los cofres! 🎁
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

function Trophies() {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const [page, setPage] = useState(1);
  const q = useTrophies(page, 12);
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle title="🏆 Trofeos" subtitle="Juega seguido para ganar hasta 3 estrellas en cada juego" />
      {q.isLoading ? (
        <SkeletonCard height={120} />
      ) : !q.data?.items.length ? (
        <EmptyState emoji="🎮" title="Aún no tienes trofeos" message="Juega en el Arcade o en Aprender y aparecerán aquí." />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {q.data.items.map((t, i) => {
              const g = gameLabel(t.kind, t.gameId);
              return (
                <Animated.View key={`${t.kind}:${t.gameId}`} entering={reduced ? undefined : FadeInDown.delay(i * 40)} style={{ width: 150, flexGrow: 1, maxWidth: 220 }}>
                  <View style={{ padding: 10, gap: 4, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: t.mastery >= 3 ? palette.sunshine : t.mastery === 2 ? palette.mint : theme.colors.surface }}>
                    <Text style={{ fontSize: 28 }}>{g.emoji}</Text>
                    <Text variant="bodyBold" numberOfLines={1} color={t.mastery >= 2 ? palette.ink : theme.colors.text}>
                      {g.title}
                    </Text>
                    <Text style={{ fontSize: 16, letterSpacing: 2 }}>{[1, 2, 3].map((n) => (n <= t.mastery ? '★' : '☆')).join('')}</Text>
                    <Text variant="tiny" color={t.mastery >= 2 ? palette.ink2 : theme.colors.textMuted}>
                      {formatNumber(t.plays)} partidas{t.best !== null ? ` · récord ${formatNumber(t.best)}` : ''}
                    </Text>
                  </View>
                </Animated.View>
              );
            })}
          </View>
          {q.data.totalPages > 1 && (
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center' }}>
              <Button label="Anteriores" size="sm" variant="ghost" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
              <Button label="Más trofeos" size="sm" variant="secondary" disabled={page >= q.data.totalPages} onPress={() => setPage((p) => p + 1)} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

export function ShareAchievements({ compact }: { compact?: boolean }) {
  const { theme } = useTheme();
  const q = useAchievements('false', 1, compact ? 6 : 10);
  const share = useShareAchievement();
  const toast = useToast();
  const lvl = useLevel();
  const items = q.data?.items ?? [];
  if (!items.length && compact) return null;
  return (
    <View style={{ gap: 8 }}>
      <SectionTitle title="✨ Logros para compartir" subtitle="Tú eliges cuáles ven tus amigos en el muro" />
      {!lvl.summary?.wallSharing && (
        <Text variant="small" muted>
          Tus papás pausaron el muro por ahora 🙂
        </Text>
      )}
      {q.isLoading ? (
        <SkeletonCard height={90} />
      ) : !items.length ? (
        <Text variant="small" muted>
          Cuando subas de nivel, ganes trofeos o hagas un récord, aparecerán aquí.
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4, paddingRight: 16 }}>
          {items.map((a) => {
            const t = achievementText(a);
            return (
              <View key={a.id} style={{ width: 210, padding: 10, gap: 6, borderRadius: radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: t.color }}>
                <Text style={{ fontSize: 26 }}>{t.emoji}</Text>
                <Text variant="bodyBold" color={palette.ink} numberOfLines={2}>
                  {t.title}
                </Text>
                {t.detail ? (
                  <Text variant="tiny" color={palette.ink2} numberOfLines={1}>
                    {t.detail}
                  </Text>
                ) : null}
                <Button
                  label="¡Compartir en el muro!"
                  size="sm"
                  variant="secondary"
                  disabled={!lvl.summary?.wallSharing}
                  loading={share.isPending && share.variables === a.id}
                  onPress={async () => {
                    try {
                      await share.mutateAsync(a.id);
                      toast.success('¡Compartido! 🎉', 'Tus amigos ya lo pueden ver');
                    } catch (e) {
                      toast.error('No se pudo compartir', errorMessage(e));
                    }
                  }}
                />
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
}
