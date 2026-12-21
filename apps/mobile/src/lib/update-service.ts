/**
 * Auto-update for the sideloaded Android APK. Checks GitHub Releases of
 * EXPO_PUBLIC_GITHUB_REPO (published by .github/workflows/android-apk.yml on every v* tag),
 * downloads the .apk with progress and hands it to the Android package installer.
 * Disabled in the Google Play build (`isPlayBuild`): Play forbids apps that update themselves outside the store.
 */
import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';

import { isPlayBuild } from './distribution';
import { env } from './env';
import { prefs } from './storage';

export interface UpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  apkUrl?: string;
  releaseNotes?: string;
  publishedAt?: string;
}

const CHECK_INTERVAL_MS = 60 * 60 * 1000;

export function currentVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

export function isNewerVersion(remote: string, current: string): boolean {
  const parse = (v: string) => v.replace(/^v/i, '').split('-')[0].split('.').map((n) => parseInt(n, 10) || 0);
  const r = parse(remote);
  const c = parse(current);
  for (let i = 0; i < Math.max(r.length, c.length); i++) {
    if ((r[i] ?? 0) > (c[i] ?? 0)) return true;
    if ((r[i] ?? 0) < (c[i] ?? 0)) return false;
  }
  return false;
}

export async function autoUpdateEnabled(): Promise<boolean> {
  return (await prefs.get('autoUpdate')) !== 'false';
}

export async function setAutoUpdate(v: boolean) {
  await prefs.set('autoUpdate', String(v));
}

export async function checkForUpdate(force = false): Promise<UpdateInfo> {
  const cur = currentVersion();
  const none: UpdateInfo = { currentVersion: cur, latestVersion: cur, hasUpdate: false };
  if (Platform.OS !== 'android' || isPlayBuild) return none; // web is always up to date; store builds update through the store
  if (!force) {
    const last = Number((await prefs.get('lastUpdateCheck')) ?? 0);
    if (Date.now() - last < CHECK_INTERVAL_MS) return none;
  }
  try {
    const res = await fetch(`https://api.github.com/repos/${env.githubRepo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    await prefs.set('lastUpdateCheck', String(Date.now()));
    if (!res.ok) return none;
    const release = await res.json();
    const latest = String(release.tag_name ?? cur).replace(/^v/i, '');
    const apk = (release.assets ?? []).find((a: any) => String(a.name).toLowerCase().endsWith('.apk'));
    return {
      currentVersion: cur,
      latestVersion: latest,
      hasUpdate: isNewerVersion(latest, cur),
      apkUrl: env.apkUrl || apk?.browser_download_url || release.html_url,
      releaseNotes: release.body ?? '',
      publishedAt: release.published_at,
    };
  } catch {
    return none;
  }
}

/** Downloads the APK into the cache with progress (0..1) and returns its local file. */
export async function downloadApk(url: string, version: string, onProgress: (p: number) => void): Promise<File> {
  const target = new File(Paths.cache, `pandi-${version.replace(/[^\w.-]/g, '')}.apk`);
  if (target.exists) target.delete();
  const res = await fetch(url);
  if (!res.ok || !res.body) {
    onProgress(0.05);
    const file = await File.downloadFileAsync(url, target);
    onProgress(1);
    return file;
  }
  const total = Number(res.headers.get('content-length') ?? 0);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (total) onProgress(received / total);
  }
  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const ch of chunks) {
    bytes.set(ch, offset);
    offset += ch.length;
  }
  if (received < 1024 * 1024) throw new Error('La descarga quedó incompleta.');
  target.create();
  target.write(bytes);
  onProgress(1);
  return target;
}

export async function installApk(file: File) {
  const contentUri = file.contentUri;
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    type: 'application/vnd.android.package-archive',
    flags: 0x00000001 | 0x10000000, // GRANT_READ_URI_PERMISSION | NEW_TASK
  });
}

export async function openReleasePage(url?: string) {
  await Linking.openURL(url ?? `https://github.com/${env.githubRepo}/releases/latest`);
}
