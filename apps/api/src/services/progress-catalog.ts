/**
 * Progression catalog (Pandi's own design): level curve, the "Camino de premios" (reward road),
 * locked cosmetics, chest pool, league tiers and challenge templates.
 * Rewards are cosmetic only. Nothing here can be bought; there is no real money anywhere.
 *
 * Reward refs:
 *   avatar:<slot>:<style>  avatar 3D option (slot = body | eyes | hair | top | hat | glasses | back)
 *   sticker:<packId>       built-in sticker pack of the app (catalog.ts)
 *   wallpaper:<id>         preset/animated chat wallpaper of the app (wallpapers.tsx)
 *   skin:<builtinId>       built-in skin template of the app (skins/builtins.ts; client-side lock)
 *   frame:<id> · badge:<id> · title:<id>   profile cosmetics (equip with PATCH /v1/progress/equip)
 *   chest                  a "Cofre sorpresa"
 */

export const MAX_LEVEL = 100;

/** XP needed to go from level n to n+1. */
export function xpToNext(level: number): number {
  if (level >= MAX_LEVEL) return 0;
  return Math.round(50 + 10 * Math.pow(level - 1, 1.15));
}

/** Cumulative XP needed to reach each level (index = level). */
const THRESHOLDS: number[] = (() => {
  const t = [0, 0];
  for (let l = 1; l < MAX_LEVEL; l++) t.push(t[l]! + xpToNext(l));
  return t;
})();

export function levelForXp(xp: number) {
  let level = 1;
  while (level < MAX_LEVEL && xp >= THRESHOLDS[level + 1]!) level++;
  const base = THRESHOLDS[level]!;
  const next = xpToNext(level);
  return { level, xp, xpIntoLevel: xp - base, xpForNext: next, maxLevel: MAX_LEVEL };
}

export const xpForLevel = (level: number) => THRESHOLDS[Math.max(1, Math.min(MAX_LEVEL, level))]!;

// ───────────────────────── cosmetics ─────────────────────────

export type RewardKind = 'avatar' | 'sticker_pack' | 'wallpaper' | 'skin' | 'frame' | 'badge' | 'title' | 'chest';
export interface RewardDef {
  ref: string;
  kind: RewardKind;
  name: string;
  emoji: string;
}

const kindOf = (ref: string): RewardKind => {
  const p = ref.split(':')[0];
  return p === 'sticker' ? 'sticker_pack' : (p as RewardKind);
};
const R = (ref: string, name: string, emoji: string): RewardDef => ({ ref, kind: kindOf(ref), name, emoji });

export const TITLES: RewardDef[] = [
  R('title:brote', 'Brote curioso', '🌱'),
  R('title:jugueton', 'Peque juguetón', '🎈'),
  R('title:cerebrito', 'Cerebrito', '🧠'),
  R('title:rayo', 'Rayo veloz', '⚡'),
  R('title:estratega', 'Gran estratega', '♟️'),
  R('title:corazon', 'Corazón valiente', '💖'),
  R('title:sabio', 'Sabio del bambú', '🎋'),
  R('title:cometa', 'Cometa brillante', '☄️'),
  R('title:capitan', 'Capitán del arcade', '🕹️'),
  R('title:mente', 'Mente maestra', '🔮'),
  R('title:galaxia', 'Explorador de galaxias', '🌌'),
  R('title:leyenda', 'Leyenda Pandi', '🏆'),
];

export const FRAMES: RewardDef[] = [
  R('frame:menta', 'Marco menta', '🟢'),
  R('frame:sol', 'Marco sol', '🌞'),
  R('frame:chicle', 'Marco chicle', '🍬'),
  R('frame:ola', 'Marco ola', '🌊'),
  R('frame:uva', 'Marco uva', '🍇'),
  R('frame:fuego', 'Marco fuego', '🔥'),
  R('frame:bambu', 'Marco bambú', '🎋'),
  R('frame:estrellas', 'Marco estrellas', '✨'),
  R('frame:arcoiris', 'Marco arcoíris', '🌈'),
  R('frame:galaxia', 'Marco galaxia', '🌌'),
  R('frame:oro', 'Marco dorado', '🥇'),
  R('frame:leyenda', 'Marco leyenda', '👑'),
];

