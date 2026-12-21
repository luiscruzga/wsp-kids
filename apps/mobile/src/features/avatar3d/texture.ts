/** Builds the avatar texture atlas (Pandi UV layout) from an AvatarConfig, optionally with a skin on top. */
import type { AvatarConfig } from '@/lib/api-types';

import { ATLAS_H, ATLAS_W, faceRect, FACE_IDS, PART_DIMS, PART_IDS, U, type FaceId, type PartId } from './layout';
import { blendPx, createImg, drawImg, fillRect, hexToRgba, setPx, shade, type Img, type RGBA } from './pixels';

const INK = hexToRgba('#1E1B2E');
const WHITE = hexToRgba('#FFFFFF');
const PINK = hexToRgba('#FF7AA8', 150);
const RED = hexToRgba('#F2384B');
const TONGUE = hexToRgba('#FF7AA8');
const YELLOW = hexToRgba('#FFC83D');

const ARMS: PartId[] = ['armL', 'armR'];
const LEGS: PartId[] = ['legL', 'legR'];
const SIDES: FaceId[] = ['front', 'back', 'left', 'right'];

/** Fill a horizontal band (in units from the top) on the 4 side faces of a part. */
export function band(img: Img, part: PartId, fromU: number, toU: number, c: RGBA, faces: FaceId[] = SIDES) {
  for (const f of faces) {
    const r = faceRect(part, f);
    fillRect(img, r.x, r.y + Math.round(fromU * U), r.w, Math.round((toU - fromU) * U), c);
  }
}
export function face(img: Img, part: PartId, f: FaceId, c: RGBA) {
  const r = faceRect(part, f);
  fillRect(img, r.x, r.y, r.w, r.h, c);
}
/** Rect inside a face, in units (x, y from the face's top-left). */
export function rectU(img: Img, part: PartId, f: FaceId, x: number, y: number, w: number, h: number, c: RGBA) {
  const r = faceRect(part, f);
  fillRect(img, r.x + Math.round(x * U), r.y + Math.round(y * U), Math.round(w * U), Math.round(h * U), c);
}

/** Pixel sprite in "half units" (2 px). Chars map to colors; '.' is transparent. */
export function sprite(img: Img, part: PartId, f: FaceId, hx: number, hy: number, rows: string[], colors: Record<string, RGBA>, opts: { mirror?: boolean; outline?: RGBA; px?: number } = {}) {
  const r = faceRect(part, f);
  const s = opts.px ?? 2;
  const width = Math.max(...rows.map((row) => row.length));
  const plot = (cx: number, cy: number, c: RGBA) => {
    for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) blendPx(img, r.x + hx * 2 + cx * s + xx, r.y + hy * 2 + cy * s + yy, c);
  };
  const at = (x: number, y: number) => {
    const row = rows[y];
    if (!row) return '.';
    const ch = row[opts.mirror ? width - 1 - x : x];
    return ch && ch !== ' ' ? ch : '.';
  };
  if (opts.outline) {
    for (let y = -1; y <= rows.length; y++)
      for (let x = -1; x <= width; x++) {
        if (at(x, y) !== '.' && x >= 0 && y >= 0) continue;
        const near = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ].some(([dx, dy]) => at(x + dx!, y + dy!) !== '.' && x + dx! >= 0 && y + dy! >= 0);
        if (near) plot(x, y, opts.outline);
      }
  }
  for (let y = 0; y < rows.length; y++)
    for (let x = 0; x < width; x++) {
      const ch = at(x, y);
      const c = colors[ch];
      if (c) plot(x, y, c);
    }
}

// ───────────── Face ─────────────

const EYE_SPRITES: Record<string, { rows: string[]; outline?: boolean }> = {
  round: { rows: ['.ee.', 'ewee', 'eeee', 'eeee', '.ee.'] },
  big: { rows: ['.eee.', 'ewwee', 'ewwee', 'eeeee', 'eeeee', '.eee.'] },
  happy: { rows: ['.ee.', 'e..e', 'e..e'] },
  sleepy: { rows: ['eeee', '.ee.'] },
  star: { rows: ['..y..', '.yyy.', 'yyyyy', '.yyy.', '.y.y.'], outline: true },
  heart: { rows: ['.r.r.', 'rrrrr', 'rrrrr', '.rrr.', '..r..'], outline: true },
  dots: { rows: ['ee', 'ee'] },
  cool: { rows: ['eeeee', 'ewwee', '.eee.'] },
  surprised: { rows: ['.ee.', 'ewwe', 'ewwe', '.ee.'] },
};
const MOUTH_SPRITES: Record<string, string[]> = {
  smile: ['#....#', '.####.'],
  grin: ['######', '#wwww#', '.####.'],
  open: ['.##.', '#rr#', '#rr#', '.##.'],
  tongue: ['######', '.#pp#.', '..pp..'],
  cat: ['#..#..#', '.##.##.'],
  o: ['.#.', '#r#', '.#.'],
  flat: ['####'],
  teeth: ['######', '#w#w##', '######'],
  smirk: ['.....#', '#####.'],
};
const BROW_SPRITES: Record<string, string[]> = {
  soft: ['.##.', '#..#'],
  raised: ['.##.', '#..#', '....'],
  angry: ['##..', '..##'],
  sad: ['..##', '##..'],
};

