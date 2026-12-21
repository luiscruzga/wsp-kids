/** Profile "Mi avatar" slot: link to the 3D creator and skins (no WebGL here, keeps the profile light). */
import { router } from 'expo-router';
import { Shirt, Sparkles } from 'lucide-react-native';
import { View } from 'react-native';

import { Avatar, Button, Card, Text } from '@/components/ui';
import { useMyAvatar } from '@/hooks/queries';
import { palette } from '@/theme/tokens';

export function MyAvatarCard({ avatarUrl, name }: { avatarUrl: string | null; name: string }) {
  const q = useMyAvatar();
  const has = !!q.data?.config;
  return (
    <Card tint={palette.sunshine}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
        <Avatar uri={avatarUrl} name={name} size={64} />
        <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
          <Text variant="h3" color={palette.ink}>
            Mi avatar 3D
          </Text>
          <Text variant="small" color={palette.ink2}>
            {has ? 'Cámbiale la ropa, pruébate skins y hazlo bailar 💃' : '¡Crea tu personaje 3D y úsalo como foto de perfil!'}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button icon={Sparkles} label={has ? 'Editar' : 'Crear'} size="sm" onPress={() => router.push('/app/avatar')} />
          <Button icon={Shirt} label="Skins" size="sm" variant="secondary" onPress={() => router.push('/app/avatar/skins')} />
        </View>
      </View>
    </Card>
  );
}