export const BADGES: RewardDef[] = [
  R('badge:huellita', 'Huellita', '🐾'),
  R('badge:cohete', 'Cohete', '🚀'),
  R('badge:libro', 'Ratón de biblioteca', '📚'),
  R('badge:dado', 'Dado de la suerte', '🎲'),
  R('badge:diamante', 'Diamante', '💎'),
  R('badge:arcoiris', 'Arcoíris', '🌈'),
  R('badge:dragon', 'Dragoncito', '🐉'),
  R('badge:planeta', 'Planeta', '🪐'),
  R('badge:corona', 'Corona', '👑'),
  R('badge:medalla', 'Medalla de oro', '🥇'),
];

/** Chest-only cosmetics (cosmetic; duplicates turn into bonus XP). */
export const CHEST_POOL: RewardDef[] = [
  R('frame:dulce', 'Marco dulce', '🍭'),
  R('frame:hielo', 'Marco hielo', '🧊'),
  R('frame:selva', 'Marco selva', '🌴'),
  R('badge:unicornio', 'Unicornio', '🦄'),
  R('badge:pulpo', 'Pulpito', '🐙'),
  R('badge:hongo', 'Hongo saltarín', '🍄'),
  R('badge:trebol', 'Trébol', '🍀'),
  R('badge:helado', 'Helado', '🍦'),
  R('title:sorpresa', 'Rey de las sorpresas', '🎁'),
  R('title:risas', 'Fábrica de risas', '😂'),
];

/** Avatar options locked until a level (others are always free). Kept if the avatar already had them. */
export const AVATAR_LOCKS: { slot: 'body' | 'eyes' | 'hair' | 'top' | 'hat' | 'glasses' | 'back'; style: string; level: number; name: string; emoji: string }[] = [
  { slot: 'eyes', style: 'star', level: 3, name: 'Ojos estrella', emoji: '🤩' },
  { slot: 'hat', style: 'panda', level: 5, name: 'Gorro panda', emoji: '🐼' },
  { slot: 'glasses', style: 'star', level: 8, name: 'Lentes estrella', emoji: '🌟' },
  { slot: 'hair', style: 'mohawk', level: 10, name: 'Pelo cresta', emoji: '🦜' },
  { slot: 'back', style: 'butterfly', level: 13, name: 'Alas de mariposa', emoji: '🦋' },
  { slot: 'eyes', style: 'heart', level: 16, name: 'Ojos corazón', emoji: '😍' },
  { slot: 'top', style: 'jacket', level: 19, name: 'Chaqueta', emoji: '🧥' },
  { slot: 'hat', style: 'tophat', level: 23, name: 'Sombrero de copa', emoji: '🎩' },
  { slot: 'back', style: 'shell', level: 27, name: 'Caparazón', emoji: '🐢' },
  { slot: 'glasses', style: 'mask', level: 31, name: 'Antifaz de héroe', emoji: '🦸' },
  { slot: 'top', style: 'star', level: 36, name: 'Polera estrella', emoji: '⭐' },
  { slot: 'back', style: 'cape', level: 42, name: 'Capa', emoji: '🦸' },
  { slot: 'body', style: 'bolita', level: 47, name: 'Cuerpo bolita', emoji: '🍡' },
  { slot: 'hat', style: 'horn', level: 54, name: 'Cuerno de unicornio', emoji: '🦄' },
  { slot: 'back', style: 'jetpack', level: 62, name: 'Mochila cohete', emoji: '🚀' },
  { slot: 'hat', style: 'crown', level: 75, name: 'Corona', emoji: '👑' },
];

/** Built-in sticker packs locked until a level (new packs, the classic ones stay free). */
export const STICKER_LOCKS: { pack: string; level: number; name: string; emoji: string }[] = [
  { pack: 'nivel', level: 7, name: 'Stickers ¡Subí de nivel!', emoji: '⬆️' },
  { pack: 'leyenda', level: 40, name: 'Stickers Leyenda', emoji: '👑' },
];

/** Chat wallpapers locked until a level (new ones). */
export const WALLPAPER_LOCKS: { id: string; level: number; name: string; emoji: string }[] = [
  { id: 'bambu', level: 11, name: 'Fondo Bambú', emoji: '🎋' },
  { id: 'lluvia-pandas', level: 21, name: 'Fondo Lluvia de pandas', emoji: '🐼' },
  { id: 'medallas', level: 33, name: 'Fondo Medallas', emoji: '🏅' },
  { id: 'cometas', level: 44, name: 'Fondo Cometas', emoji: '☄️' },
  { id: 'lluvia-trofeos', level: 66, name: 'Fondo Lluvia de trofeos', emoji: '🏆' },
  { id: 'aurora', level: 88, name: 'Fondo Aurora', emoji: '🌠' },
];

