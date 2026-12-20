import { router, useLocalSearchParams } from 'expo-router';
import { BookOpen, CheckCircle2, Download, Swords, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AppModal, Avatar, Button, Card, EmptyState, Screen, SkeletonCard, SkeletonList, Text, useToast } from '@/components/ui';
import { useFriends } from '@/hooks/queries';
import { ApiError, errorMessage } from '@/lib/api';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useDownloadActions, useDownloads, useKidPacks, useLocalProgress, usePack } from '@/features/learn/api';
import { isBuiltin } from '@/features/learn/content/builtin';
import { availableGames, GAMES, type GameId } from '@/features/learn/games';
import { mergeProgress } from '@/features/learn/store';
import { subjectMeta } from '@/features/learn/subjects';
import { Stars } from '@/features/learn/ui/kit';

function FriendPicker({ visible, onClose, packId }: { visible: boolean; onClose: () => void; packId: string }) {
  const friends = useFriends();
  return (
    <AppModal visible={visible} onClose={onClose} title="Retar a un amigo" subtitle="Juegas 10 preguntas y tu amigo recibe las mismas. ¡Gana quien saque más puntos!" maxWidth={440}>
      {friends.isLoading ? (
        <SkeletonList count={3} />
      ) : !friends.data?.length ? (
        <EmptyState emoji="🤝" title="Aún no tienes amigos en Pandi" message="Agrega amigos para poder retarlos." />
      ) : (
        friends.data.map((f) => (
          <Pressable
            key={f.user.id}
            accessibilityRole="button"
            accessibilityLabel={`Retar a ${f.user.displayName}`}
            onPress={() => {
              onClose();
              router.push({ pathname: '/app/learn/play/[packId]/[game]', params: { packId, game: 'trivia', challengeTo: f.user.id, challengeToName: f.user.displayName } });
            }}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: radius.md, opacity: pressed ? 0.7 : 1 })}
          >
            <Avatar uri={f.user.avatarUrl} name={f.user.displayName} size={42} />
            <Text variant="bodyBold" style={{ flex: 1 }}>
              {f.user.displayName}
            </Text>
            <Swords size={20} color={palette.tangerine} />
          </Pressable>
        ))
      )}
    </AppModal>
  );
}

