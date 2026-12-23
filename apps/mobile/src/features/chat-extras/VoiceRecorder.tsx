/**
 * Voice note recorder for the composer: tap the mic to start, then "Enviar" or the trash can. Max 2 minutes
 * (it sends itself when time runs out). AAC/m4a on Android, WebM/Opus on web: small and playable everywhere.
 */
import { RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, type RecordingOptions } from 'expo-audio';
import { SendHorizontal, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { IconButton, Text, useToast } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';
import { clock } from './VoiceMessage';

export const VOICE_MAX_MS = 120_000;

const OPTIONS: RecordingOptions = {
  ...RecordingPresets.HIGH_QUALITY,
  numberOfChannels: 1,
  sampleRate: 22050,
  bitRate: 48000,
  android: { ...RecordingPresets.HIGH_QUALITY.android, outputFormat: 'mpeg4', audioEncoder: 'aac', extension: '.m4a' },
  web: { mimeType: 'audio/webm', bitsPerSecond: 48000 },
};

export interface VoiceClip {
  uri: string;
  durationMs: number;
}

/** Mounted while recording; `onDone(null)` = cancelled. */
export function VoiceRecorder({ onDone, maxMs = VOICE_MAX_MS }: { onDone: (clip: VoiceClip | null) => void; /** comunicados: 30 s */ maxMs?: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const recorder = useAudioRecorder(OPTIONS);
  const started = useRef(0);
  const finished = useRef(false);
  const [ms, setMs] = useState(0);
  const pulse = useSharedValue(1);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.value }));

  const finish = async (send: boolean) => {
    if (finished.current) return;
    finished.current = true;
    const dur = Math.min(maxMs, Date.now() - started.current);
    try {
      await recorder.stop();
    } catch {
      /* already stopped */
    }
    await setAudioModeAsync({ allowsRecording: false }).catch(() => {});
    if (!send) return onDone(null);
    if (!recorder.uri || dur < 700) {
      toast.error('Muy cortito', 'Habla un poquito más 🎤');
      return onDone(null);
    }
    onDone({ uri: recorder.uri, durationMs: dur });
  };

  useEffect(() => {
    let tick: ReturnType<typeof setInterval> | null = null;
    (async () => {
      try {
        const perm = await requestRecordingPermissionsAsync();
        if (!perm.granted) {
          toast.error('Sin micrófono', 'Pídele a un adulto que active el permiso del micrófono');
          finished.current = true;
          return onDone(null);
        }
        await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true }).catch(() => {});
        await recorder.prepareToRecordAsync();
        recorder.record();
        started.current = Date.now();
        pulse.set(withRepeat(withTiming(0.2, { duration: 600 }), -1, true));
        tick = setInterval(() => {
          const t = Date.now() - started.current;
          setMs(t);
          if (t >= maxMs) finish(true);
        }, 250);
      } catch (e) {
        toast.error('No pudimos grabar', (e as Error).message);
        finished.current = true;
        onDone(null);
      }
    })();
    return () => {
      if (tick) clearInterval(tick);
      if (!finished.current) {
        finished.current = true;
        recorder.stop().catch(() => {});
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const left = maxMs - ms;
  return (
    <Animated.View entering={FadeIn.duration(150)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <IconButton icon={Trash2} label="Cancelar audio" variant="ghost" size={46} onPress={() => finish(false)} />
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingHorizontal: 14, borderWidth: 2, borderColor: c.border, borderRadius: radius.lg, backgroundColor: c.bg }} accessibilityLiveRegion="polite">
        <Animated.View style={[{ width: 12, height: 12, borderRadius: 6, backgroundColor: c.danger }, dot]} />
        <Text variant="bodyBold">{clock(ms / 1000)}</Text>
        <Text variant="small" muted style={{ flex: 1 }} numberOfLines={1}>
          {left <= 10_000 ? `Quedan ${Math.ceil(left / 1000)} s` : 'Grabando… 🎤'}
        </Text>
      </View>
      <IconButton icon={SendHorizontal} label="Enviar audio" variant="primary" size={46} onPress={() => finish(true)} />
    </Animated.View>
  );
}
