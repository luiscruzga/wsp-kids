import { router, useLocalSearchParams } from 'expo-router';
import { EyeOff, Gamepad2, ImageUp, Maximize2, MicOff, Mic, Minimize2, MonitorUp, PhoneOff, Sparkles, Users, Video, VideoOff, X } from 'lucide-react-native';
import { useEffect, useState, type ComponentType } from 'react';
import { Platform, Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, EmptyState, PandiLoader, Text, useToast } from '@/components/ui';
import { useKidBlocks } from '@/features/blocks/useKidBlocks';
import { FiltersPanel } from '@/features/call/filters/FiltersPanel';
import { useVideoFilters } from '@/features/call/filters/useVideoFilters';
import { GameHud } from '@/features/call/games/ui/GameHud';
import { GamePicker } from '@/features/call/games/ui/GamePicker';
import { isStageGame, StageGame } from '@/features/call/games/ui/StageGame';
import { TileGameLayer } from '@/features/call/games/ui/TileGameLayer';
import type { PeopleMap } from '@/features/call/games/ui/common';
import { presentIds, useCallGame } from '@/features/call/games/useCallGame';
import { isObserverId } from '@/features/call/games/util';
import { fitGrid, participantMeta } from '@/features/call/layout';
import { TileOverlay } from '@/features/call/overlays/TileOverlay';
import { useOverlays } from '@/features/call/overlays/useOverlays';
import { ScreenStage, type ScreenShareItem } from '@/features/call/ScreenStage';
import { cameraPublication, localCameraTrack, SCREEN_SHARE_SUPPORTED, screenPublication, useLiveKitCall } from '@/features/call/useLiveKitCall';
import { VideoTile } from '@/features/call/VideoTile';
import { useQuickShare } from '@/features/quick-share/QuickShareProvider';
import { useHomeworkGate } from '@/features/school/HomeworkGate';
import { post, useMe, useRoom } from '@/hooks/queries';
import { ApiError, errorMessage } from '@/lib/api';
import type { CallToken } from '@/lib/api-types';
import { palette, radius } from '@/theme/tokens';

const MUTED = '#A49DBB';

/**
 * Voice/video call. Kids: /app/call/<roomId>?kind=video[&callId=]
 * Parents (incognito listen): /app/call/<roomId>?listen=<callId> → hidden participant, no mic/cam.
 * Extras: filters (web face/color/background + animated frames everywhere), mini-games synced over
 * LiveKit data, screen sharing (web) and a "share a capture" shortcut.
 */
/** Token to listen (parent), join a call or start one. Outside the component: the compiler doesn't support branches inside try. */
function requestCallToken(id: string, kind: 'voice' | 'video', callId?: string, listen?: string) {
  if (listen) return post<CallToken>(`/v1/parent/calls/${listen}/listen`);
  if (callId) return post<CallToken>(`/v1/calls/${callId}/join`);
  return post<CallToken>(`/v1/rooms/${id}/calls`, { kind });
}

