/**
 * Full Unicode emoji set with Spanish (es) names and keywords from `emojibase-data`.
 * Loaded lazily (dynamic import → separate chunk on web) the first time the picker opens.
 */
export interface EmojiItem {
  /** base emoji (yellow / no skin tone) */
  e: string;
  /** Spanish name */
  n: string;
  /** normalized search text: name + keywords */
  k: string;
  /** skin tone variants, index 0..4 = tones 1..5 (only single-tone emoji) */
  s?: string[];
}

export interface EmojiGroup {
  id: number;
  title: string;
  icon: string;
  items: EmojiItem[];
}

/** emojibase group ids → Spanish titles. Group 2 (components: skin tones, hair) is skipped. */
const GROUPS: Record<number, { title: string; icon: string }> = {
  0: { title: 'Caritas', icon: '😀' },
  1: { title: 'Personas', icon: '👋' },
  3: { title: 'Animales y naturaleza', icon: '🐼' },
  4: { title: 'Comida', icon: '🍕' },
  5: { title: 'Viajes y lugares', icon: '🚀' },
  6: { title: 'Actividades', icon: '⚽' },
  7: { title: 'Objetos', icon: '💡' },
  8: { title: 'Símbolos', icon: '💖' },
  9: { title: 'Banderas', icon: '🏁' },
};

export const normalize = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

type RawEmoji = { unicode: string; label: string; group?: number; order?: number; tags?: string[]; skins?: { unicode: string; hexcode: string }[] };

let cache: Promise<EmojiGroup[]> | null = null;

export function loadEmojiGroups(): Promise<EmojiGroup[]> {
  cache ??= import('emojibase-data/es/compact.json')
    .then((mod) => {
      const raw = ((mod as { default?: unknown }).default ?? mod) as RawEmoji[];
      const byGroup = new Map<number, (EmojiItem & { o: number })[]>();
      for (const r of raw) {
        if (r.group == null || !GROUPS[r.group]) continue;
        // single-tone variants only (hexcode with exactly one skin modifier) → 5 tones
        const tones = r.skins?.filter((s) => (s.hexcode.match(/1F3F[B-F]/g) ?? []).length === 1).map((s) => s.unicode);
        const item = { e: r.unicode, n: r.label, k: normalize(`${r.label} ${(r.tags ?? []).join(' ')}`), s: tones && tones.length === 5 ? tones : undefined, o: r.order ?? 0 };
        const list = byGroup.get(r.group) ?? [];
        list.push(item);
        byGroup.set(r.group, list);
      }
      return Object.entries(GROUPS)
        .map(([id, g]) => ({ id: Number(id), ...g, items: (byGroup.get(Number(id)) ?? []).sort((a, b) => a.o - b.o).map(({ o: _o, ...it }) => it) }))
        .filter((g) => g.items.length);
    })
    .catch((e) => {
      cache = null;
      throw e;
    });
  return cache;
}

/** Applies a skin tone (0 = default, 1..5) to an emoji item. */
export const withTone = (it: EmojiItem, tone: number) => (tone > 0 && it.s ? it.s[tone - 1]! : it.e);
