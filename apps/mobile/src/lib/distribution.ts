import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { env } from './env';

/**
 * Where this build comes from (set by app.config.ts from APP_VARIANT):
 * - `play`: Google Play (AAB). Updates come only from the store: no APK self-update and no REQUEST_INSTALL_PACKAGES.
 * - `github`: sideloaded APK from GitHub Releases, with the in-app updater (src/lib/update-service.ts).
 */
export type Distribution = 'play' | 'github';

export const distribution: Distribution = Constants.expoConfig?.extra?.distribution === 'play' ? 'play' : 'github';
export const isPlayBuild = Platform.OS === 'android' && distribution === 'play';

const androidPackage = Constants.expoConfig?.android?.package ?? 'com.luiscruzga.pandi';
export const playStoreUrl = `https://play.google.com/store/apps/details?id=${androidPackage}`;

export async function openPlayStore() {
  const market = `market://details?id=${androidPackage}`;
  if (await Linking.canOpenURL(market).catch(() => false)) return Linking.openURL(market);
  return Linking.openURL(playStoreUrl);
}

/** Public legal pages (apps/mobile/public/legal, served by the web deploy). Required by Google Play. */
const webBase = Platform.OS === 'web' ? '' : (env.webUrl || 'https://pandi-web.vercel.app').replace(/\/$/, '');
export const privacyPolicyUrl = `${webBase}/privacidad`;
export const deleteAccountUrl = `${webBase}/eliminar-cuenta`;

export const openPrivacyPolicy = () => Linking.openURL(privacyPolicyUrl);