/** Skin templates locked until a level (client-side: templates are drawn by the app). */
export const SKIN_LOCKS: { id: string; level: number; name: string; emoji: string }[] = [
  { id: 'capibara', level: 12, name: 'Skin Capibara', emoji: '🦫' },
  { id: 'galaxia', level: 18, name: 'Skin Galaxia', emoji: '🌌' },
  { id: 'dragon', level: 26, name: 'Skin Dragoncito', emoji: '🐉' },
  { id: 'astronauta', level: 28, name: 'Skin Astronauta', emoji: '👩‍🚀' },
  { id: 'ninja', level: 38, name: 'Skin Ninja', emoji: '🥷' },
  { id: 'caballero', level: 43, name: 'Skin Caballero', emoji: '🛡️' },
  { id: 'arcoiris', level: 48, name: 'Skin Arcoíris', emoji: '🌈' },
  { id: 'unicornio', level: 58, name: 'Skin Unicornio', emoji: '🦄' },
  { id: 'mago', level: 63, name: 'Skin Mago de estrellas', emoji: '🧙' },
  { id: 'pirata', level: 70, name: 'Skin Pirata', emoji: '🏴‍☠️' },
];

const TITLE_LEVELS = [2, 6, 12, 20, 30, 40, 50, 60, 70, 80, 90, 100];
const FRAME_LEVELS = [4, 9, 15, 25, 35, 45, 55, 65, 74, 85, 95, 100];
const BADGE_LEVELS = [14, 24, 34, 46, 56, 64, 72, 82, 92, 98];

/** The reward road: level → rewards. Every level from 2 to 100 gives at least one thing. */
export const ROAD: Map<number, RewardDef[]> = (() => {
  const road = new Map<number, RewardDef[]>();
  const add = (level: number, r: RewardDef) => road.set(level, [...(road.get(level) ?? []), r]);
  TITLE_LEVELS.forEach((l, i) => add(l, TITLES[i]!));
  FRAME_LEVELS.forEach((l, i) => add(l, FRAMES[i]!));
  BADGE_LEVELS.forEach((l, i) => add(l, BADGES[i]!));
  for (const a of AVATAR_LOCKS) add(a.level, R(`avatar:${a.slot}:${a.style}`, a.name, a.emoji));
  for (const s of STICKER_LOCKS) add(s.level, R(`sticker:${s.pack}`, s.name, s.emoji));
  for (const w of WALLPAPER_LOCKS) add(w.level, R(`wallpaper:${w.id}`, w.name, w.emoji));
  for (const s of SKIN_LOCKS) add(s.level, R(`skin:${s.id}`, s.name, s.emoji));
  for (let l = 5; l <= MAX_LEVEL; l += 5) add(l, R('chest', 'Cofre sorpresa', '🎁'));
  for (let l = 2; l <= MAX_LEVEL; l++) if (!road.has(l)) add(l, R('chest', 'Cofre sorpresa', '🎁'));
  return road;
})();

/** Level at which a lockable ref unlocks on the road (undefined = not locked by level). */
export const UNLOCK_LEVEL: Map<string, number> = (() => {
  const m = new Map<string, number>();
  for (const [level, rewards] of ROAD) for (const r of rewards) if (r.ref !== 'chest' && !m.has(r.ref)) m.set(r.ref, level);
  return m;
})();

export const COSMETIC_DEFS: Map<string, RewardDef> = new Map([...TITLES, ...FRAMES, ...BADGES, ...CHEST_POOL].map((r) => [r.ref, r]));

export function rewardDef(ref: string): RewardDef | null {
  if (COSMETIC_DEFS.has(ref)) return COSMETIC_DEFS.get(ref)!;
  for (const rewards of ROAD.values()) for (const r of rewards) if (r.ref === ref) return r;
  return null;
}

// ───────────────────────── leagues ─────────────────────────

/** Weekly league tier by XP earned this week (resets Monday 00:00 Chile time). */
export const LEAGUES = [
  { id: 'brote', name: 'Liga Brote', emoji: '🌱', minXp: 0 },
  { id: 'hoja', name: 'Liga Hoja', emoji: '🍃', minXp: 150 },
  { id: 'bambu', name: 'Liga Bambú', emoji: '🎋', minXp: 400 },
  { id: 'estrella', name: 'Liga Estrella', emoji: '⭐', minXp: 800 },
  { id: 'arcoiris', name: 'Liga Arcoíris', emoji: '🌈', minXp: 1400 },
  { id: 'galaxia', name: 'Liga Galaxia', emoji: '🌌', minXp: 2200 },
] as const;