export default function CallScreen() {
  // games=1: opened from a chat "¡Juguemos!" card → show the games picker as soon as the call connects (games=dibujo: on "Dibuja y adivina")
  const { id, kind = 'voice', callId, listen, games } = useLocalSearchParams<{ id: string; kind?: 'voice' | 'video'; callId?: string; listen?: string; games?: string }>();
  const insets = useSafeAreaInsets();
  const me = useMe();
  const room = useRoom(listen ? undefined : id);
  const toast = useToast();
  const quickShare = useQuickShare();
  const [token, setToken] = useState<CallToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const hidden = !!listen;

  const [panel, setPanel] = useState<'filters' | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const homework = useHomeworkGate();
  const [area, setArea] = useState({ w: 0, h: 0 });
  const [width, setWidth] = useState(0);
  const [stageId, setStageId] = useState<string | null>(null);
  const [stageExpanded, setStageExpanded] = useState(false);
  /** When a board game/trivia and a screen share are both on: which one is on the stage. */
  const [stageView, setStageView] = useState<'game' | 'screen'>('game');
  /** During a game: the game takes the whole screen ('game') or the faces come back ('faces'). */
  const [focus, setFocus] = useState<'game' | 'faces'>('game');
  /** Small faces strip over a full-screen board game. */
  const [miniFaces, setMiniFaces] = useState(true);
  const [webFull, setWebFull] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const t = await requestCallToken(id, kind, callId, listen);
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
  const { games: gamesPaused } = useKidBlocks();
  const [autoPicker, setAutoPicker] = useState((games === '1' || games === 'dibujo') && !listen);
  useEffect(() => {
    if (gamesPaused) setAutoPicker(false);
    else if (autoPicker && call.status === 'connected') {
      setAutoPicker(false);
      setPickerOpen(true);
    }
  }, [autoPicker, call.status, gamesPaused]);
  const callGame = useCallGame(call.room, hidden);
  // games paused by the kid's adults: they stay in the call and just see the faces
  const game = gamesPaused ? { ...callGame, session: null } : callGame;
  const gameSid = game.session?.sid;
  // every new game opens full screen
  useEffect(() => {
    if (gameSid) setFocus('game');
  }, [gameSid]);
  // browser full screen (web): follow the real state (Esc leaves it)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const on = () => setWebFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggleWebFull = () => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    else document.documentElement.requestFullscreen?.().catch(() => {});
  };
  const overlays = useOverlays(call.room, hidden);
  const filters = useVideoFilters(video && !hidden ? localCameraTrack(call.room) : undefined);
  const settings = me.data?.settings;
  const canVideo = settings?.canVideo !== false || !!room.data?.family; // family calls ignore the kid's call settings

  const leave = async () => {
    await call.hangup();
    if (token && !hidden) post(`/v1/calls/${token.call.id}/leave`).catch(() => {});
    router.canGoBack() ? router.back() : router.replace(hidden ? '/app/parent' : `/app/chats/${id}`);
  };

  const toggleScreen = async () => {
    if (!SCREEN_SHARE_SUPPORTED) {
      toast.show({ title: Platform.OS === 'web' ? 'Tu navegador no permite compartir pantalla 😕' : 'Compartir pantalla no está disponible en este equipo 😕', message: Platform.OS === 'web' ? 'Prueba desde un computador con Chrome, Edge o Firefox.' : undefined, tone: 'info' });
      return;
    }
    const r = await call.toggleScreen();
    if (r === 'started') toast.show({ title: '¡Estás compartiendo tu pantalla! 📺', message: Platform.OS === 'android' ? 'Abre tu juego: tus amigos verán lo que juegas. Vuelve a Pandi para dejar de compartir.' : 'Tus amigos ven lo que juegas.', tone: 'success' });
    else if (r === 'unsupported') toast.show({ title: Platform.OS === 'web' ? 'Tu navegador no permite compartir pantalla 😕' : 'Este celular no permite compartir pantalla 😕', tone: 'info' });
    else if (r === 'error') toast.error('No se pudo compartir la pantalla', 'Inténtalo otra vez.');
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

  const people = call.participants.filter((p) => !isObserverId(p.identity));
  const peopleMap: PeopleMap = {};
  for (const p of people) {
    const meta = participantMeta(p);
    const local = p === call.room?.localParticipant;
    peopleMap[p.identity] = { name: meta.displayName ?? p.name ?? p.identity, avatarUrl: meta.avatarUrl ?? (local ? me.data?.avatarUrl : null), local };
  }
  const present = presentIds(call.room, hidden);
  const presentCount = present.length;
  const myId = !hidden ? call.room?.localParticipant.identity : undefined;
  const seatOrder = [...present.filter((p) => p === myId), ...present.filter((p) => p !== myId).sort()];
  const names = Object.fromEntries(Object.entries(peopleMap).map(([k, v]) => [k, v.name]));
  const stageGame = isStageGame(game.session) ? game.session : null;

  // Remote screen shares go on the stage (your own share isn't mirrored back to you).
  const shares: ScreenShareItem[] = people
    .filter((p) => p !== call.room?.localParticipant)
    .flatMap((p) => {
      const pub = screenPublication(p);
      return pub ? [{ participant: p, publication: pub, name: peopleMap[p.identity]?.name ?? p.identity }] : [];
    });
  const stageActive = shares.length > 0 ? (shares.find((s) => s.participant.identity === stageId)?.participant.identity ?? shares[0].participant.identity) : null;
  const gameOn = !!game.session;
  const facesView = gameOn && focus === 'faces';
  /** Full-screen game: no header, compact controls. */
  const immersive = gameOn && !facesView;
  const showGame = !!stageGame && !facesView && (!stageActive || stageView === 'game');
  const showScreen = !!stageActive && !showGame && !facesView;
  const expanded = stageExpanded && showScreen;

  const narrow = width < 640;
  const strip = showGame || showScreen;
  const showTiles = !(showGame && immersive && !miniFaces);
  const aspect = !video ? 1.4 : area.w > area.h ? 4 / 3 : 3 / 4;
  // while someone shares: small strip (a bit bigger during a game so forehead cards still fit)
  const stripW = game.session && !stageGame ? (narrow ? 128 : 176) : showGame ? (narrow ? 64 : 96) : narrow ? 92 : 132;
  const grid = strip
    ? { cols: people.length, w: stripW, h: stripW / (video ? 3 / 4 : 1.4) }
    : fitGrid(Math.max(1, people.length), area.w, area.h, aspect, 10);
  const compact = grid.w < 230;

  const onArea = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    if (Math.abs(w - area.w) > 2 || Math.abs(h - area.h) > 2) setArea({ w, h });
  };

  const tiles = people.map((p, i) => {
    const pub = cameraPublication(p);
    const local = p === call.room?.localParticipant;
    const speaking = call.speaking.has(p.identity);
    const info = peopleMap[p.identity];
    return (
      <Animated.View
        key={p.identity}
        entering={ZoomIn.delay(i * 60).springify()}
        style={{
          width: grid.w,
          height: grid.h,
          borderRadius: strip ? radius.lg : radius.xl,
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
            <Avatar uri={info?.avatarUrl} name={info?.name} size={strip ? 44 : Math.min(96, Math.max(48, grid.w * 0.32))} ring={speaking ? palette.mint : undefined} />
          </Animated.View>
        )}
        <TileOverlay id={overlays.overlays[p.identity] ?? 'none'} />
        {game.session && !stageGame && !facesView && <TileGameLayer api={game} session={game.session} pid={p.identity} presentPlayers={presentCount} compact={compact} />}
        <View style={{ position: 'absolute', left: 8, bottom: 8, maxWidth: grid.w - 16, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, backgroundColor: 'rgba(0,0,0,0.55)' }}>
          <Text variant={strip ? 'tiny' : 'small'} color="#fff" numberOfLines={1}>
            {local ? 'Tú' : info?.name} {!p.isMicrophoneEnabled ? '🔇' : ''}
            {screenPublication(p) ? ' 📺' : ''}
          </Text>
        </View>
      </Animated.View>
    );
  });

  const btnSize = narrow ? 52 : 62;

  return (
    <View style={{ flex: 1, backgroundColor: palette.night, paddingTop: insets.top, paddingBottom: insets.bottom }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {!expanded && !immersive && (
        <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 140 }}>
            <Text variant="h2" color={palette.moon} numberOfLines={1}>
              {room.data?.name ?? 'Llamada'}
            </Text>
            <Text variant="small" color={MUTED}>
              {call.status === 'reconnecting' ? 'Reconectando…' : `${people.length} en la llamada · ${video ? 'video' : 'voz'}`}
            </Text>
          </View>
          {call.screenOn && (
            <Pressable
              onPress={toggleScreen}
              accessibilityRole="button"
              accessibilityLabel="Dejar de compartir pantalla"
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: palette.danger, borderWidth: 2, borderColor: palette.ink, boxShadow: pressed ? undefined : '2px 2px 0px #000' })}
            >
              <X size={14} color="#fff" strokeWidth={3} />
              <Text variant="tiny" color="#fff">
                DEJAR DE COMPARTIR
              </Text>
            </Pressable>
          )}
          {hidden && (
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: palette.grape, borderWidth: 2, borderColor: palette.ink }}>
              <EyeOff size={14} color="#fff" />
              <Text variant="tiny" color="#fff">
                INCÓGNITO · SOLO ESCUCHAS
              </Text>
            </View>
          )}
        </View>
      )}

      {game.session && !stageGame && !expanded && !facesView && <GameHud api={game} session={game.session} people={peopleMap} width={width} />}

      {facesView && (
        <Pressable
          onPress={() => setFocus('game')}
          accessibilityRole="button"
          accessibilityLabel="Volver al juego"
          style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderRadius: radius.pill, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: palette.ink, boxShadow: pressed ? '1px 1px 0px #000' : '3px 3px 0px #000', transform: [{ translateY: pressed ? 2 : 0 }] })}
        >
          <Gamepad2 size={18} color={palette.ink} />
          <Text variant="bodyBold" color={palette.ink}>
            Volver al juego
          </Text>
        </Pressable>
      )}

      <View style={{ flex: 1, padding: expanded ? 0 : immersive ? 8 : 12, gap: immersive ? 6 : 10 }}>
        {stageGame && stageActive && !facesView && (
          <View style={{ flexDirection: 'row', gap: 6, alignSelf: 'center' }}>
            {(['game', 'screen'] as const).map((v) => (
              <Pressable
                key={v}
                onPress={() => setStageView(v)}
                accessibilityRole="tab"
                accessibilityState={{ selected: stageView === v }}
                style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: stageView === v ? palette.sunshine : palette.night3, borderWidth: 2, borderColor: palette.ink }}
              >
                <Text variant="tiny" color={stageView === v ? palette.ink : palette.moon}>
                  {v === 'game' ? '🎲 Ver el juego' : '📺 Ver la pantalla'}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
        {showGame && stageGame && (
          <View style={{ flex: 1 }}>
            <StageGame api={game} session={stageGame} people={peopleMap} width={width} />
          </View>
        )}
        {showScreen && (
          <View style={{ flex: 1 }}>
            <ScreenStage items={shares} activeId={stageActive} onSelect={setStageId} expanded={expanded} onToggleExpand={() => setStageExpanded((v) => !v)} />
          </View>
        )}
        {!expanded &&
          showTiles &&
          (strip ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, flexGrow: 1, justifyContent: 'center' }}>
              {tiles}
            </ScrollView>
          ) : (
            <View style={{ flex: 1 }} onLayout={onArea}>
              <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center', alignContent: 'center' }}>
                {people.length === 0 ? (
                  <Text color={MUTED} center>
                    Esperando a que alguien se una…
                  </Text>
                ) : (
                  tiles
                )}
              </View>
            </View>
          ))}
      </View>

      {panel === 'filters' && !hidden && !expanded && !immersive && (
        <FiltersPanel
          onClose={() => setPanel(null)}
          supported={filters.supported}
          full={filters.full}
          sel={filters.sel}
          loading={filters.loading}
          onChoose={filters.choose}
          overlay={(call.room && overlays.overlays[call.room.localParticipant.identity]) || 'none'}
          onOverlay={overlays.setMine}
          camOn={call.camOn}
        />
      )}

      {immersive && !expanded && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 10, paddingTop: 4, paddingBottom: 8 }}>
          <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 3, gap: 3, borderRadius: radius.pill, backgroundColor: palette.night3, borderWidth: 2, borderColor: palette.ink }}>
            {(
              [
                ['game', '🎲 Juego'],
                ['faces', '👥 Caras'],
              ] as const
            ).map(([v, label]) => (
              <Pressable
                key={v}
                onPress={() => setFocus(v)}
                accessibilityRole="tab"
                accessibilityState={{ selected: focus === v }}
                style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: radius.pill, backgroundColor: focus === v ? palette.sunshine : 'transparent' }}
              >
                <Text variant="tiny" color={focus === v ? palette.ink : palette.moon}>
                  {label}
                </Text>
              </Pressable>
            ))}
          </View>
          {showGame && <MiniBtn onPress={() => setMiniFaces((v) => !v)} label={miniFaces ? 'Ocultar caras pequeñas' : 'Mostrar caras pequeñas'} icon={Users} bg={miniFaces ? '#3B3752' : palette.sky} />}
          {!hidden && <MiniBtn onPress={call.toggleMic} label={call.micOn ? 'Silenciar micrófono' : 'Activar micrófono'} icon={call.micOn ? Mic : MicOff} bg={call.micOn ? '#3B3752' : palette.sunshine} dark={!call.micOn} />}
          {Platform.OS === 'web' && <MiniBtn onPress={toggleWebFull} label={webFull ? 'Salir de pantalla completa' : 'Pantalla completa'} icon={webFull ? Minimize2 : Maximize2} bg="#3B3752" />}
          <MiniBtn onPress={leave} label="Colgar" icon={PhoneOff} bg={palette.danger} />
        </View>
      )}

      {!expanded && !immersive && (
        <View style={{ flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: narrow ? 10 : 16, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 14 }}>
          {!hidden && (
            <CallBtn onPress={call.toggleMic} label={call.micOn ? 'Micrófono' : 'Silenciado'} bg={call.micOn ? '#3B3752' : palette.sunshine} size={btnSize} icon={call.micOn ? Mic : MicOff} dark={!call.micOn} />
          )}
          {!hidden && video && (
            <CallBtn onPress={call.toggleCam} label={call.camOn ? 'Cámara' : 'Sin cámara'} bg={call.camOn ? '#3B3752' : palette.sunshine} size={btnSize} icon={call.camOn ? Video : VideoOff} dark={!call.camOn} />
          )}
          {!hidden && video && (
            <CallBtn onPress={() => setPanel(panel === 'filters' ? null : 'filters')} label="Filtros" bg={panel === 'filters' ? palette.bubblegum : '#3B3752'} size={btnSize} icon={Sparkles} dark={panel === 'filters'} />
          )}
          {!hidden && !gamesPaused && (
            <CallBtn
              onPress={() => (game.session ? toast.show({ title: 'Ya hay un juego en curso 🎲', message: game.isHost ? 'Termínalo para elegir otro.' : 'Espera a que termine o únete.', tone: 'info' }) : void homework.guard(() => setPickerOpen(true), 'un juego en la llamada'))}
              label="Juegos"
              bg={game.session ? palette.grape : '#3B3752'}
              size={btnSize}
              icon={Gamepad2}
            />
          )}
          {!hidden && canVideo && (
            <CallBtn onPress={toggleScreen} label={call.screenOn ? 'Dejar' : 'Pantalla'} bg={call.screenOn ? palette.danger : '#3B3752'} size={btnSize} icon={MonitorUp} faded={!SCREEN_SHARE_SUPPORTED} />
          )}
          {!hidden && settings?.canImages !== false && <CallBtn onPress={() => quickShare.open({ roomId: id })} label="Captura" bg="#3B3752" size={btnSize} icon={ImageUp} />}
          <CallBtn onPress={leave} label="Colgar" bg={palette.danger} size={btnSize} icon={PhoneOff} />
        </View>
      )}

      {homework.element}
      {!hidden && (
        <GamePicker
          visible={pickerOpen}
          initial={games === 'dibujo' ? 'dibujo' : undefined}
          onClose={() => setPickerOpen(false)}
          players={presentCount}
          video={video}
          seatOrder={seatOrder}
          names={names}
          onPick={(g, opts) => {
            const ok = game.start(g, opts);
            if (ok) setPickerOpen(false);
            else toast.error('No se pudo empezar el juego', 'Inténtalo otra vez.');
            return ok;
          }}
        />
      )}
    </View>
  );
}

