/**
 * Avatar gallery: 12 free DiceBear styles (CC0 / CC BY 4.0, see README "Créditos") × many seeds
 * → 190+ varied avatars (cute, funny, robots, pixel, monsters…), plus "upload a photo".
 */
import { Image } from 'expo-image';
import { Camera, ImagePlus, Shuffle } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { AppModal, Button, Chip, Text } from '@/components/ui';
import { pickImage, type PreparedImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export const AVATAR_STYLES = [
  { id: 'adventurer', label: 'Aventura' },
  { id: 'big-smile', label: 'Sonrisas' },
  { id: 'fun-emoji', label: 'Emojis' },
  { id: 'bottts', label: 'Robots' },
  { id: 'pixel-art', label: 'Pixel' },
  { id: 'lorelei', label: 'Retratos' },
  { id: 'micah', label: 'Dibujos' },
  { id: 'notionists', label: 'Bocetos' },
  { id: 'open-peeps', label: 'Personas' },
  { id: 'thumbs', label: 'Pulgares' },
  { id: 'croodles', label: 'Garabatos' },
  { id: 'avataaars', label: 'Clásicos' },
] as const;

const SEEDS = ['Luna', 'Max', 'Kiwi', 'Coco', 'Toby', 'Mia', 'Rocky', 'Nala', 'Pipo', 'Lola', 'Zeta', 'Bolt', 'Nube', 'Fresa', 'Taco', 'Panda'];
const BGS = ['ffc83d', 'ff7aa8', '4da8ff', '2ec4a6', 'b9a6ff', 'ffb38a'];

export const avatarUrl = (style: string, seed: string, bg = 'ffc83d') => `https://api.dicebear.com/9.x/${style}/svg?seed=${encodeURIComponent(seed)}&backgroundColor=${bg}`;

export function defaultAvatarFor(name: string) {
  const style = AVATAR_STYLES[name.length % AVATAR_STYLES.length].id;
  return avatarUrl(style, name, BGS[name.length % BGS.length]);
}

export function AvatarPicker({
  visible,
  onClose,
  onPickUrl,
  onPickImage,
  current,
}: {
  visible: boolean;
  onClose: () => void;
  onPickUrl: (url: string) => void;
  onPickImage?: (img: PreparedImage) => void;
  current?: string | null;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const [style, setStyle] = useState<string>('adventurer');
  const [salt, setSalt] = useState(0);
  const urls = useMemo(() => SEEDS.map((s, i) => avatarUrl(style, salt ? `${s}${salt}` : s, BGS[i % BGS.length])), [style, salt]);

  const upload = async (camera: boolean) => {
    const img = await pickImage({ camera, square: true });
    if (img) {
      onPickImage?.(img);
      onClose();
    }
  };

  return (
    <AppModal visible={visible} onClose={onClose} title="Elige tu avatar" subtitle="Más de 190 opciones. ¡Toca 🔀 para ver otros!" maxWidth={640}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        {AVATAR_STYLES.map((s) => (
          <Chip key={s.id} label={s.label} selected={style === s.id} onPress={() => setStyle(s.id)} />
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {urls.map((u) => {
          const sel = u === current;
          return (
            <Pressable
              key={u}
              onPress={() => {
                onPickUrl(u);
                onClose();
              }}
              accessibilityLabel="Elegir este avatar"
              style={({ pressed, hovered }: any) => ({
                width: 76,
                height: 76,
                borderRadius: 24,
                borderWidth: sel ? 3 : 2,
                borderColor: sel ? c.primary : c.border,
                overflow: 'hidden',
                transform: [{ scale: pressed ? 0.92 : hovered ? 1.06 : 1 }, { rotate: hovered ? '-4deg' : '0deg' }],
                boxShadow: hovered ? `3px 3px 0px ${c.shadow}` : undefined,
              })}
            >
              <Image source={{ uri: u }} style={{ width: '100%', height: '100%' }} transition={150} cachePolicy="memory-disk" />
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Button label="Otros" icon={Shuffle} variant="secondary" onPress={() => setSalt((n) => n + 1)} />
        {onPickImage && <Button label="Subir foto" icon={ImagePlus} variant="secondary" onPress={() => upload(false)} />}
        {onPickImage && Platform.OS !== 'web' && <Button label="Cámara" icon={Camera} variant="secondary" onPress={() => upload(true)} />}
      </View>
      <Text variant="tiny" muted>
        Avatares por DiceBear (licencias libres CC0 / CC BY 4.0).
      </Text>
    </AppModal>
  );
}

export function AvatarPreview({ uri, size = 96 }: { uri?: string | null; size?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: radius.xl, borderWidth: 3, borderColor: theme.colors.border, overflow: 'hidden', boxShadow: `4px 4px 0px ${theme.colors.shadow}` }}>
      {uri ? <Image source={{ uri }} style={{ width: '100%', height: '100%' }} /> : null}
    </View>
  );
}
