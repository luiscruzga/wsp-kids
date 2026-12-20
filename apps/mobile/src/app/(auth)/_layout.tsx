import { Redirect, Stack } from 'expo-router';

import { PandiLoader } from '@/components/ui';
import { useAuthApi } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function AuthGroupLayout() {
  const auth = useAuthApi();
  const { theme } = useTheme();
  if (!auth.isLoaded) return <PandiLoader fullscreen />;
  if (auth.isSignedIn) return <Redirect href="/app" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg }, animation: 'slide_from_right' }} />;
}
