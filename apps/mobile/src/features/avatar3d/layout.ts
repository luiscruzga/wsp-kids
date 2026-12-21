/**
 * Pandi's own UV layout for the chunky 3D character ("Pandi toy").
 *
 * Every body part is a rounded block with 6 faces. In the atlas each part owns a block:
 *   row 1: front (w×h) · back (w×h) · left (d×h) · right (d×h)
 *   row 2: top (w×d) · bottom (w×d)
 * Sizes are in base units; 1 unit = U pixels. "left"/"right" are as seen by the viewer looking at the front.
 * Every face rect is stored top-down and seen "from outside" (front: viewer's left = rect left; back: as seen from behind;
 * top: seen from above with the front at the bottom; bottom: seen from below with the front at the top).
 */
export const U = 4;
export const ATLAS_UNITS_W = 64;
export const ATLAS_UNITS_H = 96;
export const ATLAS_W = ATLAS_UNITS_W * U; // 256
export const ATLAS_H = ATLAS_UNITS_H * U; // 384

export type PartId = 'head' | 'torso' | 'armL' | 'armR' | 'legL' | 'legR';
export type FaceId = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom';
export const PART_IDS: PartId[] = ['head', 'torso', 'armL', 'armR', 'legL', 'legR'];
export const FACE_IDS: FaceId[] = ['front', 'back', 'left', 'right', 'top', 'bottom'];

export const PART_LABEL: Record<PartId, string> = {
  head: 'Cabeza',
  torso: 'Cuerpo',
  armL: 'Brazo izq.',
  armR: 'Brazo der.',
  legL: 'Pierna izq.',
  legR: 'Pierna der.',
};
export const FACE_LABEL: Record<FaceId, string> = { front: 'Frente', back: 'Espalda', left: 'Lado izq.', right: 'Lado der.', top: 'Arriba', bottom: 'Abajo' };

/** Part size in units: w (x), h (y), d (z). */
export const PART_DIMS: Record<PartId, { w: number; h: number; d: number }> = {
  head: { w: 16, h: 14, d: 14 },
  torso: { w: 14, h: 12, d: 8 },
  armL: { w: 5, h: 12, d: 6 },
  armR: { w: 5, h: 12, d: 6 },
  legL: { w: 6, h: 10, d: 7 },
  legR: { w: 6, h: 10, d: 7 },
};

const ORIGIN: Record<PartId, [number, number]> = {
  head: [0, 0],
  torso: [0, 28],
  armL: [0, 48],
  armR: [22, 48],
  legL: [0, 66],
  legR: [26, 66],
};

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Face rect in PIXELS. */
export function faceRect(part: PartId, face: FaceId): Rect {
  const { w, h, d } = PART_DIMS[part];
  const [ox, oy] = ORIGIN[part];
  const r = (x: number, y: number, rw: number, rh: number): Rect => ({ x: x * U, y: y * U, w: rw * U, h: rh * U });
  switch (face) {
    case 'front':
      return r(ox, oy, w, h);
    case 'back':
      return r(ox + w, oy, w, h);
    case 'left':
      return r(ox + 2 * w, oy, d, h);
    case 'right':
      return r(ox + 2 * w + d, oy, d, h);
    case 'top':
      return r(ox, oy + h, w, d);
    case 'bottom':
      return r(ox + w, oy + h, w, d);
  }
}

/** Whole block of a part in pixels. */
export function partRect(part: PartId): Rect {
  const { w, h, d } = PART_DIMS[part];
  const [ox, oy] = ORIGIN[part];
  return { x: ox * U, y: oy * U, w: (2 * w + 2 * d) * U, h: (h + d) * U };
}

/** Which part/face owns an atlas pixel (null = unused area). */
export function locate(x: number, y: number): { part: PartId; face: FaceId; rect: Rect } | null {
  for (const part of PART_IDS) {
    const pr = partRect(part);
    if (x < pr.x || y < pr.y || x >= pr.x + pr.w || y >= pr.y + pr.h) continue;
    for (const face of FACE_IDS) {
      const rect = faceRect(part, face);
      if (x >= rect.x && y >= rect.y && x < rect.x + rect.w && y < rect.y + rect.h) return { part, face, rect };
    }
  }
  return null;
}

const MIRROR_PART: Record<PartId, PartId> = { head: 'head', torso: 'torso', armL: 'armR', armR: 'armL', legL: 'legR', legR: 'legL' };
const MIRROR_FACE: Record<FaceId, FaceId> = { front: 'front', back: 'back', left: 'right', right: 'left', top: 'top', bottom: 'bottom' };

/** Mirror (left ↔ right of the character) of an atlas pixel. */
export function mirrorPixel(x: number, y: number): [number, number] | null {
  const hit = locate(x, y);
  if (!hit) return null;
  const tp = MIRROR_PART[hit.part];
  const tf = MIRROR_FACE[hit.face];
  const t = faceRect(tp, tf);
  const lx = x - hit.rect.x;
  const ly = y - hit.rect.y;
  return [t.x + (t.w - 1 - lx), t.y + ly];
}

/** BoxGeometry group order → face id. */
export const BOX_GROUP_FACES: FaceId[] = ['right', 'left', 'top', 'bottom', 'front', 'back'];
