/**
 * Filter recipes: the data format for the "caras graciosas" presets and the filters kids make in the
 * studio. A recipe is pure data (deformation + emoji stickers on face spots + color + particles), so
 * the same filter renders on the web engine (WebGL + Canvas) and on the Android native module
 * (modules/pandi-face-filters), and the API can validate it strictly (services/filters.ts keeps a
 * copy of the enums; tests/filters.parity.test.ts checks they agree).
 *
 * Coordinates are in "face units": 1 = face width, x along the eye line (rotated with the head),
 * y downwards. Anchors are image-space: 'ojo-izq' is the eye on the left of the picture.
 */

export const ANCHORS = ['cabeza', 'frente', 'ojo-izq', 'ojo-der', 'ojos', 'nariz', 'boca', 'mejilla-izq', 'mejilla-der', 'barbilla', 'cara'] as const;
export type Anchor = (typeof ANCHORS)[number];

export const ANCHOR_LABELS: Record<Anchor, string> = {
  cabeza: 'Sobre la cabeza',
  frente: 'Frente',
  'ojo-izq': 'Un ojo',
  'ojo-der': 'El otro ojo',
  ojos: 'Entre los ojos',
  nariz: 'Nariz',
  boca: 'Boca',
  'mejilla-izq': 'Un cachete',
  'mejilla-der': 'El otro cachete',
  barbilla: 'Barbilla',
  cara: 'Toda la cara',
};

export const WARPS = [
  { id: 'none', label: 'Sin deformar', emoji: '🙂' },
  { id: 'ojos-grandes', label: 'Ojotes', emoji: '👀' },
  { id: 'ojos-chicos', label: 'Ojitos', emoji: '😑' },
  { id: 'nariz-grande', label: 'Narizota', emoji: '👃' },
  { id: 'boca-grande', label: 'Bocota', emoji: '👄' },
  { id: 'boca-chica', label: 'Boquita', emoji: '😗' },
  { id: 'cabezon', label: 'Cabezón', emoji: '🎈' },
  { id: 'cara-chica', label: 'Carita mini', emoji: '🤏' },
  { id: 'alargado', label: 'Estirado', emoji: '🥒' },
  { id: 'aplastado', label: 'Aplastado', emoji: '🥞' },
  { id: 'cachetes', label: 'Cachetón', emoji: '🐹' },
  { id: 'frenton', label: 'Frentón', emoji: '🧠' },
  { id: 'menton', label: 'Mentón largo', emoji: '🥔' },
  { id: 'remolino', label: 'Remolino', emoji: '🌀' },
  { id: 'gelatina', label: 'Gelatina', emoji: '🍮' },
  { id: 'marciano', label: 'Marciano', emoji: '👽' },
  { id: 'pecera', label: 'Pecera', emoji: '🐡' },
  { id: 'bicho', label: 'Bichito', emoji: '🐛' },
] as const;
export type WarpId = (typeof WARPS)[number]['id'];

/** Color looks a recipe can use (a subset of the web color filters; all of them work on Android). */
export const RECIPE_COLORS = ['none', 'bw', 'sepia', 'vintage', 'frio', 'calido', 'neon', 'comic', 'pixel', 'espejo', 'locos'] as const;
export type RecipeColor = (typeof RECIPE_COLORS)[number];

export const PARTICLE_KINDS = ['lluvia', 'burbujas', 'orbita', 'confeti'] as const;
export type ParticleKind = (typeof PARTICLE_KINDS)[number];
export const PARTICLE_LABELS: Record<ParticleKind, string> = { lluvia: 'Lluvia', burbujas: 'Burbujas', orbita: 'Dan vueltas', confeti: 'Explosión' };

export const STICKER_ANIMS = ['quieto', 'salta', 'gira', 'late', 'baila'] as const;
export type StickerAnim = (typeof STICKER_ANIMS)[number];
export const ANIM_LABELS: Record<StickerAnim, string> = { quieto: 'Quieto', salta: 'Salta', gira: 'Gira', late: 'Late', baila: 'Baila' };