export default function PackScreen() {
  const { packId } = useLocalSearchParams<{ packId: string }>();
  const id = String(packId ?? '');
  const { theme } = useTheme();
  const { width } = useWindowDimensions();
  const toast = useToast();
  const q = usePack(id);
  const downloads = useDownloads();
  const local = useLocalProgress();
  const kidPacks = useKidPacks(!isBuiltin(id));
  const { download, remove } = useDownloadActions();
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const [challenge, setChallenge] = useState(false);
  const [allVocab, setAllVocab] = useState(false);

  const pack = q.data?.pack;
  if (q.isLoading) {
    return (
      <Screen back="/app/learn" title="Cargando…" maxWidth={900}>
        <SkeletonCard height={180} />
        <SkeletonCard height={260} />
      </Screen>
    );
  }
  if (!pack) {
    const offline = q.error instanceof ApiError && q.error.status === 0;
    return (
      <Screen back="/app/learn" title="Aprender" maxWidth={900}>
        <EmptyState emoji={offline ? '📶' : '🧩'} title={offline ? 'Sin internet' : 'No encontramos este material'} message={offline ? 'Este material no está descargado. Conéctate para jugarlo.' : 'Puede que tus papás lo hayan quitado.'} />
      </Screen>
    );
  }

  const meta = subjectMeta(pack.subject);
  const builtin = isBuiltin(pack.id);
  const downloaded = (downloads.data ?? []).some((d) => d.summary.id === pack.id);
  const progress = mergeProgress(local.data?.[pack.id], kidPacks.data?.find((p) => p.id === pack.id)?.myProgress);
  const games = availableGames(pack);
  const cols = width >= 900 ? 3 : width >= 560 ? 2 : 1;
  const gameW = cols === 1 ? undefined : `${100 / cols - 2}%`;
  const vocab = allVocab ? pack.vocabulary : pack.vocabulary.slice(0, 8);
  const play = (g: GameId) => router.push({ pathname: '/app/learn/play/[packId]/[game]', params: { packId: pack.id, game: g } });

  const toggleDownload = async () => {
    setBusy(true);
    try {
      if (downloaded) {
        await remove(pack.id);
        toast.success('Quitado de este dispositivo');
      } else {
        await download(pack);
        toast.success('¡Descargado! 📥', 'Ahora puedes jugarlo sin internet.');
      }
    } catch (e) {
      toast.error('No se pudo descargar', errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen back="/app/learn" title={pack.title} subtitle={`${meta.emoji} ${meta.label}${pack.grade ? ` · ${pack.grade}` : ''}`} maxWidth={900}>
      {q.data?.fromCache && (
        <Card tint={theme.colors.notice} lift={0}>
          <Text variant="small">📥 Sin internet: usando la copia descargada.</Text>
        </Card>
      )}
      <Card padded={false} lift={4} style={{ overflow: 'hidden' }}>
        <View style={{ backgroundColor: pack.theme.color || meta.color, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: 2, borderColor: theme.colors.border }}>
          <Text style={{ fontSize: 56, lineHeight: 66 }}>{pack.theme.emoji || meta.emoji}</Text>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="h2" color={palette.ink}>
              {pack.theme.world ?? pack.title}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Stars value={progress?.stars ?? 0} size={18} />
              <Text variant="small" color={palette.ink}>
                {pack.questionCount} preguntas{pack.vocabulary.length ? ` · ${pack.vocabulary.length} palabras` : ''}
              </Text>
            </View>
          </View>
        </View>
        <View style={{ padding: 16, gap: 12 }}>
          {!!pack.summary && pack.kind !== 'book' && <Text>{pack.summary}</Text>}
          {pack.kind === 'book' && !!pack.summary && <Button label="Leer el texto" icon={BookOpen} variant="secondary" onPress={() => setReading(true)} />}
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {!builtin && <Button label={downloaded ? 'Descargado' : 'Descargar para jugar sin internet'} icon={downloaded ? CheckCircle2 : Download} variant={downloaded ? 'mint' : 'secondary'} size="sm" loading={busy} onPress={toggleDownload} />}
            {!builtin && downloaded && <Button label="Quitar" icon={Trash2} variant="ghost" size="sm" onPress={toggleDownload} />}
            {!builtin && games.includes('trivia') && !q.data?.fromCache && <Button label="Retar a un amigo" icon={Swords} variant="sunshine" size="sm" onPress={() => setChallenge(true)} />}
          </View>
          {builtin && (
            <Text variant="small" muted>
              ✈️ Este juego viene incluido en Pandi y funciona sin internet.
            </Text>
          )}
        </View>
      </Card>

      <Text variant="h2">Elige un juego</Text>
      {!games.length ? (
        <EmptyState emoji="🧩" title="Este material aún no tiene juegos" message="Pídele a tus papás que revisen el material." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {games.map((g, i) => {
            const m = GAMES[g];
            return (
              <Animated.View key={g} entering={FadeInDown.delay(i * 50)} style={{ width: gameW as any, flexGrow: cols === 1 ? 1 : 0 }}>
                <Card lift={3} onPress={() => play(g)} accessibilityLabel={`Jugar ${m.title}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ width: 54, height: 54, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: m.color, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 28, lineHeight: 34 }}>{m.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyBold">{m.title}</Text>
                    <Text variant="small" muted>
                      {m.blurb}
                    </Text>
                  </View>
                </Card>
              </Animated.View>
            );
          })}
        </View>
      )}

      {!!pack.vocabulary.length && (
        <>
          <Text variant="h2">Palabras para aprender</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {vocab.map((v, i) => (
              <View key={`${v.term}-${i}`} style={{ minWidth: 150, flexGrow: 1, flexBasis: 200, padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, gap: 2 }}>
                <Text variant="bodyBold">{v.term}</Text>
                <Text variant="small" muted>
                  {v.meaning}
                </Text>
              </View>
            ))}
          </View>
          {pack.vocabulary.length > 8 && <Button label={allVocab ? 'Ver menos' : `Ver las ${pack.vocabulary.length} palabras`} variant="ghost" size="sm" onPress={() => setAllVocab((v) => !v)} />}
        </>
      )}

      <AppModal visible={reading} onClose={() => setReading(false)} title={pack.title} maxWidth={640}>
        <Text style={{ lineHeight: 26 }}>{pack.summary}</Text>
      </AppModal>
      {!builtin && <FriendPicker visible={challenge} onClose={() => setChallenge(false)} packId={pack.id} />}
    </Screen>
  );
}
