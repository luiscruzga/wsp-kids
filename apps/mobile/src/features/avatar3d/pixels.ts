/** Tiny RGBA image helpers shared by the avatar texture, skin editor and drawing → skin pipeline (pure JS, both platforms). */
import { unzlibSync, zlibSync } from 'fflate';

export interface Img {
  w: number;
  h: number;
  /** RGBA, top-down rows */
  data: Uint8ClampedArray;
}
export type RGBA = [number, number, number, number];

export const createImg = (w: number, h: number, fill?: RGBA): Img => {
  const data = new Uint8ClampedArray(w * h * 4);
  if (fill) for (let i = 0; i < data.length; i += 4) data.set(fill, i);
  return { w, h, data };
};
export const cloneImg = (img: Img): Img => ({ w: img.w, h: img.h, data: new Uint8ClampedArray(img.data) });

export function hexToRgba(hex: string, a = 255): RGBA {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255, a];
}
export const rgbaToHex = (c: RGBA | number[]) => `#${[c[0], c[1], c[2]].map((v) => Math.round(v!).toString(16).padStart(2, '0')).join('')}`;
export const shade = (c: RGBA, k: number): RGBA => [c[0] * k, c[1] * k, c[2] * k, c[3]].map((v, i) => (i === 3 ? v : Math.max(0, Math.min(255, Math.round(v))))) as RGBA;
export const mix = (a: RGBA, b: RGBA, t: number): RGBA => [0, 1, 2, 3].map((i) => Math.round(a[i]! + (b[i]! - a[i]!) * t)) as RGBA;

