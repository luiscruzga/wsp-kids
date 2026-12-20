import type { Participant, TrackPublication } from 'livekit-client';
import { useEffect, useRef } from 'react';
import type { ViewStyle } from 'react-native';

export function VideoTile({ publication, mirror, style }: { participant: Participant; publication: TrackPublication; mirror?: boolean; style?: ViewStyle }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const track = publication.track;
    const el = ref.current;
    if (!track || !el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [publication, publication.track]);
  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted
      style={{ width: '100%', height: '100%', objectFit: 'cover', transform: mirror ? 'scaleX(-1)' : undefined, ...(style as any) }}
    />
  );
}
