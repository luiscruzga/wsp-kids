import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Wraps app.json with build variants (APP_VARIANT, set per profile in eas.json):
 * - `play` (eas profile `production`): AAB for Google Play. Store-only updates, no permission to install APKs,
 *   HTTPS only.
 * - `github` (default; `preview` / `development`): sideloaded APK that updates itself from GitHub Releases.
 */
// typed by hand: the app's tsconfig has no Node types (adding them globally would change timer types in src/)
const { existsSync } = require('fs') as { existsSync: (path: string) => boolean };

export default ({ config }: ConfigContext): ExpoConfig => {
  const variant = process.env.APP_VARIANT === 'play' ? 'play' : 'github';
  const android = config.android ?? {};
  const permissions = (android.permissions ?? []).filter((p) => variant !== 'play' || p !== 'android.permission.REQUEST_INSTALL_PACKAGES');
  // No advertising ID in any variant (Families policy: no ads / tracking for kids).
  const blocked = new Set([...(android.blockedPermissions ?? []), 'com.google.android.gms.permission.AD_ID']);
  if (variant === 'play') blocked.add('android.permission.REQUEST_INSTALL_PACKAGES');
  // Firebase config for native push (FCM). It is git-ignored, so CI writes it outside the project and passes
  // its absolute path in GOOGLE_SERVICES_FILE; locally a ./google-services.json is picked up if present.
  const servicesFile = process.env.GOOGLE_SERVICES_FILE || './google-services.json';
  const googleServicesFile = existsSync(servicesFile) ? servicesFile : android.googleServicesFile;

  const plugins = (config.plugins ?? []).map((p) => {
    if (!Array.isArray(p) || p[0] !== 'expo-build-properties') return p;
    const opts = p[1] as { android?: Record<string, unknown> };
    // Cleartext HTTP (http://192.168.x.x:4000) stays available in sideloaded APKs for local testing; the store build is HTTPS only.
    return ['expo-build-properties', { ...opts, android: { ...opts.android, usesCleartextTraffic: variant !== 'play' } }] as typeof p;
  });

  return {
    ...config,
    name: config.name ?? 'Pandi',
    slug: config.slug ?? 'pandi',
    android: { ...android, googleServicesFile, permissions, blockedPermissions: [...blocked] },
    plugins,
    extra: { ...config.extra, distribution: variant },
  };
};
