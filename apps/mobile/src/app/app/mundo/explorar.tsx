import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { Eye, Footprints, Users } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';

import { Avatar, Button, Card, EmptyState, Screen, SkeletonCard, SkeletonList, Text } from '@/components/ui';
import { clubColor, ClubCrest } from '@/features/club/ui';
import { formatRun, holderName, useConquestSummary, useConquestWorlds } from '@/features/mundo/walk/api';
import { useMe } from '@/hooks/queries';
import type { ConquestWorld } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { candy, palette, radius } from '@/theme/tokens';

const enter = (w: ConquestWorld) => router.push(`/app/mundo/visitar?id=${w.id}` as Href);

function Stat({ emoji, value, label, color }: { emoji: string; value: string; label: string; color: string }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 120, padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: color, gap: 2 }}>
      <Text variant="h2" color={palette.ink}>
        {emoji} {value}
      </Text>
      <Text variant="small" color={palette.ink}>
        {label}
      </Text>
    </View>
  );
}

/** The map of worlds you can walk into: friends' shared worlds and your own, each with its flag. */
export default function MundoExploreScreen() {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const me = useMe().data;
  const [page, setPage] = useState(1);
  const worlds = useConquestWorlds(page);
  const summary = useConquestSummary();
  const items = worlds.data?.items ?? [];
  const s = summary.data;

  if (me && me.role !== 'child') {
    return (
      <Screen title="Explorar mundos" back="/app/mundo">
        <EmptyState emoji="🗺️" title="Esto es para los peques" message="Aquí pasean por los mundos que comparten sus amigos y compiten por el mejor tiempo." />
      </Screen>
    );
  }

  return (
    <Screen title="Explorar mundos" subtitle="Pasea, junta las estrellas y quédate con la bandera 🚩" back="/app/mundo" maxWidth={1100}>
      {summary.isLoading ? (
        <SkeletonCard />
      ) : s ? (
        <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1)}>
          <Card tint={palette.sunshine} lift={5}>
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                <Stat emoji="🚩" value={formatNumber(s.flags)} label={s.flags === 1 ? 'bandera tuya' : 'banderas tuyas'} color={palette.cream} />
                <Stat emoji="🗺️" value={formatNumber(s.worlds)} label={s.worlds === 1 ? 'mundo para explorar' : 'mundos para explorar'} color={palette.mint} />
                {s.club ? <Stat emoji={s.club.emoji} value={formatNumber(s.clubFlags)} label={`banderas de ${s.club.name}`} color={palette.sky} /> : null}
              </View>
              {s.clubs.length ? (
                <View style={{ gap: 6 }}>
                  <Text variant="bodyBold" color={palette.ink}>
                    Clubes con más banderas
                  </Text>
                  {s.clubs.slice(0, 5).map((c, i) => (
                    <View key={c.club.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: c.mine ? palette.cream : palette.sunshine }}>
                      <Text variant="bodyBold" color={palette.ink} style={{ width: 22 }} center>
                        {i + 1}
                      </Text>
                      <ClubCrest emoji={c.club.emoji} color={clubColor(c.club.color)} size={30} tilt={0} />
                      <Text variant="bodyBold" color={palette.ink} numberOfLines={1} style={{ flex: 1 }}>
                        {c.club.name}
                        {c.mine ? ' · tu club' : ''}
                      </Text>
                      <Text variant="bodyBold" color={palette.ink}>
                        🚩 {formatNumber(c.flags)}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <Text variant="small" color={palette.ink} style={{ flex: 1, minWidth: 200 }}>
                    {s.club ? 'Cada bandera que ganes también suma para tu club.' : 'Con un club, las banderas de todos suman juntas.'}
                  </Text>
                  {!s.club ? <Button label="Ir a mi club" icon={Users} size="sm" variant="secondary" onPress={() => router.push('/app/club' as Href)} /> : null}
                </View>
              )}
            </View>
          </Card>
        </Animated.View>
      ) : null}

      {worlds.isLoading ? (
        <SkeletonList count={3} />
      ) : worlds.isError ? (
        <EmptyState emoji="📡" title="No pudimos cargar los mundos" message="Revisa tu conexión y prueba de nuevo." action={<Button label="Reintentar" variant="secondary" onPress={() => void worlds.refetch()} />} />
      ) : !items.length ? (
        <EmptyState emoji="🏝️" title="Todavía no hay mundos para explorar" message="Comparte uno de tus mundos o pídele a un amigo que comparta el suyo." action={<Button label="Ir a mis mundos" onPress={() => router.replace('/app/mundo' as Href)} />} />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {items.map((w, i) => (
            <Animated.View key={w.id} entering={reduced ? undefined : FadeInDown.delay(Math.min(i, 8) * 50).springify().damping(16).stiffness(220).mass(1)} style={{ flexGrow: 1, flexBasis: 300, maxWidth: 540 }}>
              <Card lift={4}>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <View style={{ width: 96, height: 96, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: candy[i % candy.length], overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {w.thumbUrl ? <Image source={{ uri: w.thumbUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <Text style={{ fontSize: 44, lineHeight: 52 }}>{w.emoji ?? '🧱'}</Text>}
                  </View>
                  <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                    <Text variant="h3" numberOfLines={1}>
                      {w.title}
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Avatar uri={w.owner?.avatarUrl} name={w.owner?.displayName} size={22} />
                      <Text variant="small" muted numberOfLines={1} style={{ flex: 1 }}>
                        {w.mine ? 'Tu mundo' : `de ${w.owner?.displayName ?? 'un amigo'}`} · {formatNumber(w.blocks ?? 0)} bloques
                      </Text>
                    </View>
                    <View style={{ alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: w.flag ? (w.flag.mine ? palette.mint : palette.bubblegum) : palette.cream }}>
                      <Text variant="small" color={palette.ink} numberOfLines={1}>
                        {w.flag ? `🚩 ${w.flag.mine ? '¡Es tuya!' : `${w.flag.club ? `${w.flag.club.emoji} ` : ''}${holderName(w.flag)}`} · ${formatRun(w.flag.timeMs)}` : '🏳️ Sin bandera: ¡sé el primero!'}
                      </Text>
                    </View>
                    {w.myBestMs !== null && !w.flag?.mine ? (
                      <Text variant="tiny" color={theme.colors.textMuted}>
                        Tu mejor tiempo: {formatRun(w.myBestMs)}
                      </Text>
                    ) : null}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                      <Button label="Entrar" icon={Footprints} size="sm" onPress={() => enter(w)} />
                      <Button label="Mirar" icon={Eye} size="sm" variant="secondary" onPress={() => router.push(`/app/mundo/ver?id=${w.id}` as Href)} />
                    </View>
                  </View>
                </View>
              </Card>
            </Animated.View>
          ))}
        </View>
      )}
      {(worlds.data?.totalPages ?? 1) > 1 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Button label="Anteriores" size="sm" variant="secondary" disabled={page <= 1} onPress={() => setPage((p) => p - 1)} />
          <Text variant="small" color={theme.colors.textMuted}>
            {page} de {worlds.data?.totalPages}
          </Text>
          <Button label="Más" size="sm" variant="secondary" disabled={page >= (worlds.data?.totalPages ?? 1)} onPress={() => setPage((p) => p + 1)} />
        </View>
      )}
    </Screen>
  );
}
