/**
 * Built-in ORIGINAL skins, drawn procedurally on Pandi's UV layout (no external art).
 * Transparent pixels show the avatar's skin tone; the face is drawn on top unless the kid turns it off.
 */
import { rng } from '@/features/avatar3d/catalog';
import { ATLAS_H, ATLAS_W, faceRect, FACE_IDS, PART_DIMS, PART_IDS, U, type FaceId, type PartId } from '@/features/avatar3d/layout';
import { createImg, fillRect, hexToRgba, setPx, shade, type Img, type RGBA } from '@/features/avatar3d/pixels';
import { band, face, rectU, sprite } from '@/features/avatar3d/texture';

const ARMS: PartId[] = ['armL', 'armR'];
const LEGS: PartId[] = ['legL', 'legR'];
const LIMBS: PartId[] = [...ARMS, ...LEGS];
const SIDES: FaceId[] = ['front', 'back', 'left', 'right'];
const c = (hex: string, a = 255) => hexToRgba(hex, a);

function painter(img: Img) {
  return {
    all(part: PartId, col: RGBA) {
      for (const f of FACE_IDS) face(img, part, f, col);
    },
    band: (part: PartId, a: number, b: number, col: RGBA, faces?: FaceId[]) => band(img, part, a, b, col, faces),
    face: (part: PartId, f: FaceId, col: RGBA) => face(img, part, f, col),
    rect: (part: PartId, f: FaceId, x: number, y: number, w: number, h: number, col: RGBA) => rectU(img, part, f, x, y, w, h, col),
    sprite: (part: PartId, f: FaceId, hx: number, hy: number, rows: string[], colors: Record<string, RGBA>) => sprite(img, part, f, hx, hy, rows, colors),
    /** random pixels (deterministic) */
    dots(parts: PartId[], col: RGBA, density: number, seed: number, size = 2) {
      const r = rng(seed);
      for (const p of parts)
        for (const f of FACE_IDS) {
          const rect = faceRect(p, f);
          const n = Math.round(((rect.w * rect.h) / (size * size * 16)) * density);
          for (let i = 0; i < n; i++) fillRect(img, rect.x + Math.floor(r() * (rect.w - size)), rect.y + Math.floor(r() * (rect.h - size)), size, size, col);
        }
    },
    stripes(parts: PartId[], from: number, to: number, step: number, col: RGBA) {
      for (const p of parts) for (let y = from; y < to; y += step * 2) band(img, p, y, Math.min(to, y + step), col);
    },
    /** clears the face area of the head front so the avatar face shows */
    faceHole(w = 12, h = 9, top = 4) {
      const r = faceRect('head', 'front');
      fillRect(img, r.x + ((16 - w) / 2) * U, r.y + top * U, w * U, h * U, [0, 0, 0, 0]);
      for (let y = r.y + top * U; y < r.y + (top + h) * U; y++) for (let x = r.x + ((16 - w) / 2) * U; x < r.x + ((16 + w) / 2) * U; x++) setPx(img, x, y, [0, 0, 0, 0]);
    },
  };
}
type P = ReturnType<typeof painter>;

const DIGITS: Record<string, string[]> = {
  '1': ['.x.', 'xx.', '.x.', '.x.', 'xxx'],
  '0': ['xxx', 'x.x', 'x.x', 'x.x', 'xxx'],
  '7': ['xxx', '..x', '.x.', '.x.', '.x.'],
};

export interface BuiltinSkin {
  id: string;
  name: string;
  emoji: string;
  draw: (p: P) => void;
}

