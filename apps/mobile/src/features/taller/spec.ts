/**
 * Taller de juegos: the data-only description of a kid-made mini-game.
 *
 * A `GameSpec` is plain JSON (never code). The kid edits it in the editor, the AI endpoint
 * (`POST /v1/creator/games/generate`) returns one, and `sim.ts` + `Runner.tsx` play it.
 * `normalizeSpec` is the single gate: anything read from storage, the API or the local idea
 * generator goes through it, so the engine only ever sees values inside these limits.
 * The API validates the same shape with zod (`apps/api/src/services/creator-ai.ts`).
 */
import { palette } from '@/theme/tokens';

export const SPEC_VERSION = 1;

export const MECHANICS = ['atrapa', 'esquiva', 'salta', 'toca'] as const;
export type Mechanic = (typeof MECHANICS)[number];
export const SCENES = ['cielo', 'bosque', 'espacio', 'mar', 'noche', 'dulce', 'desierto'] as const;
export type SceneId = (typeof SCENES)[number];
export const COLOR_KEYS = ['tangerine', 'sunshine', 'mint', 'sky', 'bubblegum', 'grape', 'lime'] as const;
export type ColorKey = (typeof COLOR_KEYS)[number];
export const EFFECTS = ['vida', 'lento', 'escudo', 'doble'] as const;
export type Effect = (typeof EFFECTS)[number];
export const GOAL_TYPES = ['puntos', 'tiempo', 'libre'] as const;
export type GoalType = (typeof GOAL_TYPES)[number];

export interface GoodItem {
  emoji: string;
  /** 1–50 */
  points: number;
}
export interface BadItem {
  emoji: string;
}
export interface PowerItem {
  emoji: string;
  effect: Effect;
}

export interface GameSpec {
  v: 1;
  /** 1–30 chars */
  title: string;
  emoji: string;
  mechanic: Mechanic;
  scene: SceneId;
  /** `bicho`: Pandi's drawn critter in `color`; `emoji`: any emoji as the hero. */
  hero: { kind: 'bicho' | 'emoji'; emoji: string; color: ColorKey };
  /** 1–4 things that give points */
  good: GoodItem[];
  /** 0–3 things that take a life */
  bad: BadItem[];
  /** 0–2 power-ups */
  powerups: PowerItem[];
  /** 1 (tortuga) – 5 (cohete) */
  speed: number;
  /** 1 (pocas cosas) – 5 (muchas) */
  amount: number;
  /** 1 (pesado) – 3 (lunar): fall acceleration / jump floatiness */
  gravity: number;
  /** 1–5 */
  lives: number;
  /** puntos: reach `value` points (30–2000) · tiempo: survive `value` seconds (20–180) · libre: until lives run out */
  goal: { type: GoalType; value: number };
  /** Short lines (≤ 70 chars) shown on the start card and the result card, never over the action. */
  messages: { start: string; win: string; lose: string };
}

export const LIMITS = {
  title: 30,
  message: 70,
  good: 4,
  bad: 3,
  powerups: 2,
  points: { min: 1, max: 50 },
  goalPoints: { min: 30, max: 2000 },
  goalSeconds: { min: 20, max: 180 },
  idea: 300,
} as const;

export const colorOf = (k: ColorKey): string => palette[k];

export const MECHANIC_INFO: Record<Mechanic, { title: string; emoji: string; how: string; verb: string }> = {
  atrapa: { title: 'Atrapar', emoji: '🧺', how: 'Las cosas caen del cielo. Mueve a tu héroe para atraparlas.', verb: 'Arrastra para moverte' },
  esquiva: { title: 'Esquivar', emoji: '🌀', how: 'Todo cruza la pantalla. Muévete libre, junta lo bueno y esquiva lo malo.', verb: 'Arrastra para moverte por toda la pantalla' },
  salta: { title: 'Correr y saltar', emoji: '🦘', how: 'Tu héroe corre solo. Toca para saltar (¡dos veces para un súper salto!).', verb: 'Toca para saltar' },
  toca: { title: 'Tocar rápido', emoji: '👆', how: 'Las cosas aparecen y se van. Toca las buenas antes de que desaparezcan.', verb: 'Toca lo bueno, no toques lo malo' },
};

