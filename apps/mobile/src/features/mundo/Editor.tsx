/**
 * Mundo Pandi editor: the 3D world full screen with a floating toolbar (tools, blocks, planos).
 * The world lives in refs (a Map + history) and is drawn by `MundoScene`; React state only
 * holds what the toolbar shows.
 */
import { router, type Href } from 'expo-router';
import { ArrowLeft, Camera, Check, Expand, Lock, Redo2, RotateCw, ScanSearch, Trash2, Undo2, X, ZoomIn, ZoomOut } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import Animated, { FadeInDown, FadeInUp, useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Chip, EmptyState, IconButton, PandiLoader, Text, useDialog, useToast } from '@/components/ui';
import { fx } from '@/features/arcade/fx';
import { imgToPngDataUrl } from '@/features/avatar3d/pixels';
import { formatNumber } from '@/lib/format';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { BLOCK_BY_INDEX, BLOCKS, isUnlocked, PALETTE_BLOCKS, type BlockDef } from './blocks';
import { blueprintById, BLUEPRINTS, stampEdits, type Blueprint } from './blueprints';
import { applyEdits, cellOf, clearEdits, deserialize, fitsPortal, keyOf, portalEdits, livePortals, MAX_BLOCKS, MAX_PORTALS, newHistory, newWorld, PORTAL, portalBaseKey, portalCells, pushHistory, redo, serialize, undo, type Area, type Cell, type Edit, type World } from './logic';
import { MundoView } from './MundoView';
import { PortalPicker } from './PortalPicker';
import type { MundoScene } from './scene';
import { readWorld, saveWorld, type WorldMeta } from './store';
import { HOW_TO_LEVEL_UP, useMundoLevel } from './useMundoLevel';

type Tool = 'poner' | 'quitar' | 'pintar' | 'plano' | 'portal' | 'mover';
const TOOLS: { value: Tool; label: string; color: string }[] = [
  { value: 'poner', label: '🧱 Poner', color: palette.mint },
  { value: 'quitar', label: '🧽 Quitar', color: palette.bubblegum },
  { value: 'pintar', label: '🎨 Pintar', color: palette.sky },
  { value: 'plano', label: '🏰 Planos', color: palette.sunshine },
  { value: 'portal', label: '🌀 Portal', color: palette.grape },
  { value: 'mover', label: '✋ Mover', color: palette.tangerine },
];
const HINTS: Record<Tool, string> = {
  poner: 'Toca el pasto o un bloque para poner otro. Construye cerca del borde y tu mundo crece. 🌱',
  quitar: 'Toca un bloque para sacarlo.',
  pintar: 'Toca un bloque para cambiarlo por el que elegiste.',
  plano: 'Elige un plano y toca dónde lo quieres construir.',
  portal: 'Toca el pasto para poner un portal y elige a qué mundo lleva. Toca un portal para cambiar su destino.',
  mover: 'Arrastra para recorrer tu mundo. Usa + y − para acercar o alejar.',
};
const WEB_KEYS = Platform.OS === 'web' ? ' En el computador: flechas para moverte, Q y E para girar, + y − para el zoom.' : '';

function Swatch({ block, selected, locked, onPress }: { block: BlockDef; selected: boolean; locked: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: locked }}
      accessibilityLabel={locked ? `${block.name}, se desbloquea en el nivel ${block.level}` : block.name}
      style={({ pressed }) => ({ alignItems: 'center', gap: 2, width: 58, transform: [{ translateY: selected ? -4 : 0 }, { scale: pressed ? 0.93 : 1 }] })}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: radius.md,
          borderWidth: selected ? 3 : 2,
          borderColor: theme.colors.border,
          backgroundColor: block.color,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: locked ? 0.45 : 1,
          boxShadow: selected ? `3px 3px 0px ${theme.colors.shadow}` : undefined,
        }}
      >
        {locked ? <Lock size={20} color={palette.ink} strokeWidth={2.6} /> : <Text style={{ fontSize: 22, lineHeight: 28 }}>{block.emoji}</Text>}
      </View>
      <Text variant="tiny" numberOfLines={1} muted={!selected}>
        {locked ? `Nivel ${block.level}` : block.name}
      </Text>
    </Pressable>
  );
}

