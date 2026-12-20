import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

import { api } from './api';

export interface PreparedImage {
  dataUrl: string;
  base64: string;
  mime: string;
  width: number;
  height: number;
  uri: string;
}

/** Downscale + recompress so uploads stay well under the 4 MB serverless body limit. */
export async function prepareImage(uri: string, maxSide = 1600, quality = 0.78): Promise<PreparedImage> {
  const ctx = ImageManipulator.manipulate(uri);
  const probe = await ctx.renderAsync();
  const scale = Math.min(1, maxSide / Math.max(probe.width, probe.height));
  const ctx2 = ImageManipulator.manipulate(uri);
  if (scale < 1) ctx2.resize({ width: Math.round(probe.width * scale), height: Math.round(probe.height * scale) });
  const img = await ctx2.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: quality, base64: true });
  const base64 = out.base64 ?? '';
  return { base64, mime: 'image/jpeg', dataUrl: `data:image/jpeg;base64,${base64}`, width: out.width, height: out.height, uri: out.uri };
}

export async function pickImage(opts: { camera?: boolean; square?: boolean } = {}): Promise<PreparedImage | null> {
  const perm = opts.camera ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted && !opts.camera) {
    // web never needs the permission; native may be "limited"
    if (perm.status === 'denied') return null;
  }
  const launch = opts.camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const res = await launch({ mediaTypes: ['images'], quality: 1, allowsEditing: !!opts.square, aspect: opts.square ? [1, 1] : undefined });
  if (res.canceled || !res.assets?.[0]) return null;
  return prepareImage(res.assets[0].uri, opts.square ? 512 : 1600);
}

/** Pick (or shoot) an image and return its raw URI, without recompressing (quick-share does that). */
export async function pickImageUri(opts: { camera?: boolean } = {}): Promise<string | null> {
  if (opts.camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return null;
  }
  const launch = opts.camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const res = await launch({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled || !res.assets?.[0]) return null;
  return res.assets[0].uri;
}

export async function uploadImage(img: PreparedImage, roomId?: string): Promise<{ id: string; url: string }> {
  return api('/v1/media', { method: 'POST', body: { dataBase64: img.base64, mime: img.mime, width: img.width, height: img.height, roomId } });
}
