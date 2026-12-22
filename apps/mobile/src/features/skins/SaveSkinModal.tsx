/** Name + "share with friends" + upload PNG + create (or update) the skin. Optionally wear it right away. */
import { router } from 'expo-router';
import { Save } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AppModal, Button, Switch, Text, TextField, useToast } from '@/components/ui';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { uploadPng } from '@/features/avatar3d/hooks';
import type { Img } from '@/features/avatar3d/pixels';
import { useMyAvatar, useSaveAvatar, useSkinMutations } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Skin } from '@/lib/api-types';

export function SaveSkinModal({
  visible,
  onClose,
  img,
  source,
  initialName,
  editing,
}: {
  visible: boolean;
  onClose: () => void;
  img: Img | null;
  source: Skin['source'];
  initialName?: string;
  /** own skin being edited (PATCH instead of create) */
  editing?: Skin | null;
}) {
  const toast = useToast();
  const m = useSkinMutations();
  const mine = useMyAvatar();
  const saveAvatar = useSaveAvatar();
  const [name, setName] = useState(initialName ?? '');
  const [shared, setShared] = useState(editing?.shared ?? true);
  const [wear, setWear] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (visible) setName(editing?.name ?? initialName ?? '');
  }, [visible, editing, initialName]);

  const submit = async () => {
    if (!img) return;
    setBusy(true);
    const trimmed = name.trim();
    const base = normalizeConfig(mine.data?.config);
    const note = wear ? 'Ya la tienes puesta.' : undefined;
    const dest = wear ? '/app/avatar' : '/app/avatar/skins';
    const saveSkin = (mediaId: string) => (editing ? m.update.mutateAsync({ id: editing.id, name: trimmed, shared, mediaId }) : m.create.mutateAsync({ name: trimmed, mediaId, source, shared }));
    try {
      const media = await uploadPng(img);
      const skin = await saveSkin(media.id);
      if (wear) await saveAvatar.mutateAsync({ config: { ...base, skinId: skin.id } });
      toast.success('¡Skin guardada! 🎨', note);
      onClose();
      router.replace(dest);
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    }
    setBusy(false);
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Guardar skin"
      subtitle="Ponle un nombre bonito"
      footer={<Button label="Guardar" icon={Save} full loading={busy} disabled={name.trim().length < 1 || !img} onPress={submit} />}
    >
      <View style={{ gap: 14 }}>
        <TextField label="Nombre" value={name} onChangeText={setName} maxLength={40} placeholder="Mi dino espacial" />
        <Switch label="Compartir con mis amigos" description="Tus amigos la verán en «Skins de mis amigos»." value={shared} onChange={setShared} />
        <Switch label="Ponérmela ahora" value={wear} onChange={setWear} />
        {source === 'image' && (
          <Text variant="small" muted>
            Tus papás pueden ver las skins que haces con fotos 📷
          </Text>
        )}
      </View>
    </AppModal>
  );
}
