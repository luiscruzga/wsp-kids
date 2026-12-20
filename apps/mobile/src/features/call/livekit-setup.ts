import { AudioSession, registerGlobals } from '@livekit/react-native';

let registered = false;

/** Native WebRTC globals for livekit-client + audio routing (speaker for calls). */
export function setupLiveKit() {
  if (registered) return;
  registerGlobals();
  registered = true;
}

export const startAudio = () => AudioSession.startAudioSession();
export const stopAudio = () => AudioSession.stopAudioSession();
