/** Text helpers shared by the games (pure). */

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Lowercase, no accents, collapsed spaces, no edge punctuation, no thousands dots ("1.000" -> "1000"). */
export function normalizeAnswer(s: string): string {
  return stripAccents(String(s))
    .toLowerCase()
    .replace(/(\d)\.(?=\d{3}\b)/g, '$1')
    .replace(/[¡!¿?.,;:"'«»()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function answersMatch(given: string, accepted: readonly string[]): boolean {
  const g = normalizeAnswer(given);
  return !!g && accepted.some((a) => normalizeAnswer(a) === g);
}

/** Uppercase letters (keeps Ñ) used by the letter-tile games. Ignores spaces/punctuation. */
export function toTiles(word: string): string[] {
  const up = word.toUpperCase();
  const out: string[] = [];
  for (const ch of up) {
    if (ch === 'Ñ') out.push('Ñ');
    else {
      const base = stripAccents(ch);
      if (/^[A-Z0-9]$/.test(base)) out.push(base);
    }
  }
  return out;
}

/** True when a word is a good fit for tiles/hangman: one token, 3–12 letters. */
export function isTileWord(word: string): boolean {
  const w = word.trim();
  if (!w || /\s/.test(w)) return false;
  const t = toTiles(w);
  return t.length >= 3 && t.length <= 12 && t.length === [...stripAccents(w)].filter((c) => /[a-zA-Z0-9ñÑ]/.test(c)).length;
}