export const BUILTIN_SKINS: BuiltinSkin[] = [
  {
    id: 'astronauta',
    name: 'Astronauta',
    emoji: '🧑‍🚀',
    draw: (p) => {
      const w = c('#F4F1EA'), g = c('#B9B4C7');
      for (const part of PART_IDS) p.all(part, w);
      p.rect('head', 'front', 2, 3, 12, 8, c('#2A2640'));
      p.rect('head', 'front', 3, 4, 3, 1, c('#5ED6F2'));
      p.faceHole(10, 6, 4.5);
      p.rect('torso', 'front', 4, 3, 6, 4, g);
      p.rect('torso', 'front', 5, 4, 1, 1, c('#F2384B'));
      p.rect('torso', 'front', 7, 4, 1, 1, c('#2EC4A6'));
      p.rect('torso', 'front', 9, 4, 1, 1, c('#FFC83D'));
      for (const l of LEGS) p.band(l, 7, 10, g);
      for (const a of ARMS) p.band(a, 9, 12, g);
      p.band('torso', 11, 12, c('#4DA8FF'));
    },
  },
  {
    id: 'dino',
    name: 'Dino verde',
    emoji: '🦖',
    draw: (p) => {
      const g = c('#5DBB63'), d = c('#3E8E47'), belly = c('#D8F0A8');
      for (const part of PART_IDS) p.all(part, g);
      p.rect('torso', 'front', 3, 1, 8, 11, belly);
      for (let i = 0; i < 4; i++) p.rect('torso', 'back', 6, i * 3, 2, 2, d);
      for (let i = 0; i < 4; i++) p.rect('head', 'top', 7, 2 + i * 3, 2, 2, d);
      p.dots(['head', 'torso', ...LIMBS], d, 0.25, 7, 4);
      p.faceHole(12, 7, 5);
    },
  },
  {
    id: 'robot',
    name: 'Robot amigo',
    emoji: '🤖',
    draw: (p) => {
      const m = c('#C7C2D6'), dk = c('#8A84A3'), scr = c('#2EC4A6');
      for (const part of PART_IDS) p.all(part, m);
      p.rect('torso', 'front', 3, 2, 8, 5, c('#1E1B2E'));
      p.rect('torso', 'front', 4, 3, 2, 1, scr);
      p.rect('torso', 'front', 7, 4, 3, 1, scr);
      p.rect('torso', 'front', 4, 8, 6, 1, dk);
      for (const part of LIMBS) p.stripes([part], 2, 12, 1, dk);
      for (const f of ['left', 'right'] as FaceId[]) p.rect('head', f, 5, 5, 4, 4, dk);
      p.rect('head', 'top', 7, 6, 2, 2, c('#F2384B'));
      p.faceHole(12, 7, 5);
    },
  },
  {
    id: 'unicornio',
    name: 'Unicornio',
    emoji: '🦄',
    draw: (p) => {
      const w = c('#FFF7FB');
      for (const part of PART_IDS) p.all(part, w);
      const mane = ['#FF7AA8', '#B9A6FF', '#5ED6F2', '#FFC83D'].map((h) => c(h));
      mane.forEach((col, i) => {
        p.rect('head', 'back', 0, i * 3.5, 16, 3.5, col);
        p.rect('head', 'top', 0, i * 3.5, 16, 3.5, col);
      });
      p.band('torso', 10, 11, mane[0]!);
      p.band('torso', 11, 12, mane[1]!);
      for (const l of LEGS) p.band(l, 8, 10, c('#B9A6FF'));
      p.faceHole(12, 8, 4);
    },
  },
  {
    id: 'ninja',
    name: 'Ninja',
    emoji: '🥷',
    draw: (p) => {
      const k = c('#2A2640');
      for (const part of PART_IDS) p.all(part, k);
      p.faceHole(12, 4, 6.5);
      p.band('torso', 8, 9.5, c('#F2384B'));
      p.rect('head', 'back', 6, 6, 4, 2, c('#F2384B'));
      for (const a of ARMS) p.band(a, 10, 12, c('#3B3752'));
    },
  },
  {
    id: 'chef',
    name: 'Chef',
    emoji: '👩‍🍳',
    draw: (p) => {
      const w = c('#FFFFFF');
      p.all('torso', w);
      for (const a of ARMS) p.band(a, 0, 10, w);
      for (const y of [3, 6, 9]) {
        p.rect('torso', 'front', 4, y, 1, 1, c('#1E1B2E'));
        p.rect('torso', 'front', 9, y, 1, 1, c('#1E1B2E'));
      }
      for (const l of LEGS) {
        p.band(l, 0, 8, c('#1E1B2E'));
        for (let y = 0; y < 8; y += 2) for (let x = 0; x < 6; x += 2) for (const f of SIDES) p.rect(l, f, x + ((y / 2) % 2), y, 1, 1, w);
        p.band(l, 8, 10, c('#3B3752'));
      }
      p.face('head', 'top', w);
      p.rect('head', 'front', 0, 0, 16, 2, w);
      p.band('head', 0, 2, w, ['back', 'left', 'right']);
      p.rect('torso', 'front', 6, 0, 2, 2, c('#F2384B'));
    },
  },
  {
    id: 'pirata',
    name: 'Pirata',
    emoji: '🏴‍☠️',
    draw: (p) => {
      const red = c('#F2384B'), w = c('#FFFFFF');
      p.all('torso', w);
      p.stripes(['torso'], 0, 12, 1, red);
      for (const a of ARMS) {
        p.band(a, 0, 5, w);
        p.stripes([a], 0, 5, 1, red);
      }
      for (const l of LEGS) {
        p.band(l, 0, 7, c('#8D6E63'));
        p.band(l, 7, 10, c('#1E1B2E'));
      }
      p.band('torso', 10, 11.5, c('#1E1B2E'));
      p.rect('torso', 'front', 6, 10, 2, 1.5, c('#FFC83D'));
      p.face('head', 'top', red);
      p.band('head', 0, 3, red);
      p.rect('head', 'back', 7, 3, 2, 3, red);
    },
  },
  {
    id: 'heroe',
    name: 'Súper héroe',
    emoji: '🦸',
    draw: (p) => {
      const b = c('#4DA8FF'), r = c('#F2384B'), y = c('#FFC83D');
      p.all('torso', b);
      for (const part of LIMBS) p.all(part, b);
      for (const l of LEGS) p.band(l, 6, 10, r);
      for (const a of ARMS) p.band(a, 9, 12, r);
      p.band('torso', 10, 12, r);
      p.sprite('torso', 'front', 8, 4, ['....x....', '...xxx...', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '.xxx.xxx.', 'xx.....xx'], { x: y });
      p.band('torso', 9.5, 10, y);
    },
  },
  {
    id: 'abeja',
    name: 'Abejita',
    emoji: '🐝',
    draw: (p) => {
      const y = c('#FFC83D'), k = c('#1E1B2E');
      p.all('torso', y);
      p.stripes(['torso'], 1, 12, 2, k);
      for (const part of LIMBS) p.all(part, k);
      p.face('head', 'top', k);
      p.band('head', 0, 2, k);
      p.rect('torso', 'back', 2, 1, 4, 3, c('#E8F7FF'));
      p.rect('torso', 'back', 8, 1, 4, 3, c('#E8F7FF'));
    },
  },
  {
    id: 'pandi',
    name: 'Pandi',
    emoji: '🐼',
    draw: (p) => {
      const w = c('#FFFFFF'), k = c('#1E1B2E');
      for (const part of PART_IDS) p.all(part, w);
      for (const part of LIMBS) p.all(part, k);
      p.band('torso', 0, 2, k);
      p.rect('head', 'top', 0, 0, 4, 4, k);
      p.rect('head', 'top', 12, 0, 4, 4, k);
      p.rect('head', 'front', 3, 6, 4, 4, k);
      p.rect('head', 'front', 9, 6, 4, 4, k);
      p.sprite('torso', 'front', 9, 8, ['.xx.xx.', 'xxxxxxx', '.xxxxx.', '..xxx..', '...x...'], { x: c('#FF7AA8') });
      p.faceHole(4, 3, 10);
    },
  },
  {
    id: 'rana',
    name: 'Ranita',
    emoji: '🐸',
    draw: (p) => {
      const g = c('#7BD389'), d = c('#4FA35F');
      for (const part of PART_IDS) p.all(part, g);
      p.rect('torso', 'front', 3, 2, 8, 10, c('#E6F5C9'));
      p.dots(['torso', 'head', ...LIMBS], d, 0.2, 3, 4);
      p.faceHole(13, 8, 4.5);
    },
  },
  {
    id: 'zorro',
    name: 'Zorrito',
    emoji: '🦊',
    draw: (p) => {
      const o = c('#F08A3C'), w = c('#FFF3E6'), k = c('#3B2A20');
      for (const part of PART_IDS) p.all(part, o);
      p.rect('torso', 'front', 4, 0, 6, 12, w);
      p.rect('head', 'front', 3, 8, 10, 6, w);
      for (const l of LEGS) p.band(l, 6, 10, k);
      for (const a of ARMS) p.band(a, 9, 12, k);
      p.rect('head', 'top', 1, 1, 3, 3, k);
      p.rect('head', 'top', 12, 1, 3, 3, k);
      p.faceHole(12, 6, 5);
    },
  },
  {
    id: 'doctora',
    name: 'Doctora',
    emoji: '🩺',
    draw: (p) => {
      const w = c('#FFFFFF'), s = c('#5ED6F2');
      p.all('torso', w);
      for (const a of ARMS) p.band(a, 0, 10, w);
      p.rect('torso', 'front', 5, 0, 4, 12, s);
      p.rect('torso', 'front', 6.75, 0, 0.5, 12, shade(s, 0.7));
      p.sprite('torso', 'front', 4, 6, ['x...x', 'x...x', '.x.x.', '..x..', '..x..', '.xxx.'], { x: c('#3B3752') });
      for (const l of LEGS) {
        p.band(l, 0, 8.5, s);
        p.band(l, 8.5, 10, c('#FFFFFF'));
      }
      p.rect('torso', 'front', 1.5, 2, 2, 1, c('#F2384B'));
    },
  },
  {
    id: 'futbol',
    name: 'Futbolista',
    emoji: '⚽',
    draw: (p) => {
      const y = c('#FFC83D'), b = c('#4DA8FF'), w = c('#FFFFFF');
      p.all('torso', y);
      for (const a of ARMS) p.band(a, 0, 4, y);
      p.band('torso', 0, 1, b);
      p.sprite('torso', 'back', 7, 5, DIGITS['1']!.map((r, i) => `${r}.${DIGITS['0']![i]}`), { x: b });
      p.sprite('torso', 'front', 18, 3, ['xx', 'xx'], { x: b });
      for (const l of LEGS) {
        p.band(l, 0, 4, b);
        p.band(l, 4, 9, w);
        p.band(l, 5, 6, y);
        p.band(l, 9, 10, c('#1E1B2E'));
      }
    },
  },
  {
    id: 'bailarina',
    name: 'Bailarina',
    emoji: '🩰',
    draw: (p) => {
      const pk = c('#FFB3CF'), dk = c('#FF7AA8');
      p.all('torso', pk);
      for (const l of LEGS) {
        p.band(l, 0, 9, c('#FFE0EC'));
        p.band(l, 9, 10, dk);
        p.face(l, 'bottom', dk);
      }
      p.band('torso', 9, 12, dk);
      p.dots(['torso'], c('#FFFFFF'), 0.3, 11, 2);
      p.rect('head', 'top', 6, 5, 4, 4, dk);
    },
  },
  {
    id: 'bombero',
    name: 'Bombero',
    emoji: '🧑‍🚒',
    draw: (p) => {
      const t = c('#E0A84F'), y = c('#FFF06A'), r = c('#F2384B');
      p.all('torso', t);
      for (const part of LIMBS) p.all(part, t);
      for (const part of ['torso', ...LIMBS] as PartId[]) p.band(part, 7, 8, y);
      p.band('torso', 3, 4, y);
      for (const l of LEGS) p.band(l, 8, 10, c('#1E1B2E'));
      for (const a of ARMS) p.band(a, 10, 12, c('#1E1B2E'));
      p.face('head', 'top', r);
      p.band('head', 0, 2.5, r);
      p.rect('head', 'front', 6, 0, 4, 2.5, c('#FFC83D'));
    },
  },
  {
    id: 'cactus',
    name: 'Cactus',
    emoji: '🌵',
    draw: (p) => {
      const g = c('#3FAE6A');
      for (const part of PART_IDS) p.all(part, g);
      for (const part of PART_IDS) for (const f of SIDES) for (let x = 1; x < PART_DIMS[part].w; x += 3) p.rect(part, f, x, 0, 0.75, PART_DIMS[part].h, shade(g, 0.85));
      p.dots(PART_IDS, c('#FFF7EC'), 0.18, 21, 2);
      p.sprite('head', 'top', 12, 10, ['.x.', 'xyx', '.x.'], { x: c('#FF7AA8'), y: c('#FFC83D') });
      p.faceHole(12, 7, 5);
    },
  },
  {
    id: 'galaxia',
    name: 'Galaxia',
    emoji: '🌌',
    draw: (p) => {
      const n = c('#2A2147');
      for (const part of PART_IDS) if (part !== 'head') p.all(part, n);
      p.dots(['torso', ...LIMBS], c('#7C5CFF'), 0.5, 5, 4);
      p.dots(['torso', ...LIMBS], c('#FFFFFF'), 0.25, 9, 1);
      p.dots(['torso', ...LIMBS], c('#FFC83D'), 0.12, 13, 2);
    },
  },
  {
    id: 'arcoiris',
    name: 'Arcoíris',
    emoji: '🌈',
    draw: (p) => {
      const cols = ['#F2384B', '#FF6B3D', '#FFC83D', '#A6E22E', '#4DA8FF', '#7C5CFF'].map((h) => c(h));
      cols.forEach((col, i) => p.band('torso', i * 2, i * 2 + 2, col));
      p.face('torso', 'top', cols[0]!);
      ARMS.forEach((a) => cols.slice(0, 2).forEach((col, i) => p.band(a, i * 2, i * 2 + 2, col)));
      LEGS.forEach((l) => {
        p.band(l, 0, 8.5, c('#FFFFFF'));
        p.stripes([l], 0, 8.5, 1, c('#B9A6FF'));
        p.band(l, 8.5, 10, cols[4]!);
      });
    },
  },
  {
    id: 'explorador',
    name: 'Explorador',
    emoji: '🧭',
    draw: (p) => {
      const k = c('#C9B37E'), dk = c('#8D6E63'), gr = c('#5E8C4A');
      p.all('torso', k);
      for (const a of ARMS) p.band(a, 0, 4, k);
      p.rect('torso', 'front', 2, 3, 3, 3, shade(k, 0.85));
      p.rect('torso', 'front', 9, 3, 3, 3, shade(k, 0.85));
      p.rect('torso', 'front', 3, 0, 1.5, 12, gr);
      p.rect('torso', 'front', 9.5, 0, 1.5, 12, gr);
      for (const l of LEGS) {
        p.band(l, 0, 5, shade(k, 0.9));
        p.band(l, 6, 10, dk);
      }
      p.band('torso', 11, 12, dk);
      p.face('head', 'top', shade(k, 0.95));
      p.band('head', 0, 1.5, shade(k, 0.95));
    },
  },
  {
    id: 'gatito',
    name: 'Gatito gris',
    emoji: '🐱',
    draw: (p) => {
      const g = c('#A9A4B8'), d = c('#77718A');
      for (const part of PART_IDS) p.all(part, g);
      for (const part of ['torso', ...LIMBS] as PartId[]) p.stripes([part], 1, PART_DIMS[part].h, 1.5, d);
      p.rect('head', 'top', 4, 0, 1, 14, d);
      p.rect('head', 'top', 11, 0, 1, 14, d);
      p.rect('torso', 'front', 4, 1, 6, 11, c('#ECEAF2'));
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'dragon',
    name: 'Dragoncito',
    emoji: '🐉',
    draw: (p) => {
      const g = c('#3FB86B'), d = c('#2A8A4C'), belly = c('#FFE9A8'), fire = c('#FF6B3D');
      for (const part of PART_IDS) p.all(part, g);
      p.dots(['torso', ...LIMBS], d, 1.4, 41, 3);
      p.dots(['head'], d, 0.6, 42, 3);
      p.rect('torso', 'front', 3, 1, 8, 11, belly);
      for (let y = 2.5; y < 12; y += 2) p.rect('torso', 'front', 3, y, 8, 0.5, shade(belly, 0.85));
      p.rect('torso', 'back', 6, 0, 2, 12, fire);
      p.rect('head', 'top', 7, 1, 2, 12, fire);
      p.rect('head', 'back', 7, 0, 2, 10, fire);
      for (const a of ARMS) p.band(a, 10.5, 12, belly);
      for (const l of LEGS) p.band(l, 8.5, 10, belly);
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'mago',
    name: 'Mago de estrellas',
    emoji: '🧙',
    draw: (p) => {
      const v = c('#5B3FD9'), dv = c('#3D2A9C'), y = c('#FFC83D');
      p.all('torso', v);
      for (const part of LIMBS) p.all(part, v);
      p.dots(['torso', ...LIMBS], y, 0.9, 77, 2);
      p.band('torso', 8, 9.2, y);
      p.rect('torso', 'front', 6, 7.6, 2, 2, c('#FFF7EC'));
      p.sprite('torso', 'front', 9, 2, ['....x....', '....x....', '...xxx...', 'xxxxxxxxx', '.xxxxxxx.', '..xxxxx..', '..xx.xx..', '.xx...xx.'], { x: y });
      for (const a of ARMS) p.band(a, 10, 12, dv);
      for (const l of LEGS) p.band(l, 8, 10, c('#6B4A3A'));
      p.face('head', 'top', v);
      p.band('head', 0, 3, v);
      p.band('head', 3, 3.8, y);
      p.dots(['head'], y, 0.25, 78, 2);
      p.faceHole(12, 9, 4.2);
    },
  },
  {
    id: 'caballero',
    name: 'Caballero valiente',
    emoji: '🛡️',
    draw: (p) => {
      const s = c('#C9CED8'), d = c('#8D93A3'), r = c('#F2384B'), y = c('#FFC83D');
      for (const part of PART_IDS) p.all(part, s);
      for (const a of ARMS) {
        p.band(a, 0, 3, d);
        p.band(a, 6, 7, d);
        p.band(a, 10, 12, d);
      }
      for (const l of LEGS) {
        p.band(l, 4, 5, d);
        p.band(l, 8, 10, d);
      }
      p.band('torso', 10, 11.5, c('#6B4A3A'));
      p.rect('torso', 'front', 6, 10, 2, 1.5, y);
      p.sprite('torso', 'front', 8, 2, ['xxxxxxxxxxx', 'xyyyyryyyyx', 'xyyyyryyyyx', 'xrrrrrrrrrx', 'xyyyyryyyyx', '.xyyyryyyx.', '..xyyryyx..', '...xxxxx...'], { x: d, y, r });
      p.rect('head', 'top', 7, 0, 2, 14, r);
      p.rect('head', 'back', 7, 0, 2, 6, r);
      p.band('head', 3, 3.6, d);
      p.band('head', 10.4, 11, d);
      p.faceHole(12, 6, 4.2);
    },
  },
  {
    id: 'buzo',
    name: 'Buzo del mar',
    emoji: '🤿',
    draw: (p) => {
      const n = c('#1F3A6B'), o = c('#FF6B3D'), sky = c('#5ED6F2'), y = c('#FFC83D');
      for (const part of PART_IDS) p.all(part, n);
      for (const part of ['torso', ...LIMBS] as PartId[]) p.band(part, 0, PART_DIMS[part].h, o, ['left', 'right']);
      p.band('torso', 5, 6, o);
      p.rect('torso', 'back', 4, 1, 6, 9, y);
      p.rect('torso', 'back', 6, 0, 2, 1, c('#B9B4C7'));
      p.rect('torso', 'front', 5.5, 1, 3, 3, sky);
      for (const l of LEGS) p.band(l, 8, 10, o);
      for (const a of ARMS) p.band(a, 10.5, 12, sky);
      p.rect('head', 'front', 1.5, 3, 13, 9, sky);
      p.rect('head', 'front', 1.5, 3, 13, 1, y);
      p.band('head', 6, 7.5, c('#12203D'), ['left', 'right', 'back']);
      p.faceHole(11, 7, 4.5);
    },
  },
  {
    id: 'alien',
    name: 'Marcianito',
    emoji: '👽',
    draw: (p) => {
      const g = c('#9BE564'), d = c('#62B33A'), s = c('#D9DEE8'), v = c('#7C5CFF');
      p.all('head', g);
      p.dots(['head'], d, 0.5, 9, 4);
      p.rect('head', 'top', 3, 3, 2, 2, v);
      p.rect('head', 'top', 11, 3, 2, 2, v);
      p.all('torso', s);
      for (const part of LIMBS) p.all(part, s);
      p.band('torso', 0, 1.5, v);
      p.band('torso', 10.5, 12, v);
      p.sprite('torso', 'front', 8, 6, ['...xxxxx...', '..xxxxxxx..', 'yyxxxxxxxyy', '.yyyyyyyyy.', '..xxxxxxx..', '...xxxxx...'], { x: v, y: c('#FFC83D') });
      for (const a of ARMS) p.band(a, 9.5, 12, g);
      for (const l of LEGS) p.band(l, 7, 10, v);
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'pinguino',
    name: 'Pingüino',
    emoji: '🐧',
    draw: (p) => {
      const k = c('#23273A'), w = c('#FFFFFF'), o = c('#FF9F1C');
      for (const part of PART_IDS) p.all(part, k);
      p.rect('torso', 'front', 2.5, 0, 9, 12, w);
      p.rect('head', 'front', 2, 3.5, 12, 10.5, w);
      p.rect('head', 'front', 7, 3.5, 2, 1.5, k);
      for (const l of LEGS) {
        p.band(l, 7.5, 10, o);
        p.face(l, 'bottom', o);
      }
      p.rect('torso', 'front', 5, 0, 4, 1.2, c('#F2384B'));
      p.rect('torso', 'front', 6.3, 1.2, 1.4, 2.4, c('#F2384B'));
      p.faceHole(11, 8, 4.8);
    },
  },
  {
    id: 'capibara',
    name: 'Capibara relajado',
    emoji: '🦫',
    draw: (p) => {
      const b = c('#B0835A'), d = c('#8A6240'), l = c('#D4AE86');
      for (const part of PART_IDS) p.all(part, b);
      p.rect('torso', 'front', 3, 2, 8, 10, l);
      p.rect('head', 'top', 1, 2, 3, 3, d);
      p.rect('head', 'top', 12, 2, 3, 3, d);
      // la mandarina en la cabeza
      p.rect('head', 'top', 6, 6, 4, 4, c('#FF9F1C'));
      p.rect('head', 'top', 7.5, 5, 1, 1, c('#3FB86B'));
      for (const a of ARMS) p.band(a, 10, 12, d);
      for (const lg of LEGS) p.band(lg, 8, 10, d);
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'ajolote',
    name: 'Ajolote rosado',
    emoji: '🌸',
    draw: (p) => {
      const pk = c('#FFB3CB'), d = c('#F2759E'), l = c('#FFE0EA');
      for (const part of PART_IDS) p.all(part, pk);
      p.dots(['torso', ...LIMBS], l, 0.9, 21, 3);
      p.rect('torso', 'front', 3.5, 1.5, 7, 10, l);
      for (const side of ['left', 'right'] as FaceId[]) {
        p.rect('head', side, 2, 2, 10, 1.5, d);
        p.rect('head', side, 3, 5.5, 9, 1.5, d);
        p.rect('head', side, 2, 9, 10, 1.5, d);
      }
      p.rect('torso', 'back', 6.2, 0, 1.6, 12, d);
      for (const a of ARMS) p.band(a, 10.5, 12, d);
      for (const lg of LEGS) p.band(lg, 8.5, 10, d);
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'tigre',
    name: 'Tigre',
    emoji: '🐯',
    draw: (p) => {
      const o = c('#FF9F1C'), k = c('#2A2640'), w = c('#FFF7EC');
      for (const part of PART_IDS) p.all(part, o);
      p.stripes(['torso', ...LIMBS], 1, 12, 1.2, k);
      p.rect('torso', 'front', 3.5, 0, 7, 12, w);
      for (const x of [2, 6.5, 11]) p.rect('head', 'top', x, 0, 1.5, 9, k);
      for (const side of ['left', 'right'] as FaceId[]) for (const y of [3, 6.5, 10]) p.rect('head', side, 0, y, 6, 1.2, k);
      for (const lg of LEGS) p.band(lg, 8.5, 10, w);
      p.faceHole(12, 8, 4.5);
    },
  },
  {
    id: 'sandia',
    name: 'Sandía',
    emoji: '🍉',
    draw: (p) => {
      const g = c('#3FB86B'), dg = c('#2A8A4C'), r = c('#FF5C6C'), w = c('#EAF7DA');
      p.all('torso', r);
      p.dots(['torso'], c('#2A2640'), 0.8, 5, 2);
      p.band('torso', 0, 1, w);
      p.band('torso', 10, 10.8, w);
      p.band('torso', 10.8, 12, g);
      p.face('torso', 'bottom', g);
      for (const part of LIMBS) {
        p.all(part, g);
        p.stripes([part], 0, PART_DIMS[part].h, 1.5, dg);
      }
      p.face('head', 'top', g);
      p.band('head', 0, 2.5, g);
      p.rect('head', 'top', 7, 5, 2, 4, dg);
    },
  },
  {
    id: 'huaso',
    name: 'Huasito',
    emoji: '🤠',
    draw: (p) => {
      const r = c('#C62839'), k = c('#1E1B2E'), w = c('#FFF7EC'), g = c('#2A8A4C');
      p.all('torso', r);
      p.band('torso', 2, 3, k);
      p.band('torso', 3, 3.8, w);
      p.band('torso', 5.5, 6.5, g);
      p.band('torso', 8, 8.8, w);
      p.band('torso', 8.8, 9.8, k);
      p.rect('torso', 'front', 6, 0, 2, 2, w);
      for (const a of ARMS) {
        p.band(a, 0, 5, r);
        p.band(a, 5, 12, w);
      }
      for (const l of LEGS) {
        p.band(l, 0, 6, c('#3A3550'));
        p.band(l, 6, 10, c('#6B4A3A'));
        p.band(l, 6, 6.6, c('#FFC83D'));
      }
      p.face('head', 'top', k);
      p.band('head', 0, 2.5, k);
      p.band('head', 2.5, 3.1, c('#FFC83D'));
    },
  },
  {
    id: 'rock',
    name: 'Estrella de rock',
    emoji: '🎸',
    draw: (p) => {
      const k = c('#23273A'), pk = c('#FF7AA8'), y = c('#FFC83D'), j = c('#4D7BD9');
      p.all('torso', k);
      p.rect('torso', 'front', 5, 0, 4, 12, c('#FFF7EC'));
      p.sprite('torso', 'front', 11, 4, ['...xxx', '..xxx.', '.xxxxx', '...xx.', '..xx..', '.xx...', 'x.....'], { x: y });
      for (const a of ARMS) {
        p.all(a, k);
        p.band(a, 9, 10, y);
        p.band(a, 10, 12, pk);
      }
      for (const l of LEGS) {
        p.all(l, j);
        p.rect(l, 'front', 1.5, 3, 3, 1.5, shade(j, 1.35));
        p.band(l, 7.5, 10, k);
      }
      p.band('torso', 10.5, 11.5, y);
      p.face('head', 'top', pk);
      p.band('head', 0, 3, pk);
      p.rect('head', 'back', 0, 3, 16, 6, pk);
      p.rect('head', 'top', 7, 0, 2, 14, c('#7C5CFF'));
    },
  },
  {
    id: 'vaca',
    name: 'Vaquita',
    emoji: '🐮',
    draw: (p) => {
      // warm off-white so the cow still reads on a white card
      const w = c('#EFE6D8'), k = c('#2A2640'), pk = c('#FFB3CB');
      for (const part of PART_IDS) p.all(part, w);
      p.rect('torso', 'front', 0, 0, 5, 4, k);
      p.rect('torso', 'front', 9, 6, 5, 5, k);
      p.rect('torso', 'back', 3, 2, 7, 6, k);
      p.rect('torso', 'front', 4, 8, 5, 4, pk);
      p.rect('armL', 'front', 0, 3, 5, 4, k);
      p.rect('armR', 'back', 0, 6, 5, 4, k);
      p.rect('legR', 'front', 0, 1, 4, 4, k);
      p.rect('legL', 'back', 2, 2, 4, 4, k);
      for (const l of LEGS) p.band(l, 8.5, 10, k);
      p.rect('head', 'top', 0, 0, 7, 8, k);
      p.rect('head', 'left', 0, 0, 8, 6, k);
      p.rect('head', 'back', 8, 4, 8, 8, k);
      p.rect('head', 'top', 2, 9, 2, 2, c('#FFC83D'));
      p.rect('head', 'top', 12, 9, 2, 2, c('#FFC83D'));
      p.faceHole(12, 8, 4.5);
    },
  },
];

const cache = new Map<string, Img>();
export function builtinSkinImg(id: string): Img {
  const hit = cache.get(id);
  if (hit) return hit;
  const def = BUILTIN_SKINS.find((s) => s.id === id) ?? BUILTIN_SKINS[0]!;
  const img = createImg(ATLAS_W, ATLAS_H);
  def.draw(painter(img));
  cache.set(id, img);
  return img;
}
export const isBuiltinSkinId = (id: string | null | undefined) => !!id && id.startsWith('builtin:');
