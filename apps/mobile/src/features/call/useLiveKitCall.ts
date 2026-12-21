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

/** Thin hook over livekit-client's Room shared by Android (react-native-webrtc globals) and web. */
export function useLiveKitCall(opts: { url?: string; token?: string; video: boolean; hidden: boolean }) {
  const roomRef = useRef<Room | null>(null);
  const audioEls = useRef<HTMLMediaElement[]>([]);
  const [, bump] = useState(0);
  const [state, setState] = useState<CallState>({ status: 'idle', participants: [], speaking: new Set(), micOn: !opts.hidden, camOn: opts.video && !opts.hidden, screenOn: false, error: null });

  const refresh = useCallback(() => {
    const room = roomRef.current;
    if (!room) return;
    const list: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    setState((s) => ({
      ...s,
      participants: opts.hidden ? list.filter((p) => p !== room.localParticipant) : list,
      // the browser's own "Stop sharing" button unpublishes the track: keep the UI in sync
      screenOn: !opts.hidden && room.localParticipant.isScreenShareEnabled,
    }));
    bump((n) => n + 1);
  }, [opts.hidden]);

  useEffect(() => {
    if (!opts.url || !opts.token) return;
    setupLiveKit();
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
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
        await room.connect(opts.url!, opts.token!);
        if (cancelled) return;
        if (!opts.hidden) {
          await room.localParticipant.setMicrophoneEnabled(true);
          if (opts.video) await room.localParticipant.setCameraEnabled(true);
        }
        refresh();
      } catch (e) {
        setState((s) => ({ ...s, status: 'error', error: (e as Error).message }));
      }
    })();

    return () => {
      cancelled = true;
      room.disconnect();
      audioEls.current.forEach((el) => el.remove());
      audioEls.current = [];
      stopAudio();
      roomRef.current = null;
    };
  }, [opts.url, opts.token, opts.video, opts.hidden, refresh]);

  const toggleMic = useCallback(async () => {
    const room = roomRef.current;
    if (!room || opts.hidden) return;
    const next = !room.localParticipant.isMicrophoneEnabled;
    await room.localParticipant.setMicrophoneEnabled(next);
    setState((s) => ({ ...s, micOn: next }));
  }, [opts.hidden]);

  const toggleCam = useCallback(async () => {
    const room = roomRef.current;
    if (!room || opts.hidden) return;
    const next = !room.localParticipant.isCameraEnabled;
    await room.localParticipant.setCameraEnabled(next);
    setState((s) => ({ ...s, camOn: next }));
    refresh();
  }, [opts.hidden, refresh]);

  const toggleScreen = useCallback(async (): Promise<ScreenShareResult> => {
    const room = roomRef.current;
    if (!room || opts.hidden) return 'error';
    const next = !room.localParticipant.isScreenShareEnabled;
    if (next && !SCREEN_SHARE_SUPPORTED) return 'unsupported';
    try {
      await room.localParticipant.setScreenShareEnabled(
        next,
        { audio: true, contentHint: 'motion', resolution: ScreenSharePresets.h1080fps30.resolution, selfBrowserSurface: 'exclude', surfaceSwitching: 'include', systemAudio: 'include' },
        { screenShareEncoding: ScreenSharePresets.h720fps30.encoding },
      );
      refresh();
      return next ? 'started' : 'stopped';
    } catch (e) {
      refresh();
      const name = (e as { name?: string })?.name;
      const msg = String((e as { message?: string })?.message ?? '').toLowerCase();
      // Android throws a generic Error when the kid dismisses the system "start recording" dialog
      if (name === 'NotAllowedError' || name === 'AbortError' || /denied|cancel|permission/.test(msg)) return 'cancelled';
      if (name === 'NotSupportedError' || name === 'TypeError') return 'unsupported';
      return 'error';
    }
  }, [opts.hidden, refresh]);

  const hangup = useCallback(async () => {
    await roomRef.current?.disconnect();
    setState((s) => ({ ...s, status: 'ended' }));
  }, []);

  return { ...state, room: roomRef.current, toggleMic, toggleCam, toggleScreen, hangup };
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
