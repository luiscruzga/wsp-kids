import { VideoTrack } from '@livekit/react-native';
import type { Participant, TrackPublication } from 'livekit-client';
import { Track } from 'livekit-client';
import type { ComponentProps } from 'react';
import type { ViewStyle } from 'react-native';

type TrackRef = ComponentProps<typeof VideoTrack>['trackRef'];

export function VideoTile({
  participant,
  publication,
  mirror,
  style,
  fit = 'cover',
}: {
  participant: Participant;
  publication: TrackPublication;
  mirror?: boolean;
  style?: ViewStyle;
  fit?: 'cover' | 'contain';
}) {
  const source = publication.source === Track.Source.ScreenShare ? Track.Source.ScreenShare : Track.Source.Camera;
  const trackRef = { participant, publication, source } as unknown as TrackRef;
  return <VideoTrack trackRef={trackRef} style={style} objectFit={fit} mirror={mirror} />;
}
