/**
 * Video-call filter recipes made by kids (studio in the app). Pure data, no free text: a deformation,
 * up to 10 emoji stickers on face spots, a color look and emoji particles. The enums mirror
 * apps/mobile/src/features/call/filters/recipe.ts (tests/filters.parity.test.ts checks they agree).
 */
import { z } from 'zod';

export const ANCHORS = ['cabeza', 'frente', 'ojo-izq', 'ojo-der', 'ojos', 'nariz', 'boca', 'mejilla-izq', 'mejilla-der', 'barbilla', 'cara'] as const;
export const WARP_IDS = [
  'none',
  'ojos-grandes',
  'ojos-chicos',
  'nariz-grande',
  'boca-grande',
  'boca-chica',
  'cabezon',
  'cara-chica',
  'alargado',
  'aplastado',
  'cachetes',
  'frenton',
  'menton',
  'remolino',
  'gelatina',
  'marciano',
  'pecera',
  'bicho',
] as const;
export const RECIPE_COLORS = ['none', 'bw', 'sepia', 'vintage', 'frio', 'calido', 'neon', 'comic', 'pixel', 'espejo', 'locos'] as const;
export const PARTICLE_KINDS = ['lluvia', 'burbujas', 'orbita', 'confeti'] as const;
export const STICKER_ANIMS = ['quieto', 'salta', 'gira', 'late', 'baila'] as const;
export const LIMITS = { stickers: 10, particleEmojis: 3, dxy: 1.6, sMin: 0.08, sMax: 1.4, amountMin: 0.3, amountMax: 1 } as const;

export const MAX_FILTERS_PER_USER = 40;
export const MAX_SHARE_TARGETS = 20;

/** A single emoji (pictographic only: no letters, digits or spaces). */
export const zEmoji = z
  .string()
  .min(1)
  .max(16)
  .refine((s) => /\p{Extended_Pictographic}/u.test(s) && !/[\p{L}\p{N}\s]/u.test(s), 'Elige un emoji');

const num = (min: number, max: number) => z.number().finite().min(min).max(max);

export const zRecipe = z
  .object({
    v: z.literal(1),
    warp: z.enum(WARP_IDS),
    amount: num(LIMITS.amountMin, LIMITS.amountMax),
    color: z.enum(RECIPE_COLORS),
    stickers: z
      .array(
        z
          .object({
            e: zEmoji,
            at: z.enum(ANCHORS),
            dx: num(-LIMITS.dxy, LIMITS.dxy),
            dy: num(-LIMITS.dxy, LIMITS.dxy),
            s: num(LIMITS.sMin, LIMITS.sMax),
            r: num(-360, 360),
            anim: z.enum(STICKER_ANIMS),
          })
          .strict(),
      )
      .max(LIMITS.stickers),
    particles: z
      .object({ e: z.array(zEmoji).min(1).max(LIMITS.particleEmojis), kind: z.enum(PARTICLE_KINDS) })
      .strict()
      .nullable(),
  })
  .strict()
  .refine((r) => r.warp !== 'none' || r.color !== 'none' || r.stickers.length > 0 || !!r.particles, 'El filtro está vacío');

export type Recipe = z.infer<typeof zRecipe>;
