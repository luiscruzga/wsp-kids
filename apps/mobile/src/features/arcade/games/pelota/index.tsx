import { View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Sprite, realtimeComponent, type RealtimeGame, type SceneProps } from '../../engine/arena';
import type { GameDef } from '../../types';
import { ParticleLayer } from '../fiesta-common/Scene';
import * as sim from './sim';

const ROUNDS = { label: 'Rondas', options: [{ value: '1', label: '1 ronda' }, { value: '3', label: 'Mejor de 3' }, { value: '5', label: '5 rondas' }], default: '3' };

function Scene({ frame, players, scale, hud }: SceneProps) {
  const alive = ((hud.extra as { alive?: boolean[] } | undefined)?.alive ?? [true, true, true, true]) as boolean[];
  const S = (v: number) => v * scale;
  const strip = 3;
  const edge = (side: number) =>
    side === 0
      ? { left: S(sim.CORNER), bottom: 0, width: S(100 - 2 * sim.CORNER), height: S(strip) }
      : side === 1
        ? { left: S(sim.CORNER), top: 0, width: S(100 - 2 * sim.CORNER), height: S(strip) }
        : side === 2
          ? { left: 0, top: S(sim.CORNER), width: S(strip), height: S(100 - 2 * sim.CORNER) }
          : { right: 0, top: S(sim.CORNER), width: S(strip), height: S(100 - 2 * sim.CORNER) };
  const corners = [
    { left: 0, top: 0 },
    { right: 0, top: 0 },
    { left: 0, bottom: 0 },
    { right: 0, bottom: 0 },
  ];
  const pl = sim.HALF * 2;
  const ball = 4.6;
  return (
    <View style={{ flex: 1, backgroundColor: palette.grape }}>
      {/* center circle */}
      <View style={{ position: 'absolute', left: S(35), top: S(35), width: S(30), height: S(30), borderRadius: S(15), borderWidth: 2, borderColor: 'rgba(255,255,255,0.35)' }} />
      <View style={{ position: 'absolute', left: S(50) - 1, top: S(10), width: 2, height: S(80), backgroundColor: 'rgba(255,255,255,0.15)' }} />
      {[0, 1, 2, 3].map((side) => (
        <View
          key={`g${side}`}
          style={{
            position: 'absolute',
            ...edge(side),
            backgroundColor: alive[side] ? (players[side]?.color ?? palette.cream) : palette.ink2,
            borderColor: palette.ink,
            borderWidth: alive[side] ? 0 : 2,
            opacity: alive[side] ? 0.75 : 1,
          }}
        />
      ))}
      {corners.map((c, i) => (
        <View key={`c${i}`} style={{ position: 'absolute', ...c, width: S(sim.CORNER), height: S(sim.CORNER), backgroundColor: palette.ink, borderWidth: 2, borderColor: palette.ink2 }} />
      ))}
      {[0, 1, 2, 3].map((side) => (
        <Sprite key={`p${side}`} frame={frame} slot={sim.SLOT.paddles + side} size={pl} scale={scale}>
          <View style={{ width: S(pl), height: S(3), borderRadius: S(1.5), backgroundColor: players[side]?.color ?? palette.cream, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: S(2.6), lineHeight: S(3) }}>{players[side]?.emoji}</Text>
          </View>
        </Sprite>
      ))}
      {Array.from({ length: sim.MAX_BALLS }, (_, k) => (
        <Sprite key={`b${k}`} frame={frame} slot={sim.SLOT.balls + k} size={ball} scale={scale}>
          <View style={{ width: S(ball), height: S(ball), borderRadius: S(ball / 2), backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, boxShadow: `1px 2px 0px ${palette.ink}`, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ width: S(ball * 0.3), height: S(ball * 0.3), borderRadius: S(ball), backgroundColor: palette.tangerine }} />
          </View>
        </Sprite>
      ))}
      <ParticleLayer frame={frame} scale={scale} first={sim.SLOT.particles} count={sim.PARTICLES} />
    </View>
  );
}

export const game: RealtimeGame<sim.PelotaState> = {
  id: 'pelota',
  action: { label: 'Golpe fuerte', emoji: '💥' },
  init: sim.init,
  step: sim.step,
  bot: sim.bot,
  isOver: sim.isOver,
  isOut: (s, i) => (s.lives[i] ?? 1) <= 0,
  ranking: sim.ranking,
  hud: sim.hud,
  drainEvents: sim.drainEvents,
  pack: sim.pack,
  slots: sim.SLOTS,
  Scene,
};

export const def: GameDef = {
  id: 'pelota',
  title: 'Pelota loca',
  tagline: 'Cuida tu arco de las pelotas',
  emoji: '🏓',
  color: palette.grape,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Cada jugador cuida un lado de la cancha con su paleta.',
    'Abajo: el primer jugador · Arriba: el segundo · Izquierda y derecha: el tercero y el cuarto.',
    'Si una pelota entra por tu lado, pierdes una vida ❤. Tienes 5.',
    'Toca 💥 justo antes de pegarle para lanzar un golpe fuerte.',
    'Con el tiempo aparecen más pelotas. ¡Gana quien aguante más!',
  ],
  difficulty: true,
  variants: ROUNDS,
  arena: true,
  networkable: 'realtime',
  component: realtimeComponent(game),
};