export function leagueFor(weekXp: number) {
  let idx = 0;
  LEAGUES.forEach((l, i) => {
    if (weekXp >= l.minXp) idx = i;
  });
  const cur = LEAGUES[idx]!;
  const next = LEAGUES[idx + 1] ?? null;
  return { id: cur.id, name: cur.name, emoji: cur.emoji, minXp: cur.minXp, nextAt: next?.minXp ?? null, nextName: next?.name ?? null };
}

// ───────────────────────── XP rules (anti-cheat) ─────────────────────────

export const XP_RULES = {
  /** Plays shorter than this give no XP (kids could spam "finish"). */
  minDurationSec: 10,
  /** Durations above this are clamped. */
  maxDurationSec: 3600,
  /** Hard ceiling for one play (after the learning multiplier). */
  maxPerPlay: 60,
  /** Learning games are worth more. */
  learnMultiplier: 2,
  /** Per game (kind+gameId) in a rolling hour. */
  perGameHourXp: 150,
  perGameHourPlays: 12,
  /** XP from plays per day (America/Santiago). Challenges, chests and good behavior are separate. */
  dailyPlayCap: 500,
  /** Plays accepted per request / per day (anything above is ignored). */
  maxPlaysPerReport: 20,
  maxPlaysPerDay: 300,
  /** Sum of reported play time per day can't exceed this (seconds). */
  dailyDurationBudget: 16 * 3600,
  /** Good behavior. */
  behavior: { chore: { xp: 30, perDay: 3 }, homework: { xp: 15, perDay: 3 } },
} as const;

export function xpForPlay(p: { kind: 'arcade' | 'learn' | 'call' | 'party'; durationSec: number; won?: boolean; correct?: number; total?: number }) {
  const dur = Math.min(p.durationSec, XP_RULES.maxDurationSec);
  if (dur < XP_RULES.minDurationSec) return 0;
  let xp = 10 + Math.min(Math.floor(dur / 30) * 2, 10);
  if (p.kind === 'learn') {
    const correct = Math.max(0, Math.min(p.correct ?? 0, p.total ?? 0, 200));
    xp += Math.min(Math.floor(correct / 2), 10);
    if (p.total && correct / p.total >= 0.95 && p.total >= 5) xp += 5;
    xp *= XP_RULES.learnMultiplier;
  } else {
    if (p.won) xp += p.kind === 'arcade' ? 6 : 8;
    if (p.kind === 'call' || p.kind === 'party') xp += 4; // playing with friends
  }
  return Math.min(xp, XP_RULES.maxPerPlay);
}

/** Learning stars of one play: correct/total ≥ 0.5 → 1 · ≥ 0.75 → 2 · ≥ 0.95 → 3 (same as packs). */
export function starsFor(correct?: number, total?: number): 0 | 1 | 2 | 3 {
  if (!total || total <= 0 || correct === undefined) return 0;
  const r = Math.min(correct, total) / total;
  return r >= 0.95 ? 3 : r >= 0.75 ? 2 : r >= 0.5 ? 1 : 0;
}

/** Per-game mastery ("trofeos"): 0..3 stars from plays and wins/learning stars. */
export function masteryFor(s: { plays: number; wins: number; stars3: number }): 0 | 1 | 2 | 3 {
  if (s.plays >= 25 && (s.wins >= 10 || s.stars3 >= 5)) return 3;
  if (s.plays >= 10 && (s.wins >= 3 || s.stars3 >= 2)) return 2;
  if (s.plays >= 3) return 1;
  return 0;
}

// ───────────────────────── challenges ─────────────────────────

export type ChallengeMetric =
  | 'plays'
  | 'wins'
  | 'correct'
  | 'stars3'
  | 'sticker_sent'
  | 'chore_approved'
  | 'xp'
  | 'daily_sweep'
  | 'distinct_games'
  | 'learn_minutes';

export interface ChallengeTemplate {
  id: string;
  period: 'daily' | 'weekly';
  metric: ChallengeMetric;
  /** Filters applied to plays. `category`: 'any' or a placeholder resolved when generated. */
  kind?: 'arcade' | 'learn' | 'call' | 'party' | 'friends' /* call or party */;
  param?: 'arcadeCategory' | 'subject';
  targets: number[];
  xp: number;
  emoji: string;
  /** Text with {n}, {s} (plural 's' when n > 1) and {param}. */
  text: string;
}