export interface Sticker {
  /** One emoji. */
  e: string;
  at: Anchor;
  /** Offset in face units (x along the eye line). */
  dx: number;
  dy: number;
  /** Size in face units. */
  s: number;
  /** Extra rotation (degrees). */
  r: number;
  anim: StickerAnim;
}

export interface Recipe {
  v: 1;
  warp: WarpId;
  /** Deformation strength, 0.3–1. */
  amount: number;
  color: RecipeColor;
  stickers: Sticker[];
  particles: { e: string[]; kind: ParticleKind } | null;
}

export const LIMITS = { stickers: 10, particleEmojis: 3, dxy: 1.6, sMin: 0.08, sMax: 1.4, amountMin: 0.3, amountMax: 1 } as const;

export const EMPTY_RECIPE: Recipe = { v: 1, warp: 'none', amount: 0.7, color: 'none', stickers: [], particles: null };

// ───────────────────────── deformation primitives ─────────────────────────

/**
 * A deformation primitive in face units. Engines evaluate it as an inverse map (output pixel → source
 * pixel) around `at` + (dx, dy), inside radius `r` (face units), with a smooth (1 − ρ²)² falloff:
 * - bulge: s > 0 magnifies, s < 0 shrinks; ax/ay make it stretch along one axis.
 * - swirl: twists by `s` radians at the centre.
 * - wave: horizontal jelly wobble, `s` = amplitude in face units, `hz` = speed.
 */
export interface WarpPrim {
  k: 'bulge' | 'swirl' | 'wave';
  at: Anchor;
  dx: number;
  dy: number;
  r: number;
  s: number;
  ax: number;
  ay: number;
  hz: number;
}

const P = (k: WarpPrim['k'], at: Anchor, r: number, s: number, o: Partial<WarpPrim> = {}): WarpPrim => ({ k, at, dx: 0, dy: 0, r, s, ax: 1, ay: 1, hz: 0, ...o });

const WARP_PRIMS: Record<Exclude<WarpId, 'none'>, WarpPrim[]> = {
  'ojos-grandes': [P('bulge', 'ojo-izq', 0.26, 0.6), P('bulge', 'ojo-der', 0.26, 0.6)],
  'ojos-chicos': [P('bulge', 'ojo-izq', 0.24, -0.6), P('bulge', 'ojo-der', 0.24, -0.6)],
  'nariz-grande': [P('bulge', 'nariz', 0.3, 0.65)],
  'boca-grande': [P('bulge', 'boca', 0.36, 0.6, { ay: 0.8 })],
  'boca-chica': [P('bulge', 'boca', 0.3, -0.6)],
  cabezon: [P('bulge', 'cara', 0.95, 0.45, { dy: -0.1 })],
  'cara-chica': [P('bulge', 'cara', 0.95, -0.5)],
  alargado: [P('bulge', 'cara', 1.0, 0.5, { ax: 0, ay: 1 })],
  aplastado: [P('bulge', 'cara', 1.0, 0.5, { ax: 1, ay: -0.6 })],
  cachetes: [P('bulge', 'mejilla-izq', 0.36, 0.6), P('bulge', 'mejilla-der', 0.36, 0.6)],
  frenton: [P('bulge', 'frente', 0.55, 0.6, { dy: 0.05 })],
  menton: [P('bulge', 'barbilla', 0.5, 0.65, { ax: 0.3, ay: 1, dy: -0.05 })],
  remolino: [P('swirl', 'nariz', 0.75, 2.2)],
  gelatina: [P('wave', 'cara', 0.95, 0.07, { hz: 7 })],
  marciano: [P('bulge', 'ojo-izq', 0.24, 0.55), P('bulge', 'ojo-der', 0.24, 0.55), P('bulge', 'boca', 0.3, -0.55), P('bulge', 'frente', 0.55, 0.45, { ax: 0.4, ay: 1 })],
  pecera: [P('bulge', 'nariz', 0.75, 0.55)],
  bicho: [P('bulge', 'ojo-izq', 0.22, 0.5), P('bulge', 'ojo-der', 0.22, 0.5), P('bulge', 'nariz', 0.24, -0.5), P('bulge', 'boca', 0.3, 0.45)],
};

