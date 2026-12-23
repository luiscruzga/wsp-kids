/**
 * "Trivia del colegio" stage: question card, answer buttons on every kid's device, reveal with the
 * explanation, live scoreboard and a podium at the end.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Avatar, Button, Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { formatNumber } from '@/lib/format';
import { palette, radius } from '@/theme/tokens';
import type { ColeData } from '../logic/cole';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { Confetti, haptic, nameOf, type PeopleMap } from './common';

const MUTED = '#A49DBB';
const LETTERS = 'ABCD';

export function ColeStage({ api, session, people, width }: { api: CallGameApi; session: GameSession; people: PeopleMap; width: number }) {
  const d = session.data as ColeData;
  if (session.over) return <Podium api={api} session={session} people={people} width={width} />;
  return <Question api={api} session={session} people={people} d={d} />;
}

function Question({ api, session, people, d }: { api: CallGameApi; session: GameSession; people: PeopleMap; d: ColeData }) {
  const reducedMotion = useReducedMotion();
  const mine = api.me ? d.answers[api.me] : undefined;
  const reveal = d.phase === 'reveal' ? d.reveal : null;
  const canAnswer = !api.readOnly && api.isPlayer && !mine && d.phase === 'q';
  const answered = session.players.filter((p) => d.answers[p]).length;
  const tf = d.q.kind === 'tf';

  // sound + haptic when the reveal lands
  const seen = useRef<string | null>(null);
  useEffect(() => {
    const key = `${d.idx}:${d.phase}`;
    if (d.phase !== 'reveal' || seen.current === key) return;
    seen.current = key;
    if (!mine) return;
    if (mine.ok) {
      fx.good();
      haptic('success');
    } else {
      fx.bad();
      haptic('warning');
    }
  }, [d.idx, d.phase, mine]);

  const scoreboard = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 6, flexGrow: 1, justifyContent: 'center' }}>
      <Animated.View key={d.idx} entering={reducedMotion ? undefined : ZoomIn.springify().damping(14).stiffness(220).mass(1)} style={{ alignSelf: 'center', width: '100%', maxWidth: 640, padding: 16, gap: 6, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
        <Text variant="tiny" color={palette.ink2}>
          {d.pack.emoji} {d.pack.title.toUpperCase()} · {d.q.topic ?? d.pack.grade}
        </Text>
        <Text variant="h2" color={palette.ink}>
          {d.q.prompt}
        </Text>
      </Animated.View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', maxWidth: 640, alignSelf: 'center' }}>
        {d.q.options.map((o, i) => {
          const picked = mine?.a === i;
          const right = !!reveal && i === reveal.answer;
          const wrong = !!reveal && picked && !right;
          const bg = right ? palette.mint : wrong ? palette.danger : picked ? palette.sky : palette.night3;
          const dark = right || wrong || picked;
          const label = tf ? `${i === 0 ? '✅' : '❌'} ${o}` : `${LETTERS[i]}. ${o}`;
          return (
            <Animated.View key={`${d.idx}-${i}`} entering={reducedMotion ? undefined : FadeInDown.delay(60 * i)} style={{ flexGrow: 1, flexBasis: tf ? '40%' : '45%' }}>
              <Pressable
                disabled={!canAnswer}
                onPress={() => {
                  haptic();
                  fx.tap();
                  api.act({ type: 'answer', i });
                }}
                accessibilityRole="button"
                accessibilityLabel={o}
                accessibilityState={{ disabled: !canAnswer, selected: picked }}
                style={({ pressed }) => ({
                  minHeight: tf ? 64 : 52,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: radius.md,
                  borderWidth: 2,
                  borderColor: palette.ink,
                  backgroundColor: bg,
                  justifyContent: 'center',
                  boxShadow: pressed ? undefined : `3px 3px 0px ${palette.ink}`,
                  transform: [{ translateY: pressed ? 2 : 0 }],
                  opacity: reveal && !right && !picked ? 0.5 : 1,
                })}
              >
                <Text variant={tf ? 'h3' : 'bodyBold'} color={dark ? palette.ink : palette.moon} center>
                  {label}
                </Text>
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      {reveal ? (
        <Animated.View entering={FadeIn} style={{ alignSelf: 'center', width: '100%', maxWidth: 640, gap: 8, alignItems: 'center' }}>
          <Text variant="h3" color={mine?.ok ? palette.mint : palette.sunshine} center>
            {!api.isPlayer ? `Era: ${d.q.options[reveal.answer]}` : mine?.ok ? `¡Correcto! +${formatNumber(mine.pts ?? 0)} ⭐` : mine ? `Casi… era "${d.q.options[reveal.answer]}"` : `Se acabó el tiempo ⏰ Era "${d.q.options[reveal.answer]}"`}
          </Text>
          {reveal.explanation ? (
            <View style={{ padding: 10, borderRadius: radius.md, backgroundColor: palette.night3, borderWidth: 2, borderColor: palette.ink2 }}>
              <Text variant="small" color={palette.moon}>
                💡 {reveal.explanation}
              </Text>
            </View>
          ) : null}
          {api.isHost && <Button label={d.idx + 1 >= d.total ? 'Ver el podio 🏆' : 'Siguiente ➡️'} size="sm" variant="primary" onPress={() => api.act({ type: 'next' })} />}
        </Animated.View>
      ) : (
        <Text variant="small" color={MUTED} center>
          {mine ? '¡Listo! Esperando a los demás… ⏳' : api.isPlayer ? 'Toca tu respuesta 👆' : '👀 Mirando la trivia'} · Respondieron {answered} de {session.players.length}
        </Text>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center', alignItems: 'center' }}>
        {scoreboard.map((p, i) => {
          const a = d.answers[p];
          const mark = reveal ? (a?.ok ? '✅' : '❌') : a ? '✔️' : '…';
          return (
            <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: i === 0 && (session.scores[p] ?? 0) > 0 ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}>
              <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={22} />
              <Text variant="tiny" color={i === 0 && (session.scores[p] ?? 0) > 0 ? palette.ink : palette.moon}>
                {formatNumber(session.scores[p] ?? 0)} {mark}
              </Text>
            </View>
          );
        })}
      </View>
      {!api.isPlayer && !api.readOnly && <Button label="🙋 Unirme a la trivia" size="sm" variant="mint" onPress={api.join} style={{ alignSelf: 'center' }} />}
    </ScrollView>
  );
}

const PODIUM_H = [120, 88, 64];
const PODIUM_BG = [palette.sunshine, palette.sky, palette.bubblegum];

function Podium({ api, session, people, width }: { api: CallGameApi; session: GameSession; people: PeopleMap; width: number }) {
  const d = session.data as ColeData;
  const ranked = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));
  const top = ranked.slice(0, 3);
  // 2nd · 1st · 3rd
  const order = [top[1], top[0], top[2]].map((id) => (id ? { id, place: top.indexOf(id) } : null));
  const [h, setH] = useState(0);
  const iWon = !!api.me && session.winners.includes(api.me);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Text variant="h2" color={palette.sunshine} center>
        {iWon ? '¡Ganaste la trivia! 🥳' : session.winners.length ? `¡${session.winners.map((w) => nameOf(people, w)).join(' y ')} gana la trivia!` : '¡Buen repaso, pandilla! 📚'}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        {order.map((x, k) =>
          x ? (
            <Animated.View key={x.id} entering={ZoomIn.delay(200 + (2 - x.place) * 250).springify()} style={{ alignItems: 'center', gap: 4, width: 96 }}>
              <Avatar uri={people[x.id]?.avatarUrl} name={people[x.id]?.name ?? x.id} size={x.place === 0 ? 54 : 42} ring={x.place === 0 ? palette.sunshine : undefined} />
              <Text variant="small" color={palette.moon} numberOfLines={1}>
                {nameOf(people, x.id)}
              </Text>
              <View style={{ width: '100%', height: PODIUM_H[x.place], borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: PODIUM_BG[x.place], alignItems: 'center', paddingTop: 6, gap: 2 }}>
                <RNText style={{ fontSize: 26 }}>{['🥇', '🥈', '🥉'][x.place]}</RNText>
                <Text variant="bodyBold" color={palette.ink}>
                  {formatNumber(session.scores[x.id] ?? 0)}
                </Text>
                <Text variant="tiny" color={palette.ink}>
                  {d.right[x.id] ?? 0}/{d.total} ✅
                </Text>
              </View>
            </Animated.View>
          ) : (
            <View key={`empty-${k}`} style={{ width: 0 }} />
          ),
        )}
      </View>
      {ranked.length > 3 && (
        <Text variant="small" color={MUTED} center>
          {ranked
            .slice(3)
            .map((p, i) => `${i + 4}° ${nameOf(people, p)} (${formatNumber(session.scores[p] ?? 0)})`)
            .join(' · ')}
        </Text>
      )}
      {api.isHost ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {api.canRestart && <Button label="Revancha 🔁" size="sm" variant="primary" onPress={api.restart} />}
          <Button label="Terminar" size="sm" variant="secondary" onPress={api.end} />
        </View>
      ) : (
        <Text variant="small" color={MUTED}>
          Esperando a {nameOf(people, session.host)}… ⏳
        </Text>
      )}
      {h > 0 && <Confetti key={session.sid} width={width - 24} height={h} />}
    </View>
  );
}