export function getPx(img: Img, x: number, y: number): RGBA {
  const i = (y * img.w + x) * 4;
  return [img.data[i]!, img.data[i + 1]!, img.data[i + 2]!, img.data[i + 3]!];
}
export function setPx(img: Img, x: number, y: number, c: RGBA | readonly number[]) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const i = (y * img.w + x) * 4;
  img.data[i] = c[0]!;
  img.data[i + 1] = c[1]!;
  img.data[i + 2] = c[2]!;
  img.data[i + 3] = c[3]!;
}
/** Alpha-blend `c` over the pixel. */
export function blendPx(img: Img, x: number, y: number, c: RGBA) {
  if (x < 0 || y < 0 || x >= img.w || y >= img.h) return;
  const a = c[3] / 255;
  if (a >= 1) return setPx(img, x, y, c);
  if (a <= 0) return;
  const i = (y * img.w + x) * 4;
  const d = img.data;
  const da = d[i + 3]! / 255;
  const oa = a + da * (1 - a);
  for (let k = 0; k < 3; k++) d[i + k] = (c[k]! * a + d[i + k]! * da * (1 - a)) / (oa || 1);
  d[i + 3] = oa * 255;
}
export function fillRect(img: Img, x: number, y: number, w: number, h: number, c: RGBA) {
  for (let yy = Math.max(0, y); yy < Math.min(img.h, y + h); yy++) for (let xx = Math.max(0, x); xx < Math.min(img.w, x + w); xx++) blendPx(img, xx, yy, c);
}
/** Draw `src` over `dst` at (dx, dy) (alpha blend). */
export function drawImg(dst: Img, src: Img, dx: number, dy: number) {
  for (let y = 0; y < src.h; y++)
    for (let x = 0; x < src.w; x++) {
      const i = (y * src.w + x) * 4;
      if (src.data[i + 3]) blendPx(dst, dx + x, dy + y, [src.data[i]!, src.data[i + 1]!, src.data[i + 2]!, src.data[i + 3]!]);
    }
}
export function cropImg(src: Img, x: number, y: number, w: number, h: number): Img {
  const out = createImg(w, h);
  for (let yy = 0; yy < h; yy++) {
    const sy = y + yy;
    if (sy < 0 || sy >= src.h) continue;
    for (let xx = 0; xx < w; xx++) {
      const sx = x + xx;
      if (sx < 0 || sx >= src.w) continue;
      const si = (sy * src.w + sx) * 4;
      out.data.set(src.data.subarray(si, si + 4), (yy * w + xx) * 4);
    }
  }
  return out;
}
/** Resize with bilinear (smooth) or nearest sampling. */
export function resizeImg(src: Img, w: number, h: number, nearest = false): Img {
  const out = createImg(w, h);
  const sx = src.w / w;
  const sy = src.h / h;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (nearest || (sx >= 2 && sy >= 2)) {
        // box filter when shrinking a lot, nearest when asked
        if (nearest) {
          const i = (Math.min(src.h - 1, Math.floor((y + 0.5) * sy)) * src.w + Math.min(src.w - 1, Math.floor((x + 0.5) * sx))) * 4;
          out.data.set(src.data.subarray(i, i + 4), o);
        } else {
          const x0 = Math.floor(x * sx);
          const y0 = Math.floor(y * sy);
          const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
          const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
          let r = 0, g = 0, b = 0, a = 0, n = 0;
          for (let yy = y0; yy < y1; yy++)
            for (let xx = x0; xx < x1; xx++) {
              const i = (yy * src.w + xx) * 4;
              const al = src.data[i + 3]!;
              r += src.data[i]! * al;
              g += src.data[i + 1]! * al;
              b += src.data[i + 2]! * al;
              a += al;
              n++;
            }
          out.data[o] = a ? r / a : 0;
          out.data[o + 1] = a ? g / a : 0;
          out.data[o + 2] = a ? b / a : 0;
          out.data[o + 3] = a / n;
        }
        continue;
      }
      const fx = Math.max(0, (x + 0.5) * sx - 0.5);
      const fy = Math.max(0, (y + 0.5) * sy - 0.5);
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = Math.min(src.w - 1, x0 + 1);
      const y1 = Math.min(src.h - 1, y0 + 1);
      const tx = fx - x0;
      const ty = fy - y0;
      for (let k = 0; k < 4; k++) {
        const a = src.data[(y0 * src.w + x0) * 4 + k]!;
        const b = src.data[(y0 * src.w + x1) * 4 + k]!;
        const c = src.data[(y1 * src.w + x0) * 4 + k]!;
        const d = src.data[(y1 * src.w + x1) * 4 + k]!;
        out.data[o + k] = (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
      }
    }
  return out;
}
export const flipX = (src: Img): Img => {
  const out = createImg(src.w, src.h);
  for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) setPx(out, src.w - 1 - x, y, getPx(src, x, y));
  return out;
};
export const imgEquals = (a: Img, b: Img) => a.w === b.w && a.h === b.h && a.data.every((v, i) => v === b.data[i]);