function PlanTile({ plan, selected, locked, onPress }: { plan: Blueprint; selected: boolean; locked: boolean; onPress: () => void }) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled: locked }}
      accessibilityLabel={locked ? `${plan.name}, se desbloquea en el nivel ${plan.level}` : plan.name}
      style={({ pressed }) => ({
        width: 86,
        alignItems: 'center',
        gap: 2,
        paddingVertical: 6,
        paddingHorizontal: 4,
        borderRadius: radius.md,
        borderWidth: selected ? 3 : 2,
        borderColor: theme.colors.border,
        backgroundColor: selected ? palette.sunshine : theme.colors.surfaceAlt,
        boxShadow: selected ? `3px 3px 0px ${theme.colors.shadow}` : undefined,
        transform: [{ translateY: selected ? -4 : 0 }, { scale: pressed ? 0.95 : 1 }],
      })}
    >
      <Text style={{ fontSize: 28, lineHeight: 34, opacity: locked ? 0.35 : 1 }}>{plan.emoji}</Text>
      <Text variant="tiny" numberOfLines={1} color={selected ? palette.ink : undefined}>
        {plan.name}
      </Text>
      {locked && (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
          <Lock size={11} color={theme.colors.textMuted} strokeWidth={2.6} />
          <Text variant="tiny" muted>
            Nivel {plan.level}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

export function MundoEditor({ meta }: { meta: WorldMeta }) {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const dialog = useDialog();
  const toast = useToast();
  const reducedMotion = useReducedMotion();
  const level = useMundoLevel();

  const [init] = useState(() => ({ world: newWorld(), history: newHistory() }));
  const world = useRef<World>(init.world);
  const history = useRef(init.history);
  const scene = useRef<MundoScene | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);

  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [tool, setTool] = useState<Tool>('poner');
  const [block, setBlock] = useState(1);
  const [plan, setPlan] = useState<string | null>(null);
  const [turns, setTurns] = useState(0);
  const [anchor, setAnchor] = useState<Cell | null>(null);
  const [ui, setUi] = useState({ count: 0, undo: false, redo: false });
  const [size, setSize] = useState<Area | null>(null);
  /** Portal whose destination is being chosen (its base key, plus what the picker shows). */
  const [linking, setLinking] = useState<{ base: number; start: number; current: string | null } | null>(null);
  const grewAt = useRef(0);

  const sync = () => setUi({ count: world.current.size, undo: history.current.undo.length > 0, redo: history.current.redo.length > 0 });

  // load the saved blocks
  useEffect(() => {
    let alive = true;
    void readWorld(meta.id).then((text) => {
      if (!alive) return;
      world.current = deserialize(text, BLOCKS.length);
      // an old small world becomes a growing one as soon as it is opened to build
      if (world.current.legacy) Object.assign(world.current, { legacy: false, start: 32 });
      scene.current?.setWorld(world.current);
      if (scene.current) setSize(scene.current.area);
      setLoaded(true);
      sync();
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta.id]);

  const save = (withCover: boolean) => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (!dirty.current && !withCover) return;
    dirty.current = false;
    let thumb: string | undefined;
    if (withCover && scene.current && world.current.size) {
      try {
        thumb = imgToPngDataUrl(scene.current.snapshot(176));
      } catch {
        thumb = undefined; // the picture is a nice-to-have
      }
    }
    saveWorld(meta.id, serialize(world.current), world.current.size, thumb);
  };
  const latestSave = useRef(save);
  useEffect(() => {
    latestSave.current = save;
  });
  // leaving the editor: keep the blocks (the scene may already be gone, so no new cover)
  useEffect(() => () => latestSave.current(false), []);

  const touch = () => {
    dirty.current = true;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => latestSave.current(true), 1500);
    sync();
  };

  const commit = (edits: Edit[], animate: 'pop' | 'rise') => {
    const changes = applyEdits(world.current, edits);
    if (!changes.length) {
      if (world.current.size >= MAX_BLOCKS && edits.some((e) => e.b)) toast.show({ title: '¡Tu mundo está lleno!', message: `Ya tiene ${formatNumber(MAX_BLOCKS)} bloques. Quita algunos o crea otro mundo y únelos con un portal. 🌀` });
      return false;
    }
    pushHistory(history.current, changes);
    scene.current?.applyChanges(changes, animate);
    touch();
    return true;
  };

  const ghostFor = (id: string | null, at: Cell | null, t: number) => {
    scene.current?.setGhost(id && at ? stampEdits(id, at, t) : null);
  };

  const openLink = (base: number) => setLinking({ base, start: world.current.start, current: world.current.portals.get(base) ?? null });

  const onTap = (x: number, y: number, w: number, h: number) => {
    const sc = scene.current;
    if (!sc || !loaded) return;
    const hit = sc.pick(x, y, w, h);
    if (!hit) return;
    if (tool === 'poner') {
      if (!hit.place) return fx.bump();
      if (commit([{ ...hit.place, b: block }], 'pop')) {
        fx.haptic('light');
        fx.play('pop', { pitch: 0.9 + Math.min(0.5, hit.place.y * 0.04) });
      }
    } else if (tool === 'mover') {
      return;
    } else if (tool === 'portal') {
      const base = hit.cell ? portalBaseKey(world.current, hit.cell.x, hit.cell.y, hit.cell.z) : null;
      if (base !== null) {
        fx.tap();
        return openLink(base);
      }
      if (!hit.place) return fx.bump();
      if (livePortals(world.current).length >= MAX_PORTALS)
        return toast.show({ title: 'Ya tienes muchos portales', message: `Un mundo puede tener hasta ${MAX_PORTALS}. Quita uno para poner otro.` });
      if (!fitsPortal(world.current, hit.place)) {
        fx.bump();
        return toast.show({ title: 'Aquí no cabe un portal', message: 'Necesita dos bloques libres hacia arriba.' });
      }
      if (commit(portalEdits(hit.place), 'rise')) {
        fx.haptic('medium');
        fx.play('whoosh');
        openLink(cellOfKey(hit.place));
      }
    } else if (tool === 'quitar') {
      const base = hit.cell ? portalBaseKey(world.current, hit.cell.x, hit.cell.y, hit.cell.z) : null;
      if (base !== null) {
        if (commit(portalCells(world.current, cellOf(base)).map((c) => ({ ...c, b: 0 })), 'pop')) fx.play('whoosh', { volume: 0.6 });
        return;
      }
      if (hit.cell && commit([{ ...hit.cell, b: 0 }], 'pop')) {
        fx.haptic('select');
        fx.play('drop', { volume: 0.7 });
      }
    } else if (tool === 'pintar') {
      if (hit.cell && world.current.get(cellOfKey(hit.cell)) === PORTAL) return fx.bump();
      if (hit.cell && commit([{ ...hit.cell, b: block }], 'pop')) {
        fx.haptic('select');
        fx.play('flip');
      }
    } else if (plan && hit.place) {
      setAnchor(hit.place);
      ghostFor(plan, hit.place, turns);
      fx.tap();
    }
  };

  const explainLock = (name: string, need: number) =>
    void dialog.alert({ title: `${name} llega en el nivel ${need}`, message: `${level ? `Vas en el nivel ${level}. ` : ''}${HOW_TO_LEVEL_UP}`, confirmLabel: '¡A ganar puntos!' });

  const pickTool = (t: Tool) => {
    setTool(t);
    if (scene.current) scene.current.dragMode = t === 'mover' ? 'pan' : 'orbit';
    if (t !== 'plano') {
      setAnchor(null);
      scene.current?.setGhost(null);
    }
    fx.tap();
  };

  const pickPlan = (p: Blueprint) => {
    if (!isUnlocked(p.level, level)) return explainLock(p.name, p.level!);
    setPlan(p.id);
    ghostFor(p.id, anchor, turns);
    fx.tap();
  };

  const turn = () => {
    const t = (turns + 1) % 4;
    setTurns(t);
    ghostFor(plan, anchor, t);
    fx.play('whoosh', { volume: 0.6 });
  };

  const build = () => {
    if (!plan || !anchor) return;
    const done = commit(stampEdits(plan, anchor, turns), 'rise');
    setAnchor(null);
    scene.current?.setGhost(null);
    if (done) {
      fx.haptic('success');
      fx.play('levelup');
      const made = blueprintById(plan);
      toast.success(made ? `¡Construiste: ${made.emoji} ${made.name}!` : '¡Listo!', 'Puedes cambiarle bloques o pintarlo a tu gusto.');
    }
  };

  const step = (fn: typeof undo) => {
    const changes = fn(world.current, history.current);
    if (!changes) return;
    scene.current?.refresh();
    touch();
    fx.tap();
  };

  const clearAll = async () => {
    if (!world.current.size) return;
    const ok = await dialog.confirm({ title: '¿Borrar todos los bloques?', message: 'Tu mundo queda vacío. Si te arrepientes, puedes deshacer.', confirmLabel: 'Sí, borrar', cancelLabel: 'No, dejarlo', tone: 'danger' });
    if (!ok) return;
    const changes = applyEdits(world.current, clearEdits(world.current));
    pushHistory(history.current, changes);
    scene.current?.refresh();
    touch();
    fx.play('whoosh');
  };

  const photo = () => {
    if (!world.current.size) return toast.show({ title: 'Primero construye algo', message: 'Pon unos bloques y después sácale una foto.' });
    dirty.current = true;
    save(true);
    fx.play('click');
    toast.success('¡Foto lista! 📸', 'Quedó como portada de tu mundo.');
  };

  // keyboard on the computer: arrows / WASD slide, Q/E turn, +/− zoom
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return;
      const sc = scene.current;
      if (!sc) return;
      const moves: Record<string, [number, number]> = { ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1], ArrowLeft: [-1, 0], KeyA: [-1, 0], ArrowRight: [1, 0], KeyD: [1, 0] };
      const m = moves[e.code];
      if (m) sc.nudge(m[0], m[1]);
      else if (e.code === 'KeyQ') sc.rotate(-40, 0);
      else if (e.code === 'KeyE') sc.rotate(40, 0);
      else if (e.key === '+' || e.code === 'Equal' || e.code === 'NumpadAdd') sc.zoomStep(1);
      else if (e.key === '-' || e.code === 'Minus' || e.code === 'NumpadSubtract') sc.zoomStep(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onArea = (a: Area, grew: boolean) => {
    setSize(a);
    if (!grew || Date.now() - grewAt.current < 2500) return;
    grewAt.current = Date.now();
    fx.play('levelup', { volume: 0.6 });
    toast.success('¡Tu mundo creció! 🌱', `Ahora mide ${a.x1 - a.x0} × ${a.z1 - a.z0} bloques.`);
  };
  const latestArea = useRef(onArea);
  useEffect(() => {
    latestArea.current = onArea;
  });

  const leave = () => (router.canGoBack() ? router.back() : router.replace('/app/mundo' as Href));

  if (failed) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.colors.bg, paddingTop: insets.top, justifyContent: 'center' }}>
        <EmptyState emoji="🧱" title="Aquí no se pueden ver los bloques" message="Este dispositivo no puede mostrar mundos en 3D. Prueba desde otro teléfono o computador." action={<Button label="Volver" onPress={leave} />} />
      </View>
    );
  }

  const enter = reducedMotion ? undefined : FadeInDown.springify().damping(16).stiffness(220).mass(1);
  const current = BLOCK_BY_INDEX[block];
  const showBlocks = tool === 'poner' || tool === 'pintar';

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.bg }}>
      <MundoView
        style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 }}
        dark={theme.name === 'dark'}
        reducedMotion={reducedMotion}
        onReady={(s) => {
          scene.current = s;
          s.dragMode = tool === 'mover' ? 'pan' : 'orbit';
          s.onAreaChange = (a, grew) => latestArea.current(a, grew);
          s.setWorld(world.current);
          setSize(s.area);
        }}
        onTap={onTap}
        onFail={() => setFailed(true)}
      />
      {!loaded && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
          <PandiLoader />
        </View>
      )}

      {/* top bar */}
      <Animated.View entering={reducedMotion ? undefined : FadeInUp.springify().damping(16).stiffness(220).mass(1)} pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + 8, paddingHorizontal: 10 + Math.max(insets.left, insets.right), gap: 6 }}>
        <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <IconButton icon={ArrowLeft} label="Volver a mis mundos" onPress={leave} size={42} />
          <View style={{ flex: 1 }} pointerEvents="none" />
          <IconButton icon={Undo2} label="Deshacer" onPress={() => step(undo)} size={42} color={ui.undo ? undefined : theme.colors.textMuted} />
          <IconButton icon={Redo2} label="Rehacer" onPress={() => step(redo)} size={42} color={ui.redo ? undefined : theme.colors.textMuted} />
          <IconButton icon={ScanSearch} label="Centrar la vista" onPress={() => scene.current?.resetCamera()} size={42} />
          <IconButton icon={Camera} label="Sacar foto de portada" onPress={photo} size={42} />
          <IconButton icon={Trash2} label="Borrar todos los bloques" onPress={clearAll} size={42} color={theme.colors.danger} />
        </View>
        <View pointerEvents="none" style={{ alignSelf: 'flex-start', maxWidth: '70%', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
          <Text variant="bodyBold" numberOfLines={1}>
            {meta.name}
          </Text>
          <Text variant="tiny" muted>
            {formatNumber(ui.count)} {ui.count === 1 ? 'bloque' : 'bloques'}
            {size ? ` · ${size.x1 - size.x0} × ${size.z1 - size.z0}` : ''}
          </Text>
        </View>
      </Animated.View>

      {/* zoom */}
      <View pointerEvents="box-none" style={{ position: 'absolute', right: 10 + insets.right, top: insets.top + 120, gap: 8 }}>
        <IconButton icon={ZoomIn} label="Acercar" onPress={() => scene.current?.zoomStep(1)} size={44} />
        <IconButton icon={ZoomOut} label="Alejar" onPress={() => scene.current?.zoomStep(-1)} size={44} />
        <IconButton icon={Expand} label="Ver todo mi mundo" onPress={() => scene.current?.showAll()} size={44} />
      </View>

      {/* toolbar */}
      <Animated.View
        entering={enter}
        style={{
          position: 'absolute',
          left: 8 + insets.left,
          right: 8 + insets.right,
          bottom: insets.bottom + 8,
          alignSelf: 'center',
          maxWidth: 720,
          marginHorizontal: 'auto',
          padding: 10,
          gap: 8,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface,
          boxShadow: `4px 4px 0px ${theme.colors.shadow}`,
        }}
      >
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {TOOLS.map((t) => (
            <Chip key={t.value} label={t.label} color={tool === t.value ? t.color : undefined} selected={tool === t.value} onPress={() => pickTool(t.value)} />
          ))}
        </ScrollView>

        {showBlocks && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 4, paddingTop: 4, paddingRight: 4 }}>
            {PALETTE_BLOCKS.map((b) => {
              const locked = !isUnlocked(b.level, level);
              return (
                <Swatch
                  key={b.id}
                  block={b}
                  locked={locked}
                  selected={block === b.index}
                  onPress={() => {
                    if (locked) return explainLock(b.name, b.level!);
                    setBlock(b.index);
                    fx.tap();
                  }}
                />
              );
            })}
          </ScrollView>
        )}

        {tool === 'plano' && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingTop: 4, paddingRight: 4 }}>
            {BLUEPRINTS.map((p) => (
              <PlanTile key={p.id} plan={p} locked={!isUnlocked(p.level, level)} selected={plan === p.id} onPress={() => pickPlan(p)} />
            ))}
          </ScrollView>
        )}

        {tool === 'plano' && plan && anchor ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Girar" icon={RotateCw} variant="secondary" size="sm" onPress={turn} style={{ flex: 1 }} />
            <Button label="¡Construir!" icon={Check} variant="mint" size="sm" onPress={build} style={{ flex: 1.4 }} />
            <IconButton
              icon={X}
              label="Cancelar el plano"
              size={40}
              onPress={() => {
                setAnchor(null);
                scene.current?.setGhost(null);
              }}
            />
          </View>
        ) : (
          <Text variant="small" muted numberOfLines={2}>
            {tool === 'plano' && plan ? 'Toca en tu mundo dónde quieres construirlo. Después puedes girarlo.' : showBlocks && current && tool === 'poner' ? `${current.emoji} ${HINTS.poner}` : `${HINTS[tool]}${tool === 'mover' ? WEB_KEYS : ''}`}
          </Text>
        )}
      </Animated.View>

      <PortalPicker
        visible={linking !== null}
        meta={meta}
        start={linking?.start ?? init.world.start}
        current={linking?.current ?? null}
        onClose={() => setLinking(null)}
        onPick={(target) => {
          if (linking === null) return;
          if (target) world.current.portals.set(linking.base, target);
          else world.current.portals.delete(linking.base);
          setLinking(null);
          scene.current?.refresh();
          touch();
        }}
      />
    </View>
  );
}

const cellOfKey = (c: Cell) => keyOf(c.x, c.y, c.z);
