import { palette } from '@/theme/tokens';
import type { PlayerProfile } from './types';

export const PLAYER_COLORS = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.grape, palette.sunshine, palette.lime] as const;
export const PLAYER_EMOJIS = ['🐼', '🦊', '🐸', '🐙', '🦄', '🐯', '🐨', '🐵', '🐧', '🦖'] as const;
export const CPU_NAMES = ['Pandi Bot', 'Robotín', 'Chispa', 'Tuerquita'] as const;
export const CPU_EMOJIS = ['🤖', '👾', '🦾', '🛸'] as const;

export function defaultPlayers(firstName?: string): PlayerProfile[] {
  return [0, 1, 2, 3].map((i) => ({
    name: i === 0 && firstName ? firstName : `Jugador ${i + 1}`,
    emoji: PLAYER_EMOJIS[i],
    color: PLAYER_COLORS[i],
  }));
}

export function cpuPlayer(i: number, color?: string): PlayerProfile {
  return { name: CPU_NAMES[i % CPU_NAMES.length], emoji: CPU_EMOJIS[i % CPU_EMOJIS.length], color: color ?? PLAYER_COLORS[(i + 1) % PLAYER_COLORS.length], cpu: true };
}

/** Readable text color for a candy block. */
export const onCandy = palette.ink;