/** Draws eyes, brows, mouth and cheeks on the head front (head front = 32×28 half units). */
export function drawFace(img: Img, cfg: AvatarConfig) {
  const eye = hexToRgba(cfg.eyeColor ?? '#1E1B2E');
  const colors: Record<string, RGBA> = { e: eye, w: WHITE, '#': INK, r: RED, p: TONGUE, y: YELLOW };
  const drawEye = (id: string, cx: number, mirror: boolean) => {
    const s = EYE_SPRITES[id] ?? EYE_SPRITES.round!;
    const w = Math.max(...s.rows.map((r) => r.length));
    sprite(img, 'head', 'front', cx - Math.floor(w / 2), 15 - Math.ceil(s.rows.length / 2), s.rows, colors, { mirror, outline: s.outline ? INK : undefined });
  };
  if (cfg.eyes === 'wink') {
    drawEye('round', 10, false);
    drawEye('happy', 22, true);
  } else {
    drawEye(cfg.eyes, 10, false);
    drawEye(cfg.eyes, 22, true);
  }
  const brow = cfg.brows && cfg.brows !== 'none' ? BROW_SPRITES[cfg.brows] : null;
  if (brow) {
    const bc = shade(hexToRgba(cfg.hair.style === 'none' ? '#3B2A20' : cfg.hair.color), 0.8);
    sprite(img, 'head', 'front', 8, 8, brow, { '#': bc });
    sprite(img, 'head', 'front', 20, 8, brow, { '#': bc }, { mirror: true });
  }
  if (cfg.cheeks) {
    sprite(img, 'head', 'front', 4, 18, ['ppp', 'ppp'], { p: PINK });
    sprite(img, 'head', 'front', 25, 18, ['ppp', 'ppp'], { p: PINK });
  }
  const m = MOUTH_SPRITES[cfg.mouth] ?? MOUTH_SPRITES.smile!;
  const mw = Math.max(...m.map((r) => r.length));
  sprite(img, 'head', 'front', 16 - Math.floor(mw / 2), 20, m, colors);
}

// ───────────── Hair (texture part; volume pieces are meshes) ─────────────

function drawHair(img: Img, cfg: AvatarConfig) {
  const s = cfg.hair.style;
  if (s === 'none') return;
  const c = hexToRgba(cfg.hair.color);
  const dark = shade(c, 0.85);
  const { h } = PART_DIMS.head;
  const fringe: Record<string, number> = { short: 3, long: 3, bob: 3.5, spiky: 2.5, curly: 3.5, bun: 2.5, pigtails: 3, mohawk: 0, ponytail: 2.5 };
  const sideH: Record<string, number> = { short: 5, long: h, bob: 10, spiky: 5, curly: 7, bun: 5, pigtails: 6, mohawk: 0, ponytail: 5 };
  const backH: Record<string, number> = { short: 8, long: h, bob: 11, spiky: 8, curly: 9, bun: 8, pigtails: 9, mohawk: 0, ponytail: 9 };
  if (s === 'mohawk') {
    const t = faceRect('head', 'top');
    fillRect(img, t.x + t.w / 2 - 2 * U, t.y, 4 * U, t.h, c);
    rectU(img, 'head', 'front', 6, 0, 4, 1, c);
    rectU(img, 'head', 'back', 6, 0, 4, 6, c);
    return;
  }
  face(img, 'head', 'top', c);
  // fringe with a zig-zag edge
  const fr = faceRect('head', 'front');
  const fh = (fringe[s] ?? 3) * U;
  for (let x = 0; x < fr.w; x++) {
    const tip = Math.floor(x / 6) % 2 === 0 ? 2 : -1;
    const hh = fh + tip + (s === 'spiky' ? (x % 8 < 4 ? x % 4 : 4 - (x % 4)) : 0);
    for (let y = 0; y < hh; y++) setPx(img, fr.x + x, fr.y + y, y >= hh - 2 ? dark : c);
  }
  if (s === 'long' || s === 'bob') {
    rectU(img, 'head', 'front', 0, 0, 1.5, s === 'long' ? 12 : 9, c);
    rectU(img, 'head', 'front', 14.5, 0, 1.5, s === 'long' ? 12 : 9, c);
  }
  for (const f of ['left', 'right'] as FaceId[]) rectU(img, 'head', f, 0, 0, PART_DIMS.head.d, sideH[s] ?? 5, c);
  rectU(img, 'head', 'back', 0, 0, PART_DIMS.head.w, backH[s] ?? 8, c);
  // little shine
  rectU(img, 'head', 'top', 3, 3, 3, 1, shade(c, 1.18));
}