// ───────────── PNG (RGBA 8-bit) ─────────────

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Uint8Array, start: number, end: number) {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function encodePng(img: Img, level: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 = 6): Uint8Array {
  const stride = img.w * 4;
  const raw = new Uint8Array((stride + 1) * img.h);
  for (let y = 0; y < img.h; y++) {
    // filter 1 (Sub) compresses pixel art well
    const o = y * (stride + 1);
    raw[o] = 1;
    const row = y * stride;
    for (let x = 0; x < stride; x++) raw[o + 1 + x] = (img.data[row + x]! - (x >= 4 ? img.data[row + x - 4]! : 0)) & 255;
  }
  const idat = zlibSync(raw, { level });
  const chunks: [string, Uint8Array][] = [
    ['IHDR', new Uint8Array([...u32(img.w), ...u32(img.h), 8, 6, 0, 0, 0])],
    ['IDAT', idat],
    ['IEND', new Uint8Array(0)],
  ];
  const total = 8 + chunks.reduce((n, [, d]) => n + 12 + d.length, 0);
  const out = new Uint8Array(total);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let p = 8;
  for (const [type, data] of chunks) {
    out.set(u32(data.length), p);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    out.set(data, p + 8);
    out.set(u32(crc32(out, p + 4, p + 8 + data.length)), p + 8 + data.length);
    p += 12 + data.length;
  }
  return out;
}
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

/** Decodes non-interlaced 8-bit RGBA / RGB / gray(+alpha) / palette PNGs (our own skins and simple images). */
export function decodePng(buf: Uint8Array): Img {
  const rd = (p: number) => ((buf[p]! << 24) | (buf[p + 1]! << 16) | (buf[p + 2]! << 8) | buf[p + 3]!) >>> 0;
  let p = 8;
  let w = 0, h = 0, depth = 8, ctype = 6, interlace = 0;
  let plte: Uint8Array | null = null;
  let trns: Uint8Array | null = null;
  const parts: Uint8Array[] = [];
  while (p < buf.length) {
    const len = rd(p);
    const type = String.fromCharCode(buf[p + 4]!, buf[p + 5]!, buf[p + 6]!, buf[p + 7]!);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') {
      w = rd(p + 8);
      h = rd(p + 12);
      depth = data[8]!;
      ctype = data[9]!;
      interlace = data[12]!;
    } else if (type === 'PLTE') plte = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') parts.push(data);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || interlace) throw new Error('PNG no soportado');
  const total = parts.reduce((n, d) => n + d.length, 0);
  const z = new Uint8Array(total);
  let o = 0;
  for (const d of parts) {
    z.set(d, o);
    o += d.length;
  }
  const raw = unzlibSync(z);
  const bpp = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[ctype] ?? 4;
  const stride = w * bpp;
  const px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[dst + x - bpp]! : 0;
      const b = y ? px[dst - stride + x]! : 0;
      const c = x >= bpp && y ? px[dst - stride + x - bpp]! : 0;
      let v = raw[src + x]!;
      if (f === 1) v += a;
      else if (f === 2) v += b;
      else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[dst + x] = v & 255;
    }
  }
  const img = createImg(w, h);
  for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
    const d = i * 4;
    if (ctype === 6) img.data.set(px.subarray(j, j + 4), d);
    else if (ctype === 2) img.data.set([px[j]!, px[j + 1]!, px[j + 2]!, 255], d);
    else if (ctype === 0) img.data.set([px[j]!, px[j]!, px[j]!, 255], d);
    else if (ctype === 4) img.data.set([px[j]!, px[j]!, px[j]!, px[j + 1]!], d);
    else if (ctype === 3 && plte) {
      const k = px[j]!;
      img.data.set([plte[k * 3]!, plte[k * 3 + 1]!, plte[k * 3 + 2]!, trns && k < trns.length ? trns[k]! : 255], d);
    }
  }
  return img;
}

// ───────────── base64 (no Buffer/atob dependency) ─────────────
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_INV = (() => {
  const t = new Uint8Array(256);
  for (let i = 0; i < 64; i++) t[B64.charCodeAt(i)] = i;
  return t;
})();
export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const chunk: string[] = [];
  for (let i = 0; i < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    chunk.push(B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < bytes.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < bytes.length ? B64[n & 63]! : '='));
    if (chunk.length >= 4096) {
      out += chunk.join('');
      chunk.length = 0;
    }
  }
  return out + chunk.join('');
}
export function base64ToBytes(b64: string): Uint8Array {
  const s = b64.replace(/^data:[^,]+,/, '').replace(/[^A-Za-z0-9+/]/g, '');
  const len = Math.floor((s.length * 3) / 4);
  const out = new Uint8Array(len);
  let o = 0;
  for (let i = 0; i < s.length; i += 4) {
    const n = (B64_INV[s.charCodeAt(i)]! << 18) | (B64_INV[s.charCodeAt(i + 1)]! << 12) | (B64_INV[s.charCodeAt(i + 2)]! << 6) | B64_INV[s.charCodeAt(i + 3)]!;
    if (o < len) out[o++] = (n >> 16) & 255;
    if (o < len) out[o++] = (n >> 8) & 255;
    if (o < len) out[o++] = n & 255;
  }
  return out;
}
export const imgToPngDataUrl = (img: Img, level: 0 | 1 | 6 = 1) => `data:image/png;base64,${bytesToBase64(encodePng(img, level))}`;

/** Loads one of our PNG textures from a URL (decoded in JS → same path on web and native). */
export async function fetchPng(url: string): Promise<Img> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return decodePng(new Uint8Array(await res.arrayBuffer()));
}
