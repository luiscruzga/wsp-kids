/**
 * Native stub of the video filter engine. Android/iOS have no access to camera frames from JS
 * (react-native-webrtc), so face/color/background filters are web-only for now. Kids on native
 * still get the cross-platform animated frames (see ../overlays).
 */
import type { LocalVideoTrack } from 'livekit-client';

import type { FilterSelection } from './catalog';

export interface VideoFilterEngine {
  /** Can this platform process camera frames? */
  readonly supported: boolean;
  /** Applies the selection to the local camera track (loads models lazily). Rejects if loading fails. */
  apply(track: LocalVideoTrack | undefined, sel: FilterSelection): Promise<void>;
  dispose(): void;
}

export const VIDEO_FILTERS_SUPPORTED = false;

export function createVideoFilterEngine(): VideoFilterEngine {
  return { supported: false, apply: async () => {}, dispose: () => {} };
}
