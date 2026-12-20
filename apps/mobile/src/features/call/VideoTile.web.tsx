import type { Participant, TrackPublication } from 'livekit-client';
import { useEffect, useRef } from 'react';
import type { ViewStyle } from 'react-native';

export function VideoTile({ publication, mirror, style, fit = 'cover' }: { participant: Participant; publication: TrackPublication; mirror?: boolean; style?: ViewStyle; fit?: 'cover' | 'contain' }) {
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
      style={{ width: '100%', height: '100%', objectFit: fit, transform: mirror ? 'scaleX(-1)' : undefined, ...(style as object) }}
    />
  );
}
