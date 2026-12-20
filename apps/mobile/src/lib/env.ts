import { Platform } from 'react-native';

function resolveApiUrl(): string {
  const raw = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
  // The Android emulator reaches the host machine through 10.0.2.2.
  if (__DEV__ && Platform.OS === 'android' && /localhost|127\.0\.0\.1/.test(raw)) {
    return raw.replace(/localhost|127\.0\.0\.1/, '10.0.2.2');
  }
  return raw;
}

export const env = {
  apiUrl: resolveApiUrl(),
  clerkPublishableKey: process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '',
  githubRepo: process.env.EXPO_PUBLIC_GITHUB_REPO ?? 'luiscruzga/wsp-kids',
  apkUrl: process.env.EXPO_PUBLIC_APK_URL ?? '',
  webUrl: process.env.EXPO_PUBLIC_WEB_URL ?? '',
} as const;

/** Clerk is used only when a publishable key is configured; otherwise the app runs against mock auth. */
export const AUTH_MODE: 'clerk' | 'mock' = env.clerkPublishableKey ? 'clerk' : 'mock';
