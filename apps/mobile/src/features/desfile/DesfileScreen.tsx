/** Desfile de skins: today's theme, present my look, vote my friends' looks, yesterday's podium. */
import { router, type Href } from 'expo-router';
import { ChevronLeft, ChevronRight, Shirt, Sparkles } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Avatar, Button, Card, EmptyState, IconButton, Screen, SkeletonCard, Text, useDialog, useToast } from '@/components/ui';
import { Confetti } from '@/features/arcade/ui/Confetti';
import { fx } from '@/features/arcade/fx';
import { useActivity } from '@/features/presence/activity';
import { emitXp } from '@/features/progress/track';
import { useEnterParade, useMe, useMyAvatar, useParadeEntries, useParadeToday, useVoteParade } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ParadeEntry } from '@/lib/api-types';
import { formatCountdown } from '@/lib/format';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { Podium, Runway, scoreText, StarVote } from './parts';

/** Seconds left until an ISO instant, ticking every second. */
function useSecondsLeft(iso: string | undefined) {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!iso) return;
    const end = new Date(iso).getTime();
    const tick = () => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000)));
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [iso]);
  return left;
}

export function DesfileScreen() {
  const { theme } = useTheme();
  const sysReduced = useReducedMotion();
  const reduced = !!sysReduced;
  const { width } = useWindowDimensions();
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const today = useParadeToday(isKid);
  const entries = useParadeEntries('', 1, isKid);
  const mine = useMyAvatar();
  const enter = useEnterParade();
  const vote = useVoteParade();
  const dialog = useDialog();
  const toast = useToast();
  const left = useSecondsLeft(today.data?.closesAt);
  const [index, setIndex] = useState(0);
  const [party, setParty] = useState(0);
  useActivity(isKid ? { kind: 'playing', label: 'Desfile de skins' } : null);

  const data = today.data;
  const friends = useMemo(() => (entries.data?.items ?? []).filter((e) => !e.mine), [entries.data?.items]);
  const current: ParadeEntry | undefined = friends[Math.min(index, Math.max(0, friends.length - 1))];
  const stage = Math.min(340, width - 48);

  // a new day rolled over while the screen was open
  useEffect(() => {
    if (data && left === 0 && new Date(data.closesAt).getTime() <= Date.now()) {
      void today.refetch();
      void entries.refetch();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  // winner bonus + confetti the first time the podium of a day is seen
  useEffect(() => {
    if (!data) return;
    if (data.xp) emitXp(data.xp);
    const y = data.yesterday;
    if (!y) return;
    let alive = true;
    prefs
      .get('desfile/podio-visto')
      .then((seen) => {
        if (!alive || seen === y.day) return;
        void prefs.set('desfile/podio-visto', y.day).catch(() => {});
        setParty(Date.now());
        if (y.iWon) fx.win();
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.yesterday?.day, data?.xp]);

  const present = async () => {
    if (!data) return;
    const ok = await dialog.confirm({ title: '¿Presentar este look?', message: `Tema de hoy: ${data.theme.emoji} ${data.theme.title}. Solo puedes presentar un look por día.`, confirmLabel: '¡Presentar!', cancelLabel: 'Todavía no' });
    if (!ok) return;
    try {
      const r = await enter.mutateAsync();
      fx.win();
      setParty(Date.now());
      emitXp(r.xp);
      toast.success('¡Tu look ya está en la pasarela! 🌟', 'Ahora vota los looks de tus amigos.');
    } catch (e) {
      toast.error('No se pudo presentar', errorMessage(e));
    }
  };

  const onVote = async (entry: ParadeEntry, stars: number) => {
    try {
      const r = await vote.mutateAsync({ id: entry.id, stars });
      emitXp(r.xp);
      if (r.xp && data) toast.success(`¡Votaste a ${data.rewards.votesNeeded} amigos! +${r.xp.gained} XP`);
    } catch (e) {
      toast.error('No se pudo votar', errorMessage(e));
    }
  };

  if (me.data && !isKid) {
    return (
      <Screen title="Desfile de skins" back="/app">
        <EmptyState emoji="🪩" title="El desfile es de los peques" message="Aquí los niños presentan el look de su avatar y votan los de sus amigos aprobados." />
      </Screen>
    );
  }

  const loading = today.isLoading || !data;
  const hasAvatar = !!mine.data?.config;

  return (
    <View style={{ flex: 1 }}>
      <Screen title="Desfile de skins" subtitle="Un tema nuevo cada día 🪩" back="/app/arcade" maxWidth={820} refreshing={today.isRefetching} onRefresh={() => (void today.refetch(), void entries.refetch())}>
        {loading ? (
          today.isError ? (
            <EmptyState emoji="🙈" title="No pudimos abrir el desfile" message={errorMessage(today.error)} action={<Button label="Reintentar" onPress={() => today.refetch()} />} />
          ) : (
            <>
              <SkeletonCard height={120} />
              <SkeletonCard height={300} />
            </>
          )
        ) : (
          <>
            {/* theme of the day */}
            <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(14)}>
              <Card tint={palette.sunshine} lift={5}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  <Animated.View
                    entering={reduced ? undefined : ZoomIn.delay(150).springify().damping(8)}
                    style={{ width: 76, height: 76, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '-5deg' }] }}
                  >
                    <Text style={{ fontSize: 42, lineHeight: 50 }}>{data.theme.emoji}</Text>
                  </Animated.View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="tiny" color={palette.ink}>
                      TEMA DE HOY
                    </Text>
                    <Text variant="h2" color={palette.ink}>
                      {data.theme.title}
                    </Text>
                    <Text variant="small" color={palette.ink}>
                      {data.theme.hint}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
                  <View accessible accessibilityLabel={`El desfile termina en ${formatCountdown(left)}`} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
                    <Text variant="bodyBold" color={palette.ink}>
                      ⏳ Termina en {formatCountdown(left)}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
                    <Text variant="bodyBold" color={palette.ink}>
                      🎁 +{data.rewards.enter} XP por desfilar
                    </Text>
                  </View>
                </View>
              </Card>
            </Animated.View>

            {/* my look */}
            <Card>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'center', justifyContent: 'center' }}>
                {hasAvatar ? (
                  <Runway config={data.myEntry?.config ?? mine.data?.config} skinUrl={data.myEntry ? data.myEntry.skin?.textureUrl : mine.data?.skin?.textureUrl} label="Tu look" size={Math.min(240, stage)} color={palette.mint} reduced={reduced} lookKey={data.myEntry?.id ?? 'mine'} />
                ) : (
                  <Text style={{ fontSize: 72, lineHeight: 84 }}>🧍</Text>
                )}
                <View style={{ flex: 1, minWidth: 220, gap: 10 }}>
                  {data.myEntry ? (
                    <>
                      <Text variant="h3">¡Tu look ya está desfilando! 🌟</Text>
                      <Text muted>{data.myEntry.votes ? `Llevas ${scoreText(data.myEntry)}.` : 'Tus amigos ya pueden votarlo. Mañana sabrás en qué lugar quedaste.'}</Text>
                      <Text variant="small" muted>
                        Mañana hay tema nuevo y puedes presentar otro look.
                      </Text>
                    </>
                  ) : hasAvatar ? (
                    <>
                      <Text variant="h3">¿Listo tu look?</Text>
                      <Text muted>Viste a tu avatar según el tema y preséntalo. ¡Tus amigos lo van a votar con estrellas!</Text>
                      <Button label="¡Presentar mi look!" icon={Sparkles} size="lg" loading={enter.isPending} onPress={present} />
                      <Button label="Armar mi look" icon={Shirt} variant="secondary" onPress={() => router.push('/app/avatar' as Href)} />
                    </>
                  ) : (
                    <>
                      <Text variant="h3">Primero crea tu avatar</Text>
                      <Text muted>Necesitas tu personaje 3D para subir a la pasarela.</Text>
                      <Button label="Crear mi avatar" icon={Shirt} size="lg" onPress={() => router.push('/app/avatar' as Href)} />
                    </>
                  )}
                </View>
              </View>
            </Card>

            {/* runway: my friends' looks */}
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <Text variant="h3">La pasarela</Text>
                {friends.length > 0 && (
                  <Text variant="small" muted>
                    {data.pendingVotes > 0 ? `Te ${data.pendingVotes === 1 ? 'falta 1 look' : `faltan ${data.pendingVotes} looks`} por votar` : '¡Votaste todos los looks! 👏'}
                  </Text>
                )}
              </View>
              {entries.isLoading ? (
                <SkeletonCard height={320} />
              ) : !current ? (
                <Card>
                  <EmptyState emoji="🪩" title="Aún no desfila nadie más" message="Cuando tus amigos presenten su look, aparecerán aquí para que los votes." />
                </Card>
              ) : (
                <Card>
                  <View style={{ alignItems: 'center', gap: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      {friends.length > 1 && <IconButton icon={ChevronLeft} label="Look anterior" onPress={() => (fx.tap(), setIndex((i) => (i - 1 + friends.length) % friends.length))} />}
                      <Runway config={current.config} skinUrl={current.skin?.textureUrl} label={`Look de ${current.user?.displayName ?? 'tu amigo'}`} size={Math.min(stage, width - 150)} reduced={reduced} lookKey={current.id} />
                      {friends.length > 1 && <IconButton icon={ChevronRight} label="Look siguiente" onPress={() => (fx.tap(), setIndex((i) => (i + 1) % friends.length))} />}
                    </View>
                    <View style={{ alignItems: 'center', gap: 2 }}>
                      <Text variant="h3" center>
                        {current.user?.displayName ?? 'Tu amigo'}
                      </Text>
                      <Text variant="small" muted center>
                        {current.skin ? `Skin: ${current.skin.name} · ` : ''}
                        {scoreText(current)}
                      </Text>
                    </View>
                    <StarVote key={current.id} value={current.myVote} reduced={reduced} onVote={(n) => onVote(current, n)} />
                    <Text variant="small" muted center>
                      {current.myVote ? 'Puedes cambiar tu voto hasta que termine el día.' : 'Arrastra para girarlo y toca las estrellas para votar.'}
                    </Text>
                    {friends.length > 1 && (
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 4, paddingHorizontal: 2 }}>
                        {friends.map((e, i) => (
                          <Pressable key={e.id} onPress={() => (fx.tap(), setIndex(i))} accessibilityRole="button" accessibilityLabel={`Ver el look de ${e.user?.displayName ?? 'tu amigo'}`} accessibilityState={{ selected: e.id === current.id }} style={{ alignItems: 'center', gap: 2 }}>
                            <Avatar uri={e.user?.avatarUrl} name={e.user?.displayName} size={48} ring={e.id === current.id ? palette.tangerine : undefined} />
                            <Text variant="tiny" color={e.myVote ? theme.colors.text : theme.colors.textMuted}>
                              {e.myVote ? `★ ${e.myVote}` : 'Votar'}
                            </Text>
                          </Pressable>
                        ))}
                      </ScrollView>
                    )}
                  </View>
                </Card>
              )}
            </View>

            {/* yesterday */}
            {data.yesterday && (
              <Card tint={theme.colors.surfaceAlt}>
                <View style={{ gap: 12 }}>
                  <View style={{ gap: 2 }}>
                    <Text variant="h3" center>
                      Podio de ayer {data.yesterday.theme.emoji}
                    </Text>
                    <Text variant="small" muted center>
                      {data.yesterday.theme.title}
                      {data.yesterday.myRank ? ` · ${data.yesterday.iWon ? '¡Ganaste! 🏆' : `Quedaste en el puesto ${data.yesterday.myRank}`}` : ''}
                    </Text>
                  </View>
                  <Podium data={data.yesterday} reduced={reduced} />
                </View>
              </Card>
            )}
          </>
        )}
      </Screen>
      {party > 0 && !reduced && (
        <View key={party} pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Confetti count={60} seed={party % 1000} reducedMotion={reduced} />
        </View>
      )}
    </View>
  );
}
