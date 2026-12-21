/** Pure helpers shared by the shop screens (mirrors the server rules only to explain locks; the server decides). */
import type { TycoonCatalog, TycoonItem, TycoonState } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

export const EXPANSION_IDS = ['amp-puesto', 'amp-local', 'amp-tienda', 'amp-gran'];

const TOKENS: Record<string, string> = {
  tangerine: palette.tangerine,
  sunshine: palette.sunshine,
  mint: palette.mint,
  sky: palette.sky,
  bubblegum: palette.bubblegum,
  grape: palette.grape,
  lime: palette.lime,
};
export const tokenColor = (token: string | undefined) => TOKENS[token ?? ''] ?? palette.tangerine;

export const CATEGORY_LABEL: Record<TycoonItem['category'], string> = {
  ampliacion: 'Ampliaciones',
  puesto: 'Muebles',
  maquina: 'Máquinas',
  deco: 'Decoración',
  ayudante: 'Ayudantes',
};

export const thingsOwned = (catalog: TycoonCatalog, owned: string[]) => owned.filter((id) => catalog.items.find((i) => i.id === id)?.category !== 'ampliacion').length;

export type ItemStatus = { kind: 'owned' } | { kind: 'locked'; why: string } | { kind: 'poor'; missing: number } | { kind: 'ready' };

export function itemStatus(catalog: TycoonCatalog, state: TycoonState, item: TycoonItem): ItemStatus {
  if (state.owned.includes(item.id)) return { kind: 'owned' };
  if (item.category === 'ampliacion') {
    const idx = EXPANSION_IDS.indexOf(item.id);
    if (idx > state.stage) return { kind: 'locked', why: 'Primero haz la ampliación anterior' };
    const have = thingsOwned(catalog, state.owned);
    if (item.needsItems && have < item.needsItems) return { kind: 'locked', why: `Te faltan ${item.needsItems - have} cosas en tu tiendita` };
  } else if (item.stage > state.stage) {
    return { kind: 'locked', why: `Cuando sea ${catalog.stages[item.stage]?.name ?? 'más grande'}` };
  }
  const balance = state.coins?.balance ?? 0;
  if (balance < item.cost) return { kind: 'poor', missing: item.cost - balance };
  return { kind: 'ready' };
}

/** The next expansion to buy (null = the shop is as big as it gets). */
export const nextExpansion = (catalog: TycoonCatalog, state: TycoonState) => catalog.items.find((i) => i.id === EXPANSION_IDS[state.stage]) ?? null;

/** Deterministic 0..1 from a string + salt (stable looks for customers and placements). */
export function hash01(s: string, salt = 0) {
  let h = 2166136261 ^ salt;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
