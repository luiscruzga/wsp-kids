import { Save, UserRound } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Card, Chip, SectionTitle, Segmented, Switch, Text, TextField, useToast } from '@/components/ui';
import { useUpdateProfile } from '@/hooks/queries';
import { ApiError, errorMessage } from '@/lib/api';
import type { Me, StatusExpiry } from '@/lib/api-types';
import { statusExpiryText } from '@/features/presence/presence';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export const NAME_MAX = 24;
export const STATUS_MAX = 60;
export const BIO_MAX = 160;

const STATUS_EMOJIS = ['😀', '😎', '🥳', '🎮', '📚', '😴', '⚽', '🎨', '🎵', '🍕', '🏫', '📺', '🤒', '🐶', '🌈', '💛'];
const SUGGESTIONS: { emoji: string; text: string }[] = [
  { emoji: '🎮', text: 'Jugando' },
  { emoji: '📚', text: 'Haciendo tareas' },
  { emoji: '😴', text: 'Durmiendo' },
  { emoji: '🏫', text: 'En el colegio' },
  { emoji: '⚽', text: 'Entrenando' },
  { emoji: '🍕', text: 'Comiendo' },
  { emoji: '🎨', text: 'Dibujando' },
  { emoji: '🥳', text: '¡Feliz!' },
];
type ExpiryOpt = 'never' | StatusExpiry;

