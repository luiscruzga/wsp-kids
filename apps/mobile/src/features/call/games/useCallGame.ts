/**
 * Call mini-games over LiveKit data messages (topic `pandi-game`, reliable).
 * Live arena games ("Fiesta en vivo") also use `pandi-rt`: small binary packets sent unreliable
 * (frames, joystick), exposed raw through `api.rt` and decoded by `ui/FiestaStage.tsx`.
 * The protocol (host authority, per-recipient views, late-join sync, host takeover) lives in
 * `net.ts`; this hook only plugs a LiveKit room into it and drives the host clock.
 */
import { RoomEvent, type RemoteParticipant, type Room } from 'livekit-client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useActivity } from '@/features/presence/activity';
import { trackPlay } from '@/features/progress/track';

import { GameNet, type GameTransport } from './net';
import { GAMES } from './registry';
import type { GameId, GameSession, GameWire } from './types';
import { isObserverId, utf8Decode, utf8Encode } from './util';

export const GAME_TOPIC = 'pandi-game';
export const RT_TOPIC = 'pandi-rt';

export interface RtChannel {
  /** Lossy by default (frames and inputs are resent all the time). Hidden observers never send. */
  send: (bytes: Uint8Array<ArrayBuffer>, opts?: { to?: string[]; reliable?: boolean }) => void;
  /** Raw packets of the live topic with the sender's identity. Returns the unsubscribe. */
  subscribe: (fn: (from: string, bytes: Uint8Array) => void) => () => void;
}
const TICK_MS = 250;

export interface CallGameApi {
  session: GameSession | null;
  me: string | null;
  isHost: boolean;
  /** Hidden observers: they see the public view but can't act. */
  readOnly: boolean;
  isPlayer: boolean;
  /** Host clock estimate (ms), for timers. */
  hostNow: () => number;
  /** False when the game couldn't start (bad options). */
  start: (game: GameId, opts?: unknown) => boolean;
  act: (a: { type: string } & Record<string, unknown>) => void;
  end: () => void;
  restart: () => void;
  /** The host can replay with the same options. */
  canRestart: boolean;
  join: () => void;
  /** Fast lane for live arena games. */
  rt: RtChannel;
}

export function presentIds(room: Room | null, hidden: boolean): string[] {
  if (!room) return [];
  const ids = Array.from(room.remoteParticipants.values()).map((p) => p.identity);
  if (!hidden) ids.push(room.localParticipant.identity);
  return ids.filter((id) => id && !isObserverId(id));
}

function roomTransport(room: Room, hidden: boolean): GameTransport {
  return {
    get me() {
      return hidden ? null : room.localParticipant.identity || null;
    },
    present: () => presentIds(room, hidden),
    send: (wire: GameWire, to?: string[]) => {
      if (hidden) return;
      room.localParticipant.publishData(utf8Encode(JSON.stringify(wire)), { reliable: true, topic: GAME_TOPIC, destinationIdentities: to }).catch(() => {});
    },
  };
}

export function useCallGame(room: Room | null, hidden: boolean): CallGameApi {
  const [session, setSession] = useState<GameSession | null>(null);
  const net = useMemo(() => (room ? new GameNet(roomTransport(room, hidden), setSession) : null), [room, hidden]);
  const me = room && !hidden ? room.localParticipant.identity || null : null;
  const rtListeners = useRef(new Set<(from: string, bytes: Uint8Array) => void>());
  const rt = useMemo<RtChannel>(
    () => ({
      send: (bytes, opts) => {
        if (!room || hidden || room.state !== 'connected') return;
        room.localParticipant.publishData(bytes, { reliable: !!opts?.reliable, topic: RT_TOPIC, destinationIdentities: opts?.to }).catch(() => {});
      },
      subscribe: (fn) => {
        rtListeners.current.add(fn);
        return () => {
          rtListeners.current.delete(fn);
        };
      },
    }),
    [room, hidden],
  );

  useEffect(() => {
    if (!room || !net) return;
    const onData = (payload: Uint8Array, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
      if (topic === RT_TOPIC && participant) {
        for (const fn of rtListeners.current) fn(participant.identity, payload);
        return;
      }
      if (topic !== GAME_TOPIC || !participant) return;
      let wire: GameWire;
      try {
        wire = JSON.parse(utf8Decode(payload));
      } catch {
        return;
      }
      if (wire && typeof wire === 'object') net.receive(participant.identity, wire);
    };
    const onLeft = (p: RemoteParticipant) => net.participantLeft(p.identity);
    const onJoined = (p: RemoteParticipant) => net.participantJoined(p.identity);
    const onConnected = () => net.connected();

    room.on(RoomEvent.DataReceived, onData).on(RoomEvent.ParticipantDisconnected, onLeft).on(RoomEvent.ParticipantConnected, onJoined).on(RoomEvent.Connected, onConnected);
    if (room.state === 'connected') net.connected();
    return () => {
      room.off(RoomEvent.DataReceived, onData).off(RoomEvent.ParticipantDisconnected, onLeft).off(RoomEvent.ParticipantConnected, onJoined).off(RoomEvent.Connected, onConnected);
      setSession(null);
    };
  }, [room, net]);

  // Friends see "📞 En videollamada · 🎮 <juego>" while a mini-game is running.
  useActivity(session && !hidden ? { kind: 'playing', label: GAMES[session.game]?.title ?? null } : null);

  // Progress: each player reports a finished game once (XP, "gana juegos en videollamada" challenges).
  const tracked = useRef(new Set<string>());
  useEffect(() => {
    if (!session?.over || !me || !session.players.includes(me) || tracked.current.has(session.sid)) return;
    tracked.current.add(session.sid);
    // live arena games count as party games, under the arcade game's own id
    const rtId = session.game === 'fiesta' ? (session.data as { rt?: unknown }).rt : null;
    trackPlay({
      kind: typeof rtId === 'string' ? 'party' : 'call',
      gameId: typeof rtId === 'string' ? rtId : session.game,
      score: session.scores[me],
      won: session.winners.includes(me),
      durationSec: Math.round((Date.now() - session.startedAt) / 1000),
    });
  }, [session, me]);

  // Host loop: timers (CPU seats, reveals…) + heartbeat.
  const isHost = !!session && !!me && session.host === me;
  useEffect(() => {
    if (!isHost || !net) return;
    const id = setInterval(() => net.tick(), TICK_MS);
    return () => clearInterval(id);
  }, [isHost, net]);

  const start = useCallback((game: GameId, opts?: unknown) => net?.start(game, opts) ?? false, [net]);
  const act = useCallback((a: { type: string } & Record<string, unknown>) => net?.act(a), [net]);
  const end = useCallback(() => net?.end(), [net]);
  const restart = useCallback(() => net?.restart(), [net]);
  const join = useCallback(() => net?.act({ type: 'sys:join' }), [net]);
  const hostNow = useCallback(() => net?.hostNow() ?? Date.now(), [net]);

  return {
    session,
    me,
    isHost,
    readOnly: hidden,
    isPlayer: !!session && !!me && session.players.includes(me),
    hostNow,
    start,
    act,
    end,
    restart,
    canRestart: isHost && !!net?.canRestart(session),
    join,
    rt,
  };
}
