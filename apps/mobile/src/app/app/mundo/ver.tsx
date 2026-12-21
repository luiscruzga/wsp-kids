import { router, useLocalSearchParams, type Href } from 'expo-router';
import { ArrowLeft, Copy, Expand, Footprints, ScanSearch, ZoomIn, ZoomOut } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, EmptyState, IconButton, PandiLoader, Screen, Text } from '@/components/ui';
import { LikeButton } from '@/features/creations/LikeButton';
import { useRemixWorld } from '@/features/creations/remix-world';
import { reportPlay } from '@/features/creations/sync';
import { BLOCKS } from '@/features/mundo/blocks';
import { deserialize, newWorld, type World } from '@/features/mundo/logic';
import { MundoView } from '@/features/mundo/MundoView';
import type { MundoScene } from '@/features/mundo/scene';
import { useActivity } from '@/features/presence/activity';
import { useCreation, useLikeCreation, useMe } from '@/hooks/queries';
import type { WorldData } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { radius } from '@/theme/tokens';

const hub = '/app/mundo' as Href;

/** Look around a friend's shared world (read-only): /app/mundo/ver?id=<creation id> */
export default function MundoVisitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const q = useCreation(id);
  const like = useLikeCreation();
  const remix = useRemixWorld();
  const isKid = useMe().data?.role === 'child';
  const scene = useRef<MundoScene | null>(null);
  const world = useRef<World>(newWorld());
  const [failed, setFailed] = useState(false);
  const c = q.data?.kind === 'world' ? q.data : undefined;
  useActivity(c ? { kind: 'playing', label: 'Mundo Pandi' } : null);

  const blocks = (c?.data as WorldData | undefined)?.blocks;
  useEffect(() => {
    if (!blocks) return;
    world.current = deserialize(blocks, BLOCKS.length);
    scene.current?.setWorld(world.current);
    scene.current?.resetCamera();
  }, [blocks]);

  // one visit per time the world is opened
  const counted = useRef(false);
  useEffect(() => {
    if (!c || c.mine || counted.current) return;
    counted.current = true;
    void reportPlay(c.id);
  }, [c]);

  const leave = () => (router.canGoBack() ? router.back() : router.replace(hub));

  if (q.isLoading) return <PandiLoader fullscreen />;
  if (!c || failed) {
    return (
      <Screen back="/app/mundo">
        <EmptyState
          emoji="🧱"
          title={failed ? 'Aquí no se pueden ver los bloques' : 'Ese mundo ya no está'}
          message={failed ? 'Este dispositivo no puede mostrar mundos en 3D.' : 'Puede que tu amigo lo haya dejado de compartir.'}
          action={<Button label="Ir a Mundo Pandi" onPress={() => router.replace(hub)} />}
        />
      </Screen>
    );
  }

  const box = { borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface } as const;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <MundoView
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        dark={theme.name === 'dark'}
        reducedMotion={reducedMotion}
        onReady={(s) => {
          scene.current = s;
          s.setWorld(world.current);
          s.resetCamera();
        }}
        onTap={() => {}}
        onFail={() => setFailed(true)}
      />
      <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 8, paddingHorizontal: 10 + Math.max(insets.left, insets.right), gap: 6 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <IconButton icon={ArrowLeft} label="Volver a Mundo Pandi" onPress={leave} size={42} />
          <View style={{ flex: 1 }} pointerEvents="none" />
          <IconButton icon={ScanSearch} label="Centrar la vista" onPress={() => scene.current?.resetCamera()} size={42} />
          <IconButton icon={ZoomIn} label="Acercar" onPress={() => scene.current?.zoomStep(1)} size={42} />
          <IconButton icon={ZoomOut} label="Alejar" onPress={() => scene.current?.zoomStep(-1)} size={42} />
          <IconButton icon={Expand} label="Ver todo el mundo" onPress={() => scene.current?.showAll()} size={42} />
        </View>
        <View pointerEvents="none" style={[box, { alignSelf: 'flex-start', maxWidth: '80%', flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 6 }]}>
          <Avatar uri={c.owner?.avatarUrl} name={c.owner?.displayName} size={30} />
          <View style={{ flexShrink: 1 }}>
            <Text variant="bodyBold" numberOfLines={1}>
              {c.title}
            </Text>
            <Text variant="tiny" muted numberOfLines={1}>
              {c.mine ? 'Tu mundo compartido' : `de ${c.owner?.displayName ?? 'un amigo'}`} · {formatNumber(c.blocks ?? 0)} bloques
            </Text>
          </View>
        </View>
      </View>

      <View
        style={[
          box,
          {
            position: 'absolute',
            left: 8 + insets.left,
            right: 8 + insets.right,
            bottom: insets.bottom + 8,
            maxWidth: 520,
            marginHorizontal: 'auto',
            padding: 10,
            gap: 8,
            borderRadius: radius.lg,
            boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
          },
        ]}
      >
        <Text variant="small" muted>
          Arrastra para girar y pellizca para acercar. Aquí solo se mira: para cambiarlo, haz tu versión.
        </Text>
        {isKid && c.shared && <Button label="Entrar a pasear y conquistar" icon={Footprints} size="sm" onPress={() => router.replace(`/app/mundo/visitar?id=${c.id}` as Href)} />}
        {isKid && !c.mine && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Button label="Hacer mi versión" icon={Copy} size="sm" variant="mint" loading={remix.busy === c.id} onPress={() => void remix.run(c.id)} style={{ flex: 1 }} />
            <LikeButton liked={c.liked} count={c.likeCount} label={c.title} onToggle={(next) => like.mutate({ id: c.id, like: next })} />
          </View>
        )}
      </View>
    </View>
  );
}
