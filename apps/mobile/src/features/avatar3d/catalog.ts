/** Options of the avatar creator. Ids are stored in AvatarConfig (server validates ^[a-z0-9-]{1,24}$). */
import type { AvatarConfig, AvatarPart } from '@/lib/api-types';

export interface Option {
  id: string;
  label: string;
  emoji: string;
}

export const BODY_PRESETS: (Option & { head: number; torso: [number, number, number]; arm: [number, number]; leg: [number, number] })[] = [
  // torso: [width, height, depth] · arm/leg: [thickness, length]
  { id: 'clasico', label: 'Clásico', emoji: '🧸', head: 1, torso: [1, 1, 1], arm: [1, 1], leg: [1, 1] },
  { id: 'chiqui', label: 'Chiqui', emoji: '🐣', head: 1.12, torso: [0.92, 0.82, 0.95], arm: [1, 0.8], leg: [1, 0.72] },
  { id: 'alto', label: 'Alto', emoji: '🦒', head: 0.95, torso: [0.95, 1.15, 0.95], arm: [0.95, 1.2], leg: [0.95, 1.35] },
  { id: 'robusto', label: 'Fuerte', emoji: '💪', head: 1, torso: [1.2, 1.05, 1.25], arm: [1.25, 1.05], leg: [1.15, 0.95] },
  { id: 'bolita', label: 'Bolita', emoji: '🍡', head: 1.05, torso: [1.15, 0.9, 1.5], arm: [1.05, 0.85], leg: [1.1, 0.75] },
];

export const SKIN_TONES = ['#FFE0C7', '#F8CBA6', '#EDB98A', '#D49A6A', '#B97A4F', '#8D5A3B', '#6B4128', '#4A2C1C', '#B8E3C9', '#C9B8FF', '#A7D8FF', '#FFC1D8'];
export const HAIR_COLORS = ['#1E1B2E', '#3B2A20', '#6B4128', '#A0642D', '#E2B054', '#F5D77A', '#E85D2C', '#C7C2D6', '#FF7AA8', '#7C5CFF', '#4DA8FF', '#2EC4A6'];
export const CLOTH_COLORS = ['#FF6B3D', '#FFC83D', '#2EC4A6', '#4DA8FF', '#FF7AA8', '#7C5CFF', '#A6E22E', '#F2384B', '#1E1B2E', '#FFFFFF', '#8D6E63', '#3B3752', '#FFB38A', '#B9A6FF', '#5ED6F2', '#F4E9DA'];
export const EYE_COLORS = ['#1E1B2E', '#5B3A1E', '#2E7D32', '#1565C0', '#7C5CFF', '#E85D2C'];

