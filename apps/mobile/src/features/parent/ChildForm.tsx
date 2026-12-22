import { useQueryClient } from '@tanstack/react-query';
import { AtSign, IdCard, KeyRound, Pencil, Smile } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Button, DateField, Text, TextField, useToast } from '@/components/ui';
import { AvatarPicker, defaultAvatarFor } from '@/features/AvatarPicker';
import { get, patch, post } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildWithSettings } from '@/lib/api-types';
import { formatRut, isValidRut } from '@/lib/format';
import { ShareCode } from './ShareChild';

/** Free username suggested from the name; null when offline or rate-limited (the adult can still type one). */
async function suggestUsername(name: string): Promise<string | null> {
  try {
    const r = await get<{ username: string | null }>('/v1/parent/username-suggestion', { name });
    return r.username;
  } catch {
    return null;
  }
}

/** Create or edit a child account (username + password; kids don't need email or phone). */
export function ChildForm({ visible, onClose, child }: { visible: boolean; onClose: () => void; child?: ChildWithSettings | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const editing = !!child;
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [birthday, setBirthday] = useState<string | null>(null);
  const [rut, setRut] = useState('');
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  /** set after creating: the modal turns into "share with another adult?" */
  const [created, setCreated] = useState<{ id: string; name: string; username: string } | null>(null);
  /** the username stays suggested from the name until the adult types their own */
  const usernameTouched = useRef(false);

  useEffect(() => {
    if (!visible) return;
    setCreated(null);
    usernameTouched.current = false;
    setDisplayName(child?.displayName ?? '');
    setUsername(child?.username ?? '');
    setPassword('');
    setBirthday(child?.birthday ?? null);
    setRut(child?.rut ?? '');
    setAvatarUrl(child?.avatarUrl ?? null);
    setErrors({});
  }, [visible, child]);

  // suggest a free username (checked in Pandi and Clerk) from the name, debounced
  useEffect(() => {
    if (!visible || editing || usernameTouched.current) return;
    const name = displayName.trim();
    if (name.length < 2) return;
    let live = true;
    const t = setTimeout(async () => {
      const suggested = await suggestUsername(name);
      if (live && suggested && !usernameTouched.current) setUsername(suggested);
    }, 450);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [displayName, visible, editing]);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (displayName.trim().length < 2) e.displayName = 'Escribe su nombre.';
    if (!editing && !/^[a-z0-9_.]{4,20}$/.test(username)) e.username = '4 a 20 letras minúsculas, números, punto o guion bajo.';
    if ((!editing || password) && password.length < 8) e.password = 'Mínimo 8 caracteres.';
    if (rut.trim() && !isValidRut(rut)) e.rut = 'Revisa el RUT: el dígito verificador no coincide.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    const rutValue = rut.trim() ? rut.trim() : null;
    const body = {
      displayName: displayName.trim(),
      birthday,
      avatarUrl: avatarUrl ?? defaultAvatarFor(displayName.trim()),
      ...(password ? { password } : {}),
      // on edit, only send it when it changed (null clears it)
      ...(!editing ? (rutValue ? { rut: rutValue } : {}) : rutValue !== (child?.rut ?? null) ? { rut: rutValue } : {}),
    };
    try {
      if (editing) {
        await patch(`/v1/parent/children/${child!.id}`, body);
        toast.success('Datos actualizados');
        onClose();
      } else {
        const kid = await post<{ id: string }>('/v1/parent/children', { ...body, username });
        setCreated({ id: kid.id, name: displayName.trim(), username });
      }
      await qc.invalidateQueries({ queryKey: ['parent', 'children'] });
      await qc.invalidateQueries({ queryKey: ['me'] });
    } catch (err) {
      toast.error('No se pudo guardar', errorMessage(err));
    }
    setSaving(false);
  };

  if (created)
    return (
      <AppModal
        visible={visible}
        onClose={onClose}
        title={`¡${created.name} ya tiene su cuenta! 🎉`}
        subtitle={`Entra con el usuario @${created.username} y la contraseña que elegiste.`}
        footer={<Button label="Listo" onPress={onClose} />}
      >
        <Text variant="bodyBold">¿Otro adulto también acompaña a {created.name}?</Text>
        <Text muted>
          Genera un código y envíaselo. Con él verá sus alertas, salas, colegio y controles desde su propia cuenta, sin crear otra cuenta para {created.name}. También puedes hacerlo
          después desde su perfil.
        </Text>
        <ShareCode childId={created.id} childName={created.name} />
      </AppModal>
    );

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title={editing ? `Editar a ${child?.displayName}` : 'Agregar hijo o hija'}
      subtitle={editing ? undefined : 'Con este usuario y contraseña entrará a Pandi. No necesita correo ni teléfono.'}
      footer={
        <>
          <Button label="Cancelar" variant="ghost" onPress={onClose} />
          <Button label={editing ? 'Guardar' : 'Crear cuenta'} onPress={submit} loading={saving} />
        </>
      }
    >
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Pressable onPress={() => setPicker(true)} accessibilityLabel="Elegir avatar">
          <Avatar uri={avatarUrl ?? (displayName ? defaultAvatarFor(displayName) : null)} name={displayName} size={88} />
          <View style={{ position: 'absolute', right: -8, bottom: -8 }}>
            <Button icon={Pencil} size="sm" variant="sunshine" onPress={() => setPicker(true)} accessibilityLabel="Elegir avatar" />
          </View>
        </Pressable>
        <Text variant="small" muted>
          Toca para elegir avatar
        </Text>
      </View>
      <TextField label="Nombre" type="name" icon={Smile} placeholder="Ej: Sofía" value={displayName} onChangeText={setDisplayName} error={errors.displayName} maxLength={40} />
      {!editing && (
        <TextField label="Usuario" type="username" icon={AtSign} placeholder="Lo sugerimos con su nombre" value={username} onChangeText={(t) => {
            usernameTouched.current = true;
            setUsername(t.toLowerCase().replace(/\s/g, ''));
          }} error={errors.username} maxLength={20} />
      )}
      <TextField
        label={editing ? 'Nueva contraseña (opcional)' : 'Contraseña'}
        type="new-password"
        icon={KeyRound}
        placeholder="Mínimo 8 caracteres"
        value={password}
        onChangeText={setPassword}
        error={errors.password}
      />
      <DateField label="Fecha de nacimiento" value={birthday} onChange={setBirthday} max={new Date()} />
      <TextField
        label="RUT (opcional)"
        type="username"
        icon={IdCard}
        placeholder="12.345.678-5"
        value={rut}
        onChangeText={(t) => setRut(formatRut(t))}
        autoCapitalize="characters"
        maxLength={12}
        error={errors.rut}
        hint="Con su RUT conectamos su colegio (Betel) sin que tengas que buscar al alumno. Se guarda cifrado y solo lo ven sus adultos."
      />
      <AvatarPicker visible={picker} onClose={() => setPicker(false)} onPickUrl={setAvatarUrl} current={avatarUrl} />
    </AppModal>
  );
}
