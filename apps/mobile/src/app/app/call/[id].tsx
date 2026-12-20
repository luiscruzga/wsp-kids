import { router, useLocalSearchParams } from 'expo-router';
import { EyeOff, Mic, MicOff, PhoneOff, Video, VideoOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, EmptyState, PandiLoader, Text } from '@/components/ui';
import { cameraPublication, useLiveKitCall } from '@/features/call/useLiveKitCall';
import { VideoTile } from '@/features/call/VideoTile';
import { post, useMe, useRoom } from '@/hooks/queries';
import { ApiError, errorMessage } from '@/lib/api';
import type { CallToken } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';

/**
 * Voice/video call. Kids: /app/call/<roomId>?kind=video[&callId=]
 * Parents (incognito listen): /app/call/<roomId>?listen=<callId> → hidden participant, no mic/cam.
 */
export default function CallScreen() {
  const { id, kind = 'voice', callId, listen } = useLocalSearchParams<{ id: string; kind?: 'voice' | 'video'; callId?: string; listen?: string }>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const me = useMe();
  const room = useRoom(listen ? undefined : id);
  const [token, setToken] = useState<CallToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hidden = !!listen;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const t = listen
          ? await post<CallToken>(`/v1/parent/calls/${listen}/listen`)
          : callId
            ? await post<CallToken>(`/v1/calls/${callId}/join`)
            : await post<CallToken>(`/v1/rooms/${id}/calls`, { kind });
        if (alive) setToken(t);
      } catch (e) {
        if (alive) setError(e instanceof ApiError && e.code === 'disabled' ? 'Las llamadas aún no están configuradas en este servidor (falta LiveKit).' : errorMessage(e));
      }
    })();
    return () => {
      alive = false;
    };
  }, [id, kind, callId, listen]);

  const video = (token?.call.kind ?? kind) === 'video';
  const call = useLiveKitCall({ url: token?.url, token: token?.token, video, hidden });

  const leave = async () => {
    await call.hangup();
    if (token && !hidden) post(`/v1/calls/${token.call.id}/leave`).catch(() => {});
    router.canGoBack() ? router.back() : router.replace(hidden ? '/app/parent' : `/app/chats/${id}`);
  };

  if (error)
    return (
      <View style={{ flex: 1, backgroundColor: palette.night, justifyContent: 'center' }}>
        <EmptyState emoji="📵" title="No se pudo llamar" message={error} action={<Button label="Volver" onPress={() => (router.canGoBack() ? router.back() : router.replace('/app'))} />} />
      </View>
    );
  if (!token || call.status === 'connecting' || call.status === 'idle')
    return (
      <View style={{ flex: 1, backgroundColor: palette.night, alignItems: 'center', justifyContent: 'center' }}>
        <PandiLoader caption={false} />
        <Text variant="h3" color={palette.moon} style={{ marginTop: 16 }}>
          {hidden ? 'Entrando en modo incógnito…' : 'Llamando a la pandilla…'}
        </Text>
      </View>
    );

  const people = call.participants;
  const cols = people.length <= 1 ? 1 : width > 900 ? Math.min(3, people.length) : 2;
  const tileW = (Math.min(width, 1100) - 32 - (cols - 1) * 12) / cols;

  return (
    <View style={{ flex: 1, backgroundColor: palette.night, paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text variant="h2" color={palette.moon} numberOfLines={1}>
            {room.data?.name ?? 'Llamada'}
          </Text>
          <Text variant="small" color="#A49DBB">
            {call.status === 'reconnecting' ? 'Reconectando…' : `${people.length} en la llamada · ${video ? 'video' : 'voz'}`}
          </Text>
        </View>
        {hidden && (
          <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: palette.grape, borderWidth: 2, borderColor: palette.ink }}>
            <EyeOff size={14} color="#fff" />
            <Text variant="tiny" color="#fff">
              INCÓGNITO · SOLO ESCUCHAS
            </Text>
          </View>
        )}
      </View>
      <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16, justifyContent: 'center', alignContent: 'center' }}>
        {people.length === 0 && (
          <Text color="#A49DBB" center>
            Esperando a que alguien se una…
          </Text>
        )}
        {people.map((p, i) => {
          const pub = cameraPublication(p);
          const local = p === call.room?.localParticipant;
          const speaking = call.speaking.has(p.identity);
          let meta: { displayName?: string; avatarUrl?: string } = {};
          try {
            meta = p.metadata ? JSON.parse(p.metadata) : {};
          } catch {}
          const name = meta.displayName ?? p.name ?? p.identity;
          return (
            <Animated.View
              key={p.identity}
              entering={ZoomIn.delay(i * 60).springify()}
              style={{
                width: tileW,
                aspectRatio: video ? 3 / 4 : 1.4,
                maxHeight: 520,
                borderRadius: radius.xl,
                overflow: 'hidden',
                borderWidth: 3,
                borderColor: speaking ? palette.mint : '#3B3752',
                backgroundColor: palette.night3,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {video && pub ? (
                <VideoTile participant={p} publication={pub} mirror={local} style={{ width: '100%', height: '100%' }} />
              ) : (
                <Animated.View entering={FadeIn} style={{ alignItems: 'center', gap: 10, transform: [{ scale: speaking ? 1.08 : 1 }] }}>
                  <Avatar uri={meta.avatarUrl ?? (local ? me.data?.avatarUrl : null)} name={name} size={86} ring={speaking ? palette.mint : undefined} />
                </Animated.View>
              )}
              <View style={{ position: 'absolute', left: 10, bottom: 10, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.55)' }}>
                <Text variant="small" color="#fff">
                  {local ? 'Tú' : name} {!p.isMicrophoneEnabled ? '🔇' : ''}
                </Text>
              </View>
            </Animated.View>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 18, padding: 20 }}>
        {!hidden && (
          <CallBtn onPress={call.toggleMic} label={call.micOn ? 'Silenciar' : 'Activar micrófono'} bg={call.micOn ? '#3B3752' : palette.sunshine}>
            {call.micOn ? <Mic size={26} color="#fff" /> : <MicOff size={26} color={palette.ink} />}
          </CallBtn>
        )}
        {!hidden && video && (
          <CallBtn onPress={call.toggleCam} label={call.camOn ? 'Apagar cámara' : 'Encender cámara'} bg={call.camOn ? '#3B3752' : palette.sunshine}>
            {call.camOn ? <Video size={26} color="#fff" /> : <VideoOff size={26} color={palette.ink} />}
          </CallBtn>
        )}
        <CallBtn onPress={leave} label="Colgar" bg={palette.danger}>
          <PhoneOff size={26} color="#fff" />
        </CallBtn>
      </View>
    </View>
  );
}

function CallBtn({ children, onPress, label, bg }: { children: React.ReactNode; onPress: () => void; label: string; bg: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 66, height: 66, borderRadius: 33, backgroundColor: bg, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.9 : 1 }], boxShadow: `3px 3px 0px #000` })}
    >
      {children}
    </Pressable>
  );
}