export const ARCADE_CATEGORIES: Record<string, string> = { puzzle: 'puzzle', cartas: 'cartas', tablero: 'tablero', arcade: 'arcade', fiesta: 'fiesta' };
export const SUBJECTS: Record<string, string> = { matematicas: 'Matemáticas', lenguaje: 'Lenguaje', ingles: 'Inglés', historia: 'Historia', ciencias: 'Ciencias' };

export const CHALLENGE_TEMPLATES: ChallengeTemplate[] = [
  // daily
  { id: 'd-plays', period: 'daily', metric: 'plays', targets: [3, 4, 5], xp: 30, emoji: '🎮', text: 'Juega {n} partidas' },
  { id: 'd-cat', period: 'daily', metric: 'plays', kind: 'arcade', param: 'arcadeCategory', targets: [2, 3], xp: 35, emoji: '🧩', text: 'Juega {n} partidas de {param}' },
  { id: 'd-correct', period: 'daily', metric: 'correct', kind: 'learn', targets: [15, 20, 25], xp: 40, emoji: '🧠', text: 'Responde bien {n} preguntas en Aprender' },
  { id: 'd-subject', period: 'daily', metric: 'correct', kind: 'learn', param: 'subject', targets: [10, 15, 20], xp: 45, emoji: '📚', text: 'Responde {n} preguntas de {param}' },
  { id: 'd-wins', period: 'daily', metric: 'wins', targets: [2, 3], xp: 35, emoji: '🏅', text: 'Gana {n} juegos' },
  { id: 'd-sticker', period: 'daily', metric: 'sticker_sent', targets: [1, 3], xp: 20, emoji: '💌', text: 'Manda {n} sticker{s} a tus amigos' },
  { id: 'd-friends', period: 'daily', metric: 'plays', kind: 'friends', targets: [1, 2], xp: 35, emoji: '🤝', text: 'Juega {n} partida{s} con amigos' },
  { id: 'd-stars', period: 'daily', metric: 'stars3', kind: 'learn', targets: [1], xp: 45, emoji: '⭐', text: 'Saca 3 estrellas en un juego de Aprender' },
  { id: 'd-learn-min', period: 'daily', metric: 'learn_minutes', kind: 'learn', targets: [5, 10], xp: 40, emoji: '⏱️', text: 'Repasa {n} minutos en Aprender' },
  // weekly
  { id: 'w-xp', period: 'weekly', metric: 'xp', targets: [800, 1000, 1200], xp: 120, emoji: '⚡', text: 'Gana {n} XP esta semana' },
  { id: 'w-plays', period: 'weekly', metric: 'plays', targets: [20, 25, 30], xp: 100, emoji: '🕹️', text: 'Juega {n} partidas' },
  { id: 'w-correct', period: 'weekly', metric: 'correct', kind: 'learn', targets: [80, 100, 120], xp: 150, emoji: '🧠', text: 'Responde bien {n} preguntas en Aprender' },
  { id: 'w-call-wins', period: 'weekly', metric: 'wins', kind: 'call', targets: [2, 3], xp: 150, emoji: '📹', text: 'Gana {n} juegos en una videollamada con amigos' },
  { id: 'w-stars', period: 'weekly', metric: 'stars3', kind: 'learn', targets: [3, 5], xp: 150, emoji: '🌟', text: 'Saca 3 estrellas en {n} juegos de Aprender' },
  { id: 'w-chore', period: 'weekly', metric: 'chore_approved', targets: [1], xp: 120, emoji: '🧹', text: 'Completa una misión de casa' },
  { id: 'w-sweep', period: 'weekly', metric: 'daily_sweep', targets: [3], xp: 150, emoji: '🔥', text: 'Completa todos los desafíos diarios {n} días' },
  { id: 'w-stickers', period: 'weekly', metric: 'sticker_sent', targets: [10], xp: 80, emoji: '💌', text: 'Manda {n} stickers a tus amigos' },
  { id: 'w-variety', period: 'weekly', metric: 'distinct_games', targets: [5, 6], xp: 120, emoji: '🌈', text: 'Prueba {n} juegos distintos' },
];

export const DAILY_COUNT = 3;
export const WEEKLY_COUNT = 5;
