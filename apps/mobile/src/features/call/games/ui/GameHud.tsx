/**
 * Compact game HUD (title, round, timer, scoreboard) + the game-specific panel that sits between
 * the video tiles and the call controls. Faces stay visible: per-tile bits live in TileGameLayer.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text as RNText, View } from 'react-native';
import Animated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withTiming, ZoomIn } from 'react-native-reanimated';

import { Avatar, Button, Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { RPS, type RpsChoice } from '../banks';
import type { NoLoDigasData, NumeroData, QuienSoyData } from '../logic/forehead';
import type { PptData, QuizData } from '../logic/quiz';
import type { BastaData, MimicaData, RuletaData } from '../logic/turns';
import { GAMES } from '../registry';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { Confetti, Countdown, haptic, nameOf, StickerCard, type PeopleMap } from './common';

const MUTED = '#A49DBB';

interface Props {
  api: CallGameApi;
  session: GameSession;
  people: PeopleMap;
  width: number;
}

export function GameHud({ api, session, people, width }: Props) {
  const def = GAMES[session.game];
  const sorted = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));
  const timer = timerOf(session);

  // haptics: celebrate wins on native
  const wasOver = useRef(session.over);
  useEffect(() => {
    if (session.over && !wasOver.current) haptic(api.me && session.winners.includes(api.me) ? 'success' : 'warning');
    wasOver.current = session.over;
  }, [session.over, session.winners, api.me]);

  return (
    <View style={{ paddingHorizontal: 12, gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: palette.night2, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, paddingHorizontal: 10, paddingVertical: 6, boxShadow: '3px 3px 0px #000' }}>
        <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: def.color, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 18, lineHeight: 22 }}>{def.emoji}</Text>
        </View>
        <View style={{ flexShrink: 1 }}>
          <Text variant="bodyBold" color={palette.moon} numberOfLines={1}>
            {def.title}
          </Text>
          <Text variant="tiny" color={MUTED} numberOfLines={1}>
            {roundLabel(session)}
            {api.readOnly ? ' · 👀 observando' : ''}
          </Text>
        </View>
        {timer && !session.over && <Countdown endsAt={timer} hostNow={api.hostNow} />}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={{ gap: 6, alignItems: 'center', paddingLeft: 4 }}>
          {sorted.map((p, i) => (
            <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingRight: 8, paddingLeft: 2, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: i === 0 && (session.scores[p] ?? 0) > 0 ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}>
              <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={22} />
              <Text variant="tiny" color={i === 0 && (session.scores[p] ?? 0) > 0 ? palette.ink : palette.moon}>
                {session.scores[p] ?? 0}
              </Text>
            </View>
          ))}
        </ScrollView>
        {api.isHost && !session.over && <Button label="Terminar" size="sm" variant="danger" onPress={api.end} />}
      </View>
      {session.over ? <GameOver api={api} session={session} people={people} width={width} /> : <GamePanel api={api} session={session} people={people} width={width} />}
      {!session.over && !api.isPlayer && !api.readOnly && session.game !== 'ppt' && (
        <Button label="🙋 Unirme al juego" size="sm" variant="mint" onPress={api.join} style={{ alignSelf: 'center' }} />
      )}
    </View>
  );
}

function timerOf(s: GameSession): number | null {
  switch (s.game) {
    case 'no-lo-digas':
      return (s.data as NoLoDigasData).endsAt;
    case 'mimica':
      return (s.data as MimicaData).phase === 'acting' ? (s.data as MimicaData).endsAt : null;
    case 'emoji':
    case 'trivia':
      return (s.data as QuizData).phase === 'q' ? (s.data as QuizData).endsAt : null;
    case 'ppt':
      return (s.data as PptData).phase === 'choose' ? (s.data as PptData).until : null;
    case 'ruleta':
      return (s.data as RuletaData).phase === 'rating' ? (s.data as RuletaData).until : null;
    case 'basta':
      return (s.data as BastaData).phase === 'thinking' ? (s.data as BastaData).endsAt : null;
    default:
      return null;
  }
}

function roundLabel(s: GameSession): string {
  switch (s.game) {
    case 'quien-soy':
      return `Primero a ${(s.data as QuienSoyData).target} puntos`;
    case 'no-lo-digas': {
      const d = s.data as NoLoDigasData;
      return `Quedan ${s.players.filter((p) => !d.out.includes(p)).length} en pie`;
    }
    case 'numero': {
      const d = s.data as NumeroData;
      return `${d.solved.length}/${s.players.length} adivinados`;
    }
    case 'emoji':
    case 'trivia':
      return `Pregunta ${s.round} de ${(s.data as QuizData).total}`;
    case 'ppt':
      return `Ronda ${(s.data as PptData).bracketRound} del torneo`;
    case 'basta':
      return `Ronda ${s.round} de ${(s.data as BastaData).total}`;
    default:
      return `Ronda ${s.round}`;
  }
}

/** Dark rounded panel wrapper. */
function Panel({ children }: { children: React.ReactNode }) {
  return (
    <Animated.View entering={FadeIn} style={{ backgroundColor: palette.night2, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, padding: 12, gap: 10, alignItems: 'center' }}>
      {children}
    </Animated.View>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <Text variant="small" color={MUTED} center>
      {children}
    </Text>
  );
}

