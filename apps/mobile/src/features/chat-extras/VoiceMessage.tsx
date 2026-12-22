/**
 * Voice note bubble: play/pause, progress (tap to jump), duration and speed 1× → 1,5× → 2× → 2,5×.
 * The player is created only when you press play (a chat can have many audios), and only one plays at a time.
 */
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { Pause, Play } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';

import { Text, useToast } from '@/components/ui';
import { get } from '@/lib/api';
import type { Message } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

export const SPEEDS = [1, 1.5, 2, 2.5] as const;
let speedPref: number = 1;
let playing: AudioPlayer | null = null;

/** Seconds until the signed link expires (`?exp=` in the URL). */
const secondsLeft = (url: string) => {
  const exp = Number(/[?&]exp=(\d+)/.exec(url)?.[1] ?? 0);
  return exp - Date.now() / 1000;
};

/**
 * What to give the player: a fresh link if the one in the message is about to expire (messages stay loaded for
 * hours) and, on the phone, the file downloaded to the cache (plays at once, offline next time, no streaming issues).
 */
async function playableUri(m: Message): Promise<string> {
  const mediaId = m.meta?.mediaId;
  let url = m.meta?.mediaUrl ?? '';
  if (!mediaId) return url;
  if (Platform.OS !== 'web') {
    const { File, Paths } = await import('expo-file-system');
    const file = new File(Paths.cache, `voice-${mediaId}.m4a`);
    if (file.exists && file.size > 0) return file.uri;
    if (!url || secondsLeft(url) < 120) url = (await get<{ url: string }>(`/v1/rooms/${m.roomId}/media/${mediaId}`)).url;
    const done = await File.downloadFileAsync(url, file, { idempotent: true });
    return done.uri;
  }
  if (!url || secondsLeft(url) < 120) url = (await get<{ url: string }>(`/v1/rooms/${m.roomId}/media/${mediaId}`)).url;
  return url;
}

export const clock = (sec: number) => {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Fixed "waveform" from the message id: looks like a voice note without decoding the audio. */
function bars(seed: string, n = 28) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return Array.from({ length: n }, (_, i) => {
    h = (h * 1103515245 + 12345) >>> 0;
    const base = 0.35 + ((h >>> 8) % 100) / 160;
    return Math.min(1, base * (0.75 + 0.25 * Math.sin(i / 2.2)));
  });
}

export function VoiceMessage({ message: m, mine }: { message: Message; mine: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const url = m.meta?.mediaUrl ?? null;
  const player = useAudioPlayer(null, { updateInterval: 200 });
  const status = useAudioPlayerStatus(player);
  const loaded = useRef(false);
  const toast = useToast();
  const [preparing, setPreparing] = useState(false);
  const [speed, setSpeed] = useState(speedPref);
  const [width, setWidth] = useState(1);
  const total = status.duration > 0 ? status.duration : (m.meta?.audioDurationMs ?? 0) / 1000;
  const pos = status.currentTime ?? 0;
  const progress = total > 0 ? Math.min(1, pos / total) : 0;
  const fg = mine ? c.onPrimary : c.text;
  const [wave] = useState(() => bars(m.id));

  useEffect(() => {
    if (status.didJustFinish) {
      player.pause();
      player.seekTo(0).catch(() => {});
    }
  }, [status.didJustFinish, player]);

  useEffect(
    () => () => {
      if (playing === player) playing = null;
    },
    [player],
  );

  // the file could not be played: let them try again (fresh link + new download)
  useEffect(() => {
    if (!status.error) return;
    loaded.current = false;
    toast.error('No se pudo reproducir el audio', 'Revisa tu conexión y vuelve a intentarlo');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status.error]);

  const toggle = async () => {
    if (!url || preparing) return;
    if (status.playing) return player.pause();
    if (playing && playing !== player) {
      try {
        playing.pause();
      } catch {
        /* released */
      }
    }
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' }).catch(() => {});
    if (!loaded.current) {
      setPreparing(true);
      const uri = await playableUri(m).catch(() => null);
      setPreparing(false);
      if (!uri) {
        toast.error('No se pudo cargar el audio', 'Revisa tu conexión y vuelve a intentarlo');
        return;
      }
      player.replace({ uri });
      loaded.current = true;
    }
    player.setPlaybackRate(speed, 'high');
    playing = player;
    player.play();
  };

  const cycleSpeed = () => {
    const next = SPEEDS[(SPEEDS.indexOf(speed as (typeof SPEEDS)[number]) + 1) % SPEEDS.length]!;
    speedPref = next;
    setSpeed(next);
    if (loaded.current) player.setPlaybackRate(next, 'high');
  };

  const seek = (x: number) => {
    if (!loaded.current || total <= 0) return;
    player.seekTo(Math.max(0, Math.min(total, (x / width) * total))).catch(() => {});
  };

  const Icon = status.playing ? Pause : Play;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 6, width: 250 }}>
      <Pressable
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={status.playing ? 'Pausar audio' : 'Escuchar audio'}
        style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: mine ? palette.cream : palette.tangerine, borderWidth: 2, borderColor: palette.ink, transform: [{ scale: pressed ? 0.92 : 1 }] })}
      >
        {preparing || (status.isBuffering && status.playing) ? <ActivityIndicator size="small" color={palette.ink} /> : <Icon size={18} color={palette.ink} fill={palette.ink} />}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <Pressable
          onLayout={(e: LayoutChangeEvent) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
          onPress={(e) => seek(e.nativeEvent.locationX)}
          accessibilityRole="adjustable"
          accessibilityLabel="Avance del audio"
          accessibilityValue={{ min: 0, max: Math.round(total), now: Math.round(pos) }}
          style={{ height: 26, flexDirection: 'row', alignItems: 'center', gap: 2 }}
        >
          {wave.map((h, i) => (
            <View key={i} style={{ flex: 1, height: `${Math.round(h * 100)}%`, borderRadius: 2, backgroundColor: fg, opacity: i / wave.length <= progress ? 1 : 0.35 }} />
          ))}
        </Pressable>
        <Text variant="tiny" color={fg}>
          {status.playing || pos > 0 ? clock(pos) : clock(total)}
        </Text>
      </View>
      <Pressable
        onPress={cycleSpeed}
        accessibilityRole="button"
        accessibilityLabel={`Velocidad ${speed} por. Toca para cambiar`}
        style={({ pressed }) => ({ minWidth: 44, paddingHorizontal: 6, height: 26, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: speed === 1 ? 'transparent' : palette.sunshine, borderWidth: 2, borderColor: mine ? palette.cream : c.border, opacity: pressed ? 0.7 : 1 })}
      >
        <Text variant="tiny" color={speed === 1 ? fg : palette.ink}>
          {String(speed).replace('.', ',')}×
        </Text>
      </Pressable>
    </View>
  );
}