export const EYES: Option[] = [
  { id: 'round', label: 'Redondos', emoji: '👀' },
  { id: 'happy', label: 'Felices', emoji: '😊' },
  { id: 'big', label: 'Brillantes', emoji: '🥺' },
  { id: 'sleepy', label: 'Con sueño', emoji: '😪' },
  { id: 'wink', label: 'Guiño', emoji: '😉' },
  { id: 'star', label: 'Estrellas', emoji: '🤩' },
  { id: 'heart', label: 'Corazones', emoji: '😍' },
  { id: 'dots', label: 'Puntitos', emoji: '🙂' },
  { id: 'cool', label: 'Cancheros', emoji: '😎' },
  { id: 'surprised', label: 'Sorpresa', emoji: '😮' },
];
export const MOUTHS: Option[] = [
  { id: 'smile', label: 'Sonrisa', emoji: '🙂' },
  { id: 'grin', label: 'Risa', emoji: '😁' },
  { id: 'open', label: 'Abierta', emoji: '😃' },
  { id: 'tongue', label: 'Lengua', emoji: '😛' },
  { id: 'cat', label: 'Gatito', emoji: '😺' },
  { id: 'o', label: 'Oh', emoji: '😯' },
  { id: 'flat', label: 'Serio', emoji: '😐' },
  { id: 'teeth', label: 'Dientes', emoji: '😬' },
  { id: 'smirk', label: 'Pícaro', emoji: '😏' },
];
export const BROWS: Option[] = [
  { id: 'none', label: 'Sin', emoji: '⬜' },
  { id: 'soft', label: 'Suaves', emoji: '🙂' },
  { id: 'raised', label: 'Arriba', emoji: '🤨' },
  { id: 'angry', label: 'Decididas', emoji: '😤' },
  { id: 'sad', label: 'Tiernas', emoji: '🥹' },
];
export const HAIR: Option[] = [
  { id: 'none', label: 'Sin pelo', emoji: '🥚' },
  { id: 'short', label: 'Corto', emoji: '👦' },
  { id: 'long', label: 'Largo', emoji: '👧' },
  { id: 'bob', label: 'Melena', emoji: '💇' },
  { id: 'spiky', label: 'Puntas', emoji: '🦔' },
  { id: 'curly', label: 'Crespo', emoji: '🌀' },
  { id: 'bun', label: 'Tomate', emoji: '🍡' },
  { id: 'pigtails', label: 'Coletas', emoji: '🎀' },
  { id: 'mohawk', label: 'Cresta', emoji: '🦜' },
  { id: 'ponytail', label: 'Cola', emoji: '🐴' },
];
export const TOPS: Option[] = [
  { id: 'tee', label: 'Polera', emoji: '👕' },
  { id: 'long', label: 'Manga larga', emoji: '🧥' },
  { id: 'hoodie', label: 'Polerón', emoji: '🧶' },
  { id: 'stripes', label: 'Rayas', emoji: '🦓' },
  { id: 'star', label: 'Estrella', emoji: '⭐' },
  { id: 'heart', label: 'Corazón', emoji: '💖' },
  { id: 'tank', label: 'Musculosa', emoji: '🎽' },
  { id: 'jacket', label: 'Chaqueta', emoji: '🧥' },
  { id: 'overall', label: 'Jardinera', emoji: '👖' },
  { id: 'dress', label: 'Vestido', emoji: '👗' },
];
export const BOTTOMS: Option[] = [
  { id: 'pants', label: 'Pantalón', emoji: '👖' },
  { id: 'shorts', label: 'Short', emoji: '🩳' },
  { id: 'skirt', label: 'Falda', emoji: '🩰' },
  { id: 'leggings', label: 'Calzas', emoji: '🧦' },
];
export const SHOES: Option[] = [
  { id: 'sneakers', label: 'Zapatillas', emoji: '👟' },
  { id: 'boots', label: 'Botas', emoji: '🥾' },
  { id: 'sandals', label: 'Sandalias', emoji: '🩴' },
  { id: 'none', label: 'Patita', emoji: '🦶' },
];
export const HATS: Option[] = [
  { id: 'none', label: 'Nada', emoji: '🚫' },
  { id: 'cap', label: 'Jockey', emoji: '🧢' },
  { id: 'beanie', label: 'Gorro', emoji: '🧶' },
  { id: 'crown', label: 'Corona', emoji: '👑' },
  { id: 'party', label: 'Fiesta', emoji: '🥳' },
  { id: 'bunny', label: 'Conejo', emoji: '🐰' },
  { id: 'cat', label: 'Gato', emoji: '🐱' },
  { id: 'panda', label: 'Panda', emoji: '🐼' },
  { id: 'tophat', label: 'Sombrero', emoji: '🎩' },
  { id: 'flower', label: 'Flor', emoji: '🌸' },
  { id: 'horn', label: 'Unicornio', emoji: '🦄' },
];
export const GLASSES: Option[] = [
  { id: 'none', label: 'Nada', emoji: '🚫' },
  { id: 'round', label: 'Redondos', emoji: '👓' },
  { id: 'square', label: 'Cuadrados', emoji: '🤓' },
  { id: 'sun', label: 'De sol', emoji: '🕶️' },
  { id: 'star', label: 'Estrella', emoji: '🌟' },
  { id: 'heart', label: 'Corazón', emoji: '💕' },
  { id: 'mask', label: 'Antifaz', emoji: '🦸' },
];
export const BACKS: Option[] = [
  { id: 'none', label: 'Nada', emoji: '🚫' },
  { id: 'backpack', label: 'Mochila', emoji: '🎒' },
  { id: 'wings', label: 'Alas', emoji: '🪽' },
  { id: 'butterfly', label: 'Mariposa', emoji: '🦋' },
  { id: 'cape', label: 'Capa', emoji: '🦸' },
  { id: 'jetpack', label: 'Cohete', emoji: '🚀' },
  { id: 'shell', label: 'Caparazón', emoji: '🐢' },
  { id: 'tail', label: 'Colita', emoji: '🦊' },
];

export const DEFAULT_AVATAR: AvatarConfig = {
  v: 1,
  body: 'clasico',
  skinTone: '#F8CBA6',
  eyes: 'happy',
  mouth: 'smile',
  brows: 'soft',
  cheeks: true,
  eyeColor: '#1E1B2E',
  hair: { style: 'short', color: '#3B2A20' },
  top: { style: 'tee', color: '#FF6B3D', color2: '#FFC83D' },
  bottom: { style: 'pants', color: '#4DA8FF' },
  shoes: { style: 'sneakers', color: '#1E1B2E', color2: '#FFFFFF' },
  hat: { style: 'none', color: '#FFC83D' },
  glasses: { style: 'none', color: '#1E1B2E' },
  back: { style: 'none', color: '#FF7AA8' },
  skinId: null,
  faceOverSkin: true,
};

/** Small deterministic PRNG (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomAvatar(seed = Date.now()): AvatarConfig {
  const r = rng(seed);
  const pick = <T,>(a: readonly T[]) => a[Math.floor(r() * a.length)]!;
  const part = (opts: Option[], colors: string[], noneChance = 0): AvatarPart => ({
    style: noneChance && r() < noneChance ? 'none' : pick(opts.filter((o) => o.id !== 'none')).id,
    color: pick(colors),
    color2: pick(colors),
  });
  return {
    v: 1,
    body: pick(BODY_PRESETS).id,
    skinTone: pick(SKIN_TONES.slice(0, 8)),
    eyes: pick(EYES).id,
    mouth: pick(MOUTHS).id,
    brows: pick(BROWS).id,
    cheeks: r() < 0.6,
    eyeColor: pick(EYE_COLORS),
    hair: part(HAIR, HAIR_COLORS, 0.08),
    top: part(TOPS, CLOTH_COLORS),
    bottom: part(BOTTOMS, CLOTH_COLORS),
    shoes: { ...part(SHOES, CLOTH_COLORS), color2: '#FFFFFF' },
    hat: part(HATS, CLOTH_COLORS, 0.55),
    glasses: part(GLASSES, CLOTH_COLORS, 0.7),
    back: part(BACKS, CLOTH_COLORS, 0.6),
    skinId: null,
    faceOverSkin: true,
  };
}

/** Ensures a stored config has every field (older/partial configs). */
export function normalizeConfig(c: Partial<AvatarConfig> | null | undefined): AvatarConfig {
  return { ...DEFAULT_AVATAR, ...(c ?? {}), v: 1 } as AvatarConfig;
}
