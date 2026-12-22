import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Swords, WifiOff } from 'lucide-react-native';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, FadeInRight } from 'react-native-reanimated';

import { AppModal, Avatar, Button, Card, Chip, EmptyState, Screen, SectionTitle, Skeleton, Text } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import type { StudyChallenge, StudyPackSummary, Subject } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { isOfflineError, learnKeys, useChallenges, useDownloads, useFlushResults, useKidPacks, useLocalProgress } from '@/features/learn/api';
import { builtinCatalog, getBuiltinPack } from '@/features/learn/content/builtin';
import { availableGames, GAMES, NEW_GAMES, type GameId } from '@/features/learn/games';
import { GameTile, PacePicker } from '@/features/learn/ui/GameCard';
import { PackCard, SubjectChips } from '@/features/learn/ui/PackCard';
import { mergeProgress, getGrade, setGrade } from '@/features/learn/store';
import { GRADES, SUBJECTS, gradeLabel, SUBJECT_BY_ID } from '@/features/learn/subjects';

function gradeFromBirthday(b: string | null | undefined): number {
  if (!b) return 3;
  const d = new Date(b);
  if (Number.isNaN(d.getTime())) return 3;
  const now = new Date();
  // Chile: school year starts in March; age on March 31st decides the grade
  const ref = new Date(now.getFullYear(), now.getMonth() < 2 ? -10 : 2, 31);
  let age = ref.getFullYear() - d.getFullYear();
  if (ref < new Date(ref.getFullYear(), d.getMonth(), d.getDate())) age--;
  return Math.max(1, Math.min(6, age - 5));
}

function Row({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 6, paddingRight: 16 }}>
      {children}
    </ScrollView>
  );
}

