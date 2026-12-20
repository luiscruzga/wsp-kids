/**
 * Parents: daily limits, time requests, chores that earn minutes, and reviewing finished chores.
 */
import { Image } from 'expo-image';
import { Check, ClipboardList, Minus, Plus, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { RadialGauge } from '@/components/charts';
import { AppModal, Avatar, Badge, Button, Card, Chip, EmptyState, NumberField, Screen, SkeletonCard, Text, TextField, useDialog, useToast } from '@/components/ui';
import { TASK_TEMPLATES, useChildScreenTime, useParentTasks, useParentTimeActions, useTimeRequests } from '@/features/screen-time/api';
import { useChildren, useUpdateChildSettings } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildWithSettings, ChoreTask, TimeRequest } from '@/lib/api-types';
import { formatCountdown, formatDateTime, formatDuration } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const LIMITS = [0, 30, 60, 90, 120, 180];
const EMOJIS = ['🛏️', '🧹', '📚', '📖', '✏️', '🍽️', '🧺', '🪴', '🐶', '🧸', '🎹', '🏃', '🤝', '🧮', '🚿', '⭐'];

type TaskDraft = { title: string; emoji: string; rewardMinutes: number };

/** Choose a chore (template or custom). */
function TaskComposer({ visible, onClose, onSubmit, title, busy }: { visible: boolean; onClose: () => void; onSubmit: (t: TaskDraft) => void; title: string; busy?: boolean }) {
  const { theme } = useTheme();
  const [draft, setDraft] = useState<TaskDraft>({ title: '', emoji: '⭐', rewardMinutes: 20 });
  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle="Elige una misión o crea la tuya"
      maxWidth={640}
      footer={
        <>
          <Button label="Cancelar" variant="ghost" onPress={onClose} />
          <Button label="Asignar misión" icon={ClipboardList} loading={busy} disabled={draft.title.trim().length < 3} onPress={() => onSubmit({ ...draft, title: draft.title.trim() })} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {TASK_TEMPLATES.map((t) => {
          const sel = draft.title === t.title;
          return (
            <Chip key={t.title} label={`${t.emoji} ${t.title} · +${t.minutes}`} small selected={sel} onPress={() => setDraft({ title: t.title, emoji: t.emoji, rewardMinutes: t.minutes })} />
          );
        })}
      </View>
      <TextField label="Misión" placeholder="Ej: Ordenar el escritorio" value={draft.title} onChangeText={(title) => setDraft((d) => ({ ...d, title }))} maxLength={60} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {EMOJIS.map((e) => (
          <Chip key={e} label={e} selected={draft.emoji === e} onPress={() => setDraft((d) => ({ ...d, emoji: e }))} />
        ))}
      </ScrollView>
      <NumberField label="Minutos que gana" value={draft.rewardMinutes} onChangeValue={(v) => setDraft((d) => ({ ...d, rewardMinutes: Math.min(240, Math.max(5, v ?? 5)) }))} min={5} max={240} suffix="min" />
      <Text variant="tiny" muted>
        Tu peque la marca como hecha (puede adjuntar una foto) y tú la apruebas para sumarle los minutos de hoy.
      </Text>
      <View style={{ height: 1, backgroundColor: theme.colors.borderSoft }} />
    </AppModal>
  );
}

