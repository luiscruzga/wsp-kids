import { router } from 'expo-router';
import { BookOpen, Home, LayoutGrid, Pause, Play, RotateCcw, X } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';
import Animated, { FadeInDown, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppModal, Button, EmptyState, IconButton, PandiLoader, Segmented, Text, useDialog, useToast } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { ApiError } from '@/lib/api';
import type { StudyPack } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { answerChallenge, canGrow, createChallenge, growPack, learnKeys, usePack, useSaveResult, type SaveStatus } from '../api';
import { isBuiltin } from '../content/builtin';
import { GAMES, availableGames, isGameId, type GameId } from '../games';
import { starsFor, type GameOutcome } from '../logic/pool';
import { newSeed } from '../rng';
import { addSeen, getMissed, getSeen, updateMissed } from '../store';
import { PACE_OPTIONS } from '../pace';
import { usePace } from '../usePace';
import { trackPlay } from '@/features/progress/track';
import { Critter } from '../ui/Critters';
import { Sunburst } from '../ui/effects';
import { learnFx } from '../ui/fx';
import { BigStars, Confetti, Pill } from '../ui/kit';
import AdventureGame from './AdventureGame';
import BoardGame from './BoardGame';
import CookingGame from './CookingGame';
import EscapeGame from './EscapeGame';
import FishingGame from './FishingGame';
import PetGame from './PetGame';
import PictureWordGame from './PictureWordGame';
import RunnerGame from './RunnerGame';
import ShopGame from './ShopGame';
import SnailRaceGame from './SnailRaceGame';
import SpaceGame from './SpaceGame';
import TowersGame from './TowersGame';
import CardsGame from './CardsGame';
import DetectiveGame from './DetectiveGame';
import DuelGame from './DuelGame';
import FillGame from './FillGame';
import HangmanGame from './HangmanGame';
import MemoryGame from './MemoryGame';
import OrderGame from './OrderGame';
import TriviaGame from './TriviaGame';
import type { GameProps } from './types';

const COMPONENTS: Record<GameId, ComponentType<GameProps>> = {
  trivia: TriviaGame,
  adventure: AdventureGame,
  memory: MemoryGame,
  fill: FillGame,
  order: OrderGame,
  hangman: HangmanGame,
  cards: CardsGame,
  duel: DuelGame,
  detective: DetectiveGame,
  runner: RunnerGame,
  fishing: FishingGame,
  space: SpaceGame,
  pet: PetGame,
  towers: TowersGame,
  cooking: CookingGame,
  snails: SnailRaceGame,
  escape: EscapeGame,
  board: BoardGame,
  shop: ShopGame,
  picture: PictureWordGame,
};

/** Below this many unseen questions, the pack is "exhausted" and grows with AI. */
const UNSEEN_MIN = 8;

export interface PlayerParams {
  packId: string;
  game: string;
  /** async challenge: send to this friend when done */
  challengeTo?: string;
  challengeToName?: string;
  /** answering a challenge */
  challengeId?: string;
  ids?: string;
  fromScore?: string;
  fromName?: string;
}

interface Finished {
  outcome: GameOutcome;
  stars: 0 | 1 | 2 | 3;
  save: SaveStatus | 'none' | 'saving';
  challenge?: { kind: 'sent' | 'answered' | 'error'; text: string };
}

/** Sends the async challenge to a friend; returns the line to show on the results screen. */
async function sendChallenge(packId: string, params: PlayerParams, questionIds: string[], score: number): Promise<Finished['challenge']> {
  const name = params.challengeToName;
  try {
    await createChallenge({ packId, toUserId: params.challengeTo!, questionIds, score });
    return { kind: 'sent', text: `¡Reto enviado a ${name ?? 'tu amigo'}! Te avisaremos cuando juegue.` };
  } catch (e) {
    const st = e instanceof ApiError ? e.status : 0;
    return { kind: 'error', text: st === 403 || st === 404 ? `${name ?? 'Tu amigo'} todavía no tiene este juego. ¡Pídele a tus papás que se lo compartan!` : st === 0 ? 'Sin internet: no pudimos enviar el reto. Inténtalo más tarde.' : 'No pudimos enviar el reto esta vez.' };
  }
}

