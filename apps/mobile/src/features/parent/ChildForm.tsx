import { useQueryClient } from '@tanstack/react-query';
import { AtSign, KeyRound, Pencil, Smile } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Avatar, Button, DateField, Text, TextField, useToast } from '@/components/ui';
import { AvatarPicker, defaultAvatarFor } from '@/features/AvatarPicker';
import { patch, post } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { ChildWithSettings } from '@/lib/api-types';

/** Create or edit a child account (username + password; kids don't need email or phone). */
export function ChildForm({ visible, onClose, child }: { visible: boolean; onClose: () => void; child?: ChildWithSettings | null }) {
  const qc = useQueryClient();
  const toast = useToast();
  const editing = !!child;
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [birthday, setBirthday] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [picker, setPicker] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setDisplayName(child?.displayName ?? '');
    setUsername(child?.username ?? '');
    setPassword('');
    setBirthday(child?.birthday ?? null);
    setAvatarUrl(child?.avatarUrl ?? null);
    setErrors({});
  }, [visible, child]);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (displayName.trim().length < 2) e.displayName = 'Escribe su nombre.';
    if (!editing && !/^[a-z0-9_.]{3,20}$/.test(username)) e.username = '3 a 20 letras minúsculas, números, punto o guion bajo.';
    if ((!editing || password) && password.length < 8) e.password = 'Mínimo 8 caracteres.';
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      const body = { displayName: displayName.trim(), birthday, avatarUrl: avatarUrl ?? defaultAvatarFor(displayName.trim()), ...(password ? { password } : {}) };
      if (editing) await patch(`/v1/parent/children/${child!.id}`, body);
      else await post('/v1/parent/children', { ...body, username });
      await qc.invalidateQueries({ queryKey: ['parent', 'children'] });
      await qc.invalidateQueries({ queryKey: ['me'] });
      toast.success(editing ? 'Datos actualizados' : `¡${displayName.trim()} ya tiene su cuenta!`, editing ? undefined : `Usuario: ${username}`);
      onClose();
    } catch (err) {
      toast.error('No se pudo guardar', errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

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
        <TextField label="Usuario" type="username" icon={AtSign} placeholder="sofi_123" value={username} onChangeText={(t) => setUsername(t.toLowerCase().replace(/\s/g, ''))} error={errors.username} maxLength={20} />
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
      <AvatarPicker visible={picker} onClose={() => setPicker(false)} onPickUrl={setAvatarUrl} current={avatarUrl} />
    </AppModal>
  );
}
