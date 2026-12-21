/**
 * Mascotas: the app side of the catalog (how each ORIGINAL pet looks, built from Pandi's own
 * `Critter` parts and palette colors). Ids and rarities mirror `apps/api/src/services/pets-catalog.ts`
 * (no workspaces): change both.
 */
import type { CritterLook } from '@/features/arcade/characters';
import type { PetRarity } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

export interface PetSpecies {
  id: string;
  name: string;
  emoji: string;
  rarity: PetRarity;
  look: CritterLook;
}

const p = palette;

export const PET_SPECIES: PetSpecies[] = [
  { id: 'brotin', name: 'Brotín', emoji: '🌱', rarity: 'comun', look: { body: 'bean', color: p.mint, ears: 'leaf', pattern: 'belly', accent: p.cream } },
  { id: 'nubita', name: 'Nubita', emoji: '☁️', rarity: 'comun', look: { body: 'cloud', color: p.paper, ears: 'none', accent: p.sky } },
  { id: 'gotin', name: 'Gotín', emoji: '💧', rarity: 'comun', look: { body: 'drop', color: p.sky, ears: 'none', accent: p.bubblegum } },
  { id: 'pelusa', name: 'Pelusa', emoji: '🧶', rarity: 'comun', look: { body: 'round', color: p.sand, ears: 'round', pattern: 'spots', accent: p.bubblegum } },
  { id: 'topito', name: 'Topito', emoji: '🕳️', rarity: 'comun', look: { body: 'mole', color: p.sand, ears: 'none', pattern: 'belly', accent: p.cream } },
  { id: 'migas', name: 'Migas', emoji: '🍞', rarity: 'comun', look: { body: 'square', color: p.sunshine, ears: 'none', pattern: 'spots', accent: p.tangerine } },
  { id: 'chispa', name: 'Chispa', emoji: '✨', rarity: 'comun', look: { body: 'drop', color: p.sunshine, ears: 'antenna', accent: p.tangerine } },
  { id: 'bolita', name: 'Bolita', emoji: '⚪', rarity: 'comun', look: { body: 'round', color: p.cream, ears: 'none', accent: p.bubblegum } },
  { id: 'hojita', name: 'Hojita', emoji: '🍃', rarity: 'comun', look: { body: 'drop', color: p.lime, ears: 'leaf', pattern: 'stripes', accent: p.mint } },
  { id: 'pompon', name: 'Pompón', emoji: '🎀', rarity: 'comun', look: { body: 'round', color: p.bubblegum, ears: 'none', accessory: 'bow', accent: p.paper } },
  { id: 'cubito', name: 'Cubito', emoji: '🧊', rarity: 'comun', look: { body: 'square', color: p.sky, ears: 'none', pattern: 'belly', accent: p.paper } },
  { id: 'orejas', name: 'Orejas', emoji: '🐰', rarity: 'comun', look: { body: 'bean', color: p.paper, ears: 'bunny', accent: p.bubblegum } },
  { id: 'mandarino', name: 'Mandarino', emoji: '🍊', rarity: 'comun', look: { body: 'round', color: p.tangerine, ears: 'leaf', accent: p.sunshine } },
  { id: 'menton', name: 'Mentón', emoji: '🌿', rarity: 'comun', look: { body: 'bean', color: p.mint, ears: 'round', pattern: 'spots', accent: p.lime } },
  { id: 'frutilla', name: 'Frutilla', emoji: '🍓', rarity: 'comun', look: { body: 'drop', color: p.danger, ears: 'leaf', pattern: 'spots', accent: p.sunshine } },
  { id: 'piedrita', name: 'Piedrita', emoji: '🪨', rarity: 'comun', look: { body: 'mole', color: p.moon, ears: 'none', pattern: 'spots', accent: p.ink2 } },
  { id: 'cuernito', name: 'Cuernito', emoji: '🦌', rarity: 'especial', look: { body: 'bean', color: p.tangerine, ears: 'horns', pattern: 'belly', accent: p.cream } },
  { id: 'antenas', name: 'Antenas', emoji: '📡', rarity: 'especial', look: { body: 'round', color: p.grape, ears: 'antenna', accent: p.sunshine } },
  { id: 'rayitas', name: 'Rayitas', emoji: '🦓', rarity: 'especial', look: { body: 'bean', color: p.paper, ears: 'cat', pattern: 'stripes', accent: p.ink2 } },
  { id: 'lunares', name: 'Lunares', emoji: '🐞', rarity: 'especial', look: { body: 'round', color: p.danger, ears: 'antenna', pattern: 'spots', accent: p.ink } },
  { id: 'gorrito', name: 'Gorrito', emoji: '🎩', rarity: 'especial', look: { body: 'mole', color: p.sky, ears: 'none', accessory: 'hat', pattern: 'belly', accent: p.cream } },
  { id: 'florcita', name: 'Florcita', emoji: '🌸', rarity: 'especial', look: { body: 'round', color: p.bubblegum, ears: 'none', accessory: 'flower', pattern: 'belly', accent: p.cream } },
  { id: 'lentes', name: 'Lentes', emoji: '🤓', rarity: 'especial', look: { body: 'square', color: p.mint, ears: 'round', accessory: 'glasses', accent: p.sunshine } },
  { id: 'trescojos', name: 'Tres Ojos', emoji: '👀', rarity: 'especial', look: { body: 'bean', color: p.lime, ears: 'antenna', eyes: 3, accent: p.grape } },
  { id: 'cocinero', name: 'Cocinero', emoji: '🧑‍🍳', rarity: 'especial', look: { body: 'round', color: p.cream, ears: 'none', accessory: 'chef', pattern: 'belly', accent: p.paper } },
  { id: 'gatuno', name: 'Gatuno', emoji: '🐱', rarity: 'especial', look: { body: 'round', color: p.tangerine, ears: 'cat', pattern: 'stripes', accent: p.tangerineDark } },
  { id: 'uvita', name: 'Uvita', emoji: '🍇', rarity: 'especial', look: { body: 'drop', color: p.grape, ears: 'leaf', pattern: 'spots', accent: p.bubblegum } },
  { id: 'solcito', name: 'Solcito', emoji: '☀️', rarity: 'especial', look: { body: 'round', color: p.sunshine, ears: 'horns', accessory: 'glasses', accent: p.tangerine } },
  { id: 'reyezuelo', name: 'Reyezuelo', emoji: '👑', rarity: 'raro', look: { body: 'mole', color: p.grape, ears: 'round', accessory: 'crown', pattern: 'belly', accent: p.sunshine } },
  { id: 'ciclope', name: 'Cíclope', emoji: '🔮', rarity: 'raro', look: { body: 'round', color: p.sky, ears: 'horns', eyes: 1, pattern: 'belly', accent: p.paper } },
  { id: 'nimbo', name: 'Nimbo', emoji: '🌩️', rarity: 'raro', look: { body: 'cloud', color: p.grape, ears: 'antenna', accent: p.sunshine } },
  { id: 'dragui', name: 'Dragui', emoji: '🐉', rarity: 'raro', look: { body: 'bean', color: p.mint, ears: 'horns', pattern: 'stripes', accent: p.tangerine } },
  { id: 'lunita', name: 'Lunita', emoji: '🌙', rarity: 'raro', look: { body: 'drop', color: p.moon, ears: 'bunny', accessory: 'bow', accent: p.grape } },
  { id: 'arcoiris', name: 'Arcoíris', emoji: '🌈', rarity: 'raro', look: { body: 'cloud', color: p.bubblegum, ears: 'none', accessory: 'flower', pattern: 'stripes', accent: p.sky } },
  { id: 'ninjin', name: 'Ninjín', emoji: '🥷', rarity: 'raro', look: { body: 'square', color: p.ink2, ears: 'cat', accessory: 'cap', accent: p.danger } },
  { id: 'coral', name: 'Coral', emoji: '🪸', rarity: 'raro', look: { body: 'bean', color: p.bubblegum, ears: 'antenna', eyes: 3, pattern: 'spots', accent: p.tangerine } },
  { id: 'cometa', name: 'Cometa', emoji: '☄️', rarity: 'legendario', look: { body: 'drop', color: p.sunshine, ears: 'antenna', eyes: 1, accessory: 'crown', pattern: 'stripes', accent: p.danger } },
  { id: 'aurora', name: 'Aurora', emoji: '🌌', rarity: 'legendario', look: { body: 'cloud', color: p.mint, ears: 'bunny', eyes: 3, accessory: 'crown', pattern: 'stripes', accent: p.grape } },
  { id: 'doradin', name: 'Doradín', emoji: '🥇', rarity: 'legendario', look: { body: 'round', color: p.sunshine, ears: 'cat', accessory: 'crown', pattern: 'belly', accent: p.paper } },
  { id: 'pandilux', name: 'Pandilux', emoji: '💎', rarity: 'legendario', look: { body: 'round', color: p.paper, ears: 'round', accessory: 'crown', pattern: 'spots', accent: p.ink } },
];

export const SPECIES_BY_ID = new Map(PET_SPECIES.map((s) => [s.id, s]));

export const RARITIES: PetRarity[] = ['comun', 'especial', 'raro', 'legendario'];
export const RARITY: Record<PetRarity, { label: string; color: string; emoji: string }> = {
  comun: { label: 'Común', color: p.mint, emoji: '🌱' },
  especial: { label: 'Especial', color: p.sky, emoji: '💫' },
  raro: { label: 'Raro', color: p.bubblegum, emoji: '💎' },
  legendario: { label: 'Legendario', color: p.sunshine, emoji: '👑' },
};

/** Egg block colors by id. */
export const EGG_COLOR: Record<string, string> = { brote: p.mint, brillante: p.sunshine, cometa: p.grape };