function GamePanel({ api, session, people, width }: Props) {
  const me = api.me;
  const canAct = !api.readOnly && api.isPlayer;
  switch (session.game) {
    case 'quien-soy':
      return (
        <Panel>
          <Hint>Pregunta en voz alta: "¿Soy un animal?", "¿Se come?", "¿Es grande?" 🤔 Tu palabra está en tu frente (¡no la puedes ver!).</Hint>
        </Panel>
      );
    case 'no-lo-digas':
      return (
        <Panel>
          <Hint>Conversa y haz preguntas tramposas 😏 Si alguien dice su palabra, toca "¡Lo dijo!" en su video.</Hint>
        </Panel>
      );
    case 'numero':
      return (
        <Panel>
          <Hint>Di un número en voz alta 🔢 Tus amigos te dirán si es más alto ⬆️ o más bajo ⬇️.</Hint>
        </Panel>
      );
    case 'mimica': {
      const d = session.data as MimicaData;
      const actor = d.actor === me;
      if (d.phase === 'reveal')
        return (
          <Panel>
            <Animated.View entering={ZoomIn.springify()}>
              <StickerCard bg={d.lastGuesser ? palette.mint : palette.sunshine}>
                <Text variant="h3" color={palette.ink} center>
                  {d.lastGuesser ? `¡${nameOf(people, d.lastGuesser)} adivinó! 🎉` : '¡Se acabó el tiempo! ⏰'}
                </Text>
                <Text variant="small" color={palette.ink}>
                  Era: {d.word}
                </Text>
              </StickerCard>
            </Animated.View>
          </Panel>
        );
      return (
        <Panel>
          {actor ? (
            <>
              <Text variant="tiny" color={palette.sunshine}>
                🤫 TU PALABRA SECRETA
              </Text>
              <StickerCard bg={palette.sunshine} rotate={-1}>
                <Text variant="h2" color={palette.ink}>
                  {d.word}
                </Text>
              </StickerCard>
              <Hint>¡Actúala sin hablar! Cuando alguien adivine, toca "¡Adivinó!" en su video.</Hint>
              <Button label="Pasar palabra 🔄" size="sm" variant="secondary" onPress={() => api.act({ type: 'pass' })} />
            </>
          ) : (
            <Hint>
              🎭 {nameOf(people, d.actor)} está actuando. ¡Grita lo que creas que es!
            </Hint>
          )}
        </Panel>
      );
    }
    case 'emoji':
    case 'trivia':
      return <QuizPanel api={api} session={session} people={people} width={width} canAct={canAct} />;
    case 'ppt':
      return <PptPanel api={api} session={session} people={people} width={width} />;
    case 'ruleta':
      return <RuletaPanel api={api} session={session} people={people} width={width} canAct={canAct} />;
    case 'basta': {
      const d = session.data as BastaData;
      return (
        <Panel>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 58, height: 58, borderRadius: radius.md, backgroundColor: palette.lime, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: `3px 3px 0px ${palette.ink}` }}>
              <Text style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 34, color: palette.ink }}>{d.letter}</Text>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, flexShrink: 1, maxWidth: 420 }}>
              {d.cats.map((c) => (
                <View key={c} style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: palette.night3, borderWidth: 2, borderColor: palette.ink2 }}>
                  <Text variant="small" color={palette.moon}>
                    {c}
                  </Text>
                </View>
              ))}
            </View>
          </View>
          {d.phase === 'thinking' ? (
            canAct && <Button label="✋ ¡Basta!" size="lg" variant="sunshine" onPress={() => { haptic(); api.act({ type: 'basta' }); }} />
          ) : (
            <>
              <Hint>
                {d.caller ? `¡${nameOf(people, d.caller)} dijo basta! ` : '¡Tiempo! '}Digan sus respuestas en voz alta 🗣️
                {api.isHost ? ' Toca +1 en el video de cada uno por cada respuesta buena.' : ''}
              </Hint>
              {api.isHost && <Button label={session.round >= d.total ? 'Ver resultados 🏆' : 'Siguiente letra ➡️'} size="sm" variant="primary" onPress={() => api.act({ type: 'next' })} />}
            </>
          )}
        </Panel>
      );
    }
  }
}