/** Kid's editable profile: name (2–24), status (emoji + ≤ 60, optional expiry), bio (≤ 160) and activity privacy. */
export function ProfileEditor({ me }: { me: Me }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const update = useUpdateProfile();
  const canChangeName = me.settings?.canChangeName !== false;
  const parentAllowsActivity = me.settings?.shareActivity !== false;

  const [name, setName] = useState(me.displayName);
  const [emoji, setEmoji] = useState(me.statusMessage?.emoji ?? '');
  const [text, setText] = useState(me.statusMessage?.text ?? '');
  const [expiry, setExpiry] = useState<ExpiryOpt>('never');
  const [bio, setBio] = useState(me.bio ?? '');
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);

  useEffect(() => {
    setName(me.displayName);
    setEmoji(me.statusMessage?.emoji ?? '');
    setText(me.statusMessage?.text ?? '');
    setBio(me.bio ?? '');
  }, [me.displayName, me.statusMessage?.emoji, me.statusMessage?.text, me.bio]);

  const trimmed = name.trim();
  const nameOk = trimmed.length >= 2 && trimmed.length <= NAME_MAX;
  const statusChanged = emoji !== (me.statusMessage?.emoji ?? '') || text.trim() !== (me.statusMessage?.text ?? '') || expiry !== 'never';
  const dirty = trimmed !== me.displayName || statusChanged || bio.trim() !== (me.bio ?? '');

  const save = async () => {
    setError(null);
    const body = {
      ...(trimmed !== me.displayName ? { displayName: trimmed } : {}),
      ...(statusChanged ? { status: emoji || text.trim() ? { emoji, text: text.trim(), expiresIn: expiry === 'never' ? null : expiry } : null } : {}),
      ...(bio.trim() !== (me.bio ?? '') ? { bio: bio.trim() || null } : {}),
    };
    const r = await update.mutateAsync(body).then(
      (v) => ({ ok: true as const, v }),
      (e: unknown) => ({ ok: false as const, e }),
    );
    if (r.ok) {
      const res = r.v;
      setExpiry('never');
      if (res.nameRequest) toast.show({ title: 'Les preguntamos a tus papás ✉️', message: `Cuando aprueben, te llamarás "${res.nameRequest.newValue}".`, tone: 'info', duration: 5000 });
      else toast.success('¡Perfil actualizado! ✨');
      return;
    }
    const e = r.e;
    if (e instanceof ApiError && e.code === 'inappropriate') {
      const field = (e.details as { field?: string } | undefined)?.field;
      setError({ field, message: e.message });
      toast.show({ title: 'Ups… 🙊', message: e.message, tone: 'warning', duration: 5000 });
    } else toast.error('No se pudo guardar', errorMessage(e));
  };

  const pending = me.pendingNameChange;
  const expiryText = statusExpiryText(me.statusMessage);

  return (
    <>
      <Card>
        <View style={{ gap: 14 }}>
          <SectionTitle title="Cómo te ven tus amigos" subtitle="Tu nombre, tu estado y algo sobre ti" />
          <TextField
            label="Tu nombre"
            type="name"
            icon={UserRound}
            value={name}
            onChangeText={setName}
            maxLength={NAME_MAX}
            error={error?.field === 'displayName' ? error.message : !nameOk && trimmed.length > 0 ? 'Usa entre 2 y 24 letras' : undefined}
            hint={canChangeName ? `${trimmed.length}/${NAME_MAX} · Tu usuario @${me.username ?? ''} no cambia` : 'Tus papás revisan los cambios de nombre ✉️'}
          />
          {pending && (
            <View style={{ padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: c.border, backgroundColor: palette.sky }}>
              <Text variant="small" color={palette.ink}>
                ⏳ Esperando que tus papás aprueben "{pending.newValue}"
              </Text>
            </View>
          )}

          <View style={{ gap: 8 }}>
            <Text variant="bodyBold">Tu estado</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {STATUS_EMOJIS.map((e) => (
                <Pressable
                  key={e}
                  onPress={() => setEmoji(emoji === e ? '' : e)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: emoji === e }}
                  accessibilityLabel={`Emoji ${e}`}
                  style={{ width: 40, height: 40, borderRadius: radius.sm, borderWidth: 2, borderColor: emoji === e ? c.border : c.borderSoft, backgroundColor: emoji === e ? palette.sunshine : c.surface, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Text style={{ fontSize: 22 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
            <TextField
              placeholder="¿Qué estás haciendo?"
              value={text}
              onChangeText={setText}
              maxLength={STATUS_MAX}
              error={error?.field === 'status' ? error.message : undefined}
              hint={`${text.length}/${STATUS_MAX}${expiryText ? ` · ${expiryText}` : ''}`}
            />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {SUGGESTIONS.map((s) => (
                <Chip key={s.text} small label={`${s.emoji} ${s.text}`} selected={emoji === s.emoji && text === s.text} onPress={() => { setEmoji(s.emoji); setText(s.text); }} />
              ))}
              {emoji || text ? <Chip small label="Quitar estado" onPress={() => { setEmoji(''); setText(''); }} /> : null}
            </View>
            <Text variant="small" muted>
              ¿Cuándo se borra?
            </Text>
            <Segmented<ExpiryOpt>
              value={expiry}
              onChange={setExpiry}
              options={[
                { value: 'never', label: 'Nunca' },
                { value: '1h', label: '1 h' },
                { value: '8h', label: '8 h' },
                { value: 'today', label: 'Hoy' },
              ]}
            />
          </View>

          <TextField
            label="Sobre mí"
            placeholder="Me gustan los dinos, el fútbol y dibujar 🦖"
            value={bio}
            onChangeText={setBio}
            maxLength={BIO_MAX}
            multiline
            error={error?.field === 'bio' ? error.message : undefined}
            hint={`${bio.length}/${BIO_MAX} · Nunca pongas tu dirección, teléfono ni colegio 🔒`}
          />
          <Button label="Guardar" icon={Save} loading={update.isPending} disabled={!dirty || !nameOk} onPress={save} />
        </View>
      </Card>

      <Card>
        <View style={{ gap: 10 }}>
          <SectionTitle title="Privacidad" />
          <Switch
            label="Mostrar lo que estoy haciendo"
            description={parentAllowsActivity ? 'Tus amigos verán si estás en videollamada, jugando o aprendiendo.' : 'Tus papás lo dejaron apagado.'}
            value={parentAllowsActivity && me.showActivity !== false}
            disabled={!parentAllowsActivity || update.isPending}
            onChange={(v) => update.mutate({ showActivity: v }, { onError: (e) => toast.error('No se pudo guardar', errorMessage(e)) })}
          />
        </View>
      </Card>
    </>
  );
}