function ChildTimeCard({ child, onTask }: { child: ChildWithSettings; onTask: () => void }) {
  const toast = useToast();
  const st = useChildScreenTime(child.id, 7);
  const update = useUpdateChildSettings(child.id);
  const { bonus } = useParentTimeActions();
  const today = st.data?.today;
  const limit = child.settings.dailyLimitMinutes;
  const total = (today?.limitMinutes ?? limit) + (today?.bonusMinutes ?? 0);
  const usedMin = Math.round((today?.usedSeconds ?? 0) / 60);

  const grant = (minutes: number) =>
    bonus.mutate(
      { childId: child.id, minutes },
      { onSuccess: () => (toast.success(minutes > 0 ? `+${minutes} min para ${child.displayName}` : `${minutes} min`), st.refetch()), onError: (e) => toast.error('No se pudo', errorMessage(e)) },
    );

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <Avatar uri={child.avatarUrl} name={child.displayName} size={48} />
          <View style={{ flex: 1, minWidth: 150 }}>
            <Text variant="h3">{child.displayName}</Text>
            <Text variant="small" muted>
              {limit === 0 ? `Sin límite · hoy usó ${formatDuration(usedMin)}` : `Hoy: ${formatDuration(usedMin)} de ${formatDuration(total)}`}
              {today?.bonusMinutes ? ` (incluye +${today.bonusMinutes} ganados)` : ''}
            </Text>
            {limit > 0 && today && (
              <Text variant="bodyBold" color={today.blocked ? palette.danger : undefined}>
                {today.blocked ? 'Se le acabó el tiempo' : `Le quedan ${formatCountdown(today.remainingSeconds ?? 0)}`}
              </Text>
            )}
          </View>
          {limit > 0 && <RadialGauge value={usedMin} max={Math.max(total, 1)} size={92} label="min" color={palette.tangerine} warnAbove={0.85} />}
        </View>
        <Text variant="small">Límite diario</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {LIMITS.map((m) => (
            <Chip
              key={m}
              label={m === 0 ? 'Sin límite' : formatDuration(m)}
              selected={limit === m}
              small
              onPress={() => update.mutate({ dailyLimitMinutes: m }, { onSuccess: () => (toast.success('Límite actualizado'), st.refetch()), onError: (e) => toast.error('No se pudo', errorMessage(e)) })}
            />
          ))}
        </View>
        {limit > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Button label="15 min" icon={Plus} size="sm" variant="mint" onPress={() => grant(15)} loading={bonus.isPending} />
            <Button label="30 min" icon={Plus} size="sm" variant="mint" onPress={() => grant(30)} />
            <Button label="15 min" icon={Minus} size="sm" variant="secondary" onPress={() => grant(-15)} />
            <Button label="Darle una misión" icon={ClipboardList} size="sm" variant="sunshine" onPress={onTask} />
          </View>
        )}
      </View>
    </Card>
  );
}