/** Deformation primitives of a recipe, already scaled by its strength. */
export function warpPrims(r: Pick<Recipe, 'warp' | 'amount'>): WarpPrim[] {
  if (r.warp === 'none') return [];
  const k = Math.min(LIMITS.amountMax, Math.max(LIMITS.amountMin, r.amount));
  return WARP_PRIMS[r.warp].map((p) => ({ ...p, s: p.s * k }));
}

/** Everything an engine needs to draw a recipe (what the Android module receives as JSON). */
export interface RenderPlan {
  warp: WarpPrim[];
  stickers: Sticker[];
  color: RecipeColor;
  particles: Recipe['particles'];
}

export function renderPlan(r: Recipe): RenderPlan {
  return { warp: warpPrims(r), stickers: r.stickers, color: r.color, particles: r.particles };
}

export const recipeIsEmpty = (r: Recipe) => r.warp === 'none' && r.color === 'none' && !r.stickers.length && !r.particles;

/** Friendly name from the pieces (recipes have no free text). */
export function recipeLabel(r: Recipe): string {
  const parts: string[] = [];
  if (r.warp !== 'none') parts.push(WARPS.find((w) => w.id === r.warp)?.label ?? '');
  const e = [...new Set(r.stickers.map((s) => s.e))].slice(0, 3).join('');
  if (e) parts.push(e);
  if (r.particles) parts.push(r.particles.e.join(''));
  return parts.filter(Boolean).join(' ') || 'Mi filtro';
}

// ───────────────────────── studio palette ─────────────────────────

/** Emojis offered in the studio, by group. */
export const STICKER_GROUPS: { label: string; items: string[] }[] = [
  { label: 'Caras', items: ['😂', '🤪', '😜', '🥸', '🤓', '😎', '🤡', '👽', '🤖', '👻', '💀', '🎃', '🙈', '🥵', '🥶', '🤯'] },
  { label: 'Ojos y boca', items: ['👀', '👁️', '👄', '👅', '🦷', '👃', '👂', '🥽', '🕶️', '👓', '💋', '😛'] },
  { label: 'Sombreros', items: ['👑', '🎩', '🧢', '👒', '🎓', '⛑️', '🪖', '🎀', '🥳', '🎅', '🤠', '😇'] },
  { label: 'Animales', items: ['🐶', '🐱', '🐰', '🐻', '🐼', '🦊', '🐸', '🐵', '🦁', '🐷', '🐮', '🐔', '🦄', '🐙', '🦋', '🐝'] },
  { label: 'Cosas', items: ['⭐', '🌟', '✨', '💫', '🔥', '💧', '❄️', '🌈', '☁️', '⚡', '💖', '💜', '💥', '💨', '🫧', '🎈'] },
  { label: 'Comida', items: ['🍕', '🍩', '🍦', '🍓', '🍌', '🍉', '🥕', '🌭', '🍪', '🧁', '🍭', '🥨'] },
];

export const STICKER_SIZES = [
  { id: 'S', label: 'Chico', s: 0.22 },
  { id: 'M', label: 'Mediano', s: 0.36 },
  { id: 'L', label: 'Grande', s: 0.6 },
  { id: 'XL', label: 'Gigante', s: 0.95 },
] as const;

/** Where a sticker lands by default for each spot (offset in face units). */
export const ANCHOR_DEFAULTS: Record<Anchor, { dx: number; dy: number; s: number }> = {
  cabeza: { dx: 0, dy: -0.28, s: 0.6 },
  frente: { dx: 0, dy: 0.05, s: 0.3 },
  'ojo-izq': { dx: 0, dy: 0, s: 0.26 },
  'ojo-der': { dx: 0, dy: 0, s: 0.26 },
  ojos: { dx: 0, dy: 0, s: 0.6 },
  nariz: { dx: 0, dy: 0, s: 0.26 },
  boca: { dx: 0, dy: 0.02, s: 0.36 },
  'mejilla-izq': { dx: 0, dy: 0, s: 0.24 },
  'mejilla-der': { dx: 0, dy: 0, s: 0.24 },
  barbilla: { dx: 0, dy: 0.08, s: 0.3 },
  cara: { dx: 0, dy: 0, s: 1.1 },
};

