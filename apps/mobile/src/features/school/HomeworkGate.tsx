/**
 * "¿Ya estudiaste?" before playing. Single entry point for every game start:
 * - `<HomeworkGate game="Gato">…</HomeworkGate>` wraps a game screen (Arcade).
 * - `const gate = useHomeworkGate(); gate.guard(() => start(), 'Roblox')` + render `gate.element` (external games, call games).
 * Learning (Aprender) is never gated. Only kids are asked; on network errors the kid can play (fail open).
 */
import { useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { ArrowLeft, BookOpen, Gamepad2, HandHeart } from 'lucide-react-native';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, PandiLoader, Text, useToast } from '@/components/ui';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { useMe } from '@/hooks/queries';
import { ApiError, errorMessage, get } from '@/lib/api';
import type { DutyAnswer, SchoolDuty, SchoolKidStatus } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { schoolKeys, useSchoolCheck, useSchoolStatus } from './api';
import { dutyQuestion, dutyTitle, KIND_META, whenLabel } from './text';

function DutyQuestion({ duty, today, answer, onAnswer, index }: { duty: SchoolDuty; today: string; answer: DutyAnswer | undefined; onAnswer: (a: DutyAnswer) => void; index: number }) {
  const meta = KIND_META[duty.kind];
  const q = dutyQuestion(duty.kind);
  return (
    <Animated.View entering={FadeInDown.delay(80 + index * 70).springify()}>
      <Card tint={meta.color} lift={4}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Text style={{ fontSize: 34, lineHeight: 42 }}>{meta.emoji}</Text>
            <View style={{ flex: 1 }}>
              <Text variant="h3" color={palette.ink}>
                {dutyTitle(duty)}
              </Text>
              <Text variant="small" color={palette.ink2}>
                {whenLabel(duty.dueOn, today)}
              </Text>
            </View>
          </View>
          <Text variant="bodyBold" color={palette.ink}>
            {q.question}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label={answer === 'done' ? `✅ ${q.yes}` : q.yes} variant={answer === 'done' ? 'mint' : 'secondary'} size="md" onPress={() => onAnswer('done')} accessibilityLabel={`${q.yes} ${dutyTitle(duty)}`} />
            <Button label="Todavía no" variant={answer === 'not_yet' ? 'sunshine' : 'ghost'} size="md" onPress={() => onAnswer('not_yet')} accessibilityLabel={`Todavía no: ${dutyTitle(duty)}`} />
          </View>
        </View>
      </Card>
    </Animated.View>
  );
}

/** Full-screen check. Reads the live status (polls while a permission request is pending). */
export function HomeworkCheck({ game, onPass, onCancel }: { game?: string; onPass: () => void; onCancel: () => void }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const st = useSchoolStatus();
  const check = useSchoolCheck();
  const status = st.data;
  const [answers, setAnswers] = useState<Record<string, DutyAnswer>>(() => Object.fromEntries((status?.gate ?? []).filter((d) => d.answerToday).map((d) => [d.key, d.answerToday!])));
  const waiting = !!status?.pendingRequest && !status.approvedToday;

  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => void st.refetch(), 8_000);
    return () => clearInterval(t);
  }, [waiting, st]);

  if (!status) return <PandiLoader fullscreen />;
  const gate = status.gate;
  const allAnswered = gate.every((d) => answers[d.key]);
  const missing = gate.filter((d) => answers[d.key] !== 'done');
  const canPlay = status.mode === 'remind' || missing.length === 0 || status.approvedToday;
  const list = gate.map((d) => ({ key: d.key, answer: answers[d.key]! })).filter((a) => a.answer);

  const play = () => {
    // Fire and forget: the kid already confirmed; the server saves it and notifies the parents.
    check.mutate({ game, answers: list }, { onError: (e) => toast.error('No pudimos avisar a tus papás', errorMessage(e)) });
    onPass();
  };
  const study = () => {
    const subject = missing.find((d) => d.pandiSubject)?.pandiSubject;
    check.mutate({ game, answers: list });
    onCancel();
    router.push((subject ? `/app/learn?subject=${subject}` : '/app/learn') as Href);
  };
  const ask = () =>
    check.mutate(
      { game, answers: list, request: true },
      {
        onSuccess: () => toast.success('¡Listo! Les avisamos a tus papás 📨'),
        onError: (e) => (e instanceof ApiError && e.code === 'already_pending' ? void st.refetch() : toast.error('No se pudo enviar', errorMessage(e))),
      },
    );

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, paddingHorizontal: 16, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 640, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Button label="Volver" icon={ArrowLeft} variant="ghost" size="sm" onPress={onCancel} />
          </View>
          <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center', gap: 4 }}>
            <Text style={{ fontSize: 64, lineHeight: 76 }}>🐼📚</Text>
            <Text variant="h1" center>
              ¡Antes de jugar{game ? ` ${game}` : ''}!
            </Text>
            <Text center muted>
              Revisemos tus deberes del colegio. Responde con la verdad 💛
            </Text>
          </Animated.View>

          {waiting ? (
            <Animated.View entering={FadeInDown.springify()}>
              <Card tint={palette.sky}>
                <View style={{ gap: 8, alignItems: 'center' }}>
                  <Text style={{ fontSize: 40, lineHeight: 48 }}>⏳</Text>
                  <Text variant="h3" color={palette.ink} center>
                    Les pediste permiso a tus papás
                  </Text>
                  <Text color={palette.ink2} center>
                    Te avisaremos cuando respondan. Mientras, ¿un repasito?
                  </Text>
                  <Button label="Repasar jugando" icon={BookOpen} variant="secondary" onPress={study} />
                </View>
              </Card>
            </Animated.View>
          ) : status.approvedToday ? (
            <Animated.View entering={ZoomIn.springify()}>
              <Card tint={palette.mint}>
                <View style={{ gap: 10, alignItems: 'center' }}>
                  <Text variant="h2" color={palette.ink} center>
                    ¡Tus papás te dieron permiso! 🎉
                  </Text>
                  <Button label="¡A jugar!" icon={Gamepad2} size="lg" onPress={onPass} />
                </View>
              </Card>
            </Animated.View>
          ) : (
            <>
              {gate.map((d, i) => (
                <DutyQuestion key={d.key} duty={d} today={status.today} index={i} answer={answers[d.key]} onAnswer={(a) => setAnswers((s) => ({ ...s, [d.key]: a }))} />
              ))}
              {allAnswered && canPlay && (
                <Animated.View entering={ZoomIn.springify()}>
                  <Card tint={palette.mint}>
                    <View style={{ gap: 10, alignItems: 'center' }}>
                      <Text variant="h2" color={palette.ink} center>
                        {missing.length ? '¡Ok! Acuérdate de hacerlo después 💪' : '¡Bacán! Eres un crack 🌟'}
                      </Text>
                      <Text color={palette.ink2} center>
                        Les contaremos a tus papás que vas a jugar.
                      </Text>
                      <Button label="¡A jugar!" icon={Gamepad2} size="lg" onPress={play} />
                    </View>
                  </Card>
                </Animated.View>
              )}
              {allAnswered && !canPlay && (
                <Animated.View entering={FadeInDown.springify()}>
                  <Card tint={palette.sunshine}>
                    <View style={{ gap: 10 }}>
                      <Text variant="h2" color={palette.ink}>
                        ¡Está bien! 💛
                      </Text>
                      <Text color={palette.ink2}>Primero un repasito y después a jugar. ¡Tú puedes!</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                        <Button label="Repasar jugando" icon={BookOpen} variant="primary" onPress={study} />
                        <Button label="Pedirle permiso a mi mamá/papá" icon={HandHeart} variant="secondary" loading={check.isPending} onPress={ask} />
                      </View>
                    </View>
                  </Card>
                </Animated.View>
              )}
            </>
          )}
          <View style={{ height: 1, backgroundColor: theme.colors.borderSoft, marginTop: 8 }} />
          <Text variant="tiny" muted center>
            Tus papás conectaron Pandi con tu colegio para ayudarte a no olvidar nada.
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

