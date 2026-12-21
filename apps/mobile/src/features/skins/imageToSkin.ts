/**
 * Drawing / image → skin pipeline. Pure, deterministic and offline:
 * perspective crop (4 corners) → paper clean-up (white balance + contrast) → optional background removal →
 * pixelate / palette quantize → map onto Pandi's UV layout ("Polera", "Todo el cuerpo", "Patrón") with matching colours
 * for the back and sides derived from the image palette.
 */
import { ATLAS_H, ATLAS_W, faceRect, FACE_IDS, PART_DIMS, type FaceId, type PartId } from '@/features/avatar3d/layout';
import { createImg, cropImg, drawImg, flipX, getPx, resizeImg, setPx, shade, type Img, type RGBA } from '@/features/avatar3d/pixels';

export type Pt = [number, number];
export type SkinMode = 'polera' | 'cuerpo' | 'patron';

export interface ImageSkinOptions {
  mode: SkinMode;
  enhance: boolean;
  removeBg: boolean;
  /** 0..1, how far from the paper colour still counts as background */
  bgThreshold: number;
  /** block size in atlas pixels (1 = off) */
  pixel: 1 | 2 | 4;
  /** palette size (0 = off) */
  colors: 0 | 6 | 12;
  /** pattern tile size in atlas pixels */
  tile?: number;
}

// ───────────── perspective crop ─────────────

/** Projective map from the unit square to the quad tl, tr, br, bl (Heckbert). */
function squareToQuad(q: [Pt, Pt, Pt, Pt]) {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let a, b, c, d, e, f, g, h;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0; b = x2 - x1; c = x0; d = y1 - y0; e = y2 - y1; f = y0; g = 0; h = 0;
  } else {
    const den = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (dx3 * dy2 - dx2 * dy3) / den;
    h = (dx1 * dy3 - dx3 * dy1) / den;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; c = x0;
    d = y1 - y0 + g * y1; e = y3 - y0 + h * y3; f = y0;
  }
  return (u: number, v: number): Pt => {
    const w = g * u + h * v + 1;
    return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
  };
}

function sample(src: Img, x: number, y: number): RGBA {
  const fx = Math.max(0, Math.min(src.w - 1.001, x - 0.5));
  const fy = Math.max(0, Math.min(src.h - 1.001, y - 0.5));
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const tx = fx - x0, ty = fy - y0;
  const out: number[] = [0, 0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const p = (yy: number, xx: number) => src.data[(yy * src.w + xx) * 4 + k]!;
    out[k] = (p(y0, x0) * (1 - tx) + p(y0, x0 + 1) * tx) * (1 - ty) + (p(y0 + 1, x0) * (1 - tx) + p(y0 + 1, x0 + 1) * tx) * ty;
  }
  return out as RGBA;
}

