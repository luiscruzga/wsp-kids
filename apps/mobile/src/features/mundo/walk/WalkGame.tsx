/**
 * "Pasear y conquistar": walk around a world with your avatar and grab its stars against the
 * clock. Works for your own worlds and (given a serialized world) for a friend's.
 */
import { router, type Href } from 'expo-router';
import { ArrowLeft, DoorOpen, RotateCcw, ZoomIn as ZoomInIcon, ZoomOut } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import Animated, { FadeIn, ZoomIn, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, EmptyState, IconButton, Text } from '@/components/ui';
import { ActionButton, Joystick } from '@/features/arcade/engine/arena';
import { fx } from '@/features/arcade/fx';
import { DEFAULT_AVATAR, normalizeConfig } from '@/features/avatar3d/catalog';
import { useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import { useMyAvatar } from '@/hooks/queries';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

import { BLOCKS } from '../blocks';
import { deserialize } from '../logic';
import { MundoView } from '../MundoView';
import type { MundoScene } from '../scene';
import { formatRun } from './api';
import { WalkLayer } from './layer';

export interface WalkResult {
  timeMs: number;
  stars: number;
}

const bestKey = (id: string) => `mundo/best/${id}`;
const fmtTime = formatRun;

export function WalkGame({
  worldId,
  name,
  serialized,
  back,
  owner,
  record,
  conquered,
  serverBest,
  improved,
  next,
  onFinish,
  onRestart,
  arrivalFrom,
  onPortal,
  portalName,
}: {
  worldId: string;
  name: string;
  serialized: string;
  back: string;
  /** "de Mati": shown for friends' worlds. */ owner?: string;
  /** Who holds the flag right now. */ record?: {
    name: string;
    timeMs: number;
    mine?: boolean;
  } | null;
  /** Server verdict after a finished run (friends' worlds). */ conquered?: boolean;
  /** Shared worlds: the best time the server accepted (replaces the one kept on the phone). */ serverBest?: number | null;
  /** Server verdict: the run beat my best. */ improved?: boolean;
  /** Portal to the next world. */ next?: {
    name: string;
    go: () => void;
  } | null;
  onFinish?: (r: WalkResult) => void;
  onRestart?: () => void;
  /** Came through a portal: appear next to this world's portal that leads back there. */
  arrivalFrom?: string;
  /** A linked portal (target text, see logic.ts): returns how to travel there, or null when it can't. */
  onPortal?: (target: string) => (() => void) | null;
  /** Name of the world a portal leads to, when known. */
  portalName?: (target: string) => string | undefined;
}) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const avatar = useMyAvatar();
  const savedConfig = avatar.data?.config;
  const config = useMemo(() => (savedConfig ? normalizeConfig(savedConfig) : DEFAULT_AVATAR), [savedConfig]);
  const skin = useSkinImg(avatar.data?.skin?.textureUrl);
  const texture = useAvatarTexture(config, skin.data);
  const world = useMemo(() => deserialize(serialized, BLOCKS.length), [serialized]);

  const [scene, setScene] = useState<MundoScene | null>(null);
  const [failed, setFailed] = useState(false);
  const [run, setRun] = useState(0);
  const [taken, setTaken] = useState(0);
  const [total, setTotal] = useState(5);
  const [ms, setMs] = useState(0);
  const [done, setDone] = useState<WalkResult | null>(null);
  const [best, setBest] = useState<number | null>(null);
  const [travel, setTravel] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const portalRef = useRef({ onPortal, portalName });
  const stick = useRef({ x: 0, y: 0, jump: false });
  const [keySet] = useState(() => new Set<string>());
  const keys = useRef(keySet);
  const started = useRef(0);
  const finish = useRef(onFinish);
  const server = serverBest !== undefined;
  const serverRef = useRef(server);
  // latest props for the loop callbacks (declared first so they run before the loop effect)
  useEffect(() => {
    portalRef.current = { onPortal, portalName };
    finish.current = onFinish;
    serverRef.current = server;
  });

  useEffect(() => {
    if (serverRef.current) return;
    prefs
      .get(bestKey(worldId))
      .then((v) => setBest(v ? Number(v) || null : null))
      .catch(() => {});
  }, [worldId]);

  // the walk loop
  useEffect(() => {
    if (!scene || avatar.isLoading || skin.isLoading) return;
    scene.setWorld(world);
    let over = false;
    const layer = new WalkLayer(scene, world, config, texture, {
      onStar: (n, t) => {
        setTaken(n);
        fx.play('coin', { pitch: 1 + n * 0.08 });
        fx.haptic('medium');
        if (n >= t && !over) {
          over = true;
          const timeMs = Math.round(performance.now() - started.current);
          const res = { timeMs, stars: t };
          setDone(res);
          fx.win();
          if (!serverRef.current)
            setBest((b) => {
              if (b === null || timeMs < b) {
                prefs.set(bestKey(worldId), String(timeMs)).catch(() => {});
                return timeMs;
              }
              return b;
            });
          finish.current?.(res);
        }
      },
      onJump: () => fx.play('jump', { volume: 0.5 }),
      onLand: () => fx.haptic('light'),
      onPortal: (target) => {
        const { onPortal: route, portalName: nameOf } = portalRef.current;
        const go = target && route ? route(target) : null;
        if (!go) {
          setNote(target ? 'Este portal lleva a un mundo que no puedes abrir desde aquí.' : 'Este portal todavía no lleva a ningún lado. 🌀');
          fx.bump();
          return;
        }
        over = true;
        setTravel(nameOf?.(target) ?? 'otro mundo');
        fx.play('whoosh');
        fx.haptic('heavy');
        setTimeout(go, reduced ? 120 : 700);
      },
    }, 5, arrivalFrom);
    setTotal(layer.stars.length);
    setTaken(0);
    setDone(null);
    setMs(0);
    started.current = 0;
    let raf = 0;
    let last = performance.now();
    let shown = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const k = keys.current;
      let sx = stick.current.x;
      let sy = stick.current.y;
      if (k.has('KeyA') || k.has('ArrowLeft')) sx -= 1;
      if (k.has('KeyD') || k.has('ArrowRight')) sx += 1;
      if (k.has('KeyW') || k.has('ArrowUp')) sy -= 1;
      if (k.has('KeyS') || k.has('ArrowDown')) sy += 1;
      const jump = stick.current.jump || k.has('Space');
      const moving = Math.abs(sx) + Math.abs(sy) > 0.1 || jump;
      // the clock starts with the first step, so looking around first is free
      if (moving && !started.current && !over) started.current = now;
      layer.update(dt, layer.toWorld(sx, sy, jump), over);
      if (started.current && !over && now - shown > 100) {
        shown = now;
        setMs(now - started.current);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      layer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, world, texture, run, avatar.isLoading, skin.isLoading]);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), 2600);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const codes = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    const d = (e: KeyboardEvent) => {
      if (!codes.includes(e.code)) return;
      keys.current.add(e.code);
      e.preventDefault();
    };
    const u = (e: KeyboardEvent) => keys.current.delete(e.code);
    window.addEventListener('keydown', d);
    window.addEventListener('keyup', u);
    return () => {
      window.removeEventListener('keydown', d);
      window.removeEventListener('keyup', u);
    };
  }, []);

  const exit = () => router.replace(back as Href);

  if (failed) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: theme.colors.bg,
          paddingTop: insets.top,
          justifyContent: 'center',
        }}
      >
        <EmptyState emoji="🧱" title="Este dispositivo no puede mostrar el mundo en 3D" message="Prueba en otro teléfono o en el computador." action={<Button label="Volver" onPress={exit} />} />
      </View>
    );
  }

  const pill = {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.md,
    borderWidth: 2,
    borderColor: palette.ink,
    boxShadow: `3px 3px 0px ${palette.ink}`,
  } as const;
  const shownBest = server ? (serverBest ?? null) : best;
  const newRecord = server ? !!done && !!improved : done && best !== null && done.timeMs <= best;
  const beatsFlag = !!done && !!conquered;
  const again = () => {
    onRestart?.();
    setRun((r) => r + 1);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <MundoView dark={theme.name === 'dark'} reducedMotion={!!reduced} style={{ flex: 1 }} onReady={setScene} onTap={() => {}} onFail={() => setFailed(true)} />

      {/* top bar: never over the middle of the view */}
      <View
        pointerEvents="box-none"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: insets.top + 8,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <IconButton icon={ArrowLeft} label="Salir del mundo" size={42} onPress={exit} />
        <View style={[pill, { backgroundColor: palette.cream, flexShrink: 1 }]}>
          <Text variant="bodyBold" color={palette.ink} numberOfLines={1}>
            {name}
            {owner ? ` · ${owner}` : ''}
          </Text>
        </View>
        <View style={{ flex: 1 }} />
        <View style={[pill, { backgroundColor: palette.sunshine }]}>
          <Text variant="bodyBold" color={palette.ink}>
            ⭐ {taken}/{total}
          </Text>
        </View>
        <View style={[pill, { backgroundColor: palette.cream }]}>
          <Text variant="bodyBold" color={palette.ink}>
            ⏱ {fmtTime(done ? done.timeMs : ms)}
          </Text>
        </View>
        <IconButton icon={RotateCcw} label="Empezar de nuevo" size={42} variant="ghost" onPress={again} />
      </View>

      {(record || shownBest !== null) && !done ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 12,
            top: insets.top + 62,
            gap: 6,
          }}
        >
          {record ? (
            <View style={[pill, { backgroundColor: palette.bubblegum, paddingVertical: 3 }]}>
              <Text variant="small" color={palette.ink}>
                🚩 {record.mine ? 'La bandera es tuya' : `Bandera de ${record.name}`}: {fmtTime(record.timeMs)}
              </Text>
            </View>
          ) : null}
          {shownBest !== null ? (
            <View style={[pill, { backgroundColor: palette.mint, paddingVertical: 3 }]}>
              <Text variant="small" color={palette.ink}>
                Tu mejor tiempo: {fmtTime(shownBest)}
              </Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {!done && total === 0 ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: insets.top + 62,
            alignItems: 'center',
          }}
        >
          <View style={[pill, { backgroundColor: palette.cream }]}>
            <Text variant="small" color={palette.ink}>
              Este mundo es muy chiquito para esconder estrellas. ¡Paséalo tranquilo!
            </Text>
          </View>
        </View>
      ) : null}

      {note && !done ? (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 110, alignItems: 'center' }}>
          <View style={[pill, { backgroundColor: palette.grape }]}>
            <Text variant="small" color={palette.cream}>
              {note}
            </Text>
          </View>
        </View>
      ) : null}

      {!done ? (
        <View pointerEvents="box-none" style={{ position: 'absolute', right: 12 + insets.right, top: insets.top + 70, gap: 8 }}>
          <IconButton icon={ZoomInIcon} label="Acercar" size={40} onPress={() => scene?.zoomStep(1)} />
          <IconButton icon={ZoomOut} label="Alejar" size={40} onPress={() => scene?.zoomStep(-1)} />
        </View>
      ) : null}

      {/* controls */}
      {!done ? (
        <View
          pointerEvents="box-none"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: insets.bottom + 14,
            paddingHorizontal: 18,
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
          }}
        >
          <Joystick size={124} color={palette.tangerine} label="Caminar" onChange={(x, y) => ((stick.current.x = x), (stick.current.y = y))} />
          {Platform.OS === 'web' ? (
            <View
              pointerEvents="none"
              style={[
                pill,
                {
                  backgroundColor: palette.cream,
                  paddingVertical: 3,
                  marginBottom: 6,
                },
              ]}
            >
              <Text variant="tiny" color={palette.ink}>
                WASD o flechas · Espacio salta · arrastra para girar
              </Text>
            </View>
          ) : null}
          <ActionButton size={84} color={palette.sunshine} emoji="🦘" label="Saltar" onChange={(d) => (stick.current.jump = d)} />
        </View>
      ) : null}

      {travel ? (
        <Animated.View
          entering={FadeIn.duration(reduced ? 0 : 260)}
          pointerEvents="none"
          style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.grape }}
        >
          <Animated.View entering={reduced ? undefined : ZoomIn.springify().damping(10).stiffness(220).mass(1)} style={{ alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 72, lineHeight: 84 }}>🌀</Text>
            <Text variant="h2" color={palette.cream} center>
              Viajando a {travel}…
            </Text>
          </Animated.View>
        </Animated.View>
      ) : null}

      {done && !travel ? (
        <Animated.View
          entering={FadeIn.duration(180)}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            backgroundColor: theme.colors.overlay,
          }}
        >
          <Animated.View
            entering={reduced ? undefined : ZoomIn.springify().damping(12).stiffness(220).mass(1)}
            style={{
              width: '100%',
              maxWidth: 360,
              gap: 10,
              padding: 22,
              borderRadius: radius.xl,
              borderWidth: 2,
              borderColor: palette.ink,
              backgroundColor: palette.sunshine,
              boxShadow: `6px 6px 0px ${palette.ink}`,
            }}
          >
            <Text style={{ fontSize: 56, lineHeight: 66 }} center>
              {beatsFlag ? '🚩' : '⭐'}
            </Text>
            <Text variant="h2" color={palette.ink} center>
              {beatsFlag ? '¡Conquistaste este mundo!' : '¡Juntaste todas las estrellas!'}
            </Text>
            <Text color={palette.ink} center>
              Tu tiempo: {fmtTime(done.timeMs)}
              {newRecord ? ' · ¡tu mejor marca!' : shownBest !== null ? ` · mejor: ${fmtTime(shownBest)}` : ''}
            </Text>
            {done && record && !record.mine && !beatsFlag ? (
              <Text variant="small" color={palette.ink} center>
                🚩 La bandera sigue con {record.name} ({fmtTime(record.timeMs)}
                ). ¡Inténtalo más rápido!
              </Text>
            ) : null}
            {next ? <Button label={`Ir a ${next.name}`} icon={DoorOpen} variant="mint" onPress={next.go} /> : null}
            <Button label="Otra vez" icon={RotateCcw} variant={next ? 'secondary' : 'primary'} onPress={again} />
            <Button label="Salir" variant="ghost" onPress={exit} />
          </Animated.View>
        </Animated.View>
      ) : null}
    </View>
  );
}
