/**
 * "Fiesta en vivo" stage: an arcade arena game played live by the kids in the call.
 *
 * - Lobby (team games): pick your team, the organizer picks the team size and starts.
 * - Round: the host device runs the sim (`rt/host.ts`) and streams frames; everyone else
 *   (guests and hidden observers) interpolates them (`rt/guest.ts`). Seated kids send their
 *   joystick ~30 times per second. Same Scene components as the offline arena.
 * - Rounds, stars and the podium come from the session (`logic/fiesta.ts`).
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, ZoomIn } from 'react-native-reanimated';

import { Button, Chip, Text } from '@/components/ui';
import { ActionButton, Joystick, useKeyboardInputs, WORLD, type ArenaHud, type PlayerInput } from '@/features/arcade/engine/arena';
import { fx } from '@/features/arcade/fx';
import { PLAYER_COLORS, PLAYER_EMOJIS } from '@/features/arcade/players';
import { REALTIME_GAMES } from '@/features/arcade/realtime';
import type { PlayerProfile } from '@/features/arcade/types';
import { palette, radius } from '@/theme/tokens';
import { fiestaSeatOf, TEAM_SIZES, type FiestaData } from '../logic/fiesta';
import { decodeInput, RT_INPUT } from '../rt/codec';
import { GuestView, InputSender } from '../rt/guest';
import { HostRunner } from '../rt/host';
import { RT_GAMES } from '../rt/sims';
import type { GameSession } from '../types';
import type { CallGameApi } from '../useCallGame';
import { haptic, nameOf, type PeopleMap } from './common';

const MUTED = '#A49DBB';
const SIZE_LABEL: Record<string, string> = { '2': '2 contra 2', '3': '3 contra 3', '4': '4 contra 4', '3x2': '3 equipos' };
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function profilesOf(d: FiestaData, people: PeopleMap): PlayerProfile[] {
  const teams = RT_GAMES[d.rt]?.teams;
  return d.seats.map((s, i) => ({
    name: s.id ? (people[s.id]?.local ? 'Tú' : (people[s.id]?.name ?? 'Amigo')) : s.name,
    emoji: s.id ? PLAYER_EMOJIS[i % PLAYER_EMOJIS.length] : '🤖',
    color: teams && d.teams ? (teams[d.teams[i]]?.color ?? PLAYER_COLORS[i % PLAYER_COLORS.length]) : PLAYER_COLORS[i % PLAYER_COLORS.length],
    cpu: s.cpu,
  }));
}

export function FiestaStage({ api, session, people }: { api: CallGameApi; session: GameSession; people: PeopleMap }) {
  const d = session.data as FiestaData;
  const entry = RT_GAMES[d.rt];
  const game = REALTIME_GAMES[d.rt];
  const mySeat = fiestaSeatOf(d, api.me);
  const seated = !api.readOnly && mySeat >= 0 && !d.seats[mySeat].cpu;
  const freeSeat = d.seats.findIndex((s) => s.id === null);

  // end-of-game feedback
  const wasOver = useRef(session.over);
  useEffect(() => {
    if (session.over && !wasOver.current) {
      const won = !!api.me && session.winners.includes(api.me);
      if (won) fx.win();
      haptic(won ? 'success' : 'warning');
    }
    wasOver.current = session.over;
  }, [session.over, session.winners, api.me]);

  if (!entry || !game) return null;
  const profiles = profilesOf(d, people);

  return (
    <View style={{ flex: 1, gap: 8 }}>
      {d.phase === 'lobby' && !session.over ? (
        <Lobby api={api} session={session} people={people} profiles={profiles} />
      ) : (
        <Live key={d.run} api={api} session={session} people={people} profiles={profiles} mySeat={seated ? mySeat : -1} />
      )}
      {!session.over && !api.readOnly && !seated && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Text variant="small" color={MUTED}>
            👀 Estás mirando la partida
          </Text>
          {(freeSeat >= 0 || mySeat >= 0) && <Button label={mySeat >= 0 ? '🙋 Volver a mi lugar' : `🙋 Jugar en lugar de ${profiles[freeSeat].name}`} size="sm" variant="mint" onPress={api.join} />}
        </View>
      )}
    </View>
  );
}

// ───────────────────────── Lobby: teams ─────────────────────────

function Lobby({ api, session, people, profiles }: { api: CallGameApi; session: GameSession; people: PeopleMap; profiles: PlayerProfile[] }) {
  const d = session.data as FiestaData;
  const entry = RT_GAMES[d.rt];
  const teams = entry.teams ?? [];
  const mySeat = fiestaSeatOf(d, api.me);
  const myTeam = mySeat >= 0 && d.teams ? d.teams[mySeat] : -1;
  const kids = d.seats.filter((s) => s.id).length;
  const teamCount = d.teams ? new Set(d.teams).size : 0;
  return (
    <Animated.View entering={FadeIn} style={{ flex: 1, gap: 10, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.night2 }}>
      <Text variant="h3" color={palette.moon} center>
        Armen los equipos {entry.emoji}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {teams.slice(0, teamCount).map((t, ti) => {
          const members = d.seats.map((s, i) => ({ s, i })).filter(({ i }) => d.teams![i] === ti);
          const canMove = !api.readOnly && mySeat >= 0 && myTeam !== ti && members.some(({ s }) => s.id === null);
          return (
            <View key={ti} style={{ flexGrow: 1, flexBasis: 150, maxWidth: 260, gap: 6, padding: 10, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: t.color, boxShadow: `3px 3px 0px ${palette.ink}` }}>
              <Text variant="bodyBold" color={palette.ink} center>
                {t.emoji} {t.name}
              </Text>
              {members.map(({ s, i }) => (
                <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, opacity: s.id && s.cpu ? 0.6 : 1 }}>
                  <Text style={{ fontSize: 16, lineHeight: 20 }}>{profiles[i].emoji}</Text>
                  <Text variant="small" color={palette.ink} numberOfLines={1} style={{ flex: 1 }}>
                    {profiles[i].name}
                    {s.id && s.cpu ? ' · se fue' : ''}
                  </Text>
                </View>
              ))}
              {canMove && <Button label="Cambiarme aquí" size="sm" variant="secondary" onPress={() => api.act({ type: 'team', team: ti })} />}
              {myTeam === ti && (
                <Text variant="tiny" color={palette.ink} center>
                  ⭐ Tu equipo
                </Text>
              )}
            </View>
          );
        })}
      </View>
      {api.isHost ? (
        <View style={{ gap: 8, alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
            {TEAM_SIZES.filter((size) => (size === '3x2' ? kids <= 6 : true)).map((size) => (
              <Chip key={size} label={SIZE_LABEL[size]} selected={d.size === size} onPress={() => api.act({ type: 'size', size })} />
            ))}
          </View>
          <Text variant="tiny" color={MUTED} center>
            Los puestos libres los juega Pandi Bot 🤖. Para estar juntos, cámbiense al mismo equipo.
          </Text>
          <Button label="¡Empezar! 🎉" size="lg" variant="primary" onPress={() => api.act({ type: 'go' })} />
        </View>
      ) : (
        <Text variant="small" color={MUTED} center>
          {api.readOnly ? 'Están armando los equipos…' : `Elige tu equipo. ${nameOf(people, session.host)} da la partida ⏳`}
        </Text>
      )}
    </Animated.View>
  );
}

// ───────────────────────── Live round ─────────────────────────

/** Mounted once per round run (`key={d.run}`): the host runner / guest view live as long as it does. */
function Live({ api, session, people, profiles, mySeat }: { api: CallGameApi; session: GameSession; people: PeopleMap; profiles: PlayerProfile[]; mySeat: number }) {
  const reducedMotion = useReducedMotion();
  const d = session.data as FiestaData;
  const entry = RT_GAMES[d.rt];
  const game = REALTIME_GAMES[d.rt];
  const length = 2 + entry.slots * 5;
  const run = d.run;
  const isHost = api.isHost;
  const hostId = session.host;
  const playing = d.phase === 'play' && !session.over;
  const live = (d.phase === 'countdown' || d.phase === 'play') && !session.over;

  const frame = useSharedValue<number[]>(new Array(length).fill(0));
  const [hud, setHud] = useState<ArenaHud>(() => ({ scores: profiles.map(() => 0), timeLeft: 0 }));
  const [waiting, setWaiting] = useState(false);
  const bank = useRef<PlayerInput>({ x: 0, y: 0, action: false }).current;
  const readKeys = useKeyboardInputs(1);

  // session facts the loop reads without restarting
  const latest = useRef({ playing, seats: d.seats, mySeat, hostId });
  useEffect(() => {
    latest.current = { playing, seats: d.seats, mySeat, hostId };
  });

  useEffect(() => {
    if (!live) return;
    const { send, subscribe } = api.rt;
    let raf = 0;
    let alive = true;
    let lastHudKey = '';
    const pushHud = (raw: ArenaHud) => {
      // whole seconds (what the clock shows): tenths made every HUD packet re-render the stage
      const h = { ...raw, timeLeft: Math.ceil(raw.timeLeft) };
      const key = JSON.stringify(h);
      if (key === lastHudKey) return;
      lastHudKey = key;
      setHud(h);
    };
    const feedback = (events: { type: string; player?: number }[]) => {
      const me = latest.current.mySeat;
      for (const e of events) {
        if (e.player !== undefined && e.player !== me) continue;
        if (e.type === 'good') fx.good();
        else if (e.type === 'bad' || e.type === 'out') {
          fx.bad();
          haptic('warning');
        } else if (e.type === 'bump' && e.player === me) fx.bump();
      }
    };
    const myInput = (): PlayerInput => readKeys(0) ?? bank;

    let host: HostRunner | null = null;
    let guest: GuestView | null = null;
    let unsub: () => void;
    if (isHost) {
      const runner = new HostRunner({
        entry,
        players: profiles,
        seed: d.seed,
        difficulty: d.difficulty,
        teams: d.teams,
        key: run,
        speed: d.difficulty === 'facil' ? 0.85 : 1,
        send: (bytes) => send(bytes),
        onHud: pushHud,
        onEvents: feedback,
        onOver: (ranking, scores) => api.act({ type: 'rt:round', run, ranking, scores }),
      });
      host = runner;
      pushHud(runner.hud());
      unsub = subscribe((from, bytes) => {
        if (bytes[0] !== RT_INPUT) return;
        const seats = latest.current.seats;
        const seat = seats.findIndex((s) => s.id === from && !s.cpu);
        const inp = decodeInput(bytes);
        if (seat >= 0 && inp && inp.key === (run & 255)) runner.setInput(seat, inp.input, now(), inp.seq);
      });
    } else {
      const view = new GuestView(length, run);
      guest = view;
      unsub = subscribe((from, bytes) => {
        if (from !== latest.current.hostId) return;
        if (view.receive(bytes, now()) === 'hud' && view.hud) pushHud(view.hud);
      });
    }
    const sender = new InputSender(run);
    const out = new Array<number>(length).fill(0);
    let stalled = false;

    const loop = () => {
      if (!alive) return;
      const t = now();
      const cur = latest.current;
      if (host) {
        host.running = cur.playing;
        host.setSeats(cur.seats);
        if (cur.mySeat >= 0) host.setInput(cur.mySeat, { ...myInput() }, t);
        host.advance(t);
        frame.value = host.buf.slice();
      } else if (guest) {
        if (guest.sample(t, out)) frame.value = out.slice();
        feedback(guest.drainEvents());
        if (cur.mySeat >= 0 && cur.playing) {
          const pkt = sender.poll(myInput(), t);
          if (pkt) send(pkt, { to: [cur.hostId] });
        }
        const quiet = guest.silence(t) > 2000;
        if (quiet !== stalled) {
          stalled = quiet;
          setWaiting(quiet);
        }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      unsub();
    };
    // one runner per mount; the session facts that change come through `latest`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, isHost, run]);

  // countdown number from the host clock
  const [count, setCount] = useState(3);
  const startAt = d.phase === 'countdown' ? d.startAt : null;
  const { hostNow } = api;
  useEffect(() => {
    if (startAt === null) return;
    let last = -1;
    const tick = () => {
      const left = startAt - hostNow();
      const n = left > 600 ? Math.min(3, Math.ceil((left - 600) / 1000)) : 0;
      if (n !== last) {
        last = n;
        setCount(n);
        if (n === 0) fx.play('go');
        else fx.play('tick', { pitch: 1 + (3 - n) * 0.1 });
      }
    };
    tick();
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [startAt, hostNow]);

  // Layout: the square arena as big as it fits; controls under it (portrait) or at the sides (landscape).
  const [area, setArea] = useState({ w: 320, h: 420 });
  const canPlay = mySeat >= 0;
  const landscape = area.w > area.h * 1.15;
  const compact = Math.min(area.w, area.h) < 420;
  const stick = compact ? 100 : 120;
  const btn = compact ? 68 : 82;
  const hudH = 40;
  const ctrlH = canPlay ? stick + 10 : 0;
  const side = landscape ? Math.max(120, Math.min(area.h - hudH - 6, area.w - (canPlay ? 2 * (stick + 16) : 0))) : Math.max(120, Math.min(area.w, area.h - hudH - ctrlH - 8));
  const scale = side / WORLD;
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: (frame.value[0] ?? 0) * scale }, { translateY: (frame.value[1] ?? 0) * scale }] }));
  const Scene = game.Scene;
  const teams = entry.teams && d.teams ? entry.teams : null;
  const myColor = canPlay ? profiles[mySeat].color : palette.sunshine;

  const heads = teams ? teams.map((_, t) => d.teams!.indexOf(t)).filter((i) => i >= 0) : profiles.map((_, i) => i);
  const scoreboard = (
    <View style={{ height: hudH, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
      {heads.map((i) => {
        const mine = canPlay && (teams ? d.teams![i] === d.teams![mySeat] : i === mySeat);
        return (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.md, borderWidth: 2, borderColor: mine ? palette.cream : palette.ink, backgroundColor: profiles[i].color, flexShrink: 1 }}>
            <Text style={{ fontSize: profiles.length > 6 ? 11 : 14 }} numberOfLines={1}>
              {teams ? profiles.filter((_p, k) => d.teams![k] === d.teams![i]).map((p) => p.emoji).join('') : profiles[i].emoji}
            </Text>
            <Text variant="bodyBold" color={palette.ink}>
              {hud.scores[i] ?? 0}
            </Text>
            {d.rounds > 1 && d.tally[i] > 0 && (
              <Text variant="tiny" color={palette.ink}>
                {'★'.repeat(d.tally[i])}
              </Text>
            )}
          </View>
        );
      })}
      <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: playing && hud.timeLeft <= 10 ? palette.danger : palette.night3 }}>
        <Text variant="bodyBold" color={palette.moon}>
          ⏱ {Math.ceil(hud.timeLeft)}
        </Text>
      </View>
    </View>
  );

  const winner = d.roundWinner;
  const winnerLabel = winner === null ? '' : teams ? `${teams[d.teams![winner]].emoji} ${teams[d.teams![winner]].name}` : `${profiles[winner].emoji} ${profiles[winner].name}`;
  const iWonRound = winner !== null && canPlay && (teams ? d.teams![winner] === d.teams![mySeat] : winner === mySeat);

  const stage = (
    <View style={{ width: side, height: side, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, overflow: 'hidden', backgroundColor: palette.night3 }}>
      <Animated.View style={[{ width: side, height: side }, shake]}>
        <Scene frame={frame} players={profiles} scale={scale} hud={hud} reducedMotion={!!reducedMotion} />
      </Animated.View>
      {d.phase === 'countdown' && !session.over && (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,18,31,0.35)', gap: 2 }}>
          <Text variant="h3" color={palette.cream} center>
            {d.replay ? 'Se fue quien organizaba: ¡la ronda parte de nuevo!' : d.rounds > 1 ? `Ronda ${session.round} de ${d.rounds}` : '¿Listos?'}
          </Text>
          <Animated.View key={count} entering={reducedMotion ? FadeIn : ZoomIn.springify().damping(10).stiffness(220).mass(1)} exiting={FadeOut.duration(120)}>
            <Text style={{ fontSize: Math.min(100, side * 0.28), lineHeight: Math.min(118, side * 0.34), fontFamily: 'BricolageGrotesque_800ExtraBold', color: palette.sunshine }}>{count > 0 ? count : '¡YA!'}</Text>
          </Animated.View>
          {canPlay && (
            <Text variant="small" color={palette.cream} center>
              Eres {profiles[mySeat].emoji}
              {teams ? ` del ${teams[d.teams![mySeat]].name} ${teams[d.teams![mySeat]].emoji}` : ''}
              {Platform.OS === 'web' ? ' · WASD o flechas + Espacio' : ''}
            </Text>
          )}
        </View>
      )}
      {playing && waiting && !isHost && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, top: 8, alignItems: 'center' }}>
          <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream }}>
            <Text variant="small" color={palette.ink}>
              Esperando a {nameOf(people, hostId)}… 📶
            </Text>
          </View>
        </View>
      )}
      {d.phase === 'roundEnd' && !session.over && (
        <Animated.View entering={FadeIn} pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,18,31,0.45)', padding: 12 }}>
          <View style={{ alignItems: 'center', gap: 4, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: iWonRound ? palette.sunshine : palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
            <Text variant="h2" color={palette.ink} center>
              {iWonRound ? '¡Ronda para ti! 🎉' : `Ronda para ${winnerLabel}`}
            </Text>
            <Text variant="small" color={palette.ink} center>
              {session.round >= d.rounds ? 'Vamos al podio…' : 'Ya viene la siguiente…'}
            </Text>
          </View>
        </Animated.View>
      )}
      {session.over && <Podium api={api} session={session} people={people} profiles={profiles} />}
    </View>
  );

  const controls = canPlay && !session.over;
  const joystick = <Joystick size={stick} color={myColor} label="Control para moverte" onChange={(x, y) => ((bank.x = x), (bank.y = y))} />;
  const action = <ActionButton size={btn} color={myColor} emoji={entry.action.emoji} label={entry.action.label} onChange={(down) => (bank.action = down)} />;

  return (
    <View style={{ flex: 1, minHeight: 240 }} onLayout={(e) => setArea({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {landscape ? (
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
          {controls && <View style={{ width: stick + 8, alignItems: 'center' }}>{joystick}</View>}
          <View style={{ alignItems: 'center' }}>
            {scoreboard}
            {stage}
          </View>
          {controls && <View style={{ width: stick + 8, alignItems: 'center' }}>{action}</View>}
        </View>
      ) : (
        <View style={{ flex: 1, alignItems: 'center' }}>
          {scoreboard}
          {stage}
          {controls && (
            <View style={{ height: ctrlH, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, marginTop: 6 }}>
              {joystick}
              {action}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

function Podium({ api, session, people, profiles }: { api: CallGameApi; session: GameSession; people: PeopleMap; profiles: PlayerProfile[] }) {
  const d = session.data as FiestaData;
  const teams = RT_GAMES[d.rt].teams && d.teams ? RT_GAMES[d.rt].teams! : null;
  const iWon = !!api.me && session.winners.includes(api.me);
  const rows = (teams ? teams.map((t, ti) => ({ label: `${t.emoji} ${t.name}`, color: t.color, seat: d.teams!.indexOf(ti) })).filter((r) => r.seat >= 0) : profiles.map((p, i) => ({ label: `${p.emoji} ${p.name}`, color: p.color, seat: i })))
    .map((r) => ({ ...r, stars: d.tally[r.seat] ?? 0 }))
    .sort((a, b) => b.stars - a.stars);
  const top = rows[0]?.stars ?? 0;
  const leaders = rows.filter((r) => r.stars === top && top > 0);
  const title = !leaders.length ? 'Se terminó la partida' : iWon ? (teams ? '¡Ganó tu equipo! 🎉' : '¡Ganaste! 🎉') : leaders.length > 1 ? '¡Empate! 🤝' : `¡Ganó ${leaders[0].label}!`;
  return (
    <Animated.View entering={FadeIn} style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(20,18,31,0.55)', padding: 10 }}>
      <View style={{ maxWidth: 380, width: '100%', alignItems: 'center', gap: 8, padding: 14, borderRadius: radius.lg, borderWidth: 2, borderColor: palette.ink, backgroundColor: iWon ? palette.sunshine : palette.cream, boxShadow: `4px 4px 0px ${palette.ink}` }}>
        <Text variant="h2" color={palette.ink} center>
          {title}
        </Text>
        <View style={{ alignSelf: 'stretch', gap: 4 }}>
          {rows.map((r, k) => (
            <View key={r.seat} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, borderWidth: 2, borderColor: palette.ink, backgroundColor: r.color }}>
              <Text variant="bodyBold" color={palette.ink}>
                {k + 1}.
              </Text>
              <Text variant="small" color={palette.ink} numberOfLines={1} style={{ flex: 1 }}>
                {r.label}
              </Text>
              <Text variant="bodyBold" color={palette.ink}>
                {r.stars > 0 ? '★'.repeat(r.stars) : '–'}
              </Text>
            </View>
          ))}
        </View>
        {api.isHost ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
            {api.canRestart && <Button label="Otra vez 🔁" size="sm" variant="primary" onPress={api.restart} />}
            <Button label="Elegir otro juego" size="sm" variant="secondary" onPress={api.end} />
          </View>
        ) : (
          <Text variant="small" color={palette.ink} center>
            {api.readOnly ? 'Partida terminada.' : `Esperando a ${nameOf(people, session.host)}… ⏳`}
          </Text>
        )}
      </View>
    </Animated.View>
  );
}