/** Answers a challenge; returns the line to show on the results screen. */
async function replyChallenge(challengeId: string, params: PlayerParams, mine: number): Promise<Finished['challenge']> {
  try {
    await answerChallenge(challengeId, mine);
    const theirs = Number(params.fromScore ?? NaN);
    const name = params.fromName ?? 'tu amigo';
    return Number.isFinite(theirs)
      ? { kind: 'answered', text: mine > theirs ? `¡Le ganaste a ${name}! ${formatNumber(mine)} vs ${formatNumber(theirs)} 🏆` : mine === theirs ? `¡Empate con ${name}! ${formatNumber(mine)} pts 🤝` : `${name} ganó esta vez: ${formatNumber(theirs)} vs ${formatNumber(mine)}. ¡Revancha! 💪` }
      : { kind: 'answered', text: '¡Reto respondido!' };
  } catch (e) {
    return { kind: 'error', text: e instanceof ApiError && e.status === 0 ? 'Sin internet: tu puntaje del reto no se envió.' : 'No pudimos guardar el reto.' };
  }
}

/** Built-in packs: the questions the kid hasn't seen yet go first (plus the ones they missed). */
function unseenFirst(fullPack: StudyPack | undefined, gameId: GameId | null, keep: boolean, seen: string[] | null, missed: string[] | null) {
  if (!fullPack || !gameId || keep || !isBuiltin(fullPack.id) || !seen?.length) return fullPack;
  const old = new Set(seen);
  const again = new Set(missed ?? []);
  const fresh = fullPack.questions.filter((x) => !old.has(x.id) || again.has(x.id));
  if (fresh.length < UNSEEN_MIN) return fullPack;
  const slim = { ...fullPack, questions: fresh, questionCount: fresh.length };
  return availableGames(slim).includes(gameId) ? slim : fullPack;
}

