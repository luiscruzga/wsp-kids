/** Pure paint operations on a skin atlas (pixel brush, eraser, fill, mirror). */
import { faceRect, mirrorPixel, type FaceId, type PartId } from '@/features/avatar3d/layout';
import { getPx, setPx, type Img, type RGBA } from '@/features/avatar3d/pixels';

export type Tool = 'pencil' | 'eraser' | 'fill' | 'picker';
const CLEAR: RGBA = [0, 0, 0, 0];

/** Paints a brush square (aligned to the brush grid) at face-local pixel (fx, fy). */
export function stamp(img: Img, part: PartId, face: FaceId, fx: number, fy: number, size: number, color: RGBA | null, mirror: boolean) {
  const r = faceRect(part, face);
  const x0 = Math.floor(fx / size) * size;
  const y0 = Math.floor(fy / size) * size;
  const c = color ?? CLEAR;
  for (let y = y0; y < y0 + size; y++)
    for (let x = x0; x < x0 + size; x++) {
      if (x < 0 || y < 0 || x >= r.w || y >= r.h) continue;
      setPx(img, r.x + x, r.y + y, c);
      if (mirror) {
        const m = mirrorPixel(r.x + x, r.y + y);
        if (m) setPx(img, m[0], m[1], c);
      }
    }
}

/** Line of stamps between two points (smooth strokes on fast drags). */
export function strokeLine(img: Img, part: PartId, face: FaceId, a: [number, number], b: [number, number], size: number, color: RGBA | null, mirror: boolean) {
  const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(1, size / 2)));
  for (let i = 0; i <= steps; i++) stamp(img, part, face, a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps, size, color, mirror);
}

const same = (a: RGBA, b: RGBA) => (a[3] === 0 && b[3] === 0) || (a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3]);

/** 4-connected flood fill inside one face. */
export function floodFill(img: Img, part: PartId, face: FaceId, fx: number, fy: number, color: RGBA | null, mirror: boolean) {
  const r = faceRect(part, face);
  const target = getPx(img, r.x + fx, r.y + fy);
  const c = color ?? CLEAR;
  if (same(target, c)) return;
  const seen = new Uint8Array(r.w * r.h);
  const stack = [fx, fy];
  while (stack.length) {
    const y = stack.pop()!;
    const x = stack.pop()!;
    if (x < 0 || y < 0 || x >= r.w || y >= r.h || seen[y * r.w + x]) continue;
    seen[y * r.w + x] = 1;
    if (!same(getPx(img, r.x + x, r.y + y), target)) continue;
    setPx(img, r.x + x, r.y + y, c);
    if (mirror) {
      const m = mirrorPixel(r.x + x, r.y + y);
      if (m) setPx(img, m[0], m[1], c);
    }
    stack.push(x + 1, y, x - 1, y, x, y + 1, x, y - 1);
  }
}

/** Fill every face of a part. */
export function fillPart(img: Img, part: PartId, color: RGBA | null, faces: FaceId[]) {
  for (const f of faces) {
    const r = faceRect(part, f);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) setPx(img, r.x + x, r.y + y, color ?? CLEAR);
  }
}
