import { memo } from 'react';
import { View } from 'react-native';

import { palette } from '@/theme/tokens';
import { realtimeComponent, type RealtimeGame, type SceneProps } from '../../engine/arena';
import type { GameDef } from '../../types';
import { CritterLayer, ParticleLayer } from '../fiesta-common/Scene';
import * as sim from './sim';

const ROUNDS = { label: 'Rondas', options: [{ value: '1', label: '1 ronda' }, { value: '3', label: 'Mejor de 3' }, { value: '5', label: '5 rondas' }], default: '3' };

/** One floor tile: only the ones that change color render again. */
const Tile = memo(function Tile({ size, color }: { size: number; color: string }) {
  return <View style={{ width: size, height: size, backgroundColor: color, borderWidth: 0.5, borderColor: 'rgba(30,27,46,0.18)' }} />;
});

function Scene({ frame, players, scale, hud }: SceneProps) {
  const tiles = typeof hud.extra === 'string' ? hud.extra : '';
  const cell = sim.CELL * scale;
  return (
    <View style={{ flex: 1, backgroundColor: palette.cream }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', width: cell * sim.GRID }}>
        {Array.from({ length: sim.GRID * sim.GRID }, (_, t) => {
          const ch = tiles[t];
          const owner = ch && ch !== '.' ? Number(ch) : -1;
          const r = Math.floor(t / sim.GRID);
          const c = t % sim.GRID;
          return <Tile key={t} size={cell} color={(owner >= 0 ? players[owner]?.color : undefined) ?? ((r + c) % 2 ? palette.sand : palette.cream)} />;
        })}
      </View>
      <CritterLayer frame={frame} players={players} scale={scale} critterFirst={sim.SLOT.critters} ringFirst={sim.SLOT.rings} diameter={8} />
      <ParticleLayer frame={frame} scale={scale} first={sim.SLOT.particles} count={sim.PARTICLES} />
    </View>
  );
}

export const game: RealtimeGame<sim.PaintState> = {
  id: 'pintapiso',
  action: { label: 'Salpicar', emoji: '🎨' },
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
  id: 'pintapiso',
  title: 'Pinta el piso',
  tagline: 'Llena la cancha con tu color',
  emoji: '🎨',
  color: palette.bubblegum,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Por donde camines, el piso se pinta de tu color 🎨.',
    'Toca 🎨 para dar un salto con salpicón: ¡pinta varias baldosas de una!',
    'Puedes pintar encima del color de los demás.',
    'Empuja a tus amigos para sacarlos de tu zona.',
    'Cuando se acaba el tiempo, gana quien tenga más baldosas.',
  ],
  difficulty: true,
  variants: ROUNDS,
  arena: true,
  networkable: 'realtime',
  component: realtimeComponent(game),
};
