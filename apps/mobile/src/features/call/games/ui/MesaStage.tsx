/**
 * "Juegos de mesa" stage: the arcade Board (same component as offline) fed with this kid's view
 * of the host state. Seats bar with call names/avatars and whose turn it is; result card at the end.
 */
import { useEffect, useRef } from 'react';
import { ScrollView, Text as RNText, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion, ZoomIn } from 'react-native-reanimated';

import { Avatar, Button, Text } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { TURN_BASED_GAMES } from '@/features/arcade/turn-based';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { QuickFinish } from '@/features/arcade/ui/QuickFinish';
import { kidsOut, seatOf, seatProfiles, type MesaData } from '../logic/mesa';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { haptic, nameOf, type PeopleMap } from './common';

const MUTED = '#A49DBB';

export function MesaStage({ api, session, people }: { api: CallGameApi; session: GameSession; people: PeopleMap }) {
  const { theme } = useTheme();
  const reducedMotion = useReducedMotion();
  const d = session.data as MesaData;
  const entry = TURN_BASED_GAMES[d.tb];
  const mySeat = seatOf(d, api.me);
  const seated = mySeat >= 0 && !d.seats[mySeat].cpu;
  const profiles = seatProfiles(d.seats, (id) => people[id]?.name ?? 'Amigo');
  const cp = session.over || !entry ? -1 : entry.game.currentPlayer(d.state);
  /** Races: everyone plays at once, nobody has the turn. */
  const race = !!entry?.game.simultaneous;
  const canAct = !api.readOnly && seated && (race || cp === mySeat) && !session.over;

  // "¡Te toca!" nudge + end-of-game feedback
  const wasMyTurn = useRef(false);
  useEffect(() => {
    if (canAct && !wasMyTurn.current) haptic('tap');
    wasMyTurn.current = canAct;
  }, [canAct]);
  const wasOver = useRef(session.over);
  useEffect(() => {
    if (session.over && !wasOver.current) {
      const won = !!api.me && session.winners.includes(api.me);
      if (won) fx.win();
      haptic(won ? 'success' : 'warning');
    }
    wasOver.current = session.over;
  }, [session.over, session.winners, api.me]);

  if (!entry) return null;
  const Board = entry.Board;
  const botSeat = d.seats.findIndex((s) => s.id === null);
  const turnText =
    cp < 0
      ? session.over
        ? '¡Terminó!'
        : race
          ? '¡Todos a la vez! 🏁'
          : 'Un momento…'
      : cp === mySeat && seated
        ? '¡Te toca! 🎯'
        : d.seats[cp]?.cpu
          ? `${profiles[cp].name} está pensando… 🤖`
          : `Turno de ${profiles[cp].name}`;

  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Animated.View key={turnText} entering={reducedMotion ? undefined : ZoomIn.springify()} style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: canAct ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}>
          <Text variant="small" color={canAct ? palette.ink : palette.moon} numberOfLines={1}>
            {turnText}
          </Text>
        </Animated.View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          {d.seats.map((s, i) => {
            const active = i === cp;
            const left = s.id !== null && s.cpu;
            return (
              <View
                key={i}
                accessibilityLabel={`${profiles[i].name}${active ? ', su turno' : ''}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 2, paddingRight: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: active ? profiles[i].color : palette.night3, borderWidth: 2, borderColor: active ? palette.ink : palette.ink2, opacity: left ? 0.6 : 1 }}
              >
                {s.id ? (
                  <Avatar uri={people[s.id]?.avatarUrl} name={profiles[i].name} size={22} />
                ) : (
                  <View style={{ width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.cream }}>
                    <RNText style={{ fontSize: 13 }}>🤖</RNText>
                  </View>
                )}
                <Text variant="tiny" color={active ? palette.ink : palette.moon} numberOfLines={1}>
                  {profiles[i].emoji} {s.id && people[s.id]?.local ? 'Tú' : profiles[i].name}
                  {left ? ' · bot' : ''}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      </View>

      <View style={{ flex: 1, minHeight: 220, borderRadius: radius.lg, borderWidth: 3, borderColor: canAct ? palette.sunshine : palette.ink, backgroundColor: theme.colors.bg, overflow: 'hidden' }}>
        <Board
          state={d.state}
          dispatch={(m: unknown) => {
            if (!canAct) return;
            fx.tap();
            api.act({ type: 'move', m });
          }}
          players={profiles}
          myPlayerIndex={mySeat >= 0 ? mySeat : undefined}
          canAct={canAct}
          chat={seated && !api.readOnly && !session.over ? (m: unknown) => api.act({ type: 'move', m }) : undefined}
          fx={fx}
          difficulty={d.difficulty}
          reducedMotion={reducedMotion}
          paused={false}
        />
        {seated && !api.readOnly && !session.over && kidsOut(d) && <QuickFinish reducedMotion={!!reducedMotion} onFinish={() => api.act({ type: 'finish' })} />}
        {session.over && <MesaResult api={api} session={session} people={people} names={profiles.map((p) => p.name)} />}
      </View>

      {!session.over && !api.readOnly && !seated && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text variant="small" color={MUTED}>
            👀 Estás mirando la partida
          </Text>
          {(botSeat >= 0 || mySeat >= 0) && <Button label={mySeat >= 0 ? '🙋 Volver a mi lugar' : `🙋 Jugar en lugar de ${profiles[botSeat].name}`} size="sm" variant="mint" onPress={api.join} />}
        </View>
      )}
    </View>
  );
}

function MesaResult({ api, session, people, names }: { api: CallGameApi; session: GameSession; people: PeopleMap; names: string[] }) {
  const d = session.data as MesaData;
  const r = d.result;
  const iWon = !!api.me && session.winners.includes(api.me);
  const winnerNames = (r?.winners ?? []).map((i) => (d.seats[i]?.id && people[d.seats[i].id!]?.local ? 'Tú' : names[i]));
  const title = !r ? 'Se cortó la partida 😕' : r.draw || !r.winners.length ? '¡Empate! 🤝' : iWon ? '¡Ganaste! 🎉' : `¡Ganó ${winnerNames.join(' y ')}!`;
  return (
    <Animated.View entering={FadeIn} style={{ position: 'absolute', left: 12, right: 12, bottom: 12, alignItems: 'center' }}>
      <View style={{ maxWidth: 420, width: '100%', alignItems: 'center', gap: 8, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: iWon ? palette.sunshine : palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
        <Text variant="h2" color={palette.ink} center>
          {title}
        </Text>
        {r?.summary ? (
          <Text variant="small" color={palette.ink} center>
            {r.summary}
          </Text>
        ) : !r ? (
          <Text variant="small" color={palette.ink} center>
            Quien organizaba se fue y se llevó las cartas.
          </Text>
        ) : null}
        {api.isHost ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {api.canRestart && <Button label="Otra vez 🔁" size="sm" variant="primary" onPress={api.restart} />}
            <Button label="Elegir otro juego" size="sm" variant="secondary" onPress={api.end} />
          </View>
        ) : (
          <Text variant="small" color={palette.ink} center>
            Esperando a {nameOf(people, session.host)}… ⏳
          </Text>
        )}
      </View>
    </Animated.View>
  );
}
