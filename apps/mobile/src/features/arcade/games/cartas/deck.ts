/**
 * Standard 52-card deck as plain numbers (JSON friendly): id 0..51, -1 = hidden card.
 * suit = floor(id / 13) → 0 ♥, 1 ♦, 2 ♣, 3 ♠ · rank = id % 13 + 1 (1 = A … 13 = K).
 */
export type CardId = number;
export const HIDDEN: CardId = -1;

export const SUIT_SYMBOLS = ['♥', '♦', '♣', '♠'] as const;
export const SUIT_NAMES = ['corazones', 'diamantes', 'tréboles', 'picas'] as const;

export const suitOf = (c: CardId) => Math.floor(c / 13);
export const rankOf = (c: CardId) => (c % 13) + 1;
export const isRedSuit = (s: number) => s < 2;
export const isRed = (c: CardId) => isRedSuit(suitOf(c));
export const cardOf = (suit: number, rank: number): CardId => suit * 13 + rank - 1;

export function rankLabel(r: number): string {
  return r === 1 ? 'A' : r === 11 ? 'J' : r === 12 ? 'Q' : r === 13 ? 'K' : String(r);
}

export function cardName(c: CardId): string {
  if (c < 0) return 'Carta boca abajo';
  const r = rankOf(c);
  const rn = r === 1 ? 'As' : r === 11 ? 'Jota' : r === 12 ? 'Reina' : r === 13 ? 'Rey' : String(r);
  return `${rn} de ${SUIT_NAMES[suitOf(c)]}`;
}

export const fullDeck = (): CardId[] => Array.from({ length: 52 }, (_, i) => i);