function QuizPanel({ api, session, people, canAct }: Props & { canAct: boolean }) {
  const d = session.data as QuizData;
  const mine = api.me ? d.answers[api.me] : undefined;
  const reveal = d.phase === 'reveal';
  return (
    <Panel>
      {d.item.tag && (
        <Text variant="tiny" color={MUTED}>
          {d.item.tag}
        </Text>
      )}
      <Animated.View key={d.item.prompt} entering={ZoomIn.springify()}>
        {d.item.big ? (
          <RNText style={{ fontSize: 44, textAlign: 'center' }}>{d.item.prompt}</RNText>
        ) : (
          <Text variant="h3" color={palette.moon} center>
            {d.item.prompt}
          </Text>
        )}
      </Animated.View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, width: '100%', maxWidth: 560 }}>
        {d.item.options.map((o, i) => {
          const picked = mine?.i === i;
          const right = reveal && i === d.item.correct;
          const wrong = reveal && picked && !right;
          const bg = right ? palette.mint : wrong ? palette.danger : picked ? palette.sky : palette.night3;
          return (
            <Pressable
              key={o}
              disabled={!canAct || !!mine || reveal}
              onPress={() => {
                haptic();
                api.act({ type: 'answer', i });
              }}
              accessibilityRole="button"
              accessibilityLabel={o}
              style={({ pressed }) => ({
                flexGrow: 1,
                flexBasis: '45%',
                minHeight: 46,
                paddingHorizontal: 10,
                paddingVertical: 8,
                borderRadius: radius.md,
                borderWidth: 2,
                borderColor: palette.ink,
                backgroundColor: bg,
                justifyContent: 'center',
                boxShadow: pressed ? undefined : `3px 3px 0px ${palette.ink}`,
                transform: [{ translateY: pressed ? 2 : 0 }],
                opacity: reveal && !right && !picked ? 0.55 : 1,
              })}
            >
              <Text variant="bodyBold" color={right || wrong || picked ? palette.ink : palette.moon} center>
                {'ABCD'[i]}. {o}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {reveal && d.first && <Hint>⚡ ¡{nameOf(people, d.first)} fue más rápido!</Hint>}
      {!reveal && mine && <Hint>¡Listo! Esperando a los demás… ⏳</Hint>}
    </Panel>
  );
}

function PptPanel({ api, session, people }: Props) {
  const d = session.data as PptData;
  const inMatch = api.me === d.a || api.me === d.b;
  const myChoice = api.me ? d.choices[api.me] : undefined;
  const score = (
    <Text variant="bodyBold" color={palette.moon} center>
      {nameOf(people, d.a)} <Text variant="h3" color={palette.sunshine}>{d.wins[d.a] ?? 0}</Text> – <Text variant="h3" color={palette.sunshine}>{d.wins[d.b] ?? 0}</Text> {nameOf(people, d.b)}
    </Text>
  );
  if (d.phase === 'reveal' && d.last)
    return (
      <Panel>
        {score}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
          <Animated.View entering={ZoomIn.springify().delay(50)}>
            <RNText style={{ fontSize: 56 }}>{RPS[d.last.a]}</RNText>
          </Animated.View>
          <Text variant="h2" color={palette.moon}>
            VS
          </Text>
          <Animated.View entering={ZoomIn.springify().delay(150)}>
            <RNText style={{ fontSize: 56, transform: [{ scaleX: -1 }] }}>{RPS[d.last.b]}</RNText>
          </Animated.View>
        </View>
        <Text variant="h3" color={palette.sunshine}>
          {d.last.w ? `¡Punto para ${nameOf(people, d.last.w)}!` : '¡Empate! 🤝'}
        </Text>
      </Panel>
    );
  if (d.phase === 'matchEnd') {
    const w = [d.a, d.b].find((p) => (d.wins[p] ?? 0) >= d.firstTo);
    return (
      <Panel>
        <Text variant="h3" color={palette.sunshine}>
          🏆 ¡{nameOf(people, w)} gana el duelo!
        </Text>
        {score}
      </Panel>
    );
  }
  return (
    <Panel>
      {score}
      {inMatch && !api.readOnly ? (
        myChoice ? (
          <Hint>Elegiste {RPS[myChoice]} · esperando al rival… 🤫</Hint>
        ) : (
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {(Object.keys(RPS) as RpsChoice[]).map((c) => (
              <Pressable
                key={c}
                onPress={() => {
                  haptic();
                  api.act({ type: 'choose', c });
                }}
                accessibilityRole="button"
                accessibilityLabel={c}
                style={({ pressed }) => ({ width: 74, height: 74, borderRadius: 37, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', boxShadow: pressed ? undefined : `3px 3px 0px ${palette.ink}`, transform: [{ scale: pressed ? 0.92 : 1 }] })}
              >
                <RNText style={{ fontSize: 38 }}>{RPS[c]}</RNText>
              </Pressable>
            ))}
          </View>
        )
      ) : (
        <Hint>👀 Mira el duelo… ¡pronto te toca!</Hint>
      )}
    </Panel>
  );
}

const WHEEL_COLORS = [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.grape, palette.sunshine, palette.lime];

function Wheel({ order, angle, spinning, people, size }: { order: string[]; angle: number; spinning: boolean; people: PeopleMap; size: number }) {
  const rot = useSharedValue(angle % 360);
  useEffect(() => {
    if (spinning) {
      rot.value = angle % 360 - 360 * 5;
      rot.value = withTiming(angle % 360, { duration: 3000, easing: Easing.out(Easing.cubic) });
    } else rot.value = angle % 360;
  }, [angle, spinning, rot]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${rot.value}deg` }] }));
  const n = Math.max(1, order.length);
  const r = size / 2;
  return (
    <View style={{ width: size, height: size + 12, alignItems: 'center' }}>
      <Text style={{ fontSize: 22, lineHeight: 24, zIndex: 2 }}>🔻</Text>
      <Animated.View style={[{ width: size, height: size, borderRadius: r, borderWidth: 3, borderColor: palette.ink, backgroundColor: palette.night3, marginTop: -8 }, style]}>
        {order.map((p, i) => {
          const a = ((i + 0.5) / n) * Math.PI * 2 - Math.PI / 2;
          const x = r + Math.cos(a) * r * 0.62 - 17;
          const y = r + Math.sin(a) * r * 0.62 - 17;
          return (
            <View key={p} style={{ position: 'absolute', left: x, top: y, width: 34, height: 34, borderRadius: 17, backgroundColor: WHEEL_COLORS[i % WHEEL_COLORS.length], borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={30} />
            </View>
          );
        })}
        <View style={{ position: 'absolute', left: r - 14, top: r - 14, width: 28, height: 28, borderRadius: 14, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink }} />
      </Animated.View>
    </View>
  );
}

function RuletaPanel({ api, session, people, width, canAct }: Props & { canAct: boolean }) {
  const d = session.data as RuletaData;
  const isTarget = api.me === d.target;
  const size = Math.min(150, width * 0.36);
  return (
    <Panel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
        <Wheel order={d.order} angle={d.angle} spinning={d.phase === 'spinning'} people={people} size={size} />
        <View style={{ gap: 8, alignItems: 'center', maxWidth: 360, flexShrink: 1 }}>
          {d.phase === 'idle' && (canAct ? <Button label="¡Girar la ruleta! 🎡" variant="sunshine" onPress={() => { haptic(); api.act({ type: 'spin' }); }} /> : <Hint>Esperando que alguien gire… 🎡</Hint>)}
          {d.phase === 'spinning' && <Hint>Girando… ¿a quién le tocará? 🤭</Hint>}
          {(d.phase === 'doing' || d.phase === 'rating') && d.challenge && (
            <Animated.View entering={ZoomIn.springify()} style={{ alignItems: 'center', gap: 6 }}>
              <Text variant="tiny" color={palette.sunshine}>
                🎯 RETO PARA {nameOf(people, d.target).toUpperCase()}
              </Text>
              <StickerCard bg={palette.cream} rotate={1}>
                <Text variant="bodyBold" color={palette.ink} center>
                  {d.challenge}
                </Text>
              </StickerCard>
            </Animated.View>
          )}
          {d.phase === 'doing' && (isTarget || api.isHost) && !api.readOnly && <Button label="¡Listo! ✅" size="sm" variant="mint" onPress={() => api.act({ type: 'done' })} />}
          {d.phase === 'rating' &&
            (canAct && !isTarget ? (
              api.me && d.ratings[api.me] ? (
                <Hint>¡Gracias por votar! ⭐</Hint>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {[1, 2, 3].map((n) => (
                    <Button key={n} label={'⭐'.repeat(n)} size="sm" variant="secondary" onPress={() => api.act({ type: 'rate', stars: n })} />
                  ))}
                </View>
              )
            ) : (
              <Hint>Tus amigos están votando… ⭐</Hint>
            ))}
        </View>
      </View>
    </Panel>
  );
}

function GameOver({ api, session, people, width }: Props) {
  const sorted = [...session.players].sort((a, b) => (session.scores[b] ?? 0) - (session.scores[a] ?? 0));
  const [h, setH] = useState(0);
  const iWon = !!api.me && session.winners.includes(api.me);
  return (
    <View onLayout={(e) => setH(e.nativeEvent.layout.height)}>
      <Panel>
        <Animated.View entering={ZoomIn.springify()}>
          <RNText style={{ fontSize: 46 }}>{iWon ? '🥳' : '🏆'}</RNText>
        </Animated.View>
        <Text variant="h2" color={palette.sunshine} center>
          {session.winners.length === 0 ? '¡Buen juego, pandilla!' : iWon ? '¡Ganaste! 🎉' : `¡Ganó ${session.winners.map((w) => nameOf(people, w)).join(' y ')}!`}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
          {sorted.map((p, i) => (
            <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: i === 0 ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}>
              <Text variant="small">{['🥇', '🥈', '🥉'][i] ?? '🎈'}</Text>
              <Avatar uri={people[p]?.avatarUrl} name={people[p]?.name ?? p} size={24} />
              <Text variant="small" color={i === 0 ? palette.ink : palette.moon}>
                {nameOf(people, p)} · {session.scores[p] ?? 0}
              </Text>
            </View>
          ))}
        </View>
        {api.isHost ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button label="Jugar otra vez 🔁" size="sm" variant="primary" onPress={api.restart} />
            <Button label="Terminar" size="sm" variant="secondary" onPress={api.end} />
          </View>
        ) : (
          <Hint>Esperando a {nameOf(people, session.host)}… ⏳</Hint>
        )}
      </Panel>
      {h > 0 && <Confetti key={session.sid} width={width - 24} height={h} />}
    </View>
  );
}
