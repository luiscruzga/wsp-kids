import { View } from 'react-native';

import { Sprite, realtimeComponent, type RealtimeGame, type SceneProps } from '../../engine/arena';
import type { GameDef } from '../../types';
import { palette } from '@/theme/tokens';
import { CritterLayer, ParticleLayer } from '../fiesta-common/Scene';
import * as sim from './sim';

const ROUNDS = { label: 'Rondas', options: [{ value: '1', label: '1 ronda' }, { value: '3', label: 'Mejor de 3' }, { value: '5', label: '5 rondas' }], default: '3' };

function Scene({ frame, players, scale }: SceneProps) {
  const isl = sim.R0 * 2;
  const px = isl * scale;
  return (
    <View style={{ flex: 1, backgroundColor: palette.sky }}>
      {/* Waves */}
      {[18, 42, 66, 88].map((y, i) => (
        <View key={y} style={{ position: 'absolute', left: (i % 2 ? 8 : 52) * scale, top: y * scale, width: 30 * scale, height: 2 * scale, borderRadius: scale, backgroundColor: 'rgba(255,255,255,0.45)' }} />
      ))}
      <Sprite frame={frame} slot={sim.SLOT.island} size={isl} scale={scale}>
        <View style={{ width: px, height: px, borderRadius: px / 2, backgroundColor: '#F4E3B5', borderWidth: 3, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: px * 0.72, height: px * 0.72, borderRadius: px, backgroundColor: palette.lime, borderWidth: 2, borderColor: palette.ink, opacity: 0.9 }} />
        </View>
      </Sprite>
      <CritterLayer frame={frame} players={players} scale={scale} critterFirst={sim.SLOT.critters} ringFirst={sim.SLOT.rings} diameter={8.4} />
      <ParticleLayer frame={frame} scale={scale} first={sim.SLOT.particles} count={sim.PARTICLES} />
    </View>
  );
}

export const game: RealtimeGame<sim.EmpState> = {
  id: 'empujones',
  action: { label: 'Empujar', emoji: '💨' },
  init: sim.init,
  step: sim.step,
  bot: sim.bot,
  isOver: sim.isOver,
  ranking: sim.ranking,
  isOut: (s, i) => !s.alive[i],
  hud: sim.hud,
  drainEvents: sim.drainEvents,
  pack: sim.pack,
  slots: sim.SLOTS,
  Scene,
};

export const def: GameDef = {
  id: 'empujones',
  title: 'Empujones en la isla',
  tagline: '¡Que nadie te bote al agua!',
  emoji: '🏝️',
  color: palette.sky,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Cuatro amigos en una isla que se va achicando 🏝️.',
    'Muévete con el control y toca 💨 para dar un empujón rápido.',
    'Si te sales de la isla, ¡splash! Quedas fuera hasta la próxima ronda.',
    'El empujón necesita un segundito para recargar: cuando ves el anillo de color, está listo.',
    'Gana la ronda quien quede en pie (o quien esté más al centro cuando se acabe el tiempo).',
  ],
  difficulty: true,
  variants: ROUNDS,
  arena: true,
  networkable: 'realtime',
  component: realtimeComponent(game),
};