/** Wraps a game screen: shows the check first when needed. Decides once, so the game never unmounts mid-play. */
export function HomeworkGate({ game, children, backHref = '/app/arcade' }: { game?: string; children: ReactNode; backHref?: string }) {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const st = useSchoolStatus(isKid);
  const [decision, setDecision] = useState<'pending' | 'play' | 'check'>('pending');
  useEffect(() => {
    if (decision !== 'pending' || !me.data) return;
    if (!isKid || st.isError) setDecision('play');
    else if (st.data) setDecision(st.data.needsCheck ? 'check' : 'play');
  }, [decision, me.data, isKid, st.isError, st.data]);

  if (decision === 'play') return <>{children}</>;
  if (decision === 'pending') return <PandiLoader fullscreen />;
  return (
    <HomeworkCheck
      game={game}
      onPass={() => setDecision('play')}
      onCancel={() => (router.canGoBack() ? router.back() : router.replace(backHref as Href))}
    />
  );
}

/** Imperative version for buttons that start a game (external links, call games). Render `element` once. */
export function useHomeworkGate() {
  const me = useMe();
  const isKid = me.data?.role === 'child';
  const st = useSchoolStatus(isKid);
  const qc = useQueryClient();
  const { games: paused } = useKidBlocks();
  const toast = useToast();
  const [pending, setPending] = useState<{ run: () => void; game?: string } | null>(null);

  const guard = useCallback(
    async (run: () => void, game?: string) => {
      if (!isKid) return run();
      if (paused) {
        toast.show({ title: 'Los juegos están en pausa ⏸️', message: 'Tus papás los pausaron por ahora.', tone: 'info' });
        return;
      }
      let data: SchoolKidStatus | undefined = st.data;
      if (!data) {
        try {
          data = await qc.fetchQuery({ queryKey: schoolKeys.kid, queryFn: () => get<SchoolKidStatus>('/v1/school') });
        } catch {
          return run();
        }
      }
      if (!data?.needsCheck) return run();
      setPending({ run, game });
    },
    [isKid, paused, toast, st.data, qc],
  );

  const element = !pending ? null : (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setPending(null)} statusBarTranslucent>
      <HomeworkCheck
        game={pending.game}
        onCancel={() => setPending(null)}
        onPass={() => {
          const run = pending.run;
          setPending(null);
          run();
        }}
      />
    </Modal>
  );
  return { guard, element, needsCheck: !!st.data?.needsCheck };
}

/** Small round badge colors reused by "Mis deberes". */
export const dutyBadgeStyle = (color: string) => ({ backgroundColor: color, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, paddingHorizontal: 8, paddingVertical: 2 });