/** Unwarps the quad (tl, tr, br, bl in source pixels) into a rectangle whose longer side is `maxSide`. */
export function warpQuad(src: Img, quad: [Pt, Pt, Pt, Pt], maxSide = 256): Img {
  const len = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const w = (len(quad[0], quad[1]) + len(quad[3], quad[2])) / 2;
  const h = (len(quad[0], quad[3]) + len(quad[1], quad[2])) / 2;
  const k = maxSide / Math.max(w, h, 1);
  const ow = Math.max(8, Math.round(w * k));
  const oh = Math.max(8, Math.round(h * k));
  const map = squareToQuad(quad);
  // supersample 2×2 for smoother results when shrinking
  const out = createImg(ow, oh);
  for (let y = 0; y < oh; y++)
    for (let x = 0; x < ow; x++) {
      const acc = [0, 0, 0, 0];
      for (const [sx, sy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const [px, py] = map((x + sx) / ow, (y + sy) / oh);
        const s = sample(src, px, py);
        for (let i = 0; i < 4; i++) acc[i]! += s[i]! / 4;
      }
      setPx(out, x, y, acc.map(Math.round));
    }
  return out;
}

export const fullQuad = (img: Img): [Pt, Pt, Pt, Pt] => [
  [0, 0],
  [img.w, 0],
  [img.w, img.h],
  [0, img.h],
];

/** Guess the paper sheet: corners of the brightest connected-ish region (simple, deterministic, falls back to an inset). */
export function guessQuad(img: Img): [Pt, Pt, Pt, Pt] {
  const lum = (x: number, y: number) => {
    const i = (y * img.w + x) * 4;
    return img.data[i]! * 0.299 + img.data[i + 1]! * 0.587 + img.data[i + 2]! * 0.114;
  };
  let sum = 0;
  for (let y = 0; y < img.h; y += 4) for (let x = 0; x < img.w; x += 4) sum += lum(x, y);
  const mean = sum / (Math.ceil(img.h / 4) * Math.ceil(img.w / 4));
  // extreme bright points along the 4 diagonals: tl minimises x+y, tr maximises x−y, …
  let tl: Pt = [img.w * 0.06, img.h * 0.06], tr: Pt = [img.w * 0.94, img.h * 0.06], br: Pt = [img.w * 0.94, img.h * 0.94], bl: Pt = [img.w * 0.06, img.h * 0.94];
  let s1 = Infinity, s2 = -Infinity, s3 = -Infinity, s4 = Infinity;
  let bright = 0;
  for (let y = 0; y < img.h; y += 2)
    for (let x = 0; x < img.w; x += 2) {
      if (lum(x, y) < Math.max(mean * 1.05, 140)) continue;
      bright++;
      if (x + y < s1) { s1 = x + y; tl = [x, y]; }
      if (x - y > s2) { s2 = x - y; tr = [x, y]; }
      if (x + y > s3) { s3 = x + y; br = [x, y]; }
      if (x - y < s4) { s4 = x - y; bl = [x, y]; }
    }
  const area = Math.abs((tr[0] - tl[0]) * (bl[1] - tl[1]));
  // not enough paper detected (or it's already the whole image): keep a gentle inset
  if (bright < (img.w * img.h) / 40 || area < img.w * img.h * 0.15) return fullQuad(img);
  return [tl, tr, br, bl];
}

// ───────────── clean-up ─────────────

const lumOf = (r: number, g: number, b: number) => r * 0.299 + g * 0.587 + b * 0.114;

/** White balance against the paper colour, stretch contrast and push the paper to pure white. */
export function enhancePaper(src: Img): Img {
  const out = createImg(src.w, src.h);
  const n = src.w * src.h;
  const lums = new Float32Array(n);
  for (let i = 0; i < n; i++) lums[i] = lumOf(src.data[i * 4]!, src.data[i * 4 + 1]!, src.data[i * 4 + 2]!);
  const sorted = Float32Array.from(lums).sort();
  const pct = (p: number) => sorted[Math.min(n - 1, Math.floor(n * p))]!;
  // paper colour = mean of the bright, low-chroma pixels (light crayon colours like skin tones are not paper)
  const chromaOf = (i: number) => Math.max(src.data[i * 4]!, src.data[i * 4 + 1]!, src.data[i * 4 + 2]!) - Math.min(src.data[i * 4]!, src.data[i * 4 + 1]!, src.data[i * 4 + 2]!);
  let pr = 0, pg = 0, pb = 0, pc = 0;
  const collect = (minL: number, maxChroma: number) => {
    pr = pg = pb = pc = 0;
    for (let i = 0; i < n; i++)
      if (lums[i]! >= minL && chromaOf(i) <= maxChroma) {
        pr += src.data[i * 4]!;
        pg += src.data[i * 4 + 1]!;
        pb += src.data[i * 4 + 2]!;
        pc++;
      }
  };
  collect(pct(0.4), 40);
  if (pc < n * 0.05) collect(pct(0.8), 255);
  pr = Math.max(40, pr / (pc || 1));
  pg = Math.max(40, pg / (pc || 1));
  pb = Math.max(40, pb / (pc || 1));
  const black = Math.min(pct(0.02), 120);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    let r = (src.data[o]! * 255) / pr, g = (src.data[o + 1]! * 255) / pg, b = (src.data[o + 2]! * 255) / pb;
    r = ((r - black) * 255) / (255 - black);
    g = ((g - black) * 255) / (255 - black);
    b = ((b - black) * 255) / (255 - black);
    // saturation boost so crayons/markers pop
    const l = lumOf(r, g, b);
    const s = 1.35;
    r = l + (r - l) * s;
    g = l + (g - l) * s;
    b = l + (b - l) * s;
    // paper → pure white (soft knee)
    const l2 = lumOf(r, g, b);
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    if (l2 > 205 && chroma < 40) {
      const t = Math.min(1, (l2 - 205) / 25);
      r += (255 - r) * t;
      g += (255 - g) * t;
      b += (255 - b) * t;
    }
    out.data[o] = r;
    out.data[o + 1] = g;
    out.data[o + 2] = b;
    out.data[o + 3] = src.data[o + 3]!;
  }
  return out;
}

