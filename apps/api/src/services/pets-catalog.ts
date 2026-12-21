/**
 * Mascotas: catalog of ORIGINAL collectible pets (ids, names, rarities) and the egg table.
 * The app keeps the same ids + rarities in `apps/mobile/src/features/mascotas/catalog.ts` (no workspaces): change both.
 * Everything is cosmetic. Nothing here can be bought; there is no real money anywhere.
 */
export type PetRarity = 'comun' | 'especial' | 'raro' | 'legendario';
export const PET_RARITIES: PetRarity[] = ['comun', 'especial', 'raro', 'legendario'];

export interface PetSpecies {
  id: string;
  name: string;
  emoji: string;
  rarity: PetRarity;
}

export const PET_SPECIES: PetSpecies[] = [
  { id: 'brotin', name: 'Brotín', emoji: '🌱', rarity: 'comun' },
  { id: 'nubita', name: 'Nubita', emoji: '☁️', rarity: 'comun' },
  { id: 'gotin', name: 'Gotín', emoji: '💧', rarity: 'comun' },
  { id: 'pelusa', name: 'Pelusa', emoji: '🧶', rarity: 'comun' },
  { id: 'topito', name: 'Topito', emoji: '🕳️', rarity: 'comun' },
  { id: 'migas', name: 'Migas', emoji: '🍞', rarity: 'comun' },
  { id: 'chispa', name: 'Chispa', emoji: '✨', rarity: 'comun' },
  { id: 'bolita', name: 'Bolita', emoji: '⚪', rarity: 'comun' },
  { id: 'hojita', name: 'Hojita', emoji: '🍃', rarity: 'comun' },
  { id: 'pompon', name: 'Pompón', emoji: '🎀', rarity: 'comun' },
  { id: 'cubito', name: 'Cubito', emoji: '🧊', rarity: 'comun' },
  { id: 'orejas', name: 'Orejas', emoji: '🐰', rarity: 'comun' },
  { id: 'mandarino', name: 'Mandarino', emoji: '🍊', rarity: 'comun' },
  { id: 'menton', name: 'Mentón', emoji: '🌿', rarity: 'comun' },
  { id: 'frutilla', name: 'Frutilla', emoji: '🍓', rarity: 'comun' },
  { id: 'piedrita', name: 'Piedrita', emoji: '🪨', rarity: 'comun' },
  { id: 'cuernito', name: 'Cuernito', emoji: '🦌', rarity: 'especial' },
  { id: 'antenas', name: 'Antenas', emoji: '📡', rarity: 'especial' },
  { id: 'rayitas', name: 'Rayitas', emoji: '🦓', rarity: 'especial' },
  { id: 'lunares', name: 'Lunares', emoji: '🐞', rarity: 'especial' },
  { id: 'gorrito', name: 'Gorrito', emoji: '🎩', rarity: 'especial' },
  { id: 'florcita', name: 'Florcita', emoji: '🌸', rarity: 'especial' },
  { id: 'lentes', name: 'Lentes', emoji: '🤓', rarity: 'especial' },
  { id: 'trescojos', name: 'Tres Ojos', emoji: '👀', rarity: 'especial' },
  { id: 'cocinero', name: 'Cocinero', emoji: '🧑‍🍳', rarity: 'especial' },
  { id: 'gatuno', name: 'Gatuno', emoji: '🐱', rarity: 'especial' },
  { id: 'uvita', name: 'Uvita', emoji: '🍇', rarity: 'especial' },
  { id: 'solcito', name: 'Solcito', emoji: '☀️', rarity: 'especial' },
  { id: 'reyezuelo', name: 'Reyezuelo', emoji: '👑', rarity: 'raro' },
  { id: 'ciclope', name: 'Cíclope', emoji: '🔮', rarity: 'raro' },
  { id: 'nimbo', name: 'Nimbo', emoji: '🌩️', rarity: 'raro' },
  { id: 'dragui', name: 'Dragui', emoji: '🐉', rarity: 'raro' },
  { id: 'lunita', name: 'Lunita', emoji: '🌙', rarity: 'raro' },
  { id: 'arcoiris', name: 'Arcoíris', emoji: '🌈', rarity: 'raro' },
  { id: 'ninjin', name: 'Ninjín', emoji: '🥷', rarity: 'raro' },
  { id: 'coral', name: 'Coral', emoji: '🪸', rarity: 'raro' },
  { id: 'cometa', name: 'Cometa', emoji: '☄️', rarity: 'legendario' },
  { id: 'aurora', name: 'Aurora', emoji: '🌌', rarity: 'legendario' },
  { id: 'doradin', name: 'Doradín', emoji: '🥇', rarity: 'legendario' },
  { id: 'pandilux', name: 'Pandilux', emoji: '💎', rarity: 'legendario' },
];

export const SPECIES_BY_ID = new Map(PET_SPECIES.map((s) => [s.id, s]));

export type EggId = 'brote' | 'brillante' | 'cometa';
export interface EggDef {
  id: EggId;
  name: string;
  emoji: string;
  /** Learn stars it costs. */
  price: number;
  /** Chance of each rarity, in percent (adds up to 100). Shown as-is to kids and parents. */
  odds: Record<PetRarity, number>;
}

export const EGGS: EggDef[] = [
  { id: 'brote', name: 'Huevo Brote', emoji: '🥚', price: 5, odds: { comun: 75, especial: 20, raro: 5, legendario: 0 } },
  { id: 'brillante', name: 'Huevo Brillante', emoji: '🌟', price: 12, odds: { comun: 45, especial: 35, raro: 17, legendario: 3 } },
  { id: 'cometa', name: 'Huevo Cometa', emoji: '☄️', price: 25, odds: { comun: 15, especial: 40, raro: 35, legendario: 10 } },
];
export const EGG_BY_ID = new Map(EGGS.map((e) => [e.id, e]));

export const PET_RULES = {
  /** Eggs a kid can open per day (America/Santiago). */
  dailyEggs: 8,
  /** A repeated pet levels up the one you have, up to this level. */
  maxLevel: 10,
  /** Open trades a kid can have proposed at the same time. */
  maxOpenTrades: 3,
  nameMax: 20,
} as const;

/** Picks a rarity then a species with two rolls in [0, 1). Pure: the RNG is injected. */
export function rollPet(egg: EggDef, rand: () => number): PetSpecies {
  let r = rand() * 100;
  let rarity: PetRarity = 'comun';
  for (const k of PET_RARITIES) {
    if (r < egg.odds[k]) {
      rarity = k;
      break;
    }
    r -= egg.odds[k];
  }
  const pool = PET_SPECIES.filter((s) => s.rarity === rarity);
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))]!;
}
