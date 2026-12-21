/** Chat "skin card" (message kind 'skin'): flat preview + Probar / Guardar. */
import { router } from 'expo-router';
import { Bookmark, Shirt } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text, useToast } from '@/components/ui';
import { useSkinImg } from '@/features/avatar3d/hooks';
import { useSkinMutations } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { Message } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';

import { SkinPreview } from './SkinTile';

export function SkinCard({ message, mine, parentView }: { message: Message; mine: boolean; parentView?: boolean }) {
  const toast = useToast();
  const m = useSkinMutations();
  const [saved, setSaved] = useState(false);
  const img = useSkinImg(message.meta?.skinTextureUrl);
  const id = message.meta?.skinId;
  const btn = (label: string, Icon: typeof Shirt, onPress: () => void, dark = false) => (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', height: 34, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: dark ? palette.ink : palette.paper, transform: [{ scale: pressed ? 0.96 : 1 }] })}
    >
      <Icon size={14} color={dark ? palette.paper : palette.ink} />
      <Text variant="small" color={dark ? palette.paper : palette.ink}>
        {label}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ width: 220, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.bubblegum, overflow: 'hidden' }}>
      <View style={{ height: 150, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.cream, borderBottomWidth: 2, borderColor: palette.ink }}>
        {img.data ? <SkinPreview img={img.data} width={92} /> : <Text style={{ fontSize: 42 }}>{img.isError ? '🫥' : '👕'}</Text>}
      </View>
      <View style={{ padding: 10, gap: 8 }}>
        <Text variant="tiny" color={palette.ink}>
          SKIN
        </Text>
        <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
          {message.meta?.skinName || message.body}
        </Text>
        {!parentView && id && (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {btn('Probar', Shirt, () => router.push({ pathname: '/app/avatar', params: { trySkin: id } }), true)}
            {!mine &&
              btn(saved ? 'Guardada' : 'Guardar', Bookmark, async () => {
                if (saved) return;
                try {
                  await m.save.mutateAsync(id);
                  setSaved(true);
                  toast.success('¡Guardada en tus skins! 💾');
                } catch (e) {
                  toast.error('No se pudo guardar', errorMessage(e));
                }
              })}
          </View>
        )}
      </View>
    </View>
  );
}
