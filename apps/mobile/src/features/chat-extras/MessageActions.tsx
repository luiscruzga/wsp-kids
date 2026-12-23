/** Long-press / right-click menu on a chat bubble: react, reply, copy, edit (15 min) and delete (for everyone / only for me). */
import * as Clipboard from 'expo-clipboard';
import { ChevronLeft, Copy, Pencil, Reply, Trash2, Users, UserX, type LucideIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Text, TextField, useDialog, useToast } from '@/components/ui';
import { useDeleteMessage, useEditMessage } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Message } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { QuickReactions, ReactionPicker, type ReactionPick } from './Reactions';

export const EDIT_WINDOW_MS = 15 * 60_000;
const DELETABLE = new Set(['text', 'image', 'game', 'sticker', 'poll', 'buzz', 'skin', 'arcade', 'link', 'voice']);

export const canEdit = (m: Message, meId?: string) => m.kind === 'text' && !m.deletedAt && !m.pending && m.sender?.id === meId && Date.now() - new Date(m.createdAt).getTime() < EDIT_WINDOW_MS;
const canDeleteForAll = (m: Message, meId?: string) => !m.deletedAt && !m.pending && m.sender?.id === meId && (DELETABLE.has(m.kind) || m.kind.includes('sticker') || m.kind.includes('audio'));
/** Messages that get the action menu at all. */
export const hasActions = (m: Message) => !m.pending && !['system', 'call', 'parent_notice'].includes(m.kind);

function previewText(m: Message) {
  if (m.deletedAt) return '🚫 Mensaje eliminado';
  if (m.kind === 'text') return m.body;
  if (m.kind === 'poll') return `📊 ${m.meta?.poll?.question ?? m.body}`;
  if (m.kind === 'image') return '📷 Imagen';
  if (m.kind === 'game') return `🎮 ${m.meta?.game?.name ?? 'Juego'}`;
  if (m.kind === 'buzz') return '📳 Zumbido';
  if (m.kind === 'skin') return '🧍 Skin';
  if (m.kind === 'voice') return '🎤 Audio';
  if (m.kind === 'gif') return '🎞️ GIF';
  if (m.kind === 'announcement') return `📢 ${m.body || 'Comunicado'}`;
  if (m.kind === 'link') return `🎬 ${m.meta?.link?.title ?? 'Video'}`;
  if (m.kind === 'arcade') return `🕹️ ${m.body}`;
  return '✨ Sticker';
}

function Row({ icon: Icon, label, onPress, danger }: { icon: LucideIcon; label: string; onPress: () => void; danger?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 14,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: c.border,
        backgroundColor: pressed || hovered ? c.surfaceAlt : c.surface,
        transform: [{ translateX: pressed ? 2 : 0 }, { translateY: pressed ? 2 : 0 }],
        boxShadow: pressed ? undefined : `2px 2px 0px ${c.shadow}`,
      })}
    >
      <Icon size={20} color={danger ? c.danger : c.text} />
      <Text variant="bodyBold" color={danger ? c.danger : undefined}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Messages that can get reactions (same as the API). */
export const canReact = (m: Message) => !m.pending && !m.deletedAt && !['system', 'call', 'parent_notice', 'buzz'].includes(m.kind);

