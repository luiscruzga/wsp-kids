/** Live camera preview with the filter applied (studio "Probar con mi cámara"). Web: the canvas/WebGL engine. */
import { createLocalVideoTrack, type LocalVideoTrack } from 'livekit-client';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import type { FilterSelection } from './catalog';
import { createVideoFilterEngine } from './engine';

export function CameraPreview({ sel, size }: { sel: FilterSelection; size: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [track, setTrack] = useState<LocalVideoTrack | null>(null);
  const [failed, setFailed] = useState(false);
  const [engine] = useState(() => createVideoFilterEngine());

  useEffect(() => {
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
    const el = ref.current;
    if (!track || !el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  useEffect(() => {
    if (track) engine.apply(track, sel).catch(() => {});
  }, [engine, track, sel]);

  return (
    <View style={{ width: size, height: size, borderRadius: 24, overflow: 'hidden', borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.night, alignItems: 'center', justifyContent: 'center' }}>
      {failed ? (
        <Text variant="small" color={palette.moon} center style={{ padding: 16 }}>
          No pudimos abrir la cámara 📷 Revisa el permiso del navegador.
        </Text>
      ) : (
        <>
          {!track && <ActivityIndicator color={palette.sunshine} style={{ position: 'absolute' }} />}
          <video ref={ref} autoPlay playsInline muted style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scaleX(-1)' }} />
        </>
      )}
    </View>
  );
}
