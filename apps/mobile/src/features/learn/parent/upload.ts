/** Uploads for study material: photos (camera / multi-select gallery) and PDFs (web). */
import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';

import { api } from '@/lib/api';
import { prepareImage, type PreparedImage } from '@/lib/media';

export const MAX_PAGES = 12;
export const MAX_BYTES = 4 * 1024 * 1024;

export interface LocalPage {
  key: string;
  kind: 'image' | 'pdf';
  /** preview uri (images) */
  uri: string | null;
  name: string;
  base64: string;
  mime: string;
  width?: number;
  height?: number;
  mediaId?: string;
  status: 'uploading' | 'done' | 'error';
}

let seq = 0;
const key = () => `p${Date.now()}-${seq++}`;

export function pageFromImage(img: PreparedImage, name = 'Página'): LocalPage {
  return { key: key(), kind: 'image', uri: img.dataUrl || img.uri, name, base64: img.base64, mime: img.mime, width: img.width, height: img.height, status: 'uploading' };
}

/** Approximate decoded size of a base64 string. */
export const base64Bytes = (b64: string) => Math.floor((b64.length * 3) / 4);

export async function uploadPage(p: LocalPage): Promise<string> {
  const res = await api<{ id: string; url: string }>('/v1/media', {
    method: 'POST',
    body: { dataBase64: p.base64, mime: p.mime, width: p.width, height: p.height, purpose: 'study' },
  });
  return res.id;
}

export async function takePhoto(): Promise<LocalPage | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted && Platform.OS !== 'web') return null;
  const res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  return pageFromImage(await prepareImage(res.assets[0].uri, 1800, 0.75), 'Foto');
}

export async function pickPhotos(limit: number): Promise<LocalPage[]> {
  if (limit <= 0) return [];
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1, allowsMultipleSelection: true, selectionLimit: limit, orderedSelection: true });
  if (res.canceled || !res.assets?.length) return [];
  const out: LocalPage[] = [];
  for (const a of res.assets.slice(0, limit)) out.push(pageFromImage(await prepareImage(a.uri, 1800, 0.75), a.fileName ?? 'Página'));
  return out;
}

export const canPickPdf = Platform.OS === 'web';

/** Web only: opens a file dialog for PDFs and returns them as pages (≤ 4 MB each). */
export function pickPdfs(limit: number): Promise<{ pages: LocalPage[]; tooBig: string[] }> {
  return new Promise((resolve) => {
    const doc = (globalThis as { document?: any }).document;
    if (!doc || limit <= 0) return resolve({ pages: [], tooBig: [] });
    const input = doc.createElement('input');
    input.type = 'file';
    input.accept = 'application/pdf';
    input.multiple = true;
    input.onchange = async () => {
      const files: any[] = Array.from(input.files ?? []).slice(0, limit);
      const pages: LocalPage[] = [];
      const tooBig: string[] = [];
      for (const f of files) {
        if (f.size > MAX_BYTES) {
          tooBig.push(f.name);
          continue;
        }
        const dataUrl: string = await new Promise((res, rej) => {
          const r = new (globalThis as any).FileReader();
          r.onload = () => res(String(r.result));
          r.onerror = rej;
          r.readAsDataURL(f);
        });
        pages.push({ key: key(), kind: 'pdf', uri: null, name: f.name, base64: dataUrl.split(',')[1] ?? '', mime: 'application/pdf', status: 'uploading' });
      }
      resolve({ pages, tooBig });
    };
    input.click();
  });
}
