/** Live camera preview with the filter applied (studio "Probar con mi cámara"). Native: the Android frame processor. */
import { VideoView } from '@livekit/react-native';
import { createLocalVideoTrack, type LocalVideoTrack } from 'livekit-client';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { setupLiveKit } from '../livekit-setup';
import type { FilterSelection } from './catalog';
import { createVideoFilterEngine } from './engine';

export function CameraPreview({ sel, size }: { sel: FilterSelection; size: number }) {
  const [track, setTrack] = useState<LocalVideoTrack | null>(null);
  const [failed, setFailed] = useState(false);
  const [engine] = useState(() => createVideoFilterEngine());

  useEffect(() => {
    setupLiveKit();
    let alive = true;
    let made: LocalVideoTrack | null = null;
    createLocalVideoTrack({ facingMode: 'user', resolution: { width: 640, height: 480 } })
      .then((t) => {
        if (!alive) return t.stop();
        made = t;
        setTrack(t);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
      engine.dispose();
      made?.stop();
    };
  }, [engine]);

  useEffect(() => {
    if (track) engine.apply(track, sel).catch(() => {});
  }, [engine, track, sel]);

  return (
    <View style={{ width: size, height: size, borderRadius: 24, overflow: 'hidden', borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.night, alignItems: 'center', justifyContent: 'center' }}>
      {track ? (
        <VideoView videoTrack={track} mirror objectFit="cover" style={{ width: size, height: size }} />
      ) : failed ? (
        <Text variant="small" color={palette.moon} center style={{ padding: 16 }}>
          No pudimos abrir la cámara 📷 Revisa el permiso en los ajustes del celular.
        </Text>
      ) : (
        <ActivityIndicator color={palette.sunshine} />
      )}
    </View>
  );
}