export function Player(params: PlayerParams) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const dialog = useDialog();
  const toast = useToast();
  const me = useMe();
  const pace = usePace();
  const q = usePack(params.packId);
  const saveResult = useSaveResult();
  const [seed, setSeed] = useState(newSeed);
  const [round, setRound] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reading, setReading] = useState(false);
  const [missed, setMissed] = useState<string[] | null>(null);
  const [seen, setSeen] = useState<string[] | null>(null);
  const qc = useQueryClient();
  const growing = useRef(false);
  const [finished, setFinished] = useState<Finished | null>(null);
  const started = useRef(Date.now());
  const ids = params.ids ? params.ids.split(',').filter(Boolean) : undefined;
  const challengeMode = !!params.challengeTo || !!params.challengeId;

  useEffect(() => {
    let alive = true;
    getMissed(params.packId).then((m) => alive && setMissed(m));
    getSeen(params.packId).then((m) => alive && setSeen(m));
    return () => {
      alive = false;
    };
  }, [params.packId, round]);

  const fullPack = q.data?.pack;
  const gameId = isGameId(params.game) ? params.game : null;
  // Built-in packs: play the questions the kid hasn't seen yet first (plus the ones they missed).
  const pack = unseenFirst(fullPack, gameId, !!ids || challengeMode, seen, missed);
  const meta = gameId ? GAMES[gameId] : null;

  const exit = async () => {
    if (!finished && !(await dialog.confirm({ title: '¿Salir del juego?', message: 'Perderás lo que llevas en esta partida.', confirmLabel: 'Salir', cancelLabel: 'Seguir jugando', tone: 'warning' }))) return;
    if (router.canGoBack()) router.back();
    else router.replace({ pathname: '/app/learn/[packId]', params: { packId: params.packId } });
  };

  const onFinish = async (outcome: GameOutcome) => {
    if (!pack || !gameId) return;
    const stars = outcome.stars ?? starsFor(outcome.correct, outcome.total);
    if (stars === 3) learnFx.level();
    else if (stars >= 2) learnFx.win();
    const local = gameId === 'duel' || !!outcome.local;
    setFinished({ outcome, stars, save: local ? 'none' : 'saving' });
    if (local) return;
    const durationSec = Math.round((Date.now() - started.current) / 1000);
    trackPlay({ kind: 'learn', gameId, score: Math.round(outcome.score), correct: outcome.correct, total: outcome.total, durationSec, category: pack.subject }); // progress: XP ×2, challenges
    const right = (outcome.questionIds ?? []).filter((id) => !outcome.missedIds.includes(id));
    updateMissed(pack.id, outcome.missedIds, right).catch(() => {});
    if (fullPack) trackSeen(fullPack, [...(outcome.questionIds ?? []), ...outcome.missedIds]);
    const status = await saveResult(pack.id, { game: gameId, score: Math.round(outcome.score), correct: outcome.correct, total: outcome.total, durationSec, missedIds: outcome.missedIds.length ? outcome.missedIds : undefined }, stars);
    let challenge: Finished['challenge'];
    if (params.challengeTo && outcome.questionIds?.length) challenge = await sendChallenge(pack.id, params, outcome.questionIds, Math.round(outcome.score));
    if (params.challengeId) challenge = await replyChallenge(params.challengeId, params, Math.round(outcome.score));
    setFinished((f) => (f ? { ...f, save: status, challenge } : f));
    if (status === 'queued') toast.show({ title: 'Jugaste sin internet', message: 'Guardaremos tu resultado cuando vuelvas a conectarte.', tone: 'info' });
  };

  /** Remembers what the kid saw; when almost nothing new is left, asks for new AI-made questions (shared library). */
  const trackSeen = (full: StudyPack, shown: string[]) => {
    const own = new Set(full.questions.map((x) => x.id));
    const ids = shown.map((id) => id.replace(/#s$/, '')).filter((id) => own.has(id));
    if (!ids.length) return;
    addSeen(full.id, ids)
      .then((all) => {
        const old = new Set(all);
        const left = full.questions.filter((x) => !old.has(x.id)).length;
        if (left >= UNSEEN_MIN || growing.current || me.data?.role !== 'child' || !canGrow(full.id)) return;
        growing.current = true;
        return growPack(full)
          .then((n) => {
            if (n > 0) {
              qc.invalidateQueries({ queryKey: learnKeys.pack(full.id) });
              toast.show({ title: '¡Preguntas nuevas! 🧠✨', message: `Llegaron ${n} desafíos nuevos para este juego.`, tone: 'success' });
            }
          })
          .catch(() => {})
          .finally(() => {
            growing.current = false;
          });
      })
      .catch(() => {});
  };

  const replay = () => {
    started.current = Date.now();
    setFinished(null);
    setPaused(false);
    setMissed(null);
    setSeed(newSeed());
    setRound((r) => r + 1);
  };

  const header = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
      <IconButton icon={X} label="Salir del juego" size={42} onPress={exit} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyBold" numberOfLines={1}>
          {meta ? `${meta.emoji} ${meta.title}` : 'Aprender'}
        </Text>
        {pack && (
          <Text variant="small" muted numberOfLines={1}>
            {pack.theme.emoji} {pack.title}
          </Text>
        )}
      </View>
      {pack?.kind === 'book' && !!pack.summary && !finished && (
        <IconButton
          icon={BookOpen}
          label="Leer el texto"
          size={42}
          onPress={() => {
            setPaused(true);
            setReading(true);
          }}
        />
      )}
      {!finished && pack && gameId !== 'cards' && <IconButton icon={Pause} label="Pausa" size={42} onPress={() => setPaused(true)} />}
    </View>
  );

  let body: ReactNode;
  if (q.isLoading || missed === null || seen === null || !pace.ready) body = <PandiLoader />;
  else if (!pack || !gameId || !meta) {
    body = <EmptyState emoji="🧩" title="No encontramos este juego" message={q.error instanceof ApiError && q.error.status === 0 ? 'Parece que no hay internet y este material no está descargado.' : 'Puede que ya no esté disponible.'} action={<Button label="Volver a Aprender" icon={Home} onPress={() => router.replace('/app/learn')} />} />;
  } else if (!availableGames(pack).includes(gameId) && !ids) {
    body = <EmptyState emoji="🧩" title="Este juego no calza con este material" message="Prueba otro juego de la lista." action={<Button label="Elegir otro juego" icon={LayoutGrid} onPress={() => router.replace({ pathname: '/app/learn/[packId]', params: { packId: pack.id } })} />} />;
  } else if (finished) {
    const o = finished.outcome;
    body = (
      <Animated.View entering={reduced ? undefined : FadeInDown.springify().damping(15).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 14, paddingTop: 8 }}>
        {finished.stars >= 2 && <Sunburst size={340} color={finished.stars === 3 ? palette.sunshine : palette.mint} style={{ position: 'absolute', top: -60 }} />}
        {meta?.character && <Critter id={meta.character} mood={finished.stars >= 2 ? 'party' : finished.stars === 1 ? 'happy' : 'think'} size={96} react={round + 1} />}
        <BigStars value={finished.stars} />
        <Text variant="h1" center>
          {o.headline ?? (finished.stars === 3 ? '¡Increíble! 🌟' : finished.stars === 2 ? '¡Muy bien! 🎉' : finished.stars === 1 ? '¡Buen intento! 💪' : '¡A seguir practicando! 🌱')}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
          <Pill color={palette.mint}>
            <Text variant="bodyBold" color={palette.ink}>
              {formatNumber(Math.round(o.score))} pts
            </Text>
          </Pill>
          {gameId !== 'duel' && !o.local && (
            <Pill color={palette.sky}>
              <Text variant="bodyBold" color={palette.ink}>
                ✅ {o.correct}/{o.total}
              </Text>
            </Pill>
          )}
          {!!o.coins && (
            <Pill color={palette.sunshine}>
              <Text variant="bodyBold" color={palette.ink}>
                🪙 +{o.coins}
              </Text>
            </Pill>
          )}
        </View>
        {finished.challenge && (
          <View style={{ padding: 12, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: finished.challenge.kind === 'error' ? theme.colors.notice : palette.sunshine, maxWidth: 480 }}>
            <Text variant="bodyBold" color={palette.ink} center>
              {finished.challenge.text}
            </Text>
          </View>
        )}
        <Text variant="small" muted center>
          {finished.save === 'saving'
            ? 'Guardando…'
            : finished.save === 'saved'
              ? 'Resultado guardado ✔️'
              : finished.save === 'queued'
                ? 'Se guardará cuando vuelvas a tener internet 📶'
                : finished.save === 'local' || isBuiltin(pack.id)
                  ? 'Guardado en este dispositivo'
                  : ''}
        </Text>
        {o.missedIds.length > 0 && gameId !== 'cards' && (
          <Text variant="small" muted center style={{ maxWidth: 420 }}>
            Las preguntas que fallaste volverán más seguido para que las practiques.
          </Text>
        )}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
          {!challengeMode && <Button label="Jugar otra vez" icon={RotateCcw} size="lg" onPress={replay} />}
          <Button label="Otro juego" icon={LayoutGrid} size="lg" variant="secondary" onPress={() => router.replace({ pathname: '/app/learn/[packId]', params: { packId: pack.id } })} />
        </View>
      </Animated.View>
    );
  } else {
    const Game = COMPONENTS[gameId];
    body = <Game key={`${round}-${seed}`} pack={pack} seed={seed} paused={paused} missed={missed} ids={ids} challenge={challengeMode} onFinish={onFinish} pace={pace.pace} me={me.data ? { avatarUrl: me.data.avatarUrl, displayName: me.data.displayName } : null} />;
  }

  const fullBleed = gameId === 'duel' && !finished && !!pack;

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top }}>
      {header}
      {fullBleed ? (
        <View style={{ flex: 1, paddingHorizontal: 10, paddingBottom: insets.bottom + 10 }}>{body}</View>
      ) : (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 32 }} keyboardShouldPersistTaps="handled">
          <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>{body}</View>
        </ScrollView>
      )}
      {finished && finished.stars >= 2 && <Confetti key={round} width={width} height={height} />}
      <AppModal
        visible={paused && !reading}
        onClose={() => setPaused(false)}
        title="Pausa ⏸️"
        subtitle="Tómate un respiro. El tiempo está detenido."
        maxWidth={380}
      >
        <Text variant="bodyBold">Velocidad</Text>
        <Segmented value={pace.id} onChange={(v) => pace.set(v)} options={PACE_OPTIONS.map((p) => ({ value: p.value, label: `${p.emoji} ${p.label}` }))} />
        <Text variant="small" muted>
          {PACE_OPTIONS.find((p) => p.value === pace.id)?.blurb}. Se aplica desde la próxima pregunta o partida.
        </Text>
        <Button label="Seguir jugando" icon={Play} size="lg" onPress={() => setPaused(false)} />
        <Button
          label="Salir"
          icon={X}
          variant="secondary"
          onPress={() => {
            setPaused(false);
            if (router.canGoBack()) router.back();
            else router.replace('/app/learn');
          }}
        />
      </AppModal>
      <AppModal
        visible={reading}
        onClose={() => {
          setReading(false);
          setPaused(false);
        }}
        title={pack?.title}
        maxWidth={640}
      >
        <Text style={{ lineHeight: 26 }}>{pack?.summary}</Text>
        <Button
          label="Volver al juego"
          icon={Play}
          onPress={() => {
            setReading(false);
            setPaused(false);
          }}
        />
      </AppModal>
    </View>
  );
}