export const SCENE_INFO: Record<SceneId, { title: string; emoji: string; bg: string; ground: string; decor: string[]; dark?: boolean }> = {
  cielo: { title: 'Cielo', emoji: '☁️', bg: palette.sky, ground: palette.lime, decor: ['☁️', '☁️', '🌤️'] },
  bosque: { title: 'Bosque', emoji: '🌳', bg: palette.mint, ground: palette.lime, decor: ['🌳', '🌲', '🍄'] },
  espacio: { title: 'Espacio', emoji: '🪐', bg: palette.night3, ground: palette.grape, decor: ['✨', '🪐', '⭐'], dark: true },
  mar: { title: 'Mar', emoji: '🌊', bg: palette.sky, ground: palette.sunshine, decor: ['🫧', '🐚', '🌊'] },
  noche: { title: 'Noche', emoji: '🌙', bg: palette.grape, ground: palette.night3, decor: ['🌙', '⭐', '✨'], dark: true },
  dulce: { title: 'Mundo dulce', emoji: '🍭', bg: palette.bubblegum, ground: palette.cream, decor: ['🍭', '🍬', '🧁'] },
  desierto: { title: 'Desierto', emoji: '🌵', bg: palette.sunshine, ground: palette.tangerine, decor: ['🌵', '☀️', '🏜️'] },
};

export const EFFECT_INFO: Record<Effect, { title: string; emoji: string; what: string }> = {
  vida: { title: 'Vida extra', emoji: '❤️', what: 'Te da una vida más' },
  lento: { title: 'Cámara lenta', emoji: '🐢', what: 'Todo va más lento un ratito' },
  escudo: { title: 'Escudo', emoji: '🛡️', what: 'Te protege de un golpe' },
  doble: { title: 'Puntos dobles', emoji: '✌️', what: 'Los puntos valen el doble un ratito' },
};

/** Emojis that don't belong in a kids' game (weapons, alcohol, tobacco, drugs, rude or suggestive). */
const BLOCKED_EMOJI = /[\u{1F52B}\u{1F52A}\u{1F5E1}\u{2694}\u{1F4A3}\u{1FA93}\u{1F37A}\u{1F37B}\u{1F377}\u{1F378}\u{1F379}\u{1F376}\u{1F943}\u{1F942}\u{1F37E}\u{1F6AC}\u{1F48A}\u{1F489}\u{1F595}\u{1F346}\u{1F351}\u{1F48B}\u{1FA78}\u{26B0}\u{1FAA6}\u{1F51E}\u{1F3B0}]/u;
const HAS_PICTO = /\p{Extended_Pictographic}/u;
const NOT_EMOJI = /[\p{L}\p{N}\s<>&"'`\\/]/u;

/** A single safe emoji (or a short emoji sequence), else `fallback`. */
export function cleanEmoji(v: unknown, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const s = v.trim();
  if (!s || s.length > 16 || NOT_EMOJI.test(s) || !HAS_PICTO.test(s) || BLOCKED_EMOJI.test(s)) return fallback;
  return s;
}

/** Single-line text without control characters or markup, cut to `max`. */
export function cleanText(v: unknown, max: number, fallback: string): string {
  if (typeof v !== 'string') return fallback;
  const s = v
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cut = Array.from(s).slice(0, max).join('').trim();
  return cut || fallback;
}

const int = (v: unknown, min: number, max: number, def: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : def;
  return Math.max(min, Math.min(max, n));
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], def: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : def);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export const DEFAULT_MESSAGES: Record<Mechanic, GameSpec['messages']> = {
  atrapa: { start: '¡Atrapa todo lo bueno!', win: '¡Lo lograste, crack!', lose: '¡Casi! Inténtalo otra vez.' },
  esquiva: { start: '¡Muévete y esquiva!', win: '¡Nadie te alcanzó!', lose: '¡Uy! Prueba de nuevo.' },
  salta: { start: '¡Corre y salta!', win: '¡Qué saltos tan bacanes!', lose: '¡Te tropezaste! Otra vez.' },
  toca: { start: '¡Toca rápido lo bueno!', win: '¡Dedos de rayo!', lose: '¡Se te escaparon! Otra vez.' },
};

