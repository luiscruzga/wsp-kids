/** Kid-facing pieces: ask for more time, chores that earn minutes, mark a chore as done. */
import { Image } from 'expo-image';
import { Camera, CheckCircle2, Clock, Hourglass, Send } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { AppModal, Badge, Button, Card, Chip, Text, TextField, useToast } from '@/components/ui';
import { useMe } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChoreTask, ScreenTimeStatus } from '@/lib/api-types';
import { formatTime } from '@/lib/format';
import { pickImage, uploadImage, type PreparedImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { REQUEST_MINUTES, REQUEST_REASONS, useRequestTime, useTaskDone } from './api';

export function RequestTimeCard({ status, onSent }: { status: ScreenTimeStatus | undefined; onSent?: () => void }) {
  const toast = useToast();
  const request = useRequestTime();
  const [minutes, setMinutes] = useState<number>(15);
  const [reason, setReason] = useState<string | null>(null);
  const pending = status?.pendingRequest;

  if (pending)
    return (
      <Card tint={palette.sunshine}>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Hourglass size={28} color={palette.ink} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyBold" color={palette.ink}>
              Pediste {pending.minutes} minutos más
            </Text>
            <Text variant="small" color={palette.ink2}>
              Esperando a tus papás desde las {formatTime(pending.createdAt)} ⏳
            </Text>
          </View>
        </View>
      </Card>
    );

  const send = () =>
    request.mutate(
      { minutes, reason: reason ?? undefined },
      {
        onSuccess: () => {
          toast.success('¡Pedido enviado! 📨', 'Tus papás recibieron tu mensaje.');
          onSent?.();
        },
        onError: (e) => toast.error('No se pudo pedir', errorMessage(e)),
      },
    );

  return (
    <Card>
      <View style={{ gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Clock size={22} />
          <Text variant="h3">Pedir más tiempo</Text>
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REQUEST_MINUTES.map((m) => (
            <Chip key={m} label={`${m} min`} selected={minutes === m} onPress={() => setMinutes(m)} />
          ))}
        </View>
        <Text variant="small" muted>
          ¿Para qué lo necesitas? (opcional)
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {REQUEST_REASONS.map((r) => (
            <Chip key={r} label={r} small selected={reason === r} onPress={() => setReason(reason === r ? null : r)} />
          ))}
        </View>
        <Button label={`Pedir ${minutes} minutos`} icon={Send} onPress={send} loading={request.isPending} />
      </View>
    </Card>
  );
}

const STATUS_BADGE: Record<ChoreTask['status'], { label: string; tone: 'warning' | 'success' | 'danger' | 'info' }> = {
  open: { label: 'Por hacer', tone: 'info' },
  submitted: { label: 'Esperando revisión', tone: 'warning' },
  approved: { label: '¡Aprobada!', tone: 'success' },
  rejected: { label: 'Inténtalo otra vez', tone: 'danger' },
};

export function KidTaskList({ tasks }: { tasks: ChoreTask[] }) {
  const { theme } = useTheme();
  const [doing, setDoing] = useState<ChoreTask | null>(null);
  if (!tasks.length)
    return (
      <Text muted center style={{ paddingVertical: 8 }}>
        No tienes tareas por ahora. Si pides tiempo, tus papás podrían darte una misión 🧹📚
      </Text>
    );
  return (
    <View style={{ gap: 10 }}>
      {tasks.map((t, i) => {
        const b = STATUS_BADGE[t.status];
        return (
          <Animated.View key={t.id} entering={FadeInDown.delay(i * 50)}>
            <Card lift={3}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                <View style={{ width: 52, height: 52, borderRadius: radius.md, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 28, lineHeight: 36 }}>{t.emoji}</Text>
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text variant="bodyBold">{t.title}</Text>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <Badge label={`+${t.rewardMinutes} min`} tone="success" />
                    <Badge label={b.label} tone={b.tone} />
                  </View>
                </View>
                {(t.status === 'open' || t.status === 'rejected') && <Button label="¡Lo hice!" icon={CheckCircle2} size="sm" variant="mint" onPress={() => setDoing(t)} />}
              </View>
            </Card>
          </Animated.View>
        );
      })}
      <TaskDoneModal task={doing} onClose={() => setDoing(null)} />
    </View>
  );
}

/** Uploads the optional photo; outside the component so the React Compiler can optimize it. */
async function uploadOptional(img: PreparedImage | null): Promise<string | undefined> {
  if (!img) return undefined;
  const media = await uploadImage(img);
  return media.id;
}

function TaskDoneModal({ task, onClose }: { task: ChoreTask | null; onClose: () => void }) {
  const toast = useToast();
  const me = useMe();
  const done = useTaskDone();
  const [note, setNote] = useState('');
  const [img, setImg] = useState<PreparedImage | null>(null);
  const [busy, setBusy] = useState(false);
  const canPhoto = me.data?.settings?.canImages !== false;

  const submit = async () => {
    if (!task) return;
    setBusy(true);
    const noteValue = note.trim() || undefined;
    try {
      const mediaId = await uploadOptional(img);
      await done.mutateAsync({ id: task.id, note: noteValue, mediaId });
      toast.success('¡Bien! 🌟', 'Tus papás van a revisar tu tarea.');
      setNote('');
      setImg(null);
      onClose();
    } catch (e) {
      toast.error('No se pudo enviar', errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <AppModal
      visible={!!task}
      onClose={onClose}
      title={task ? `${task.emoji} ${task.title}` : ''}
      subtitle={task ? `Cuando tus papás la aprueben ganas ${task.rewardMinutes} minutos` : undefined}
      maxWidth={480}
      footer={
        <>
          <Button label="Cancelar" variant="ghost" onPress={onClose} />
          <Button label="Enviar" icon={Send} onPress={submit} loading={busy} />
        </>
      }
    >
      <TextField label="Cuéntales cómo te fue (opcional)" placeholder="Ej: ¡Quedó impecable!" value={note} onChangeText={setNote} maxLength={200} multiline />
      {canPhoto &&
        (img ? (
          <View style={{ gap: 8, alignItems: 'center' }}>
            <Image source={{ uri: img.uri }} style={{ width: 220, height: 160, borderRadius: radius.md }} contentFit="cover" />
            <Button label="Cambiar foto" variant="ghost" size="sm" onPress={async () => setImg(await pickImage({ camera: true }))} />
          </View>
        ) : (
          <Button label="Sacar una foto de prueba" icon={Camera} variant="secondary" onPress={async () => setImg(await pickImage({ camera: true }))} />
        ))}
    </AppModal>
  );
}
