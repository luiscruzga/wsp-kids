/** Video filter catalog shared by the picker UI (all platforms) and the web engine. */
import type { RenderPlan } from './recipe';

export interface FilterItem<T extends string = string> {
  id: T;
  label: string;
  emoji: string;
}

export const FACE_FILTERS = [
  { id: 'none', label: 'Sin filtro', emoji: '🚫' },
  { id: 'perrito', label: 'Perrito', emoji: '🐶' },
  { id: 'gatito', label: 'Gatito', emoji: '🐱' },
  { id: 'conejito', label: 'Conejito', emoji: '🐰' },
  { id: 'osito', label: 'Osito', emoji: '🐻' },
  { id: 'panda', label: 'Panda', emoji: '🐼' },
  { id: 'zorrito', label: 'Zorrito', emoji: '🦊' },
  { id: 'ranita', label: 'Ranita', emoji: '🐸' },
  { id: 'unicornio', label: 'Unicornio', emoji: '🦄' },
  { id: 'corona', label: 'Corona', emoji: '👑' },
  { id: 'flores', label: 'Flores', emoji: '🌸' },
  { id: 'gafas-sol', label: 'Gafas de sol', emoji: '😎' },
  { id: 'gafas-nerd', label: 'Gafas nerd', emoji: '🤓' },
  { id: 'lentes-3d', label: 'Lentes 3D', emoji: '🥽' },
  { id: 'ojos-corazon', label: 'Ojos de amor', emoji: '😍' },
  { id: 'ojos-estrella', label: 'Ojos estrella', emoji: '🤩' },
  { id: 'ojos-fuego', label: 'Ojos de fuego', emoji: '🔥' },
  { id: 'bigote', label: 'Bigote', emoji: '🥸' },
  { id: 'payaso', label: 'Payaso', emoji: '🤡' },
  { id: 'pirata', label: 'Pirata', emoji: '🏴‍☠️' },
  { id: 'cuernitos', label: 'Cuernitos', emoji: '😈' },
  { id: 'aureola', label: 'Angelito', emoji: '😇' },
  { id: 'alien', label: 'Alien', emoji: '👽' },
  { id: 'vaquero', label: 'Vaquero', emoji: '🤠' },
  { id: 'fiesta', label: 'Gorro de fiesta', emoji: '🥳' },
  { id: 'navidad', label: 'Gorro navideño', emoji: '🎅' },
  { id: 'gamer', label: 'Casco gamer', emoji: '🎮' },
  { id: 'ninja', label: 'Ninja', emoji: '🥷' },
  { id: 'antifaz', label: 'Superhéroe', emoji: '🦸' },
  { id: 'risa', label: 'Lágrimas de risa', emoji: '😂' },
  { id: 'arcoiris', label: 'Arcoíris', emoji: '🌈' },
  { id: 'brillitos', label: 'Brillitos', emoji: '✨' },
  { id: 'mariposas', label: 'Mariposas', emoji: '🦋' },
  { id: 'abejita', label: 'Abejita', emoji: '🐝' },
  { id: 'mejillas', label: 'Mejillas', emoji: '☺️' },
  { id: 'burbujas', label: 'Burbujas', emoji: '🫧' },
  { id: 'nieve', label: 'Nieve', emoji: '❄️' },
  { id: 'mareado', label: 'Mareado', emoji: '💫' },
] as const satisfies readonly FilterItem[];

export const COLOR_FILTERS = [
  { id: 'none', label: 'Normal', emoji: '🙂' },
  { id: 'bw', label: 'Blanco y negro', emoji: '🎞️' },
  { id: 'sepia', label: 'Sepia', emoji: '📜' },
  { id: 'vintage', label: 'Vintage', emoji: '📷' },
  { id: 'frio', label: 'Frío', emoji: '🧊' },
  { id: 'calido', label: 'Cálido', emoji: '🌅' },
  { id: 'neon', label: 'Neón', emoji: '💜' },
  { id: 'comic', label: 'Cómic', emoji: '💥' },
  { id: 'pixel', label: 'Pixel 8-bit', emoji: '👾' },
  { id: 'espejo', label: 'Espejo', emoji: '🪞' },
  { id: 'locos', label: 'Colores locos', emoji: '🌀' },
] as const satisfies readonly FilterItem[];

export const BG_FILTERS = [
  { id: 'none', label: 'Sin fondo', emoji: '🏠' },
  { id: 'blur', label: 'Borroso', emoji: '🌫️' },
  { id: 'espacio', label: 'Espacio', emoji: '🌌' },
  { id: 'playa', label: 'Playa', emoji: '🏖️' },
  { id: 'caramelos', label: 'Caramelos', emoji: '🍭' },
  { id: 'mar', label: 'Bajo el mar', emoji: '🐠' },
  { id: 'bloques', label: 'Mundo de bloques', emoji: '🧱' },
  { id: 'confeti', label: 'Confeti', emoji: '🎊' },
] as const satisfies readonly FilterItem[];

export type FaceFilterId = (typeof FACE_FILTERS)[number]['id'];
export type ColorFilterId = (typeof COLOR_FILTERS)[number]['id'];
export type BgFilterId = (typeof BG_FILTERS)[number]['id'];

export interface FilterSelection {
  /** Hand-drawn face filter (web only). */
  face: FaceFilterId;
  color: ColorFilterId;
  /** Background (web only). */
  bg: BgFilterId;
  /** "Caras graciosas" preset or a kid-made filter: `preset:<id>` / `mine:<id>`; its plan in `recipe`. */
  recipeId: string | null;
  recipe: RenderPlan | null;
}

export const NO_FILTERS: FilterSelection = { face: 'none', color: 'none', bg: 'none', recipeId: null, recipe: null };
export const hasVideoFilter = (s: FilterSelection) => s.face !== 'none' || s.color !== 'none' || s.bg !== 'none' || !!s.recipe;
/** The color in effect: the kid's color choice wins over the recipe's. */
export const effectiveColor = (s: FilterSelection): ColorFilterId => (s.color !== 'none' ? s.color : (s.recipe?.color ?? 'none'));
/** Does the selection need face tracking? */
export const needsFace = (s: FilterSelection) => s.face !== 'none' || !!(s.recipe && (s.recipe.warp.length || s.recipe.stickers.length || s.recipe.particles));
