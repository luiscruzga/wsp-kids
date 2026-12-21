/** "Crea tu Bicho": option lists, random looks and the local gallery (pure, no React). */
import type { Accessory, BodyShape, CritterLook, Ears, Pattern } from '../../characters';
import { Rng } from '../../rng';

export const BODIES: { value: BodyShape; label: string }[] = [
  { value: 'round', label: 'Bolita' },
  { value: 'bean', label: 'Porotito' },
  { value: 'drop', label: 'Gotita' },
  { value: 'cloud', label: 'Nubecita' },
  { value: 'square', label: 'Cajita' },
  { value: 'mole', label: 'Topito' },
];
export const EARS: { value: Ears; label: string }[] = [
  { value: 'none', label: 'Nada' },
  { value: 'round', label: 'Orejitas' },
  { value: 'cat', label: 'Gatuno' },
  { value: 'bunny', label: 'Conejo' },
  { value: 'horns', label: 'Cachitos' },
  { value: 'antenna', label: 'Antenas' },
  { value: 'leaf', label: 'Hojita' },
];
export const ACCESSORIES: { value: Accessory; label: string }[] = [
  { value: 'none', label: 'Nada' },
  { value: 'hat', label: 'Sombrero' },
  { value: 'cap', label: 'Jockey' },
  { value: 'crown', label: 'Corona' },
  { value: 'bow', label: 'Rosita' },
  { value: 'flower', label: 'Flor' },
  { value: 'glasses', label: 'Lentes' },
  { value: 'chef', label: 'Gorro chef' },
];
export const PATTERNS: { value: Pattern; label: string }[] = [
  { value: 'none', label: 'Liso' },
  { value: 'belly', label: 'Guatita' },
  { value: 'spots', label: 'Manchitas' },
  { value: 'stripes', label: 'Rayas' },
];
export const EYES: (1 | 2 | 3)[] = [1, 2, 3];
/** Hex values from the palette (kept here so logic stays React-free). */
export const BODY_COLORS = ['#FF6B3D', '#FFC83D', '#2EC4A6', '#4DA8FF', '#FF7AA8', '#7C5CFF', '#A6E22E', '#FFF7EC', '#B08968'];
export const ACCENT_COLORS = ['#FF7AA8', '#FFC83D', '#4DA8FF', '#2EC4A6', '#FF6B3D', '#7C5CFF', '#FFF7EC'];

export const GALLERY_MAX = 24;

export interface Bicho {
  id: number;
  name: string;
  look: CritterLook;
}

export function randomLook(seed: number): CritterLook {
  const r = new Rng(seed);
  const color = r.pick(BODY_COLORS);
  let accent = r.pick(ACCENT_COLORS);
  if (accent === color) accent = ACCENT_COLORS[(ACCENT_COLORS.indexOf(accent) + 1) % ACCENT_COLORS.length];
  return {
    body: r.pick(BODIES).value,
    color,
    accent,
    ears: r.pick(EARS).value,
    eyes: r.pick(EYES),
    accessory: r.next() < 0.6 ? r.pick(ACCESSORIES).value : 'none',
    pattern: r.pick(PATTERNS).value,
  };
}

const SYL = ['Bo', 'Pi', 'Lu', 'Ta', 'Mo', 'Ki', 'Fu', 'Ni', 'Zu', 'Po', 'Chi', 'Gu'];
export function randomName(seed: number): string {
  const r = new Rng(seed);
  const a = r.pick(SYL);
  const b = r.pick(SYL).toLowerCase();
  return `${a}${b}${r.next() < 0.5 ? 'to' : 'lín'}`;
}

/** Adds (newest first) and caps the gallery. Names are trimmed and limited. */
export function addToGallery(list: Bicho[], name: string, look: CritterLook, id: number): Bicho[] {
  const clean = name.trim().slice(0, 16) || 'Sin nombre';
  return [{ id, name: clean, look: { ...look } }, ...list].slice(0, GALLERY_MAX);
}

export function removeFromGallery(list: Bicho[], id: number): Bicho[] {
  return list.filter((b) => b.id !== id);
}

const valid = <T extends string | number>(v: unknown, opts: readonly T[]): v is T => opts.includes(v as T);

/** Parses stored JSON defensively (drops broken entries). */
export function parseGallery(raw: string | null): Bicho[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return [];
    return data
      .filter((b): b is Bicho => {
        const x = b as Bicho;
        return !!x && typeof x.id === 'number' && typeof x.name === 'string' && !!x.look && valid(x.look.body, BODIES.map((o) => o.value)) && typeof x.look.color === 'string';
      })
      .slice(0, GALLERY_MAX);
  } catch {
    return [];
  }
}
