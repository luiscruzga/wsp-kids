/** Web: decode a picked image into RGBA with an <img> + 2D canvas. */
import type { Img } from '@/features/avatar3d/pixels';

export async function loadImageRGBA(uri: string, maxSide = 640): Promise<Img> {
  const el = new Image();
  el.crossOrigin = 'anonymous';
  el.src = uri;
  await el.decode();
  const k = Math.min(1, maxSide / Math.max(el.naturalWidth, el.naturalHeight));
  const w = Math.max(1, Math.round(el.naturalWidth * k));
  const h = Math.max(1, Math.round(el.naturalHeight * k));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(el, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h).data;
  return { w, h, data: new Uint8ClampedArray(data) };
}