export function MessageActions({
  message,
  meId,
  onClose,
  onReply,
  onReact,
}: {
  message: Message | null;
  meId?: string;
  onClose: () => void;
  onReply?: (m: Message) => void;
  /** null = take my reaction back */
  onReact?: (m: Message, r: ReactionPick | null) => void;
}) {
  const toast = useToast();
  const dialog = useDialog();
  const [step, setStep] = useState<'menu' | 'delete' | 'edit' | 'react'>('menu');
  const [draft, setDraft] = useState('');
  const edit = useEditMessage(message?.roomId ?? '');
  const remove = useDeleteMessage(message?.roomId ?? '');

  useEffect(() => {
    setStep('menu');
    setDraft(message?.kind === 'text' ? message.body : '');
  }, [message?.id, message?.kind, message?.body]);

  if (!message) return null;
  const m = message;
  const mineDeletable = canDeleteForAll(m, meId);

  const copy = async () => {
    await Clipboard.setStringAsync(m.body);
    toast.success('Copiado 📋');
    onClose();
  };

  const doDelete = async (scope: 'all' | 'me') => {
    const ok = await dialog.confirm(
      scope === 'all'
        ? { title: '¿Eliminar para todos?', message: 'Tus amigos verán "Mensaje eliminado".', confirmLabel: 'Eliminar para todos', tone: 'danger' }
        : { title: '¿Eliminar solo para ti?', message: 'Los demás lo seguirán viendo.', confirmLabel: 'Eliminar para mí', tone: 'danger' },
    );
    if (!ok) return;
    remove.mutate(
      { id: m.id, scope },
      {
        onSuccess: () => {
          toast.success(scope === 'all' ? 'Mensaje eliminado 🗑️' : 'Listo, ya no lo verás');
          onClose();
        },
        onError: (e) => toast.error('No se pudo eliminar', errorMessage(e)),
      },
    );
  };

  const saveEdit = () => {
    const t = draft.trim();
    if (!t) return;
    edit.mutate(
      { id: m.id, body: t },
      {
        onSuccess: (res) => {
          if (res.moderation.warning) toast.show({ title: 'Ups… 🙊', message: res.moderation.warning, tone: 'warning', duration: 5000 });
          else toast.success('Mensaje editado ✏️');
          onClose();
        },
        onError: (e) => toast.error('No se pudo editar', errorMessage(e)),
      },
    );
  };

  const myReaction = m.reactions?.find((g) => g.mine) ?? null;
  const react = (r: ReactionPick) => {
    const same = myReaction && myReaction.kind === r.kind && myReaction.value === r.value;
    onReact?.(m, same ? null : r);
    onClose();
  };
  const title = step === 'edit' ? 'Editar mensaje ✏️' : step === 'delete' ? 'Eliminar mensaje' : step === 'react' ? 'Reaccionar' : 'Mensaje';
  return (
    <AppModal
      visible
      onClose={onClose}
      title={title}
      subtitle={step === 'edit' ? 'Puedes editar durante 15 minutos' : undefined}
      maxWidth={440}
      footer={
        step === 'edit' ? (
          <>
            <Button label="Cancelar" variant="ghost" onPress={() => setStep('menu')} />
            <Button label="Guardar" onPress={saveEdit} loading={edit.isPending} disabled={!draft.trim() || draft.trim() === m.body} />
          </>
        ) : undefined
      }
    >
      {step === 'react' ? (
        <View style={{ gap: 10 }}>
          <ReactionPicker onPick={react} />
          <Row icon={ChevronLeft} label="Volver" onPress={() => setStep('menu')} />
        </View>
      ) : step === 'edit' ? (
        <TextField value={draft} onChangeText={setDraft} multiline maxLength={1000} autoFocus accessibilityLabel="Nuevo texto del mensaje" inputStyle={{ minHeight: 80 }} />
      ) : (
        <View style={{ gap: 10 }}>
          <Text muted numberOfLines={3}>
            {previewText(m)}
          </Text>
          {step === 'menu' ? (
            <>
              {onReact && canReact(m) && <QuickReactions mine={myReaction} onPick={react} onMore={() => setStep('react')} />}
              {onReply && !m.deletedAt && (
                <Row
                  icon={Reply}
                  label="Responder"
                  onPress={() => {
                    onReply(m);
                    onClose();
                  }}
                />
              )}
              {canEdit(m, meId) && <Row icon={Pencil} label="Editar" onPress={() => setStep('edit')} />}
              {m.kind === 'text' && !m.deletedAt && <Row icon={Copy} label="Copiar" onPress={copy} />}
              <Row icon={Trash2} label="Eliminar" danger onPress={() => (mineDeletable ? setStep('delete') : doDelete('me'))} />
            </>
          ) : (
            <>
              <Row icon={Users} label="Eliminar para todos" danger onPress={() => doDelete('all')} />
              <Row icon={UserX} label="Eliminar solo para mí" onPress={() => doDelete('me')} />
              <Row icon={ChevronLeft} label="Volver" onPress={() => setStep('menu')} />
            </>
          )}
        </View>
      )}
    </AppModal>
  );
}
