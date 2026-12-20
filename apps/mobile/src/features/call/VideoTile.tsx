import { VideoTrack } from '@livekit/react-native';
import type { Participant, TrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';
import type { ViewStyle } from 'react-native';

export function VideoTile({ participant, publication, mirror, style }: { participant: Participant; publication: TrackPublication; mirror?: boolean; style?: ViewStyle }) {
  const trackRef = { participant, publication, source: Track.Source.Camera } as any;
  return <VideoTrack trackRef={trackRef} style={style} objectFit="cover" mirror={mirror} />;
}
