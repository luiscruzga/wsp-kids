import { Redirect } from 'expo-router';

import { PandiLoader } from '@/components/ui';
import { useAuthApi } from '@/lib/auth';

/** Native entry: straight into the app (the landing page is web-only, see index.web.tsx). */
export default function Index() {
  const auth = useAuthApi();
  if (!auth.isLoaded) return <PandiLoader fullscreen />;
  return <Redirect href={auth.isSignedIn ? '/app' : '/sign-in'} />;
}
