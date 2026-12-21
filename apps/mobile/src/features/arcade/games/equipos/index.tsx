import { View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { Sprite, realtimeComponent, type RealtimeGame, type SceneProps } from '../../engine/arena';
import type { GameDef } from '../../types';
import { CritterLayer, ParticleLayer } from '../fiesta-common/Scene';
import * as sim from './sim';
import { TEAMS } from './teams';

export { TEAMS };

const ROUNDS = { label: 'Rondas', options: [{ value: '1', label: '1 ronda' }, { value: '3', label: 'Mejor de 3' }, { value: '5', label: '5 rondas' }], default: '3' };
const SIZE = {
  id: 'size',
  label: 'Tamaño de los equipos',
  options: [
    { value: '2', label: '2 contra 2' },
    { value: '3', label: '3 contra 3' },
    { value: '4', label: '4 contra 4' },
    { value: '3x2', label: '3 equipos de 2' },
  ],
  default: '2',
};
const MIX = {
  id: 'mix',
  label: 'Cómo armamos los equipos',
  options: [
    { value: 'juntos', label: '🤝 Juntos contra Pandi' },
    { value: 'mezclados', label: '🔀 Mezclados' },
  ],
  default: 'juntos',
  hint: 'Juntos: todos los de este teléfono en el mismo equipo. Mezclados: se reparten entre los equipos.',
};
const isSize = (v: unknown): v is sim.TeamSize => v === '2' || v === '3' || v === '4' || v === '3x2';

function Scene({ frame, players, scale, hud }: SceneProps) {
  const S = (v: number) => v * scale;
  const extra = hud.extra as { team?: number[]; goal?: number; overtime?: boolean } | undefined;
  const teamCount = extra?.team?.length ?? 2;
  const base = (team: number) => {
    const bottom = team === 2;
    return (
      <View
        key={team}
        style={{
          position: 'absolute',
          ...(bottom
            ? { left: S(sim.BASE_W), right: S(sim.BASE_W), bottom: 0, height: S(sim.BASE_W), borderTopWidth: 2, flexDirection: 'row' as const, gap: S(3) }
            : { top: 0, bottom: 0, width: S(sim.BASE_W), ...(team === 0 ? { left: 0, borderRightWidth: 2 } : { right: 0, borderLeftWidth: 2 }), gap: S(1) }),
          borderColor: palette.ink,
          backgroundColor: TEAMS[team].color,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ fontSize: S(7), lineHeight: S(9) }}>{TEAMS[team].emoji}</Text>
        <Text color={palette.ink} style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: S(7), lineHeight: S(8.5) }}>
          {extra?.team?.[team] ?? 0}
        </Text>
        <Text color={palette.ink} style={{ fontSize: S(2.6), lineHeight: S(3.4), fontFamily: 'Nunito_800ExtraBold' }}>
          de {extra?.goal ?? 15}
        </Text>
      </View>
    );
  };
  return (
    <View style={{ flex: 1, backgroundColor: palette.lime }}>
      {/* meadow stripes */}
      {[0, 1, 2, 3, 4].map((k) => (k % 2 ? <View key={k} style={{ position: 'absolute', left: 0, right: 0, top: S(k * 20), height: S(20), backgroundColor: 'rgba(255,255,255,0.14)' }} /> : null))}
      <View style={{ position: 'absolute', left: S(50) - 1, top: 0, bottom: 0, width: 2, backgroundColor: 'rgba(30,27,46,0.18)' }} />
      <View style={{ position: 'absolute', left: S(38), top: S(38), width: S(24), height: S(24), borderRadius: S(12), borderWidth: 2, borderColor: 'rgba(30,27,46,0.18)' }} />
      {Array.from({ length: teamCount }, (_, t) => base(t))}
      {Array.from({ length: sim.SHOOTS }, (_, k) => (
        <Sprite key={`i${k}`} frame={frame} slot={sim.SLOT.items + k} size={6} scale={scale}>
          <Text style={{ fontSize: S(4.6), lineHeight: S(6) }}>{k === sim.GOLD ? '🌟' : '🎋'}</Text>
        </Sprite>
      ))}
      <CritterLayer frame={frame} players={players} scale={scale} critterFirst={sim.SLOT.critters} ringFirst={sim.SLOT.rings} diameter={8} />
      {Array.from({ length: players.length * sim.MAX_CARRY }, (_, k) => (
        <Sprite key={`c${k}`} frame={frame} slot={sim.SLOT.pips + k} size={3.4} scale={scale}>
          <Text style={{ fontSize: S(2.6), lineHeight: S(3.4) }}>🎋</Text>
        </Sprite>
      ))}
      {players.map((_, i) => (
        <Sprite key={`st${i}`} frame={frame} slot={sim.SLOT.stars + i} size={6} scale={scale}>
          <Text style={{ fontSize: S(4.5), lineHeight: S(6) }}>💫</Text>
        </Sprite>
      ))}
      <ParticleLayer frame={frame} scale={scale} first={sim.SLOT.particles} count={sim.PARTICLES} />
      {extra?.overtime ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: S(2), left: 0, right: 0, alignItems: 'center' }}>
          <View style={{ paddingHorizontal: S(2.5), paddingVertical: S(0.6), borderRadius: S(2), borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
            <Text color={palette.ink} style={{ fontFamily: 'Nunito_800ExtraBold', fontSize: S(3), lineHeight: S(4) }}>
              ¡Empate! El próximo punto gana
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

export const game: RealtimeGame<sim.TeamState> = {
  id: 'equipos',
  action: { label: 'Embestir', emoji: '💨' },
  teams: { list: TEAMS },
  arrange: (humans, opts) => sim.arrange(humans, isSize(opts.extra?.size) ? opts.extra.size : '2', opts.extra?.mix === 'mezclados' ? 'mezclados' : 'juntos'),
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
  id: 'equipos',
  title: 'Equipos del bambú',
  tagline: 'Por equipos: lleva el bambú a tu base',
  emoji: '🎋',
  color: palette.lime,
  category: 'fiesta',
  modes: ['solo', 'local-multi'],
  minPlayers: 1,
  maxPlayers: 4,
  rules: [
    'Se juega por equipos: 2 contra 2, 3 contra 3, 4 contra 4 o tres equipos de 2. Si falta gente, Pandi pone compañeros.',
    'Elige "Juntos contra Pandi" para estar todos en el mismo equipo, o "Mezclados" para jugar unos contra otros.',
    'En el medio brota bambú 🎋. Recógelo (hasta 3) y llévalo a la base de tu equipo para sumar puntos.',
    'Mientras más bambú cargas, más lento caminas. ¡Pídele ayuda a tu compañero!',
    'Toca 💨 para embestir: si chocas a un rival, suelta todo el bambú que lleva.',
    'El brote dorado 🌟 da 2 puntos al tiro. Gana el equipo que llegue primero a la meta o el que tenga más cuando se acabe el tiempo.',
  ],
  difficulty: true,
  variants: ROUNDS,
  options: [SIZE, MIX],
  arena: true,
  isNew: true,
  networkable: 'realtime',
  component: realtimeComponent(game),
};