/** Background colour = median of the border pixels. */
export function borderColor(img: Img): RGBA {
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  const push = (x: number, y: number) => {
    const p = getPx(img, x, y);
    rs.push(p[0]);
    gs.push(p[1]);
    bs.push(p[2]);
  };
  for (let x = 0; x < img.w; x += 2) {
    push(x, 0);
    push(x, img.h - 1);
  }
  for (let y = 0; y < img.h; y += 2) {
    push(0, y);
    push(img.w - 1, y);
  }
  const med = (a: number[]) => a.sort((p, q) => p - q)[Math.floor(a.length / 2)] ?? 255;
  return [med(rs), med(gs), med(bs), 255];
}

/** Makes pixels close to the background colour transparent (soft edge). */
export function removeBackground(src: Img, threshold = 0.18): Img {
  const out = createImg(src.w, src.h);
  out.data.set(src.data);
  const bg = borderColor(src);
  const t = threshold * 441; // max RGB distance
  for (let i = 0; i < src.w * src.h; i++) {
    const o = i * 4;
    const d = Math.hypot(src.data[o]! - bg[0], src.data[o + 1]! - bg[1], src.data[o + 2]! - bg[2]);
    if (d < t) out.data[o + 3] = 0;
    else if (d < t * 1.35) out.data[o + 3] = Math.round((src.data[o + 3]! * (d - t)) / (t * 0.35));
  }
  return out;
}

// ───────────── palette ─────────────

/** Median-cut palette of the opaque pixels (deterministic). */
export function medianCut(img: Img, k: number): RGBA[] {
  const px: number[][] = [];
  for (let i = 0; i < img.w * img.h; i++) if (img.data[i * 4 + 3]! > 127) px.push([img.data[i * 4]!, img.data[i * 4 + 1]!, img.data[i * 4 + 2]!]);
  if (!px.length) return [];
  let boxes: number[][][] = [px];
  while (boxes.length < k) {
    let bi = -1, bestRange = -1, bestCh = 0;
    boxes.forEach((b, i) => {
      if (b.length < 2) return;
      for (let ch = 0; ch < 3; ch++) {
        let lo = 255, hi = 0;
        for (const p of b) {
          lo = Math.min(lo, p[ch]!);
          hi = Math.max(hi, p[ch]!);
        }
        if (hi - lo > bestRange) {
          bestRange = hi - lo;
          bi = i;
          bestCh = ch;
        }
      }
    });
    if (bi < 0 || bestRange <= 2) break;
    const b = boxes[bi]!.sort((p, q) => p[bestCh]! - q[bestCh]!);
    const mid = Math.floor(b.length / 2);
    boxes = [...boxes.slice(0, bi), b.slice(0, mid), b.slice(mid), ...boxes.slice(bi + 1)];
  }
  return boxes
    .filter((b) => b.length)
    .sort((a, b) => b.length - a.length)
    .map((b) => {
      const s = [0, 0, 0];
      for (const p of b) for (let i = 0; i < 3; i++) s[i]! += p[i]!;
      return [Math.round(s[0]! / b.length), Math.round(s[1]! / b.length), Math.round(s[2]! / b.length), 255] as RGBA;
    });
}