const st = (e: string, at: Anchor, o: Partial<Sticker> = {}): Sticker => ({ e, at, ...ANCHOR_DEFAULTS[at], r: 0, anim: 'quieto', ...o });
const R = (o: Partial<Recipe>): Recipe => ({ ...EMPTY_RECIPE, ...o });

/** "Caras graciosas": ready-made recipes (work on web and Android). */
export const PRESETS: { id: string; label: string; emoji: string; recipe: Recipe }[] = [
  { id: 'ojotes', label: 'Ojotes', emoji: '👀', recipe: R({ warp: 'ojos-grandes', amount: 0.9 }) },
  { id: 'narizota', label: 'Narizota', emoji: '👃', recipe: R({ warp: 'nariz-grande', amount: 1 }) },
  { id: 'bocota', label: 'Bocota', emoji: '👄', recipe: R({ warp: 'boca-grande', amount: 1 }) },
  { id: 'cabezon', label: 'Cabezón', emoji: '🎈', recipe: R({ warp: 'cabezon', amount: 0.9 }) },
  { id: 'carita-mini', label: 'Carita mini', emoji: '🤏', recipe: R({ warp: 'cara-chica', amount: 0.9 }) },
  { id: 'estirado', label: 'Estirado', emoji: '🥒', recipe: R({ warp: 'alargado', amount: 1 }) },
  { id: 'aplastado', label: 'Aplastado', emoji: '🥞', recipe: R({ warp: 'aplastado', amount: 1 }) },
  { id: 'hamster', label: 'Hámster', emoji: '🐹', recipe: R({ warp: 'cachetes', amount: 1, stickers: [st('🌰', 'mejilla-izq', { s: 0.16, dx: 0.05, dy: 0.1 }), st('🌰', 'mejilla-der', { s: 0.16, dx: -0.05, dy: 0.1 })] }) },
  { id: 'cerebrito', label: 'Cerebrito', emoji: '🧠', recipe: R({ warp: 'frenton', amount: 1, stickers: [st('👓', 'ojos', { s: 0.62 })] }) },
  { id: 'menton', label: 'Mentón largo', emoji: '🥔', recipe: R({ warp: 'menton', amount: 1 }) },
  { id: 'remolino', label: 'Mareado', emoji: '🌀', recipe: R({ warp: 'remolino', amount: 0.9, particles: { e: ['💫', '⭐'], kind: 'orbita' } }) },
  { id: 'gelatina', label: 'Gelatina', emoji: '🍮', recipe: R({ warp: 'gelatina', amount: 1, color: 'calido' }) },
  { id: 'marciano', label: 'Marciano', emoji: '👽', recipe: R({ warp: 'marciano', amount: 1, color: 'neon', stickers: [st('📡', 'cabeza', { s: 0.36, dy: -0.05, anim: 'baila' })] }) },
  { id: 'pecera', label: 'Pecera', emoji: '🐡', recipe: R({ warp: 'pecera', amount: 1, color: 'frio', particles: { e: ['🫧', '🐟'], kind: 'burbujas' } }) },
  { id: 'bichito', label: 'Bichito', emoji: '🐛', recipe: R({ warp: 'bicho', amount: 1, stickers: [st('🌱', 'cabeza', { s: 0.3, dx: -0.2, r: -15, anim: 'baila' }), st('🌱', 'cabeza', { s: 0.3, dx: 0.2, r: 15, anim: 'baila' })] }) },
  { id: 'ojitos', label: 'Ojos dormidos', emoji: '😴', recipe: R({ warp: 'ojos-chicos', amount: 0.9, stickers: [st('💤', 'cabeza', { s: 0.3, dx: 0.35, anim: 'salta' })] }) },
  { id: 'besito', label: 'Besito', emoji: '😘', recipe: R({ warp: 'boca-chica', amount: 1, particles: { e: ['💋', '💖'], kind: 'burbujas' } }) },
  { id: 'payasote', label: 'Payasote', emoji: '🤡', recipe: R({ warp: 'nariz-grande', amount: 0.8, stickers: [st('🔴', 'nariz', { s: 0.2 }), st('🌈', 'cabeza', { s: 0.8, dy: -0.12 })] }) },
  { id: 'vampiro', label: 'Vampirito', emoji: '🧛', recipe: R({ warp: 'boca-grande', amount: 0.6, color: 'frio', stickers: [st('🦇', 'cabeza', { s: 0.34, dx: -0.35, anim: 'baila' }), st('🦇', 'cabeza', { s: 0.28, dx: 0.4, anim: 'salta' })] }) },
  { id: 'enamorado', label: 'Enamorado', emoji: '😍', recipe: R({ warp: 'ojos-grandes', amount: 0.6, stickers: [st('❤️', 'ojo-izq', { s: 0.26, anim: 'late' }), st('❤️', 'ojo-der', { s: 0.26, anim: 'late' })], particles: { e: ['💖', '💕'], kind: 'burbujas' } }) },
  { id: 'estrella', label: 'Súper estrella', emoji: '🤩', recipe: R({ stickers: [st('⭐', 'ojo-izq', { s: 0.28, anim: 'gira' }), st('⭐', 'ojo-der', { s: 0.28, anim: 'gira' }), st('👑', 'cabeza', { s: 0.5 })], particles: { e: ['✨', '🌟'], kind: 'lluvia' } }) },
  { id: 'enojado', label: 'Echando humo', emoji: '😤', recipe: R({ warp: 'cachetes', amount: 0.7, color: 'calido', stickers: [st('💨', 'mejilla-izq', { s: 0.3, dx: -0.3, r: 180, anim: 'late' }), st('💨', 'mejilla-der', { s: 0.3, dx: 0.3, anim: 'late' }), st('🔥', 'cabeza', { s: 0.45, anim: 'baila' })] }) },
  { id: 'robot', label: 'Robot', emoji: '🤖', recipe: R({ color: 'pixel', stickers: [st('🔩', 'cabeza', { s: 0.3, dx: -0.3 }), st('⚙️', 'cabeza', { s: 0.36, dx: 0.3, anim: 'gira' }), st('🔋', 'barbilla', { s: 0.24, dy: 0.18 })] }) },
  { id: 'fantasma', label: 'Fantasmita', emoji: '👻', recipe: R({ warp: 'alargado', amount: 0.6, color: 'bw', particles: { e: ['👻'], kind: 'orbita' } }) },
  { id: 'cumple', label: 'Cumpleañero', emoji: '🥳', recipe: R({ stickers: [st('🎉', 'cabeza', { s: 0.5, dx: 0.25, r: 20 }), st('🎂', 'barbilla', { s: 0.36, dy: 0.25 })], particles: { e: ['🎊', '🎈'], kind: 'confeti' } }) },
  { id: 'nevando', label: 'Muñeco de nieve', emoji: '⛄', recipe: R({ color: 'frio', stickers: [st('🥕', 'nariz', { s: 0.3, r: -90 }), st('🎩', 'cabeza', { s: 0.55 })], particles: { e: ['❄️'], kind: 'lluvia' } }) },
  { id: 'lenguon', label: 'Lengüetazo', emoji: '😛', recipe: R({ warp: 'boca-grande', amount: 0.7, stickers: [st('👅', 'boca', { s: 0.36, dy: 0.18, anim: 'baila' })] }) },
  { id: 'caballero', label: 'Caballero', emoji: '🎩', recipe: R({ warp: 'menton', amount: 0.5, color: 'sepia', stickers: [st('🎩', 'cabeza', { s: 0.6 }), st('🌹', 'boca', { s: 0.26, dx: 0.22, r: 30 })] }) },
  { id: 'pizza', label: 'Cara de pizza', emoji: '🍕', recipe: R({ warp: 'cabezon', amount: 0.5, particles: { e: ['🍕', '🍔', '🍟'], kind: 'lluvia' } }) },
  { id: 'comic', label: 'Cómic', emoji: '💥', recipe: R({ color: 'comic', warp: 'ojos-grandes', amount: 0.5, particles: { e: ['💥', '⚡'], kind: 'confeti' } }) },
];
