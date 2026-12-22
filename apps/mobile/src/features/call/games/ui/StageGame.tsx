/**
 * Big game panel over the call (board games, school trivia). The video tiles shrink to a strip,
 * like during a screen share. Header: game, progress, timer and "Terminar" for the host.
 */
import { View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { TURN_BASED_GAMES } from '@/features/arcade/turn-based';
import { palette, radius } from '@/theme/tokens';
import type { ColeData } from '../logic/cole';
import type { DibujoData } from '../logic/dibujo';
import type { FiestaData } from '../logic/fiesta';
import type { MesaData } from '../logic/mesa';
import { GAMES } from '../registry';
import { RT_GAMES } from '../rt/sims';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { ColeStage } from './ColeStage';
import { DibujoStage } from './DibujoStage';
import { Countdown, type PeopleMap } from './common';
import { FiestaStage } from './FiestaStage';
import { MesaStage } from './MesaStage';

const MUTED = '#A49DBB';

export const isStageGame = (s: GameSession | null | undefined) => !!s && !!GAMES[s.game]?.stage;

function meta(s: GameSession): { title: string; emoji: string; color: string; sub: string; endsAt: number | null } {
  if (s.game === 'mesa') {
    const d = s.data as MesaData;
    const def = TURN_BASED_GAMES[d.tb]?.def;
    const bots = d.seats.filter((x) => x.id === null).length;
    return { title: def?.title ?? 'Juego de mesa', emoji: def?.emoji ?? '🎲', color: def?.color ?? palette.sky, sub: `Juegos de mesa · ${d.seats.length} jugadores${bots ? ` (${bots} bot${bots > 1 ? 's' : ''})` : ''}`, endsAt: null };
  }
  if (s.game === 'cole') {
    const d = s.data as ColeData;
    return { title: d.pack.title, emoji: d.pack.emoji, color: d.pack.color, sub: s.over ? 'Trivia del colegio · ¡Podio!' : `Trivia del colegio · Pregunta ${d.idx + 1} de ${d.total}`, endsAt: !s.over && d.phase === 'q' ? d.endsAt : null };
  }
  if (s.game === 'fiesta') {
    const d = s.data as FiestaData;
    const e = RT_GAMES[d.rt];
    const bots = d.seats.filter((x) => x.cpu).length;
    const where = s.over ? '¡Podio!' : d.phase === 'lobby' ? 'Armando equipos' : d.rounds > 1 ? `Ronda ${s.round} de ${d.rounds}` : 'Ronda única';
    return { title: e?.title ?? 'Fiesta en vivo', emoji: e?.emoji ?? '🎉', color: e?.color ?? palette.lime, sub: `Fiesta en vivo · ${where}${bots ? ` · ${bots} bot${bots > 1 ? 's' : ''}` : ''}`, endsAt: null };
  }
  if (s.game === 'dibujo') {
    const d = s.data as DibujoData;
    const total = d.order.length * d.turnsEach;
    return { title: 'Dibuja y adivina', emoji: '✏️', color: palette.sky, sub: s.over ? '¡Podio!' : `Dibujo ${Math.min(total, d.turn + 1)} de ${total}`, endsAt: !s.over && d.phase === 'draw' ? d.endsAt : null };
  }
  const def = GAMES[s.game];
  return { title: def.title, emoji: def.emoji, color: def.color, sub: '', endsAt: null };
}

export function StageGame({ api, session, people, width }: { api: CallGameApi; session: GameSession; people: PeopleMap; width: number }) {
  const m = meta(session);
  return (
    <Animated.View entering={FadeIn} style={{ flex: 1, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: palette.night2, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, paddingHorizontal: 10, paddingVertical: 6, boxShadow: '3px 3px 0px #000' }}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: m.color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18, lineHeight: 22 }}>{m.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyBold" color={palette.moon} numberOfLines={1}>
            {m.title}
          </Text>
          <Text variant="tiny" color={MUTED} numberOfLines={1}>
            {m.sub}
            {api.readOnly ? ' · 👀 observando' : ''}
          </Text>
        </View>
        {m.endsAt && <Countdown key={m.endsAt} endsAt={m.endsAt} hostNow={api.hostNow} />}
        {api.isHost && !session.over && <Button label="Terminar" size="sm" variant="danger" onPress={api.end} />}
      </View>
      {session.game === 'mesa' ? <MesaStage api={api} session={session} people={people} /> : session.game === 'cole' ? <ColeStage api={api} session={session} people={people} width={width} /> : session.game === 'fiesta' ? <FiestaStage api={api} session={session} people={people} /> : session.game === 'dibujo' ? <DibujoStage api={api} session={session} people={people} width={width} /> : null}
    </Animated.View>
  );
}
