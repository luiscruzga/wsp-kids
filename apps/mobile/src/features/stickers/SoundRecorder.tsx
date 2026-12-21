import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { Mic, Square } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, Easing, cancelAnimation } from 'react-native-reanimated';

import { Button, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

export const MAX_CLIP_MS = 5000;

/** AAC in MP4 on Android/iOS (playable everywhere, also by parents on web); WebM/Opus on web. Mono and small. */
const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  sampleRate: 22050,
  bitRate: 48000,
  android: { ...RecordingPresets.HIGH_QUALITY.android, outputFormat: 'mpeg4', audioEncoder: 'aac', extension: '.m4a' },
  web: { mimeType: 'audio/webm', bitsPerSecond: 48000 },
};

export interface Clip {
  uri: string;
  durationMs: number;
}

/** Record up to 5 s. Mounted only while the kid is on the "Grabar" option. */
export function SoundRecorder({ onClip }: { onClip: (c: Clip | null) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const recorder = useAudioRecorder(OPTIONS);
  const [recording, setRecording] = useState(false);
  const started = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progress = useSharedValue(0);
  const bar = useAnimatedStyle(() => ({ width: `${progress.value * 100}%` }));

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const stop = async () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    cancelAnimation(progress);
    try {
      await recorder.stop();
    } catch {
      /* already stopped */
    }
    setRecording(false);
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    const ms = Math.min(MAX_CLIP_MS, Date.now() - started.current);
    if (recorder.uri && ms >= 300) onClip({ uri: recorder.uri, durationMs: ms });
    else toast.error('Muy cortito', 'Mantén la grabación al menos un segundo');
  };

  const start = async () => {
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) return toast.error('Sin micrófono', 'Pídele a un adulto que active el permiso del micrófono');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
      onClip(null);
      await recorder.prepareToRecordAsync();
      recorder.record({ forDuration: MAX_CLIP_MS / 1000 });
      started.current = Date.now();
      setRecording(true);
      progress.value = 0;
      progress.value = withTiming(1, { duration: MAX_CLIP_MS, easing: Easing.linear });
      timer.current = setTimeout(stop, MAX_CLIP_MS);
    } catch (e) {
      setRecording(false);
      toast.error('No pudimos grabar', (e as Error).message);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      <View style={{ height: 14, borderRadius: radius.pill, borderWidth: 2, borderColor: c.border, backgroundColor: c.surfaceAlt, overflow: 'hidden' }}>
        <Animated.View style={[{ height: '100%', backgroundColor: c.danger }, bar]} />
      </View>
      {recording ? <Button label="Listo" icon={Square} variant="danger" onPress={stop} full /> : <Button label="Grabar (máx. 5 segundos)" icon={Mic} variant="mint" onPress={start} full />}
      <Text variant="small" muted center>
        {recording ? '¡Grabando! Habla cerquita del celular 🎙️' : 'Graba una risa, un saludo o un ruido divertido.'}
      </Text>
    </View>
  );
}
