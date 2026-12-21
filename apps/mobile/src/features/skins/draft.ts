/** In-memory hand-off of a skin being created (drawing → editor → save) between screens. */
import type { Img } from '@/features/avatar3d/pixels';

let draft: { img: Img; source: 'paint' | 'image' | 'template'; name?: string } | null = null;
export const setSkinDraft = (d: typeof draft) => {
  draft = d;
};
export const takeSkinDraft = () => {
  const d = draft;
  draft = null;
  return d;
};