export function quantize(src: Img, palette: RGBA[]): Img {
  if (!palette.length) return src;
  const out = createImg(src.w, src.h);
  for (let i = 0; i < src.w * src.h; i++) {
    const o = i * 4;
    if (src.data[o + 3]! < 128) continue;
    let best = 0, bd = Infinity;
    for (let j = 0; j < palette.length; j++) {
      const p = palette[j]!;
      const d = (p[0] - src.data[o]!) ** 2 + (p[1] - src.data[o + 1]!) ** 2 + (p[2] - src.data[o + 2]!) ** 2;
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    out.data.set(palette[best]!, o);
  }
  return out;
}

/** Most common "ink" colours (no paper white, no transparency), most frequent first. */
export function dominantColors(img: Img, k = 4): RGBA[] {
  const pal = medianCut(img, 10).filter((c) => !(lumOf(c[0], c[1], c[2]) > 225 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) < 30));
  return pal.slice(0, k);
}

// ───────────── mapping onto the atlas ─────────────

function fitInto(src: Img, w: number, h: number, pixel: number, contain = true): Img {
  const k = contain ? Math.min(w / src.w, h / src.h) : Math.max(w / src.w, h / src.h);
  const sw = Math.max(1, Math.round(src.w * k));
  const sh = Math.max(1, Math.round(src.h * k));
  let r: Img;
  if (pixel > 1) {
    const small = resizeImg(src, Math.max(1, Math.round(sw / pixel)), Math.max(1, Math.round(sh / pixel)));
    r = resizeImg(small, sw, sh, true);
  } else r = resizeImg(src, sw, sh);
  // binarise alpha: crisp edges look more "crafted"
  for (let i = 3; i < r.data.length; i += 4) r.data[i] = r.data[i]! > 110 ? 255 : 0;
  const out = createImg(w, h);
  drawImg(out, r, Math.round((w - sw) / 2), Math.round((h - sh) / 2));
  return out;
}

function paint(atlas: Img, part: PartId, face: FaceId, img: Img) {
  const r = faceRect(part, face);
  drawImg(atlas, img, r.x, r.y);
}
function fillFace(atlas: Img, part: PartId, face: FaceId, c: RGBA) {
  const r = faceRect(part, face);
  for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) setPx(atlas, r.x + x, r.y + y, c);
}
function avg(img: Img): RGBA | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (let i = 0; i < img.w * img.h; i++)
    if (img.data[i * 4 + 3]! > 127) {
      r += img.data[i * 4]!;
      g += img.data[i * 4 + 1]!;
      b += img.data[i * 4 + 2]!;
      n++;
    }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n), 255] : null;
}

/** Guide boxes for "Todo el cuerpo", in 0..1 of the cropped image (the overlay the kid aligns the drawing to). */
export const BODY_GUIDE: Record<PartId, { x: number; y: number; w: number; h: number }> = (() => {
  // 26 × 37 units silhouette: head 16 wide on top, torso 14 + arms 5 each, legs 6 each with a gap
  const W = 26, H = 37;
  const box = (x: number, y: number, w: number, h: number) => ({ x: x / W, y: y / H, w: w / W, h: h / H });
  return {
    head: box(5, 0, 16, 14),
    torso: box(6, 14.5, 14, 12),
    armL: box(0.5, 14.5, 5, 12),
    armR: box(20.5, 14.5, 5, 12),
    legL: box(6.5, 26.5, 6, 10),
    legR: box(13.5, 26.5, 6, 10),
  };
})();

