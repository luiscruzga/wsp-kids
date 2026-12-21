/**
 * Web-only image helpers for the sticker creator:
 * - removePaperBackground: flood-fills the background from the borders (great for drawings on white paper).
 * - removePersonBackground: MediaPipe selfie segmentation (already used by call filters, loaded from CDN).
 * - addDieCutOutline: white "sticker" border + thin ink line around the visible pixels.
 * - exportSvgElement: rasterizes the editor <svg> to a 512×512 WebP (PNG fallback).
 */
import { loadSegmenter } from '@/features/call/filters/mediapipe.web';

export const cutoutSupported = true;

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo leer la imagen'));
    img.src = src;
  });
}

function canvasFor(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
}

const MAX = 720;

async function drawScaled(src: string) {
  const img = await loadImg(src);
  const s = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * s);
  const h = Math.round(img.naturalHeight * s);
  const { c, ctx } = canvasFor(w, h);
  ctx.drawImage(img, 0, 0, w, h);
  return { c, ctx, w, h };
}

export interface Cutout {
  dataUrl: string;
  width: number;
  height: number;
}

/** Removes the paper/background color connected to the borders (tolerance in RGB distance). */
export async function removePaperBackground(src: string, tolerance = 52): Promise<Cutout> {
  const { c, ctx, w, h } = await drawScaled(src);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  // average border color
  let r = 0,
    g = 0,
    b = 0,
    n = 0;
  const sample = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    r += d[i]!;
    g += d[i + 1]!;
    b += d[i + 2]!;
    n++;
  };
  for (let x = 0; x < w; x += 4) {
    sample(x, 0);
    sample(x, h - 1);
  }
  for (let y = 0; y < h; y += 4) {
    sample(0, y);
    sample(w - 1, y);
  }
  r /= n;
  g /= n;
  b /= n;
  const tol2 = tolerance * tolerance;
  const near = (i: number) => {
    const dr = d[i]! - r,
      dg = d[i + 1]! - g,
      db = d[i + 2]! - b;
    return dr * dr + dg * dg + db * db <= tol2;
  };
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (p: number) => {
    if (!seen[p] && near(p * 4)) {
      seen[p] = 1;
      stack.push(p);
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (stack.length) {
    const p = stack.pop()!;
    d[p * 4 + 3] = 0;
    const x = p % w;
    if (x > 0) push(p - 1);
    if (x < w - 1) push(p + 1);
    if (p >= w) push(p - w);
    if (p < w * (h - 1)) push(p + w);
  }
  // soften: pixels next to removed ones get half alpha
  for (let p = w; p < w * (h - 1); p++) {
    if (d[p * 4 + 3] === 0) continue;
    if (seen[p - 1] || seen[p + 1] || seen[p - w] || seen[p + w]) d[p * 4 + 3] = 150;
  }
  ctx.putImageData(img, 0, 0);
  return { dataUrl: c.toDataURL('image/png'), width: w, height: h };
}

/** Keeps the person (selfie segmentation). Throws if MediaPipe can't load. */
export async function removePersonBackground(src: string): Promise<Cutout> {
  const { c, ctx, w, h } = await drawScaled(src);
  const seg = await loadSegmenter();
  const res = (seg as unknown as { segmentForVideo(i: HTMLCanvasElement, ts: number): ReturnType<typeof seg.segmentForVideo> }).segmentForVideo(c, performance.now());
  const m = res.confidenceMasks?.[0];
  if (!m) throw new Error('No encontramos a nadie en la foto');
  const conf = m.getAsFloat32Array();
  const { c: mc, ctx: mctx } = canvasFor(m.width, m.height);
  const mask = mctx.createImageData(m.width, m.height);
  for (let i = 0, j = 0; i < conf.length; i++, j += 4) {
    mask.data[j] = mask.data[j + 1] = mask.data[j + 2] = 255;
    mask.data[j + 3] = Math.min(1, Math.max(0, (conf[i]! - 0.3) * 2.5)) * 255;
  }
  mctx.putImageData(mask, 0, 0);
  res.confidenceMasks?.forEach((x) => x.close());
  res.close?.();
  const { c: out, ctx: octx } = canvasFor(w, h);
  octx.drawImage(mc, 0, 0, w, h);
  octx.globalCompositeOperation = 'source-in';
  octx.drawImage(c, 0, 0);
  void ctx;
  return { dataUrl: out.toDataURL('image/png'), width: w, height: h };
}

/** Classic die-cut sticker border around non-transparent pixels. */
export async function addDieCutOutline(src: string, white = 14, ink = 4): Promise<Cutout> {
  const img = await loadImg(src);
  const pad = white + ink + 2;
  const w = img.naturalWidth + pad * 2;
  const h = img.naturalHeight + pad * 2;
  const silhouette = (radius: number, color: string) => {
    const { c, ctx } = canvasFor(w, h);
    const steps = 28;
    for (let k = 0; k < steps; k++) {
      const a = (k / steps) * Math.PI * 2;
      ctx.drawImage(img, pad + Math.cos(a) * radius, pad + Math.sin(a) * radius);
    }
    ctx.drawImage(img, pad, pad);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, w, h);
    return c;
  };
  const { c, ctx } = canvasFor(w, h);
  ctx.drawImage(silhouette(white + ink, '#1E1B2E'), 0, 0);
  ctx.drawImage(silhouette(white, '#FFFFFF'), 0, 0);
  ctx.drawImage(img, pad, pad);
  return { dataUrl: c.toDataURL('image/png'), width: w, height: h };
}

/** Rasterizes the editor's <svg> (found inside the element with id `hostId`) to 512×512. */
export async function exportSvgElement(hostId: string, _svgRef: unknown): Promise<{ base64: string; mime: 'image/png' | 'image/webp' }> {
  const svg = document.getElementById(hostId)?.querySelector('svg');
  if (!svg) throw new Error('No encontramos el sticker');
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', '512');
  clone.setAttribute('height', '512');
  clone.removeAttribute('style');
  const xml = new XMLSerializer().serializeToString(clone);
  const url = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }));
  try {
    const img = await loadImg(url);
    const { c, ctx } = canvasFor(512, 512);
    ctx.drawImage(img, 0, 0, 512, 512);
    let dataUrl = c.toDataURL('image/webp', 0.9);
    let mime: 'image/png' | 'image/webp' = 'image/webp';
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = c.toDataURL('image/png');
      mime = 'image/png';
    }
    return { base64: dataUrl.split(',')[1]!, mime };
  } finally {
    URL.revokeObjectURL(url);
  }
}
