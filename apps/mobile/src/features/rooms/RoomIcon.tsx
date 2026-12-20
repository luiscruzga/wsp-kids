import { Image } from 'expo-image';
import { View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Group room badge: image icon (game art, animated emoji, GIF, photo) or emoji on its color block. */
export function RoomIcon({ room, size = 42 }: { room: { emoji: string; color: string; iconUrl?: string | null }; size?: number }) {
  const { theme } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.33, backgroundColor: room.color, borderWidth: 2, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {room.iconUrl ? (
        <Image source={{ uri: room.iconUrl }} style={{ width: '100%', height: '100%' }} contentFit="cover" autoplay transition={150} />
      ) : (
        <Text style={{ fontSize: size * 0.52, lineHeight: size * 0.7 }}>{room.emoji}</Text>
      )}
    </View>
  );
}

export const notoGif = (cp: string) => `https://fonts.gstatic.com/s/e/notoemoji/latest/${cp}/512.gif`;
