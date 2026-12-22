/** Parent view: the child's level, XP vs. time per day, recent plays, wall posts and the wall switch. */
import { useState } from 'react';
import { View } from 'react-native';

import { AreaChart, StackedBars } from '@/components/charts';
import { Badge, Button, Card, EmptyState, SectionTitle, SkeletonCard, Switch, Text, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { formatDate, formatDuration, formatNumber, formatTime } from '@/lib/format';
import { palette } from '@/theme/tokens';
import { useChildProgress, useChildWall, useSetWallSharing } from './api';
import { achievementText, gameLabel } from './cosmetics';
import { LevelBadge, XpBar, xpLabel } from './ui';

const CAPPED: Record<string, string> = { too_short: 'muy corta', game_hour: 'tope por hora', daily_cap: 'tope diario', budget: 'tope de tiempo', daily_plays: 'tope de partidas' };

export function ChildProgressCard({ childId, childName }: { childId: string; childName: string }) {
  const first = childName.split(' ')[0];
  const q = useChildProgress(childId, 14);
  const setWall = useSetWallSharing(childId);
  const toast = useToast();
  const [wallPage, setWallPage] = useState(1);
  const wall = useChildWall(childId, wallPage);
  const d = q.data;

  return (
    <Card>
      <View style={{ gap: 14 }}>
        <SectionTitle title="Nivel, desafíos y muro" subtitle={`El progreso de ${first} en los juegos. El XP lo calcula el servidor con topes diarios.`} />
        {q.isLoading || !d ? (
          <SkeletonCard height={160} />
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <LevelBadge level={d.summary.level} size="md" />
              <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
                <XpBar value={d.summary.xpIntoLevel} max={d.summary.xpForNext} color={palette.tangerine} height={14} />
                <Text variant="small" muted>
                  {xpLabel(d.summary.xpIntoLevel, d.summary.xpForNext)} · {d.summary.league.emoji} {d.summary.league.name} ({formatNumber(d.summary.weekXp)} XP esta semana) · 🏆 {formatNumber(d.summary.trophies)} trofeos · 🔥 racha {d.summary.streak}
                </Text>
              </View>
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="bodyBold">Tiempo jugando vs. aprendiendo (min)</Text>
              <StackedBars data={d.days.map((x) => ({ date: x.date, a: Math.max(0, x.playMinutes - x.learnMinutes), b: x.learnMinutes }))} labels={{ a: 'Juegos', b: 'Aprender' }} height={150} />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="bodyBold">XP ganado por día</Text>
              <AreaChart data={d.days.map((x) => ({ x: formatDate(x.date).slice(0, 5), y: x.xp }))} height={120} color={palette.grape} label="XP" />
              <Text variant="tiny" muted>
                Hoy: {formatNumber(d.days[d.days.length - 1]?.xp ?? 0)} XP · {formatDuration(d.days[d.days.length - 1]?.screenMinutes ?? 0)} de pantalla en Pandi.
              </Text>
            </View>
            <Switch
              label="Compartir logros en el muro de amigos"
              description={`Si lo apagas, ${first} no puede publicar y sus amigos dejan de ver sus publicaciones. Los niveles y desafíos siguen igual.`}
              value={d.wallSharing}
              disabled={setWall.isPending}
              onChange={async (v) => {
                const msg = v ? 'Muro activado' : 'Muro pausado';
                try {
                  await setWall.mutateAsync(v);
                  toast.success(msg);
                } catch (e) {
                  toast.error('No se pudo guardar', errorMessage(e));
                }
              }}
            />
            <View style={{ gap: 6 }}>
              <Text variant="bodyBold">Últimas partidas</Text>
              {!d.recentPlays.length ? (
                <Text variant="small" muted>
                  Aún no hay partidas registradas.
                </Text>
              ) : (
                d.recentPlays.slice(0, 8).map((p, i) => {
                  const g = gameLabel(p.kind, p.gameId);
                  return (
                    <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <Text style={{ fontSize: 18 }}>{g.emoji}</Text>
                      <Text variant="small" style={{ flex: 1, minWidth: 140 }}>
                        {g.title}
                        {p.total ? ` · ${p.correct}/${p.total} correctas` : p.score !== null ? ` · ${formatNumber(p.score)} pts` : ''}
                      </Text>
                      <Text variant="tiny" muted>
                        {formatDate(p.at)} {formatTime(p.at)} · {Math.round(p.durationSec / 60)} min · +{p.xp} XP
                      </Text>
                      {p.capped && <Badge label={CAPPED[p.capped] ?? p.capped} tone="warning" />}
                    </View>
                  );
                })
              )}
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="bodyBold">Publicaciones en el muro</Text>
              {wall.isLoading ? (
                <SkeletonCard height={60} />
              ) : !wall.data?.items.length ? (
                <EmptyState emoji="🧱" title="Sin publicaciones" message={`Cuando ${first} comparta un logro aparecerá aquí, con las reacciones de sus amigos.`} />
              ) : (
                <>
                  {wall.data.items.map((p) => {
                    const t = achievementText(p, false);
                    return (
                      <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <Text style={{ fontSize: 18 }}>{t.emoji}</Text>
                        <Text variant="small" style={{ flex: 1, minWidth: 160 }}>
                          {t.title}
                        </Text>
                        <Text variant="tiny" muted>
                          {formatDate(p.createdAt)} · {p.reactions.map((r) => `${r.label ?? r.reaction} ${r.count}`).join('  ') || 'sin reacciones'}
                        </Text>
                      </View>
                    );
                  })}
                  {wall.data.totalPages > 1 && (
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button label="Anteriores" size="sm" variant="ghost" disabled={wallPage <= 1} onPress={() => setWallPage((x) => x - 1)} />
                      <Button label="Más" size="sm" variant="secondary" disabled={wallPage >= wall.data.totalPages} onPress={() => setWallPage((x) => x + 1)} />
                    </View>
                  )}
                </>
              )}
            </View>
          </>
        )}
      </View>
    </Card>
  );
}
