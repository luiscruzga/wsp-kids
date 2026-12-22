/** Skin editor: paint each face of each body part with pixel brushes, fill, picker, mirror, templates and live 3D preview. */
import { useLocalSearchParams } from 'expo-router';
import { Brush, Eraser, FlipHorizontal2, LayoutTemplate, PaintBucket, Pipette, Save, Undo2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';

import { AppModal, Button, Card, Chip, Screen, SectionTitle, Text, useToast } from '@/components/ui';
import { Avatar3D } from '@/features/avatar3d/Avatar3D';
import { CLOTH_COLORS, HAIR_COLORS, normalizeConfig, SKIN_TONES } from '@/features/avatar3d/catalog';
import { useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import { ATLAS_H, ATLAS_W, faceRect, FACE_IDS, FACE_LABEL, PART_IDS, PART_LABEL, type FaceId, type PartId } from '@/features/avatar3d/layout';
import { PixelImage } from '@/features/avatar3d/PixelImage';
import { cloneImg, createImg, cropImg, getPx, hexToRgba, rgbaToHex, type Img } from '@/features/avatar3d/pixels';
import { outfitLayer } from '@/features/avatar3d/texture';
import { ColorRow } from '@/features/avatar3d/ui';
import { BUILTIN_SKINS, builtinSkinImg } from '@/features/skins/builtins';
import { useLocks } from '@/features/progress/cosmetics';
import { LockTag } from '@/features/progress/ui';
import { takeSkinDraft } from '@/features/skins/draft';
import { SaveSkinModal } from '@/features/skins/SaveSkinModal';
import { SkinTile } from '@/features/skins/SkinTile';
import { fillPart, floodFill, strokeLine, type Tool } from '@/features/skins/tools';
import { useMyAvatar, useSkin } from '@/hooks/queries';
import type { Skin } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const PALETTE = [...new Set([...CLOTH_COLORS, ...HAIR_COLORS.slice(0, 6), ...SKIN_TONES.slice(0, 6)])];
const SIZES = [
  { v: 2, label: 'Fino' },
  { v: 4, label: 'Medio' },
  { v: 8, label: 'Grueso' },
];

export default function SkinEditor() {
  const params = useLocalSearchParams<{ skinId?: string; template?: string; draft?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const { width } = useWindowDimensions();
  const locks = useLocks();
  const toast = useToast();
  const wide = width >= 900;
  const mine = useMyAvatar();
  const cfg = useMemo(() => ({ ...normalizeConfig(mine.data?.config), faceOverSkin: true }), [mine.data]);
  const existing = useSkin(params.skinId);
  const existingImg = useSkinImg(existing.data?.textureUrl);

  const [initAtlas] = useState<Img>(() => createImg(ATLAS_W, ATLAS_H));
  const atlas = useRef<Img>(initAtlas);
  // shallow snapshot of the atlas used for rendering; refreshed after each edit
  const [skinImg, setSkinImg] = useState<Img>(() => ({ ...initAtlas }));
  const refresh = () => setSkinImg({ ...atlas.current });
  const [saveImg, setSaveImg] = useState<Img | null>(null);
  const [source, setSource] = useState<Skin['source']>('paint');
  const [initialName, setInitialName] = useState<string | undefined>();
  const [ready, setReady] = useState(false);
  const undoStack = useRef<Uint8ClampedArray[]>([]);
  const [part, setPart] = useState<PartId>('torso');
  const [face, setFace] = useState<FaceId>('front');
  const [tool, setTool] = useState<Tool>('pencil');
  const [size, setSize] = useState(4);
  const [color, setColor] = useState('#FF6B3D');
  const [mirror, setMirror] = useState(true);
  const [templates, setTemplates] = useState(false);
  const last = useRef<[number, number] | null>(null);
  const raf = useRef<number | null>(null);

  // initial content: draft (from a drawing) → existing skin → template → empty
  useEffect(() => {
    if (ready) return;
    const draft = params.draft ? takeSkinDraft() : null;
    if (draft) {
      atlas.current = cloneImg(draft.img);
      setSource(draft.source);
      setInitialName(draft.name);
    } else if (params.skinId) {
      if (!existingImg.data) return;
      atlas.current = cloneImg(existingImg.data);
      setSource(existing.data?.source === 'image' ? 'image' : 'paint');
      setInitialName(existing.data?.mine ? existing.data.name : `${existing.data?.name ?? 'Skin'} (copia)`);
    } else if (params.template) {
      atlas.current = cloneImg(builtinSkinImg(params.template));
      setSource('template');
    }
    setReady(true);
    setSkinImg({ ...atlas.current });
  }, [ready, params.draft, params.skinId, params.template, existingImg.data, existing.data]);

  const bump = () => {
    if (raf.current != null) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      refresh();
    });
  };
  const pushUndo = () => {
    undoStack.current.push(new Uint8ClampedArray(atlas.current.data));
    if (undoStack.current.length > 30) undoStack.current.shift();
  };
  const undo = () => {
    const prev = undoStack.current.pop();
    if (!prev) return;
    atlas.current.data.set(prev);
    refresh();
  };

  // derived images (re-computed on each refresh)
  const texture = useAvatarTexture(cfg, skinImg);
  const rect = faceRect(part, face);
  const faceImg = useMemo(() => cropImg(texture, rect.x, rect.y, rect.w, rect.h), [texture, rect.x, rect.y, rect.w, rect.h]);

  const canvasW = Math.min(wide ? 460 : width - 64, 460);
  const scale = Math.max(1, Math.floor(Math.min(canvasW / rect.w, (wide ? 460 : 380) / rect.h)));
  const dispW = rect.w * scale;
  const dispH = rect.h * scale;

  const colorRgba = () => hexToRgba(color);
  const at = (e: GestureResponderEvent): [number, number] => {
    const { locationX, locationY } = e.nativeEvent;
    return [Math.max(0, Math.min(rect.w - 1, Math.floor(locationX / scale))), Math.max(0, Math.min(rect.h - 1, Math.floor(locationY / scale)))];
  };
  const onDown = (e: GestureResponderEvent) => {
    const p = at(e);
    if (tool === 'picker') {
      const px = getPx(texture, rect.x + p[0], rect.y + p[1]);
      setColor(rgbaToHex(px));
      setTool('pencil');
      return;
    }
    pushUndo();
    if (tool === 'fill') {
      floodFill(atlas.current, part, face, p[0], p[1], colorRgba(), mirror);
      refresh();
      return;
    }
    strokeLine(atlas.current, part, face, p, p, size, tool === 'eraser' ? null : colorRgba(), mirror);
    last.current = p;
    bump();
  };
  const onMove = (e: GestureResponderEvent) => {
    if (!last.current || tool === 'fill' || tool === 'picker') return;
    const p = at(e);
    strokeLine(atlas.current, part, face, last.current, p, size, tool === 'eraser' ? null : colorRgba(), mirror);
    last.current = p;
    bump();
  };
  const onUp = () => {
    last.current = null;
    refresh();
  };

  const applyTemplate = (img: Img, src: Skin['source']) => {
    pushUndo();
    atlas.current.data.set(img.data);
    setSource(src);
    setTemplates(false);
    refresh();
  };

  const gridStep = size * scale;
  const tools: { id: Tool; label: string; icon: typeof Brush }[] = [
    { id: 'pencil', label: 'Lápiz', icon: Brush },
    { id: 'eraser', label: 'Goma', icon: Eraser },
    { id: 'fill', label: 'Balde', icon: PaintBucket },
    { id: 'picker', label: 'Gotario', icon: Pipette },
  ];

  const canvas = (
    <View style={{ alignItems: 'center', gap: 10 }}>
      <View
        style={{ width: dispW + 4, height: dispH + 4, borderWidth: 2, borderColor: c.border, borderRadius: radius.sm, backgroundColor: palette.cream, boxShadow: `4px 4px 0px ${c.shadow}` }}
      >
        <View
          style={{ width: dispW, height: dispH }}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderTerminationRequest={() => false}
          onResponderGrant={onDown}
          onResponderMove={onMove}
          onResponderRelease={onUp}
          onResponderTerminate={onUp}
          accessibilityLabel={`Lienzo: ${PART_LABEL[part]}, ${FACE_LABEL[face]}`}
        >
          <PixelImage img={faceImg} width={dispW} height={dispH} />
          {gridStep >= 12 && (
            <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
              {Array.from({ length: Math.floor(rect.w / size) - 1 }, (_, i) => (
                <View key={`v${i}`} style={{ position: 'absolute', left: (i + 1) * gridStep, top: 0, bottom: 0, width: 1, backgroundColor: 'rgba(30,27,46,0.12)' }} />
              ))}
              {Array.from({ length: Math.floor(rect.h / size) - 1 }, (_, i) => (
                <View key={`h${i}`} style={{ position: 'absolute', top: (i + 1) * gridStep, left: 0, right: 0, height: 1, backgroundColor: 'rgba(30,27,46,0.12)' }} />
              ))}
            </View>
          )}
        </View>
      </View>
      <Text variant="small" muted>
        {PART_LABEL[part]} · {FACE_LABEL[face]}
      </Text>
    </View>
  );

  const preview = (
    <View style={{ height: wide ? 300 : 220, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, backgroundColor: palette.sky, overflow: 'hidden' }}>
      {ready && <Avatar3D config={cfg} texture={texture} style={{ flex: 1 }} accessibilityLabel="Vista previa 3D de tu skin" />}
    </View>
  );

  const toolbar = (
    <Card>
      <View style={{ gap: 12 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PART_IDS.map((p) => (
            <Chip key={p} label={PART_LABEL[p]} selected={part === p} onPress={() => setPart(p)} />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {FACE_IDS.map((f) => (
            <Chip key={f} small label={FACE_LABEL[f]} selected={face === f} onPress={() => setFace(f)} />
          ))}
        </ScrollView>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {tools.map((t) => (
            <Button key={t.id} icon={t.icon} label={t.label} size="sm" variant={tool === t.id ? 'primary' : 'secondary'} onPress={() => setTool(t.id)} />
          ))}
          <Button icon={FlipHorizontal2} label={mirror ? 'Espejo: sí' : 'Espejo: no'} size="sm" variant={mirror ? 'mint' : 'secondary'} onPress={() => setMirror(!mirror)} accessibilityLabel="Espejo izquierda y derecha" />
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {SIZES.map((s) => (
            <Chip key={s.v} small label={s.label} selected={size === s.v} onPress={() => setSize(s.v)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: color, borderWidth: 3, borderColor: c.border }} />
          <Text variant="small">Color elegido</Text>
        </View>
        <ColorRow colors={PALETTE} value={color} onChange={(col) => { setColor(col); if (tool === 'eraser' || tool === 'picker') setTool('pencil'); }} size={30} />
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button label="Pintar toda la parte" size="sm" variant="secondary" onPress={() => { pushUndo(); fillPart(atlas.current, part, hexToRgba(color), FACE_IDS); if (mirror && part !== 'head' && part !== 'torso') fillPart(atlas.current, (part.endsWith('L') ? part.replace('L', 'R') : part.replace('R', 'L')) as PartId, hexToRgba(color), FACE_IDS); refresh(); }} />
          <Button label="Borrar esta cara" size="sm" variant="ghost" onPress={() => { pushUndo(); fillPart(atlas.current, part, null, [face]); refresh(); }} />
        </View>
      </View>
    </Card>
  );

  return (
    <Screen
      title={params.skinId && existing.data?.mine ? 'Editar skin' : 'Pintar skin'}
      subtitle="Elige una parte, una cara y ¡a pintar! 🎨"
      back
      maxWidth={1100}
      actions={
        <>
          <Button icon={Undo2} label="Deshacer" size="sm" variant="secondary" onPress={undo} />
          <Button icon={LayoutTemplate} label="Plantillas" size="sm" variant="sunshine" onPress={() => setTemplates(true)} />
          <Button icon={Save} label="Guardar" size="sm" onPress={() => setSaveImg(cloneImg(atlas.current))} disabled={!ready} />
        </>
      }
    >
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ flex: 1, gap: 14 }}>
            {canvas}
            {preview}
          </View>
          <View style={{ flex: 1 }}>{toolbar}</View>
        </View>
      ) : (
        <>
          {preview}
          {canvas}
          {toolbar}
        </>
      )}

      <AppModal visible={templates} onClose={() => setTemplates(false)} title="Plantillas" subtitle="Empieza desde una idea (reemplaza lo pintado)" maxWidth={720}>
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Button label="En blanco" size="sm" variant="secondary" onPress={() => applyTemplate(createImg(ATLAS_W, ATLAS_H), 'paint')} />
            <Button label="Mi ropa actual" size="sm" variant="secondary" onPress={() => applyTemplate(outfitLayer(cfg), 'paint')} />
          </View>
          <SectionTitle title="Galería Pandi" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {BUILTIN_SKINS.map((s) => {
              const lv = locks.lockLevel(`skin:${s.id}`); // progress: level-locked templates
              return (
                <View key={s.id}>
                  <SkinTile name={`${s.emoji} ${s.name}`} img={builtinSkinImg(s.id)} width={92} onPress={() => (lv ? toast.error('🔒 Todavía no', `Se desbloquea en el nivel ${lv}`) : applyTemplate(builtinSkinImg(s.id), 'template'))} />
                  {!!lv && <LockTag level={lv} />}
                </View>
              );
            })}
          </View>
        </View>
      </AppModal>
      <SaveSkinModal
        visible={saveImg != null}
        onClose={() => setSaveImg(null)}
        img={saveImg}
        source={source}
        initialName={initialName}
        editing={existing.data?.mine ? existing.data : null}
      />
    </Screen>
  );
}