export function defaultSpec(mechanic: Mechanic = 'atrapa'): GameSpec {
  return {
    v: 1,
    title: 'Mi juego',
    emoji: '🎮',
    mechanic,
    scene: 'cielo',
    hero: { kind: 'bicho', emoji: '🐼', color: 'tangerine' },
    good: [
      { emoji: '🍓', points: 10 },
      { emoji: '⭐', points: 25 },
    ],
    bad: [{ emoji: '🪨' }],
    powerups: [{ emoji: '🛡️', effect: 'escudo' }],
    speed: 3,
    amount: 3,
    gravity: 2,
    lives: 3,
    goal: { type: 'puntos', value: 200 },
    messages: { ...DEFAULT_MESSAGES[mechanic] },
  };
}

/** Coerces anything into a valid, bounded `GameSpec` (unknown fields are dropped). Never throws. */
export function normalizeSpec(input: unknown): GameSpec {
  const s = obj(input);
  const mechanic = oneOf(s.mechanic, MECHANICS, 'atrapa');
  const base = defaultSpec(mechanic);
  const hero = obj(s.hero);
  const goal = obj(s.goal);
  const msg = obj(s.messages);

  const seen = new Set<string>();
  const uniq = (e: string) => (seen.has(e) ? false : (seen.add(e), true));
  const good: GoodItem[] = [];
  for (const g of arr(s.good)) {
    const e = cleanEmoji(obj(g).emoji, '');
    if (e && uniq(e) && good.length < LIMITS.good) good.push({ emoji: e, points: int(obj(g).points, LIMITS.points.min, LIMITS.points.max, 10) });
  }
  if (!good.length) for (const g of base.good) if (uniq(g.emoji)) good.push(g);
  if (!good.length) good.push({ emoji: '⭐', points: 10 });
  const bad: BadItem[] = [];
  for (const b of arr(s.bad)) {
    const e = cleanEmoji(obj(b).emoji, '');
    if (e && uniq(e) && bad.length < LIMITS.bad) bad.push({ emoji: e });
  }
  const powerups: PowerItem[] = [];
  for (const p of arr(s.powerups)) {
    const e = cleanEmoji(obj(p).emoji, '');
    if (e && uniq(e) && powerups.length < LIMITS.powerups) powerups.push({ emoji: e, effect: oneOf(obj(p).effect, EFFECTS, 'escudo') });
  }

  const goalType = oneOf(goal.type, GOAL_TYPES, 'puntos');
  const goalValue = goalType === 'puntos' ? int(goal.value, LIMITS.goalPoints.min, LIMITS.goalPoints.max, 200) : goalType === 'tiempo' ? int(goal.value, LIMITS.goalSeconds.min, LIMITS.goalSeconds.max, 45) : 0;

  return {
    v: 1,
    title: cleanText(s.title, LIMITS.title, base.title),
    emoji: cleanEmoji(s.emoji, good[0]!.emoji),
    mechanic,
    scene: oneOf(s.scene, SCENES, 'cielo'),
    hero: { kind: oneOf(hero.kind, ['bicho', 'emoji'] as const, 'bicho'), emoji: cleanEmoji(hero.emoji, '🐼'), color: oneOf(hero.color, COLOR_KEYS, 'tangerine') },
    good,
    bad,
    powerups,
    speed: int(s.speed, 1, 5, 3),
    amount: int(s.amount, 1, 5, 3),
    gravity: int(s.gravity, 1, 3, 2),
    lives: int(s.lives, 1, 5, 3),
    goal: { type: goalType, value: goalValue },
    messages: {
      start: cleanText(msg.start, LIMITS.message, base.messages.start),
      win: cleanText(msg.win, LIMITS.message, base.messages.win),
      lose: cleanText(msg.lose, LIMITS.message, base.messages.lose),
    },
  };
}

/** One friendly line that explains the goal ("Llega a 200 puntos"). */
export function goalLabel(spec: GameSpec): string {
  if (spec.goal.type === 'puntos') return `Llega a ${spec.goal.value} puntos`;
  if (spec.goal.type === 'tiempo') return `Aguanta ${spec.goal.value} segundos`;
  return 'Haz todos los puntos que puedas';
}