// ───────────── Clothes ─────────────

const STAR = ['....x....', '...xxx...', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '.xxx.xxx.', 'xx.....xx'];
const HEART = ['.xx...xx.', 'xxxx.xxxx', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '...xxx...', '....x....'];

function drawClothes(img: Img, cfg: AvatarConfig) {
  const skin = hexToRgba(cfg.skinTone);
  const top = hexToRgba(cfg.top.color);
  const top2 = hexToRgba(cfg.top.color2 ?? '#FFFFFF');
  const bottom = hexToRgba(cfg.bottom.color);
  const t = cfg.top.style;
  const armH = PART_DIMS.armL.h;
  const legH = PART_DIMS.legL.h;
  const torsoH = PART_DIMS.torso.h;

  // ── bottom (legs) ──
  const pantsColor = t === 'overall' ? top : bottom;
  if (t === 'dress') {
    for (const l of LEGS) band(img, l, 0, 2, top);
  } else if (cfg.bottom.style === 'pants' || cfg.bottom.style === 'leggings' || t === 'overall') {
    for (const l of LEGS) {
      band(img, l, 0, legH, pantsColor);
      face(img, l, 'top', pantsColor);
      if (cfg.bottom.style === 'pants') band(img, l, legH - 3, legH - 2.5, shade(pantsColor, 0.85));
    }
  } else if (cfg.bottom.style === 'shorts') {
    for (const l of LEGS) {
      band(img, l, 0, 5, bottom);
      face(img, l, 'top', bottom);
      band(img, l, 4.5, 5, shade(bottom, 0.85));
    }
  } else if (cfg.bottom.style === 'skirt') {
    for (const l of LEGS) band(img, l, 0, 2, bottom);
  }

  // ── torso + arms ──
  face(img, 'torso', 'top', top);
  band(img, 'torso', 0, torsoH, top);
  const sleeve = t === 'tank' || t === 'overall' || t === 'dress' ? 0 : t === 'tee' || t === 'stripes' || t === 'star' || t === 'heart' ? 4 : armH - 2;
  if (t === 'overall') {
    band(img, 'torso', 0, 6, top2);
    face(img, 'torso', 'top', top2);
    for (const f of ['front', 'back'] as FaceId[]) {
      rectU(img, 'torso', f, 2.5, 0, 2, 6, top);
      rectU(img, 'torso', f, 9.5, 0, 2, 6, top);
    }
    rectU(img, 'torso', 'front', 5, 7, 4, 3, shade(top, 0.88));
    for (const a of ARMS) {
      band(img, a, 0, 4, top2);
      face(img, a, 'top', top2);
    }
  } else if (sleeve > 0) {
    for (const a of ARMS) {
      band(img, a, 0, sleeve, top);
      face(img, a, 'top', top);
      if (sleeve > 4) band(img, a, sleeve - 1, sleeve, top2);
    }
  }
  // neckline
  if (t !== 'hoodie' && t !== 'overall') rectU(img, 'torso', 'front', 5, 0, 4, t === 'tank' || t === 'dress' ? 2 : 1, skin);
  if (t === 'tank') for (const f of ['front', 'back'] as FaceId[]) {
    rectU(img, 'torso', f, 0, 0, 2.5, 2, skin);
    rectU(img, 'torso', f, 11.5, 0, 2.5, 2, skin);
  }
  if (t === 'stripes') {
    for (let y = 1; y < torsoH; y += 2) band(img, 'torso', y, y + 1, top2);
    for (const a of ARMS) for (let y = 1; y < sleeve; y += 2) band(img, a, y, y + 1, top2);
  }
  if (t === 'star') sprite(img, 'torso', 'front', 5, 6, STAR, { x: top2 }, { px: 2 });
  if (t === 'heart') sprite(img, 'torso', 'front', 5, 6, HEART, { x: top2 }, { px: 2 });
  if (t === 'hoodie') {
    rectU(img, 'torso', 'front', 3.5, 7.5, 7, 3, shade(top, 0.88));
    rectU(img, 'torso', 'front', 5, 0, 0.5, 4, top2);
    rectU(img, 'torso', 'front', 8.5, 0, 0.5, 4, top2);
    rectU(img, 'torso', 'back', 2, 0, 10, 3, shade(top, 0.85));
  }
  if (t === 'jacket') {
    rectU(img, 'torso', 'front', 5, 0, 4, torsoH, top2);
    rectU(img, 'torso', 'front', 6.75, 0, 0.5, torsoH, shade(top, 0.7));
  }
  if (t === 'dress') band(img, 'torso', torsoH - 2, torsoH - 1.5, top2);
  // waistband
  if (t !== 'dress' && t !== 'overall' && cfg.bottom.style !== 'skirt') {
    band(img, 'torso', torsoH - 1, torsoH, bottom);
    face(img, 'torso', 'bottom', bottom);
  } else face(img, 'torso', 'bottom', t === 'dress' ? top : t === 'overall' ? top : bottom);

  // ── shoes ──
  const shoe = hexToRgba(cfg.shoes.color);
  const sole = hexToRgba(cfg.shoes.color2 ?? '#FFFFFF');
  for (const l of LEGS) {
    if (cfg.shoes.style === 'sneakers') {
      band(img, l, legH - 2.5, legH, shoe);
      band(img, l, legH - 0.75, legH, sole);
      rectU(img, l, 'front', 1.5, legH - 2.25, 3, 0.5, sole);
      face(img, l, 'bottom', sole);
    } else if (cfg.shoes.style === 'boots') {
      band(img, l, legH - 4.5, legH, shoe);
      band(img, l, legH - 4.5, legH - 4, shade(shoe, 0.8));
      face(img, l, 'bottom', shade(shoe, 0.7));
    } else if (cfg.shoes.style === 'sandals') {
      band(img, l, legH - 0.75, legH, shoe);
      rectU(img, l, 'front', 0, legH - 2, 6, 0.5, shoe);
      face(img, l, 'bottom', shoe);
    }
  }
}

