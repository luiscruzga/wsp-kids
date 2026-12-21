/**
 * Mundo Pandi: block catalog (Pandi's own "sticker pop" blocks).
 *
 * This is the ONLY place where block colors live. Candy blocks come from `palette`; the few
 * natural tones (wood, stone, sand…) are defined here on purpose so the rest of the feature
 * never uses loose hex values.
 *
 * `index` is what gets stored in a world (1-based, 0 = empty). Never reorder or reuse an index:
 * add new blocks at the end.
 */
import { palette } from '@/theme/tokens';

export interface BlockDef {
  index: number;
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** See-through block (drawn in the translucent pass). */
  opacity?: number;
  /** Kid level needed to use it (undefined = free from the start). */
  level?: number;
  /** Placed with its own tool (not shown in the block palette). */
  special?: boolean;
}

const B = (index: number, id: string, name: string, emoji: string, color: string, extra: Partial<BlockDef> = {}): BlockDef => ({ index, id, name, emoji, color, ...extra });

export const BLOCKS: BlockDef[] = [
  B(1, 'pasto', 'Pasto', '🌿', palette.lime),
  B(2, 'tierra', 'Tierra', '🟤', '#A9714B'),
  B(3, 'madera', 'Madera', '🪵', '#D9A066'),
  B(4, 'piedra', 'Piedra', '🪨', '#A9A5B8'),
  B(5, 'ladrillo', 'Ladrillo', '🧱', '#E0603F'),
  B(6, 'caramelo', 'Caramelo', '🍬', palette.bubblegum),
  B(7, 'nube', 'Nube', '☁️', palette.paper),
  B(8, 'agua', 'Agua', '💧', palette.sky, { opacity: 0.62 }),
  B(9, 'bambu', 'Bambú', '🎋', palette.mint, { level: 2 }),
  B(10, 'arena', 'Arena', '🏖️', '#F6DFA4', { level: 3 }),
  B(11, 'vidrio', 'Vidrio', '🪟', '#CFEFFF', { opacity: 0.38, level: 4 }),
  B(12, 'mandarina', 'Mandarina', '🍊', palette.tangerine, { level: 5 }),
  B(13, 'sol', 'Sol', '🌞', palette.sunshine, { level: 6 }),
  B(14, 'uva', 'Uva', '🍇', palette.grape, { level: 7 }),
  B(15, 'hielo', 'Hielo', '🧊', '#BFE9FF', { opacity: 0.72, level: 9 }),
  B(16, 'frutilla', 'Frutilla', '🍓', palette.danger, { level: 11 }),
  B(17, 'tinta', 'Tinta', '🖤', palette.ink2, { level: 13 }),
  B(18, 'oro', 'Oro', '🥇', '#FFD95A', { level: 16 }),
  // index 19 = PORTAL in logic.ts (the API mirrors it)
  B(19, 'portal', 'Portal', '🌀', palette.grape, { opacity: 0.7, special: true }),
];

/** Blocks shown in the palette. */
export const PALETTE_BLOCKS = BLOCKS.filter((b) => !b.special);

export const BLOCK_BY_INDEX: (BlockDef | undefined)[] = (() => {
  const a: (BlockDef | undefined)[] = [];
  for (const b of BLOCKS) a[b.index] = b;
  return a;
})();

const BY_ID = new Map(BLOCKS.map((b) => [b.id, b]));
/** Block index by id (blueprints are written with ids). Unknown ids fall back to stone. */
export const blockIndex = (id: string): number => BY_ID.get(id)?.index ?? 4;

/** Scene colors (sky, meadow, grid). */
export const WORLD_COLORS = {
  sky: '#BFE4FF',
  skyNight: palette.night3,
  ground: '#B9EC6A',
  groundEdge: '#8CC63F',
  /** Freshly grown meadow (fades into the normal green). */
  groundNew: '#E4F99B',
  dirt: '#A9714B',
  grid: palette.ink,
  ghost: palette.sunshine,
  portalRing: palette.sunshine,
  portalIdle: palette.paper,
  portalSwirl: palette.grape,
} as const;

/** `level` null = adult / no level system: everything is free. */
export const isUnlocked = (need: number | undefined, level: number | null) => need === undefined || level === null || level >= need;
