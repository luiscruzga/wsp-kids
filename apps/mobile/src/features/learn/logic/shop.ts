/**
 * "La tiendita de Don Queque": money math with Chilean pesos (CLP). Pure generator + checks.
 * Rounds: total of two products (choose), change from a bill (build it with coins), can I buy it? (tf).
 * Prices are multiples of $10 (1°–2°), $50 (3°–4°) or $100 (5°–6°) so the coins always work.
 */
import { Rng } from '../rng';

export const COINS_CLP = [10, 50, 100, 500, 1000, 2000, 5000, 10000] as const;

export interface Product {
  name: string;
  emoji: string;
}

export const PRODUCTS: Product[] = [
  { name: 'Manzana', emoji: '🍎' }, { name: 'Plátano', emoji: '🍌' }, { name: 'Lápiz', emoji: '✏️' }, { name: 'Goma', emoji: '🧽' },
  { name: 'Jugo', emoji: '🧃' }, { name: 'Pan', emoji: '🍞' }, { name: 'Galletas', emoji: '🍪' }, { name: 'Cuaderno', emoji: '📓' },
  { name: 'Pelota', emoji: '⚽' }, { name: 'Yogur', emoji: '🥛' }, { name: 'Queque', emoji: '🍰' }, { name: 'Huevo', emoji: '🥚' },
  { name: 'Palta', emoji: '🥑' }, { name: 'Tijeras', emoji: '✂️' }, { name: 'Choclo', emoji: '🌽' }, { name: 'Calcetines', emoji: '🧦' },
];

export interface ShopLevel {
  step: number;
  min: number;
  max: number;
  /** bills the kid can pay with */
  bills: number[];
  /** coins/bills available to build the change */
  coins: number[];
}

export function shopLevel(grade: number): ShopLevel {
  if (grade <= 2) return { step: 10, min: 10, max: 90, bills: [100, 500], coins: [10, 50, 100] };
  if (grade <= 4) return { step: 50, min: 100, max: 950, bills: [1000, 2000], coins: [50, 100, 500, 1000] };
  return { step: 100, min: 500, max: 4900, bills: [5000, 10000], coins: [100, 500, 1000, 2000, 5000] };
}

export type ShopRound =
  | { id: string; kind: 'total'; items: { product: Product; price: number }[]; options: number[]; answer: number }
  | { id: string; kind: 'change'; items: { product: Product; price: number }[]; paid: number; change: number; coins: number[] }
  | { id: string; kind: 'afford'; items: { product: Product; price: number }[]; have: number; answer: boolean };

const price = (rng: Rng, lv: ShopLevel) => rng.int(lv.min / lv.step, lv.max / lv.step) * lv.step;

export function shopRounds(grade: number, seed: number, n = 8): ShopRound[] {
  const rng = new Rng(seed ^ 0x51ab);
  const lv = shopLevel(grade);
  const out: ShopRound[] = [];
  const kinds: ShopRound['kind'][] = ['total', 'change', 'afford'];
  for (let i = 0; i < n; i++) {
    const kind = kinds[i % 3]!;
    const [p1, p2] = rng.sample(PRODUCTS, 2) as [Product, Product];
    if (kind === 'total') {
      const items = [{ product: p1, price: price(rng, lv) }, { product: p2, price: price(rng, lv) }];
      const sum = items[0]!.price + items[1]!.price;
      const wrong = new Set<number>();
      for (const d of rng.shuffle([lv.step, -lv.step, 2 * lv.step, -2 * lv.step, 10 * lv.step])) {
        if (sum + d > 0) wrong.add(sum + d);
        if (wrong.size === 3) break;
      }
      const options = rng.shuffle([sum, ...wrong]);
      out.push({ id: `shop-${i}`, kind, items, options, answer: options.indexOf(sum) });
    } else if (kind === 'change') {
      const paid = rng.pick(lv.bills);
      const cost = Math.min(price(rng, lv), paid - lv.step);
      out.push({ id: `shop-${i}`, kind, items: [{ product: p1, price: cost }], paid, change: paid - cost, coins: lv.coins.filter((c) => c < paid) });
    } else {
      const items = [{ product: p1, price: price(rng, lv) }, { product: p2, price: price(rng, lv) }];
      const sum = items[0]!.price + items[1]!.price;
      const yes = rng.chance(0.5);
      const have = yes ? Math.ceil(sum / lv.step + rng.int(0, 3)) * lv.step : Math.max(lv.step, sum - rng.int(1, 3) * lv.step);
      out.push({ id: `shop-${i}`, kind, items, have, answer: have >= sum });
    }
  }
  return out;
}

/** Fewest coins for an amount with the available denominations (greedy works for CLP). */
export function fewestCoins(amount: number, coins: readonly number[]): number[] {
  const out: number[] = [];
  let left = amount;
  for (const c of [...coins].sort((a, b) => b - a)) {
    while (left >= c) {
      out.push(c);
      left -= c;
    }
  }
  return left === 0 ? out : [];
}

export const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);

/** "4° básico" -> 4 (medio -> 6, unknown -> 3). */
export function gradeOf(pack: { grade: string | null }): number {
  const m = /(\d+)/.exec(pack.grade ?? '');
  const g = m ? Number(m[1]) : 3;
  return /medio/.test(pack.grade ?? '') ? 6 : Math.max(1, Math.min(6, g));
}
