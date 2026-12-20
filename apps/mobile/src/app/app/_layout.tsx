import { Redirect, Stack } from 'expo-router';

import { AppShell } from '@/components/layout/AppShell';
import { PandiLoader } from '@/components/ui';
import { GlobalEffects } from '@/features/GlobalEffects';
import { useMe } from '@/hooks/queries';
import { useAuthApi } from '@/lib/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function AppLayout() {
  const auth = useAuthApi();
  const me = useMe();
  const { theme } = useTheme();

  if (!auth.isLoaded) return <PandiLoader fullscreen />;
  if (!auth.isSignedIn) return <Redirect href="/sign-in" />;
  if (me.isLoading) return <PandiLoader fullscreen />;

  return (
    <AppShell>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg }, animation: 'slide_from_right' }} />
      <GlobalEffects />
    </AppShell>
  );
}
