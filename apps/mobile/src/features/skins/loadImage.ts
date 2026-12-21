/** Native: decode a picked image into RGBA (resize with expo-image-manipulator, decode the JPEG in JS with jpeg-js). */
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { decode } from 'jpeg-js';

import { base64ToBytes, type Img } from '@/features/avatar3d/pixels';

export async function loadImageRGBA(uri: string, maxSide = 640): Promise<Img> {
  const probe = await ImageManipulator.manipulate(uri).renderAsync();
  const k = Math.min(1, maxSide / Math.max(probe.width, probe.height));
  const ctx = ImageManipulator.manipulate(uri);
  if (k < 1) ctx.resize({ width: Math.round(probe.width * k), height: Math.round(probe.height * k) });
  const out = await (await ctx.renderAsync()).saveAsync({ format: SaveFormat.JPEG, compress: 0.92, base64: true });
  const raw = decode(base64ToBytes(out.base64 ?? ''), { useTArray: true, formatAsRGBA: true });
  return { w: raw.width, h: raw.height, data: new Uint8ClampedArray(raw.data.buffer, raw.data.byteOffset, raw.data.byteLength) };
}
