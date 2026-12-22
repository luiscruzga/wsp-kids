/**
 * The API validates filter recipes with its own copy of the app's enums (services/filters.ts). This test
 * imports the app's recipe.ts and checks both agree, and that every built-in preset passes validation.
 * It needs the whole repo (apps/mobile), so it is excluded from the API typecheck that runs on Vercel.
 */
import { describe, expect, it } from 'vitest';
import * as appRecipe from '../../mobile/src/features/call/filters/recipe';
import * as api from '../src/services/filters.js';

describe('filter recipe parity', () => {
  it('uses the same pieces as the app', () => {
    expect([...api.ANCHORS]).toEqual([...appRecipe.ANCHORS]);
    expect([...api.WARP_IDS]).toEqual(appRecipe.WARPS.map((w) => w.id));
    expect([...api.RECIPE_COLORS]).toEqual([...appRecipe.RECIPE_COLORS]);
    expect([...api.PARTICLE_KINDS]).toEqual([...appRecipe.PARTICLE_KINDS]);
    expect([...api.STICKER_ANIMS]).toEqual([...appRecipe.STICKER_ANIMS]);
    expect(api.LIMITS).toEqual(appRecipe.LIMITS);
  });

  it('accepts every preset and every studio emoji', () => {
    for (const p of appRecipe.PRESETS) expect(api.zRecipe.safeParse(p.recipe).success, p.id).toBe(true);
    for (const g of appRecipe.STICKER_GROUPS) for (const e of g.items) expect(api.zEmoji.safeParse(e).success, e).toBe(true);
  });
});
