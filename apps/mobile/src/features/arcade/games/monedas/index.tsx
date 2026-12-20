import { View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Sprite, realtimeComponent, type RealtimeGame, type SceneProps } from '../../engine/arena';
import type { GameDef } from '../../types';
import { CritterLayer, ParticleLayer } from '../fiesta-common/Scene';
import * as sim from './sim';

const ROUNDS = { label: 'Rondas', options: [{ value: '1', label: '1 ronda' }, { value: '3', label: 'Mejor de 3' }, { value: '5', label: '5 rondas' }], default: '3' };
const ICON = ['🪙', '🪨', '💎'];

function Scene({ frame, players, scale }: SceneProps) {
  const item = 5.5;
  return (
    <View style={{ flex: 1, backgroundColor: palette.mint }}>
      {/* checker meadow */}
      {Array.from({ length: 25 }, (_, k) => {
        const x = k % 5;
        const y = Math.floor(k / 5);
        return (x + y) % 2 ? <View key={k} style={{ position: 'absolute', left: x * 20 * scale, top: y * 20 * scale, width: 20 * scale, height: 20 * scale, backgroundColor: 'rgba(255,255,255,0.14)' }} /> : null;
      })}
      {Array.from({ length: sim.ITEMS }, (_, k) => (
        <Sprite key={`s${k}`} frame={frame} slot={sim.SLOT.shadows + k} size={item} scale={scale}>
          <View style={{ width: item * scale, height: item * scale * 0.6, borderRadius: item * scale, backgroundColor: palette.ink, opacity: sim.kindOf(k) === 1 ? 0.45 : 0.25 }} />
        </Sprite>
      ))}
      <CritterLayer frame={frame} players={players} scale={scale} critterFirst={sim.SLOT.critters} ringFirst={sim.SLOT.rings} diameter={8} />
      {Array.from({ length: sim.ITEMS }, (_, k) => {
        const kind = sim.kindOf(k);
        const size = kind === 1 ? 7.5 : item;
        return (
          <Sprite key={`i${k}`} frame={frame} slot={sim.SLOT.items + k} size={size} scale={scale}>
            <Text style={{ fontSize: size * scale * 0.8, lineHeight: size * scale }}>{ICON[kind]}</Text>
          </Sprite>
        );
      })}
      {players.map((_, i) => (
        <Sprite key={`st${i}`} frame={frame} slot={sim.SLOT.stars + i} size={6} scale={scale}>
          <Text style={{ fontSize: 4.5 * scale, lineHeight: 6 * scale }}>💫</Text>
        </Sprite>
      ))}
      <ParticleLayer frame={frame} scale={scale} first={sim.SLOT.particles} count={sim.PARTICLES} />
    </View>
  );
}

export const game: RealtimeGame<sim.CoinState> = {
  id: 'monedas',
  action: { label: 'Embestir', emoji: '⚡' },
  init: sim.init,
  step: sim.step,
  bot: sim.bot,
  isOver: sim.isOver,
  ranking: sim.ranking,
  hud: sim.hud,
  drainEvents: sim.drainEvents,
  pack: sim.pack,
  slots: sim.SLOTS,
  Scene,
};

export const def: GameDef = {
  id: 'monedas',
  title: 'Lluvia de monedas',
  tagline: 'Junta monedas y esquiva las piedras',
  emoji: '🪙',
  color: palette.sunshine,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    '¡Llueven monedas del cielo! 🪙 Corre a recogerlas.',
    'Los diamantes 💎 valen 5 monedas.',
    'Mira las sombras: si cae una piedra 🪨 encima tuyo, te mareas y se te caen monedas.',
    'Toca ⚡ para embestir: si chocas a alguien, ¡le quitas monedas!',
    'Cuando se acaba el tiempo, gana quien tenga más monedas.',
  ],
  difficulty: true,
  variants: ROUNDS,
  arena: true,
  networkable: 'realtime',
  component: realtimeComponent(game),
};
