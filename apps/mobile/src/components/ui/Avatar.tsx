import { Image } from 'expo-image';
import { View } from 'react-native';

import { initials } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { candy } from '@/theme/tokens';
import { Text } from './Text';

export function colorFor(seed: string | null | undefined): string {
  let h = 0;
  for (const ch of seed ?? '') h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return candy[h % candy.length];
}

export function Avatar({
  uri,
  name,
  size = 44,
  online,
  ring,
}: {
  uri?: string | null;
  name?: string | null;
  size?: number;
  online?: boolean;
  ring?: string;
}) {
  const { theme } = useTheme();
  const r = Math.round(size / 3);
  return (
    <View style={{ width: size, height: size }}>
      <View
        style={{
          width: size,
          height: size,
          borderRadius: r,
          borderWidth: 2,
          borderColor: ring ?? theme.colors.border,
          backgroundColor: colorFor(name),
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {uri ? (
          <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="cover" transition={200} cachePolicy="memory-disk" accessibilityLabel={name ?? undefined} />
        ) : (
          <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: size * 0.38, color: '#1E1B2E' }}>{initials(name)}</Text>
        )}
      </View>
      {online !== undefined && (
        <View
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: size * 0.3,
            height: size * 0.3,
            borderRadius: size,
            borderWidth: 2,
            borderColor: theme.colors.bg,
            backgroundColor: online ? theme.colors.success : theme.colors.borderSoft,
          }}
        />
      )}
    </View>
  );
}

export function AvatarStack({ users, size = 28, max = 4 }: { users: { avatarUrl: string | null; displayName: string; id: string }[]; size?: number; max?: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {users.slice(0, max).map((u, i) => (
        <View key={u.id} style={{ marginLeft: i ? -size * 0.35 : 0, zIndex: max - i }}>
          <Avatar uri={u.avatarUrl} name={u.displayName} size={size} />
        </View>
      ))}
    </View>
  );
}
