/** Kids (and parents) can add a game that no store search found: name, platform, link and a picture. */
import { Image } from 'expo-image';
import { Gamepad2, ImagePlus, Link2, Plus } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { AppModal, Button, Chip, Text, TextField, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { Game } from '@/lib/api-types';
import { pickImage, type PreparedImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { addManualGame, PLATFORM_LABEL, uploadPublicImage } from './api';

/** Fuera del componente: el React Compiler no admite ternarios ni `?.` dentro de un try. */
async function submitGame(img: PreparedImage | null, input: { name: string; platform: Game['platform']; url: string }) {
  const media = img ? await uploadPublicImage(img) : null;
  const placeId = input.url.match(/roblox\.com\/games\/(\d+)/)?.[1];
  return addManualGame({ name: input.name.trim(), platform: input.platform, url: input.url.trim() || undefined, mediaId: media?.id, robloxPlaceId: placeId });
}

const PLATFORMS = Object.entries(PLATFORM_LABEL) as [Game['platform'], string][];

export function AddGameModal({ visible, onClose, initialName = '', onAdded }: { visible: boolean; onClose: () => void; initialName?: string; onAdded?: (g: Game) => void }) {
  const { theme } = useTheme();
  const toast = useToast();
  const [name, setName] = useState(initialName);
  const [platform, setPlatform] = useState<Game['platform']>('roblox');
  const [url, setUrl] = useState('');
  const [img, setImg] = useState<PreparedImage | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (visible) {
      setName(initialName);
      setUrl('');
      setImg(null);
    }
  }, [visible, initialName]);

  useEffect(() => {
    if (/roblox\.com/i.test(url)) setPlatform('roblox');
    else if (/steampowered|steamcommunity/i.test(url)) setPlatform('pc');
    else if (/apps\.apple|play\.google/i.test(url)) setPlatform('mobile');
  }, [url]);

  const save = async () => {
    setSaving(true);
    try {
      const g = await submitGame(img, { name, platform, url });
      toast.success('¡Juego agregado!', 'Ya aparece para toda la pandilla.');
      if (onAdded) onAdded(g);
      onClose();
    } catch (e) {
      toast.error('No se pudo agregar', errorMessage(e));
    }
    setSaving(false);
  };

  return (
    <AppModal
      visible={visible}
      onClose={onClose}
      title="Agregar un juego"
      subtitle="¿No lo encontraste? Agrégalo tú."
      maxWidth={520}
      footer={
        <>
          <Button label="Cancelar" variant="ghost" onPress={onClose} />
          <Button label="Agregar" icon={Plus} onPress={save} loading={saving} disabled={name.trim().length < 2} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        <Pressable
          onPress={async () => setImg(await pickImage())}
          accessibilityRole="button"
          accessibilityLabel="Elegir imagen del juego"
          style={{ width: 120, height: 84, borderRadius: radius.md, borderWidth: 2, borderStyle: img ? 'solid' : 'dashed', borderColor: theme.colors.border, backgroundColor: theme.colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}
        >
          {img ? <Image source={{ uri: img.uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" /> : <ImagePlus size={28} color={theme.colors.textMuted} />}
        </Pressable>
        <Text variant="small" muted style={{ flex: 1 }}>
          Sube una captura o el logo del juego (opcional). Así tus amigos lo reconocen al tiro.
        </Text>
      </View>
      <TextField label="Nombre del juego" icon={Gamepad2} placeholder="Ej: Obby de colores" value={name} onChangeText={setName} maxLength={60} />
      <View style={{ gap: 6 }}>
        <Text variant="small">¿Dónde se juega?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {PLATFORMS.map(([value, label]) => (
            <Chip key={value} label={label} selected={platform === value} onPress={() => setPlatform(value)} small />
          ))}
        </View>
      </View>
      <TextField label="Link (opcional)" type="url" icon={Link2} placeholder="https://www.roblox.com/games/…" value={url} onChangeText={setUrl} />
    </AppModal>
  );
}
