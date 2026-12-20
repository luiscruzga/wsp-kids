import { View } from 'react-native';
import type { SharedValue } from 'react-native-reanimated';

import { Critter, Sprite } from '../../engine/arena';
import type { PlayerProfile } from '../../types';
import { palette } from '@/theme/tokens';

/** Ready-to-dash rings (under) + critters (over). Slots: ringFirst..+3, critterFirst..+3. */
export function CritterLayer({
  frame,
  players,
  scale,
  critterFirst,
  ringFirst,
  diameter,
}: {
  frame: SharedValue<number[]>;
  players: PlayerProfile[];
  scale: number;
  critterFirst: number;
  ringFirst?: number;
  diameter: number;
}) {
  const ring = diameter + 3;
  return (
    <>
      {ringFirst !== undefined &&
        players.map((p, i) => (
          <Sprite key={`r${i}`} frame={frame} slot={ringFirst + i} size={ring} scale={scale}>
            <View style={{ width: ring * scale, height: ring * scale, borderRadius: (ring * scale) / 2, borderWidth: Math.max(2, scale * 0.7), borderColor: p.color, opacity: 0.85 }} />
          </Sprite>
        ))}
      {players.map((p, i) => (
        <Sprite key={`c${i}`} frame={frame} slot={critterFirst + i} size={diameter} scale={scale}>
          <Critter player={p} sizePx={diameter * scale} />
        </Sprite>
      ))}
    </>
  );
}

/** Small tinted dots driven by the particle pool. */
export function ParticleLayer({ frame, scale, first, count, size = 1.6 }: { frame: SharedValue<number[]>; scale: number; first: number; count: number; size?: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <Sprite key={`p${i}`} frame={frame} slot={first + i} size={size} scale={scale} tinted style={{ borderRadius: (size * scale) / 2, borderWidth: 1, borderColor: palette.ink }} />
      ))}
    </>
  );
}
