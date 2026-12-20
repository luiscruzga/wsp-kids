import { router } from 'expo-router';
import { View } from 'react-native';

import { Logo } from '@/components/brand';
import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export default function NotFound() {
  const { theme } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, backgroundColor: theme.colors.bg }}>
      <Logo size={96} animated />
      <Text variant="hero">404</Text>
      <Text muted center>
        ¡Ups! Esta sala no existe… o se escondió muy bien.
      </Text>
      <Button label="Volver al inicio" onPress={() => router.replace('/')} />
    </View>
  );
}