/** Small round button for the compact controls of a full-screen game. */
function MiniBtn({ icon: Icon, onPress, label, bg, dark }: { icon: ComponentType<{ size?: number; color?: string }>; onPress: () => void; label: string; bg: string; dark?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, backgroundColor: bg, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.9 : 1 }], boxShadow: '2px 2px 0px #000' })}
    >
      <Icon size={18} color={dark ? palette.ink : '#fff'} />
    </Pressable>
  );
}

function CallBtn({
  icon: Icon,
  onPress,
  label,
  bg,
  size,
  dark,
  faded,
}: {
  icon: ComponentType<{ size?: number; color?: string }>;
  onPress: () => void;
  label: string;
  bg: string;
  size: number;
  dark?: boolean;
  faded?: boolean;
}) {
  return (
    <View style={{ alignItems: 'center', gap: 4, width: size + 10, opacity: faded ? 0.55 : 1 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        style={({ pressed }) => ({ width: size, height: size, borderRadius: size / 2, backgroundColor: bg, borderWidth: 2, borderColor: palette.ink, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.9 : 1 }], boxShadow: '3px 3px 0px #000' })}
      >
        <Icon size={Math.round(size * 0.4)} color={dark ? palette.ink : '#fff'} />
      </Pressable>
      <Text variant="tiny" color={MUTED} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