function RequestCard({ r, onTask }: { r: TimeRequest; onTask: () => void }) {
  const toast = useToast();
  const { resolve } = useParentTimeActions();
  const [minutes, setMinutes] = useState(r.minutes);
  const act = (body: Parameters<typeof resolve.mutate>[0]['body'], msg: string) => resolve.mutate({ id: r.id, body }, { onSuccess: () => toast.success(msg), onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  return (
    <Card lift={3} tint={palette.sunshine}>
      <View style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar uri={r.child?.avatarUrl} name={r.child?.displayName} size={44} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold" color={palette.ink}>
              {r.child?.displayName ?? 'Tu peque'} pide {r.minutes} minutos más
            </Text>
            {!!r.reason && <Text variant="small" color={palette.ink2}>“{r.reason}”</Text>}
            <Text variant="tiny" color={palette.ink2}>
              {formatDateTime(r.createdAt)}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {[10, 15, 30, 60].map((m) => (
            <Chip key={m} label={`${m} min`} small selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button label={`Darle ${minutes} min`} icon={Check} size="sm" variant="mint" onPress={() => act({ action: 'approve', minutes }, 'Tiempo concedido')} loading={resolve.isPending} />
          <Button label="A cambio de una misión" icon={ClipboardList} size="sm" onPress={onTask} />
          <Button label="Hoy no" icon={X} size="sm" variant="secondary" onPress={() => act({ action: 'deny' }, 'Respuesta enviada')} />
        </View>
      </View>
    </Card>
  );
}

function ReviewCard({ t }: { t: ChoreTask }) {
  const toast = useToast();
  const { review } = useParentTimeActions();
  const { theme } = useTheme();
  const act = (approve: boolean) =>
    review.mutate({ id: t.id, approve }, { onSuccess: () => toast.success(approve ? `¡+${t.rewardMinutes} min para ${t.child?.displayName ?? 'tu peque'}!` : 'Le pediremos que lo intente otra vez'), onError: (e) => toast.error('No se pudo', errorMessage(e)) });
  return (
    <Card lift={3}>
      <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: palette.mint, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 28, lineHeight: 36 }}>{t.emoji}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
          <Text variant="bodyBold">
            {t.child?.displayName}: {t.title}
          </Text>
          <Text variant="small" muted>
            Dice que la terminó · {t.submittedAt ? formatDateTime(t.submittedAt) : ''} · gana +{t.rewardMinutes} min
          </Text>
          {!!t.note && <Text variant="small">“{t.note}”</Text>}
        </View>
        {!!t.photoUrl && <Image source={{ uri: t.photoUrl }} style={{ width: 96, height: 72, borderRadius: radius.sm, borderWidth: 2, borderColor: theme.colors.border }} contentFit="cover" />}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button label="Otra vez" icon={X} size="sm" variant="secondary" onPress={() => act(false)} />
          <Button label="¡Aprobar!" icon={Check} size="sm" variant="mint" onPress={() => act(true)} loading={review.isPending} />
        </View>
      </View>
    </Card>
  );
}

export default function ParentTime() {
  const toast = useToast();
  const dialog = useDialog();
  const children = useChildren();
  const requests = useTimeRequests('pending');
  const submitted = useParentTasks('submitted');
  const open = useParentTasks('open');
  const { createTask, resolve, removeTask } = useParentTimeActions();
  const [composer, setComposer] = useState<{ childId: string; requestId?: string; name: string } | null>(null);

  const submitTask = async (t: TaskDraft) => {
    if (!composer) return;
    try {
      if (composer.requestId) await resolve.mutateAsync({ id: composer.requestId, body: { action: 'task', task: t } });
      else await createTask.mutateAsync({ childId: composer.childId, ...t });
      toast.success('Misión enviada 📋', `${composer.name} la verá en Pandi.`);
      setComposer(null);
    } catch (e) {
      toast.error('No se pudo', errorMessage(e));
    }
  };

  const kids = children.data ?? [];
  const pendingReqs = requests.data?.items ?? [];
  const toReview = submitted.data?.items ?? [];
  const openTasks = open.data?.items ?? [];

  return (
    <Screen title="Tiempo de uso" subtitle="Límites diarios, pedidos de tiempo y misiones" maxWidth={900}>
      {(!!pendingReqs.length || !!toReview.length) && <Text variant="h2">Por responder</Text>}
      {pendingReqs.map((r, i) => (
        <Animated.View key={r.id} entering={FadeInDown.delay(i * 50)}>
          <RequestCard r={r} onTask={() => setComposer({ childId: r.childId, requestId: r.id, name: r.child?.displayName ?? 'Tu peque' })} />
        </Animated.View>
      ))}
      {toReview.map((t, i) => (
        <Animated.View key={t.id} entering={FadeInDown.delay(i * 50)}>
          <ReviewCard t={t} />
        </Animated.View>
      ))}

      <Text variant="h2">Tus peques</Text>
      {children.isLoading ? (
        <SkeletonCard />
      ) : !kids.length ? (
        <EmptyState emoji="🧒" title="Aún no agregas peques" message="Agrégalos desde el panel para configurar su tiempo." />
      ) : (
        kids.map((k) => <ChildTimeCard key={k.id} child={k} onTask={() => setComposer({ childId: k.id, name: k.displayName })} />)
      )}

      <Text variant="h2">Misiones activas</Text>
      {open.isLoading ? (
        <SkeletonCard height={80} />
      ) : !openTasks.length ? (
        <Text muted>No hay misiones pendientes. Puedes darles una desde la tarjeta de cada peque.</Text>
      ) : (
        openTasks.map((t) => (
          <Card key={t.id} lift={2}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ fontSize: 26, lineHeight: 34 }}>{t.emoji}</Text>
              <View style={{ flex: 1 }}>
                <Text variant="bodyBold">{t.title}</Text>
                <Text variant="small" muted>
                  {t.child?.displayName} · +{t.rewardMinutes} min · {formatDateTime(t.createdAt)}
                </Text>
              </View>
              <Badge label={t.status === 'rejected' ? 'Por repetir' : 'Pendiente'} tone={t.status === 'rejected' ? 'danger' : 'info'} />
              <Button
                label="Quitar"
                icon={Trash2}
                size="sm"
                variant="ghost"
                onPress={async () => {
                  if (await dialog.confirm({ title: 'Quitar misión', message: `¿Quitar “${t.title}”?`, confirmLabel: 'Quitar', tone: 'danger' })) removeTask.mutate(t.id);
                }}
              />
            </View>
          </Card>
        ))
      )}

      <TaskComposer visible={!!composer} onClose={() => setComposer(null)} title={composer ? `Misión para ${composer.name}` : ''} onSubmit={submitTask} busy={createTask.isPending || resolve.isPending} />
    </Screen>
  );
}
