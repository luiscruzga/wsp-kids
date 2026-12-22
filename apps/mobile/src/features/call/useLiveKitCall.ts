import { ConnectionState, Room, RoomEvent, ScreenSharePresets, Track, type LocalVideoTrack, type Participant } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { setupLiveKit, startAudio, stopAudio } from './livekit-setup';

export interface CallState {
  status: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'ended' | 'error';
  participants: Participant[];
  speaking: Set<string>;
  micOn: boolean;
  camOn: boolean;
  /** Am I sharing my screen? */
  screenOn: boolean;
  error: string | null;
}

/**
 * Web: getDisplayMedia (desktop browsers). Android: MediaProjection through LiveKit's foreground service
 * (app.json: enableScreenShareService + FOREGROUND_SERVICE_MEDIA_PROJECTION); Android shows its own consent dialog.
 * iOS would need a Broadcast Extension, not shipped.
 */
export const SCREEN_SHARE_SUPPORTED =
  Platform.OS === 'android' ||
  (Platform.OS === 'web' && typeof navigator !== 'undefined' && !!navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

export type ScreenShareResult = 'started' | 'stopped' | 'cancelled' | 'unsupported' | 'error';

function screenShareFailure(e: unknown): ScreenShareResult {
  const name = (e as { name?: string })?.name;
  const msg = String((e as { message?: string })?.message ?? '').toLowerCase();
  // Android throws a generic Error when the kid dismisses the system "start recording" dialog
  if (name === 'NotAllowedError' || name === 'AbortError' || /denied|cancel|permission/.test(msg)) return 'cancelled';
  if (name === 'NotSupportedError' || name === 'TypeError') return 'unsupported';
  return 'error';
}

/** Thin hook over livekit-client's Room shared by Android (react-native-webrtc globals) and web. */
export function useLiveKitCall(opts: { url?: string; token?: string; video: boolean; hidden: boolean }) {
  const { url, token, video, hidden } = opts;
  const roomRef = useRef<Room | null>(null);
  /** The same room as `roomRef`, as state so render can read it (the compiler doesn't allow reading refs while rendering). */
  const [currentRoom, setCurrentRoom] = useState<Room | null>(null);
  const audioEls = useRef<HTMLMediaElement[]>([]);
  const [, bump] = useState(0);
  const [state, setState] = useState<CallState>({ status: 'idle', participants: [], speaking: new Set(), micOn: !hidden, camOn: video && !hidden, screenOn: false, error: null });

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const list: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    setState((s) => ({
      ...s,
      participants: hidden ? list.filter((p) => p !== room.localParticipant) : list,
      // the browser's own "Stop sharing" button unpublishes the track: keep the UI in sync
      screenOn: !hidden && room.localParticipant.isScreenShareEnabled,
    }));
    bump((n) => n + 1);
  }, [hidden, bump]);

  useEffect(() => {
    if (!url || !token) return;
    setupLiveKit();
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    setCurrentRoom(room);
    let cancelled = false;

    room
      .on(RoomEvent.ParticipantConnected, refresh)
      .on(RoomEvent.ParticipantDisconnected, refresh)
      .on(RoomEvent.TrackSubscribed, (track) => {
        if (Platform.OS === 'web' && track.kind === Track.Kind.Audio) {
          const el = track.attach();
          el.style.display = 'none';
          document.body.appendChild(el);
          audioEls.current.push(el);
        }
        refresh();
      })
      .on(RoomEvent.TrackUnsubscribed, (track) => {
        track.detach().forEach((el) => el.remove());
        refresh();
      })
      .on(RoomEvent.LocalTrackPublished, refresh)
      .on(RoomEvent.LocalTrackUnpublished, refresh)
      .on(RoomEvent.TrackMuted, refresh)
      .on(RoomEvent.TrackUnmuted, refresh)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => setState((s) => ({ ...s, speaking: new Set(speakers.map((p) => p.identity)) })))
      .on(RoomEvent.ConnectionStateChanged, (cs) => {
        setState((s) => ({ ...s, status: cs === ConnectionState.Connected ? 'connected' : cs === ConnectionState.Reconnecting ? 'reconnecting' : cs === ConnectionState.Disconnected ? 'ended' : 'connecting' }));
      });

    (async () => {
      try {
        setState((s) => ({ ...s, status: 'connecting' }));
        await startAudio();
        await room.connect(url, token);
        if (cancelled) return;
        if (!hidden) {
          await room.localParticipant.setMicrophoneEnabled(true);
          if (video) await room.localParticipant.setCameraEnabled(true);
        }
        refresh();
      } catch (e) {
        const message = (e as Error).message;
        setState((s) => ({ ...s, status: 'error', error: message }));
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
      audioEls.current.forEach((el) => el.remove());
      audioEls.current = [];
      stopAudio();
      roomRef.current = null;
      setCurrentRoom(null);
    };
  }, [url, token, video, hidden, refresh]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || hidden) return;
    const next = !room.localParticipant.isMicrophoneEnabled;
    await room.localParticipant.setMicrophoneEnabled(next);
    setState((s) => ({ ...s, micOn: next }));
  }, [hidden]);

  const toggleCam = useCallback(async () => {
    const room = roomRef.current;
    if (!room || hidden) return;
    const next = !room.localParticipant.isCameraEnabled;
    await room.localParticipant.setCameraEnabled(next);
    setState((s) => ({ ...s, camOn: next }));
    refresh();
  }, [hidden, refresh]);

  const toggleScreen = useCallback(async (): Promise<ScreenShareResult> => {
    const room = roomRef.current;
    if (!room || hidden) return 'error';
    const next = !room.localParticipant.isScreenShareEnabled;
    if (next && !SCREEN_SHARE_SUPPORTED) return 'unsupported';
    const failed = await room.localParticipant
      .setScreenShareEnabled(
        next,
        { audio: true, contentHint: 'motion', resolution: ScreenSharePresets.h1080fps30.resolution, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include' },
        { screenShareEncoding: ScreenSharePresets.h720fps30.encoding },
      )
      .then(
        () => null,
        (e: unknown) => ({ e }),
      );
    refresh();
    if (failed) return screenShareFailure(failed.e);
    return next ? 'started' : 'stopped';
  }, [hidden, refresh]);

  const hangup = useCallback(async () => {
    await roomRef.current?.disconnect();
    setState((s) => ({ ...s, status: 'ended' }));
  }, []);

  return { ...state, room: currentRoom, toggleMic, toggleCam, toggleScreen, hangup };
}

export function screenPublication(p: Participant) {
  const pub = p.getTrackPublication(Track.Source.ScreenShare);
  return pub && pub.track && !pub.isMuted ? pub : null;
}

/** Local camera track (for the web filter processor). */
export function localCameraTrack(room: Room | null): LocalVideoTrack | undefined {
  const t = room?.localParticipant.getTrackPublication(Track.Source.Camera)?.track;
  return t && t.kind === Track.Kind.Video ? (t as LocalVideoTrack) : undefined;
}

export function cameraPublication(p: Participant) {
  const pub = p.getTrackPublication(Track.Source.Camera);
  return pub && pub.track && !pub.isMuted ? pub : null;
}
