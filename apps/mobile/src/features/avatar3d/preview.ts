/** Flat "paper doll" front view of an atlas (cheap previews for lists and chat cards; no WebGL). */
import { faceRect, U, type FaceId, type PartId } from './layout';
import { createImg, cropImg, drawImg, type Img } from './pixels';

export function frontView(atlas: Img, side: 'front' | 'back' = 'front'): Img {
  const W = 26 * U;
  const H = 37 * U;
  const out = createImg(W, H);
  const put = (part: PartId, face: FaceId, x: number, y: number) => {
    const r = faceRect(part, face);
    drawImg(out, cropImg(atlas, r.x, r.y, r.w, r.h), x * U, y * U);
  };
  const back = side === 'back';
  put('head', side, 5, 0);
  put('torso', side, 6, 14.5);
  put(back ? 'armR' : 'armL', side, 0.5, 14.5);
  put(back ? 'armL' : 'armR', side, 20.5, 14.5);
  put(back ? 'legR' : 'legL', side, 6.5, 26.5);
  put(back ? 'legL' : 'legR', side, 13.5, 26.5);
  return out;
}
