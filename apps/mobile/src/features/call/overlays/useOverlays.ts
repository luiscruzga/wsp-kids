/**
 * Shares each kid's chosen frame with everyone in the call.
 *
 * Primary channel: LiveKit participant attributes (`pandi.overlay`). That needs the token grant
 * `canUpdateOwnMetadata`, which our API doesn't give today, so we *also* broadcast a small data
 * message on `pandi-overlay` (and re-send it when someone joins). Receivers merge both.
 */
import { RoomEvent, type Participant, type RemoteParticipant, type Room } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';

import { utf8Decode, utf8Encode } from '../games/util';
import { isOverlayId, OVERLAY_ATTR, OVERLAY_TOPIC, type OverlayId } from './catalog';

export function useOverlays(room: Room | null, hidden: boolean) {
  const [map, setMap] = useState<Record<string, OverlayId>>({});
  const mineRef = useRef<OverlayId>('none');

  const broadcast = useCallback(
    (to?: string[]) => {
      if (!room || hidden) return;
      const msg = utf8Encode(JSON.stringify({ overlay: mineRef.current }));
      room.localParticipant.publishData(msg, { reliable: true, topic: OVERLAY_TOPIC, destinationIdentities: to }).catch(() => {});
    },
    [room, hidden],
  );

  useEffect(() => {
    if (!room) return;
    const fromAttrs = (p: Participant) => {
      const v = p.attributes?.[OVERLAY_ATTR];
      if (isOverlayId(v)) setMap((m) => (m[p.identity] === v ? m : { ...m, [p.identity]: v }));
    };
    room.remoteParticipants.forEach(fromAttrs);

    const onAttrs = (_changed: Record<string, string>, p: Participant) => fromAttrs(p);
    const onData = (payload: Uint8Array, p?: RemoteParticipant, _k?: unknown, topic?: string) => {
      if (topic !== OVERLAY_TOPIC || !p) return;
      try {
        const v = JSON.parse(utf8Decode(payload)).overlay;
        if (isOverlayId(v)) setMap((m) => (m[p.identity] === v ? m : { ...m, [p.identity]: v }));
      } catch {}
    };
    const onJoin = (p: RemoteParticipant) => {
      if (mineRef.current !== 'none') broadcast([p.identity]);
    };
    const onLeave = (p: RemoteParticipant) =>
      setMap((m) => {
        if (!(p.identity in m)) return m;
        const n = { ...m };
        delete n[p.identity];
        return n;
      });
    room.on(RoomEvent.ParticipantAttributesChanged, onAttrs).on(RoomEvent.DataReceived, onData).on(RoomEvent.ParticipantConnected, onJoin).on(RoomEvent.ParticipantDisconnected, onLeave);
    return () => {
      room.off(RoomEvent.ParticipantAttributesChanged, onAttrs).off(RoomEvent.DataReceived, onData).off(RoomEvent.ParticipantConnected, onJoin).off(RoomEvent.ParticipantDisconnected, onLeave);
    };
  }, [room, broadcast]);

  const setMine = useCallback(
    (id: OverlayId) => {
      if (!room || hidden) return;
      mineRef.current = id;
      setMap((m) => ({ ...m, [room.localParticipant.identity]: id }));
      broadcast();
      room.localParticipant.setAttributes({ [OVERLAY_ATTR]: id }).catch(() => {});
    },
    [room, hidden, broadcast],
  );

  return { overlays: map, setMine };
}