/** Final skin atlas from the processed image. Transparent pixels show the wearer's skin tone. */
export function imageToSkin(processed: Img, o: ImageSkinOptions): Img {
  const atlas = createImg(ATLAS_W, ATLAS_H);
  const dom = dominantColors(processed, 4);
  const main = dom[0] ?? ([255, 107, 61, 255] as RGBA);
  const second = dom[1] ?? shade(main, 0.7);
  const dark = [...dom].sort((a, b) => lumOf(a[0], a[1], a[2]) - lumOf(b[0], b[1], b[2]))[0] ?? shade(main, 0.5);
  const px = o.pixel;

  if (o.mode === 'polera') {
    const r = faceRect('torso', 'front');
    for (const f of FACE_IDS) fillFace(atlas, 'torso', f, main);
    paint(atlas, 'torso', 'front', fitInto(processed, r.w, r.h, px));
    paint(atlas, 'torso', 'back', flipX(fitInto(processed, r.w, r.h, Math.max(px, 4))));
    for (const a of ['armL', 'armR'] as PartId[])
      for (const f of ['front', 'back', 'left', 'right'] as FaceId[]) {
        const fr = faceRect(a, f);
        for (let y = 0; y < 4 * 4; y++) for (let x = 0; x < fr.w; x++) setPx(atlas, fr.x + x, fr.y + y, main);
      }
    for (const l of ['legL', 'legR'] as PartId[]) {
      for (const f of FACE_IDS) fillFace(atlas, l, f, second);
      for (const f of ['front', 'back', 'left', 'right'] as FaceId[]) {
        const fr = faceRect(l, f);
        for (let y = fr.h - 2 * 4; y < fr.h; y++) for (let x = 0; x < fr.w; x++) setPx(atlas, fr.x + x, fr.y + y, dark);
      }
    }
  } else if (o.mode === 'cuerpo') {
    const W = processed.w, H = processed.h;
    const regions: Partial<Record<PartId, Img>> = {};
    for (const part of Object.keys(BODY_GUIDE) as PartId[]) {
      const g = BODY_GUIDE[part];
      const crop = cropImg(processed, Math.round(g.x * W), Math.round(g.y * H), Math.max(1, Math.round(g.w * W)), Math.max(1, Math.round(g.h * H)));
      regions[part] = crop;
      const fr = faceRect(part, 'front');
      const fitted = fitInto(crop, fr.w, fr.h, px, false);
      const c = avg(crop) ?? main;
      for (const f of FACE_IDS) if (f !== 'front') fillFace(atlas, part, f, part === 'head' ? c : shade(c, f === 'back' ? 0.92 : 0.85));
      paint(atlas, part, 'front', fitted);
    }
    // head: back/top in the colour of the top rows (usually hair), lower back stays skin
    const head = regions.head!;
    const hair = avg(cropImg(head, 0, 0, head.w, Math.max(1, Math.round(head.h * 0.25))));
    if (hair) {
      fillFace(atlas, 'head', 'top', hair);
      fillFace(atlas, 'head', 'back', hair);
      for (const f of ['left', 'right'] as FaceId[]) {
        const fr = faceRect('head', f);
        for (let y = 0; y < fr.h; y++) for (let x = 0; x < fr.w; x++) setPx(atlas, fr.x + x, fr.y + y, y < fr.h * 0.45 ? hair : [0, 0, 0, 0]);
      }
    }
    for (const l of ['legL', 'legR'] as PartId[]) fillFace(atlas, l, 'bottom', dark);
  } else {
    const tile = Math.max(8, o.tile ?? 24);
    const t = fitInto(processed, tile, tile, px, false);
    // transparent bits of the tile show the main colour (a pattern has no holes)
    const bgTile = createImg(tile, tile, o.removeBg ? main : [0, 0, 0, 0]);
    drawImg(bgTile, t, 0, 0);
    for (const part of ['torso', 'armL', 'armR', 'legL', 'legR', 'head'] as PartId[])
      for (const f of FACE_IDS) {
        if (part === 'head' && f !== 'top' && f !== 'back') continue;
        const fr = faceRect(part, f);
        for (let y = 0; y < fr.h; y++) for (let x = 0; x < fr.w; x++) setPx(atlas, fr.x + x, fr.y + y, getPx(bgTile, (x + (part === 'torso' ? 0 : fr.x)) % tile, (y + fr.y) % tile));
      }
    for (const l of ['legL', 'legR'] as PartId[]) fillFace(atlas, l, 'bottom', dark);
  }
  void PART_DIMS;
  return atlas;
}

/** Full pipeline for live preview. */
export function processImage(warped: Img, o: ImageSkinOptions): { processed: Img; atlas: Img; palette: RGBA[] } {
  let img = o.enhance ? enhancePaper(warped) : warped;
  if (o.removeBg) img = removeBackground(img, o.bgThreshold);
  let palette: RGBA[] = [];
  if (o.colors) {
    palette = medianCut(img, o.colors);
    img = quantize(img, palette);
  }
  return { processed: img, atlas: imageToSkin(img, o), palette };
}
