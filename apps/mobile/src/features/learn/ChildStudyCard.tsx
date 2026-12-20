/**
 * Compact learning progress for the parent child-detail screen:
 *   <ChildStudyCard childId={child.id} childName={child.displayName} />
 */
import { router } from 'expo-router';
import { ChevronRight, GraduationCap } from 'lucide-react-native';
import { View } from 'react-native';

import { Button, Card, SkeletonList, Text } from '@/components/ui';
import { formatDate, formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { isMissingEndpoint, useChildStudy } from './api';
import { GAMES, isGameId } from './games';
import { subjectMeta } from './subjects';
import { Stars } from './ui/kit';

export function ChildStudyCard({ childId, childName, maxPacks = 5 }: { childId: string; childName?: string; maxPacks?: number }) {
  const { theme } = useTheme();
  const q = useChildStudy(childId);
  if (q.isError && isMissingEndpoint(q.error)) return null;
  const data = q.data;
  const packs = (data?.packs ?? []).filter((p) => p.status === 'published').slice(0, maxPacks);
  const titleOf = (id: string) => data?.packs.find((p) => p.id === id)?.title ?? 'Material';

  return (
    <Card lift={3}>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <GraduationCap size={22} color={theme.colors.text} />
          <Text variant="h3" style={{ flex: 1 }}>
            Aprendizaje{childName ? ` de ${childName.split(' ')[0]}` : ''}
          </Text>
          <Button label="Ver" iconRight={ChevronRight} size="sm" variant="ghost" onPress={() => router.push('/app/parent/learn')} />
        </View>
        {q.isLoading ? (
          <SkeletonList count={2} avatar={32} />
        ) : q.isError ? (
          <Text variant="small" muted>
            No pudimos cargar el progreso ahora.
          </Text>
        ) : !packs.length ? (
          <Text variant="small" muted>
            Aún no hay material publicado. Sube fotos de sus libros o guías y se convertirán en juegos para repasar.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {packs.map((p) => {
              const meta = subjectMeta(p.subject);
              return (
                <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ width: 34, height: 34, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: p.theme?.color || meta.color, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 18, lineHeight: 22 }}>{p.theme?.emoji || meta.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold" numberOfLines={1}>
                      {p.title}
                    </Text>
                    <Text variant="tiny" muted>
                      {p.progress?.plays ? `${p.progress.plays} ${p.progress.plays === 1 ? 'partida' : 'partidas'} · mejor ${formatNumber(p.progress.bestScore)} pts` : 'Sin jugar todavía'}
                    </Text>
                  </View>
                  <Stars value={p.progress?.stars ?? 0} size={15} />
                </View>
              );
            })}
          </View>
        )}
        {!!data?.recent.length && (
          <View style={{ gap: 6, borderTopWidth: 2, borderColor: theme.colors.borderSoft, paddingTop: 10 }}>
            <Text variant="tiny" muted>
              ÚLTIMAS PARTIDAS
            </Text>
            {data.recent.slice(0, 4).map((r, i) => (
              <View key={`${r.packId}-${r.at}-${i}`} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Text variant="small" style={{ flex: 1 }} numberOfLines={1}>
                  {isGameId(r.game) ? GAMES[r.game].emoji : '🎮'} {titleOf(r.packId)}
                </Text>
                <Text variant="small" muted>
                  {r.correct}/{r.total} · {formatDate(r.at)}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </Card>
  );
}