/** Composes the final atlas. `skin` (optional) replaces clothes and hair texture. */
export function buildTexture(cfg: AvatarConfig, skin?: Img | null): Img {
  const img = createImg(ATLAS_W, ATLAS_H, [0, 0, 0, 0]);
  const tone = hexToRgba(cfg.skinTone);
  for (const p of PART_IDS) for (const f of FACE_IDS) face(img, p, f, tone);
  // soft "toy" shade on the hands and under the chin
  for (const a of ARMS) face(img, a, 'bottom', shade(tone, 0.92));
  face(img, 'head', 'bottom', shade(tone, 0.9));
  if (skin) {
    drawImg(img, skin, 0, 0);
    if (cfg.faceOverSkin !== false) drawFace(img, cfg);
    return img;
  }
  drawClothes(img, cfg);
  drawHair(img, cfg);
  drawFace(img, cfg);
  return img;
}

/** Clothes + hair of a config on a transparent atlas ("start from my outfit" template). */
export function outfitLayer(cfg: AvatarConfig): Img {
  const img = createImg(ATLAS_W, ATLAS_H, [0, 0, 0, 0]);
  drawClothes(img, cfg);
  drawHair(img, cfg);
  // the clothes code draws skin-coloured necklines: make them transparent again (they follow the wearer's tone)
  const tone = hexToRgba(cfg.skinTone);
  for (let i = 0; i < img.data.length; i += 4) if (img.data[i] === tone[0] && img.data[i + 1] === tone[1] && img.data[i + 2] === tone[2]) img.data[i + 3] = 0;
  return img;
}

/** Plain body (skin tone only) used as the paint base when a skin has transparent pixels. */
export function baseBody(tone: string): Img {
  const img = createImg(ATLAS_W, ATLAS_H, [0, 0, 0, 0]);
  for (const p of PART_IDS) for (const f of FACE_IDS) face(img, p, f, hexToRgba(tone));
  return img;
}
