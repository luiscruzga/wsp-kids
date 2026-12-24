import { Redirect, Stack } from 'expo-router';

import { AppShell } from '@/components/layout/AppShell';
import { PandiLoader } from '@/components/ui';
import { BlockGuard } from '@/features/blocks/BlockGuard';
import { GlobalEffects } from '@/features/GlobalEffects';
import { ProgressHost } from '@/features/progress/ProgressHost';
import { QuickShareFab } from '@/features/quick-share/QuickShareFab';
import { QuickShareProvider } from '@/features/quick-share/QuickShareProvider';
import { ScreenTimeGuard } from '@/features/screen-time/ScreenTimeGuard';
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
    <QuickShareProvider>
      <AppShell>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: theme.colors.bg }, animation: 'slide_from_right' }} />
        <GlobalEffects />
        <ProgressHost />
      </AppShell>
      <QuickShareFab />
      <ScreenTimeGuard />
      <BlockGuard />
    </QuickShareProvider>
  );
}