function ChallengeCard({ c, meId }: { c: StudyChallenge; meId: string }) {
  const { theme } = useTheme();
  const incoming = c.to.id === meId;
  const friend = incoming ? c.from : c.to;
  const pendingMine = incoming && c.toScore === null && c.status === 'pending';
  const mine = incoming ? c.toScore : c.fromScore;
  const theirs = incoming ? c.fromScore : c.toScore;
  const done = mine !== null && theirs !== null;
  const result = done ? (mine! > theirs! ? '🏆 ¡Ganaste!' : mine === theirs ? '🤝 Empate' : '💪 Revancha') : null;
  return (
    <Card lift={3} tint={pendingMine ? palette.sunshine : undefined} style={{ width: 270 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar uri={friend.avatarUrl} name={friend.displayName} size={44} />
        <View style={{ flex: 1 }}>
          <Text variant="bodyBold" color={pendingMine ? palette.ink : undefined} numberOfLines={1}>
            {pendingMine ? `${friend.displayName} te reta` : `Reto con ${friend.displayName}`}
          </Text>
          <Text variant="small" color={pendingMine ? palette.ink : theme.colors.textMuted} numberOfLines={1}>
            {c.pack.theme?.emoji} {c.pack.title}
          </Text>
        </View>
      </View>
      <View style={{ marginTop: 10, gap: 8 }}>
        {pendingMine ? (
          <>
            <Text variant="small" color={palette.ink}>
              Su puntaje: {c.fromScore !== null ? formatNumber(c.fromScore) : '—'} pts. ¿Lo superas?
            </Text>
            <Button
              label="¡Aceptar reto!"
              icon={Swords}
              size="sm"
              onPress={() =>
                router.push({
                  pathname: '/app/learn/play/[packId]/[game]',
                  params: { packId: c.pack.id, game: 'trivia', challengeId: c.id, ids: c.questionIds.join(','), fromScore: String(c.fromScore ?? ''), fromName: friend.displayName },
                })
              }
            />
          </>
        ) : (
          <Text variant="small" muted>
            {done ? `${result} · ${formatNumber(mine!)} vs ${formatNumber(theirs!)}` : c.status === 'expired' ? 'El reto venció' : `Esperando a ${friend.displayName}… (${formatNumber(mine ?? 0)} pts)`}
          </Text>
        )}
      </View>
    </Card>
  );
}

export default function Learn() {
  const { theme } = useTheme();
  const qc = useQueryClient();
  const { width } = useWindowDimensions();
  const me = useMe();
  // `?subject=matematicas` comes from "Repasar jugando" (school homework check).
  const { subject: subjectParam } = useLocalSearchParams<{ subject?: string }>();
  const [subject, setSubject] = useState<Subject | ''>(() => (SUBJECTS.some((s) => s.id === subjectParam) ? (subjectParam as Subject) : ''));
  useEffect(() => {
    if (subjectParam && SUBJECTS.some((s) => s.id === subjectParam)) setSubject(subjectParam as Subject);
  }, [subjectParam]);
  const [grade, setGradeState] = useState<number | null>(null);
  // adults can play too (to see what their kids play): school packs and challenges are each kid's own
  const isKid = me.data?.role === 'child';
  const packs = useKidPacks(isKid);
  const downloads = useDownloads();
  const local = useLocalProgress();
  const challenges = useChallenges(isKid);
  useFlushResults(isKid);

  useEffect(() => {
    getGrade().then((g) => setGradeState(g ?? gradeFromBirthday(me.data?.birthday)));
  }, [me.data?.birthday]);

  const chooseGrade = (g: number) => {
    setGradeState(g);
    setGrade(g);
  };

  const cardW = width < 600 ? Math.min(230, Math.floor((width - 32 - 14) / 2)) : 230;
  const offline = packs.isError && isOfflineError(packs.error);
  const downloadedIds = new Set((downloads.data ?? []).map((d) => d.summary.id));
  const localProgress = local.data ?? {};

  // school packs: server list, or the downloaded copies when there's no connection
  const school: StudyPackSummary[] = useMemo(() => {
    const list = packs.data ?? (packs.isError ? (downloads.data ?? []).map((d) => d.summary) : []);
    return list.filter((p) => !subject || p.subject === subject);
  }, [packs.data, packs.isError, downloads.data, subject]);

  const practice = useMemo(() => (grade ? builtinCatalog(grade, subject || null) : []), [grade, subject]);
  const practiceBySubject = SUBJECTS.filter((s) => s.id !== 'otro' && (!subject || s.id === subject)).map((s) => ({ s, items: practice.filter((p) => p.subject === s.id) }));
  const meId = me.data?.id ?? '';
  const chall = (challenges.data ?? []).filter((c) => c.status !== 'expired' || c.to.id === meId).slice(0, 12);
  const pendingCount = chall.filter((c) => c.to.id === meId && c.toScore === null && c.status === 'pending').length;

  const open = (id: string) => router.push({ pathname: '/app/learn/[packId]', params: { packId: id } });
  // new games: which built-in packs (this grade / subject) can feed each one
  const [pickFor, setPickFor] = useState<GameId | null>(null);
  const compatible = useMemo(() => {
    if (!pickFor) return [];
    return practice.filter((p) => {
      const full = getBuiltinPack(p.id);
      return !!full && availableGames(full).includes(pickFor);
    });
  }, [pickFor, practice]);
  const showcase = NEW_GAMES.filter((g) => !GAMES[g].subject || !subject || GAMES[g].subject === subject);

  return (
    <Screen
      title="Aprender"
      subtitle="Repasa jugando 🧠"
      maxWidth={1180}
      refreshing={packs.isRefetching}
      onRefresh={() => qc.invalidateQueries({ queryKey: learnKeys.all })}
    >
      <SubjectChips value={subject} onChange={setSubject} />

      {offline && (
        <Card tint={theme.colors.notice} lift={0}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <WifiOff size={22} color={theme.colors.text} />
            <Text style={{ flex: 1 }}>Estás sin internet. Puedes jugar lo descargado 📥 y todo lo de “Para practicar”.</Text>
          </View>
        </Card>
      )}

      {!!chall.length && (
        <View style={{ gap: 4 }}>
          <SectionTitle title={`Retos de amigos${pendingCount ? ` (${pendingCount})` : ''}`} subtitle="Mismas preguntas, ¿quién saca más puntos?" />
          <Row>
            {chall.map((c, i) => (
              <Animated.View key={c.id} entering={FadeInRight.delay(Math.min(i, 6) * 50)}>
                <ChallengeCard c={c} meId={meId} />
              </Animated.View>
            ))}
          </Row>
        </View>
      )}

      {!!grade && !!showcase.length && (
        <View style={{ gap: 4 }}>
          <SectionTitle title="¡Juegos nuevos! ✨" subtitle="Elige un juego y luego con qué quieres repasar" />
          <Row>
            {showcase.map((g, i) => (
              <Animated.View key={g} entering={FadeInRight.delay(Math.min(i, 8) * 40)}>
                <GameTile id={g} onPress={() => setPickFor(g)} />
              </Animated.View>
            ))}
          </Row>
        </View>
      )}

      <Card lift={0} tint={theme.colors.surfaceAlt}>
        <View style={{ gap: 8 }}>
          <Text variant="h3">⏱️ Velocidad de los juegos</Text>
          <PacePicker />
        </View>
      </Card>

      {isKid && (<View style={{ gap: 8 }}>
        <SectionTitle title="De tu colegio" subtitle="Juegos hechos con el material que subieron tus papás" />
        {packs.isLoading ? (
          <Row>
            {Array.from({ length: 3 }, (_, i) => (
              <Skeleton key={i} width={cardW} height={170} radius={radius.lg} />
            ))}
          </Row>
        ) : !school.length ? (
          <Card lift={0} tint={theme.colors.surfaceAlt}>
            <EmptyState
              emoji="📚"
              title={offline ? 'Nada descargado' : 'Aún no hay material'}
              message={offline ? 'Cuando tengas internet, entra a un juego y toca “Descargar” para jugarlo sin conexión.' : 'Cuando tus papás suban fotos de tus libros o guías, aquí aparecerán juegos para repasar.'}
            />
          </Card>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {school.map((p, i) => (
              <Animated.View key={p.id} entering={FadeInDown.delay(Math.min(i, 10) * 50)}>
                <PackCard pack={p} width={cardW} progress={mergeProgress(p.myProgress, localProgress[p.id])} downloaded={downloadedIds.has(p.id)} onPress={() => open(p.id)} />
              </Animated.View>
            ))}
          </View>
        )}
      </View>)}

      <View style={{ gap: 8 }}>
        <SectionTitle title="Para practicar" subtitle="Funciona sin internet, elige tu curso" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {GRADES.map((g) => (
            <Chip key={g} label={gradeLabel(g)} selected={grade === g} onPress={() => chooseGrade(g)} />
          ))}
        </ScrollView>
        {!grade ? (
          <Skeleton width={cardW} height={170} radius={radius.lg} />
        ) : (
          practiceBySubject.map(({ s, items }) =>
            items.length ? (
              <View key={s.id} style={{ gap: 2 }}>
                <Text variant="h3">
                  {s.emoji} {s.label}
                </Text>
                <Row>
                  {items.map((p, i) => (
                    <Animated.View key={p.id} entering={FadeInRight.delay(Math.min(i, 8) * 40)}>
                      <PackCard pack={p} width={cardW} progress={localProgress[p.id]} onPress={() => open(p.id)} badge={p.kind === 'book' ? '📖 CUENTO' : undefined} />
                    </Animated.View>
                  ))}
                </Row>
              </View>
            ) : null,
          )
        )}
      </View>
      <AppModal visible={!!pickFor} onClose={() => setPickFor(null)} title={pickFor ? `${GAMES[pickFor].emoji} ${GAMES[pickFor].title}` : ''} subtitle="¿Con qué quieres jugar?" maxWidth={520}>
        {!compatible.length ? (
          <EmptyState emoji="🧩" title="No hay material para este juego" message={grade ? `Prueba con otro curso u otra materia. Estás en ${gradeLabel(grade)}.` : undefined} />
        ) : (
          compatible.slice(0, 30).map((p) => (
            <Card
              key={p.id}
              lift={2}
              onPress={() => {
                const g = pickFor!;
                setPickFor(null);
                router.push({ pathname: '/app/learn/play/[packId]/[game]', params: { packId: p.id, game: g } });
              }}
              accessibilityLabel={`Jugar con ${p.title}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
            >
              <Text style={{ fontSize: 28, lineHeight: 34 }}>{p.theme.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="bodyBold" numberOfLines={1}>
                  {p.title}
                </Text>
                <Text variant="small" muted numberOfLines={1}>
                  {SUBJECT_BY_ID[p.subject]?.label ?? ''} · {p.grade}
                </Text>
              </View>
            </Card>
          ))
        )}
      </AppModal>
    </Screen>
  );
}
