import * as ImagePicker from 'expo-image-picker';
import { Camera, Eraser, Hand, ImagePlus, Minus, PenLine, Plus, Scissors, Send, Smile, Sparkles, Trash2, Type, Undo2, Wand2 } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, ClipPath, Defs, G, Image as SvgImage, Mask, Path, Rect, Text as SvgText } from 'react-native-svg';

import { AppModal, Button, Chip, Text, TextField, useToast } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import type { CustomSticker } from '@/lib/api-types';
import { prepareImage } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts, palette, radius } from '@/theme/tokens';
import { useCreateSticker } from './api';
import { addDieCutOutline, cutoutSupported, exportSvgElement, removePaperBackground, removePersonBackground } from './cutout';

const N = 512;
type Tool = 'move' | 'pen' | 'eraser' | 'crop' | 'text' | 'emoji';
type Crop = 'circle' | 'square' | 'free' | 'none';
interface Photo {
  href: string;
  w: number;
  h: number;
}
interface Stroke {
  pts: number[];
  color: string;
  width: number;
}
interface TextItem {
  id: string;
  kind: 'text' | 'emoji';
  x: number;
  y: number;
  text: string;
  size: number;
  fill: string;
  outline: string | null;
}

const PEN_COLORS = [palette.ink, palette.paper, palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum, palette.grape, palette.danger];
const STAMPS = ['😂', '😍', '😎', '🥳', '😱', '🤩', '👍', '🙌', '💖', '⭐', '✨', '🔥', '🎉', '👑', '🌈', '🐼', '🐶', '🐱', '🦄', '🍕', '⚽', '🎮', '💯', '🇨🇱'];
const TEXT_STYLES: { label: string; fill: string; outline: string | null }[] = [
  { label: 'Blanco', fill: palette.paper, outline: palette.ink },
  { label: 'Tinta', fill: palette.ink, outline: palette.paper },
  { label: 'Naranjo', fill: palette.tangerine, outline: palette.ink },
  { label: 'Amarillo', fill: palette.sunshine, outline: palette.ink },
  { label: 'Rosado', fill: palette.bubblegum, outline: palette.ink },
  { label: 'Sin borde', fill: palette.ink, outline: null },
];
const uid = () => Math.random().toString(36).slice(2, 9);
const pathOf = (pts: number[]) => (pts.length < 2 ? '' : `M${pts[0]} ${pts[1]}` + (pts.length === 2 ? ` L${pts[0] + 0.1} ${pts[1]}` : pts.slice(2).reduce((acc, v, i) => acc + (i % 2 ? ` ${v.toFixed(1)}` : ` L${v.toFixed(1)}`), '')));
const shapePath = (crop: Crop, lasso: number[]) =>
  crop === 'circle' ? 'M256 26 A230 230 0 1 1 255.9 26 Z' : crop === 'square' ? 'M70 26 H442 Q486 26 486 70 V442 Q486 486 442 486 H70 Q26 486 26 442 V70 Q26 26 70 26 Z' : crop === 'free' && lasso.length > 6 ? pathOf(lasso) + ' Z' : `M0 0 H${N} V${N} H0 Z`;

/** Asks for permission (camera), opens the picker and downsizes the photo. `'denied'` without camera permission, null if cancelled. */
async function loadPhoto(camera: boolean, onPreparing: () => void): Promise<Photo | 'denied' | null> {
  if (camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return 'denied';
  }
  const launch = camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const res = await launch({ mediaTypes: ['images'], quality: 1 });
  const asset = res.canceled ? undefined : res.assets?.[0];
  if (!asset) return null;
  onPreparing();
  const img = await prepareImage(asset.uri, 900, 0.88);
  return { href: img.dataUrl, w: img.width, h: img.height };
}

async function cutBackground(href: string, mode: 'paper' | 'person', border: boolean): Promise<Photo> {
  const cut = mode === 'person' ? await removePersonBackground(href) : await removePaperBackground(href);
  const out = border ? await addDieCutOutline(cut.dataUrl) : cut;
  return { href: out.dataUrl, w: out.width, h: out.height };
}

async function rasterize(hostId: string, getSvg: () => unknown) {
  // let the selection outline disappear before rasterizing
  await new Promise((r) => setTimeout(r, 60));
  return exportSvgElement(hostId, getSvg() as never);
}

/** checkerboard = transparent */
function Checkerboard({ size, color }: { size: number; color: string }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', inset: 0, flexDirection: 'row', flexWrap: 'wrap', opacity: 0.5 }}>
      {Array.from({ length: 64 }, (_, i) => (
        <View key={i} style={{ width: size / 8, height: size / 8, backgroundColor: (Math.floor(i / 8) + i) % 2 ? color : 'transparent' }} />
      ))}
    </View>
  );
}

/** One pen / eraser stroke: finished strokes keep their identity, so only the one being drawn re-renders. */
function StrokePath({ stroke, color }: { stroke: Stroke; color: string }) {
  return <Path d={pathOf(stroke.pts)} stroke={color} strokeWidth={stroke.width} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
}

function ItemArt({ it, selected, fontFamily }: { it: TextItem; selected: boolean; fontFamily: string }) {
  const boxW = it.kind === 'emoji' ? it.size : Math.max(it.size, [...it.text].length * it.size * 0.58);
  return (
    <G>
      {it.outline && (
        <SvgText x={it.x} y={it.y} fontSize={it.size} fontFamily={fontFamily} fontWeight="800" textAnchor="middle" alignmentBaseline="middle" fill={it.outline} stroke={it.outline} strokeWidth={it.size / 5} strokeLinejoin="round">
          {it.text}
        </SvgText>
      )}
      <SvgText x={it.x} y={it.y} fontSize={it.size} fontFamily={it.kind === 'emoji' ? undefined : fontFamily} fontWeight="800" textAnchor="middle" alignmentBaseline="middle" fill={it.fill}>
        {it.text}
      </SvgText>
      {selected && <Rect x={it.x - boxW / 2 - 10} y={it.y - it.size * 0.6 - 8} width={boxW + 20} height={it.size * 1.2 + 16} rx={14} stroke={palette.tangerine} strokeWidth={4} strokeDasharray="12 8" fill="none" />}
    </G>
  );
}

export function StickerCreator({ visible, onClose, onCreated }: { visible: boolean; onClose: () => void; onCreated: (s: CustomSticker, send: boolean) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const create = useCreateSticker();
  const { width } = useWindowDimensions();
  const size = Math.min(width - 48, 360);
  const k = N / size;
  const [hostId] = useState(() => `sticker-canvas-${uid()}`);
  const svgRef = useRef<Svg>(null);

  const [step, setStep] = useState<'source' | 'edit'>('source');
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [original, setOriginal] = useState<Photo | null>(null);
  const [cutout, setCutout] = useState(false);
  const [paper, setPaper] = useState(false);
  const [tf, setTf] = useState({ s: 1, x: 0, y: 0 });
  const [tool, setTool] = useState<Tool>('move');
  const [crop, setCrop] = useState<Crop>('circle');
  const [lasso, setLasso] = useState<number[]>([]);
  const [border, setBorder] = useState(true);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [erase, setErase] = useState<Stroke[]>([]);
  const [items, setItems] = useState<TextItem[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [penColor, setPenColor] = useState<string>(palette.ink);
  const [penWidth, setPenWidth] = useState(12);
  const [draft, setDraft] = useState('');
  const [textStyle, setTextStyle] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [history, setHistory] = useState<('stroke' | 'erase' | 'item' | 'lasso')[]>([]);
  const drag = useRef<{ mode: 'item' | 'photo'; id?: string; sx: number; sy: number; ox: number; oy: number } | null>(null);

  const reset = () => {
    setStep('source');
    setPhoto(null);
    setOriginal(null);
    setCutout(false);
    setPaper(false);
    setTf({ s: 1, x: 0, y: 0 });
    setTool('move');
    setCrop('circle');
    setLasso([]);
    setBorder(true);
    setStrokes([]);
    setErase([]);
    setItems([]);
    setSelected(null);
    setDraft('');
    setHistory([]);
  };
  const close = () => {
    reset();
    onClose();
  };

  const fit = (p: Photo) => {
    const s = Math.max(N / p.w, N / p.h);
    setTf({ s, x: (N - p.w * s) / 2, y: (N - p.h * s) / 2 });
  };

  const pick = async (camera: boolean) => {
    const p = await loadPhoto(camera, () => setBusy('Preparando foto…')).catch((e: unknown) => {
      toast.error('No se pudo abrir la foto', errorMessage(e));
      return null;
    });
    setBusy(null);
    if (p === 'denied') {
      toast.error('Sin permiso', 'Necesitamos la cámara para sacar la foto');
      return;
    }
    if (!p) return;
    setPhoto(p);
    setOriginal(p);
    fit(p);
    setPaper(false);
    setStep('edit');
  };

  const blank = () => {
    setPhoto(null);
    setPaper(true);
    setTool('pen');
    setStep('edit');
  };

  const removeBg = async (mode: 'paper' | 'person') => {
    if (!original) return;
    setBusy(mode === 'person' ? 'Buscando a la persona… 🪄' : 'Quitando el fondo… 🪄');
    const p = await cutBackground(original.href, mode, border).catch((e: unknown) => {
      toast.error('No pudimos quitar el fondo', errorMessage(e));
      return null;
    });
    setBusy(null);
    if (!p) return;
    setPhoto(p);
    fit(p);
    setCutout(true);
    setCrop('none');
    setTool('move');
    toast.success('¡Listo! ✨', 'Si quedó algo, usa la goma.');
  };

  const toggleBorder = async () => {
    const next = !border;
    setBorder(next);
    // cutouts have the border baked in → redo it
    if (cutout && original) {
      setCutout(false);
      setPhoto(original);
      fit(original);
      setCrop('circle');
      toast.show({ title: 'Vuelve a tocar "Quitar fondo"', message: 'para aplicar el cambio de borde', tone: 'info' });
    }
  };

  // ---------- gestures ----------
  const pt = (e: GestureResponderEvent) => [e.nativeEvent.locationX * k, e.nativeEvent.locationY * k] as const;
  const hit = (x: number, y: number) =>
    [...items].reverse().find((it) => {
      const w = it.kind === 'emoji' ? it.size : Math.max(it.size, [...it.text].length * it.size * 0.58);
      return Math.abs(x - it.x) < w / 2 + 16 && Math.abs(y - it.y) < it.size * 0.6 + 16;
    });

  const onGrant = (e: GestureResponderEvent) => {
    const [x, y] = pt(e);
    if (tool === 'pen') setStrokes((s) => [...s, { pts: [x, y], color: penColor, width: penWidth }]);
    else if (tool === 'eraser') setErase((s) => [...s, { pts: [x, y], color: '#000', width: penWidth * 2.4 }]);
    else if (tool === 'crop' && crop === 'free') setLasso([x, y]);
    else {
      const it = hit(x, y);
      if (it) {
        setSelected(it.id);
        drag.current = { mode: 'item', id: it.id, sx: x, sy: y, ox: it.x, oy: it.y };
      } else {
        setSelected(null);
        drag.current = photo ? { mode: 'photo', sx: x, sy: y, ox: tf.x, oy: tf.y } : null;
      }
    }
  };
  const onMove = (e: GestureResponderEvent) => {
    const [x, y] = pt(e);
    const add = (arr: Stroke[]) => {
      const last = arr[arr.length - 1];
      if (!last) return arr;
      const lx = last.pts[last.pts.length - 2]!;
      const ly = last.pts[last.pts.length - 1]!;
      if (Math.hypot(x - lx, y - ly) < 3) return arr;
      return [...arr.slice(0, -1), { ...last, pts: [...last.pts, x, y] }];
    };
    if (tool === 'pen') setStrokes(add);
    else if (tool === 'eraser') setErase(add);
    else if (tool === 'crop' && crop === 'free') setLasso((l) => (l.length && Math.hypot(x - l[l.length - 2]!, y - l[l.length - 1]!) < 4 ? l : [...l, x, y]));
    else if (drag.current) {
      const d = drag.current;
      if (d.mode === 'item') setItems((arr) => arr.map((it) => (it.id === d.id ? { ...it, x: Math.max(0, Math.min(N, d.ox + x - d.sx)), y: Math.max(0, Math.min(N, d.oy + y - d.sy)) } : it)));
      else setTf((t) => ({ ...t, x: d.ox + x - d.sx, y: d.oy + y - d.sy }));
    }
  };
  const onRelease = () => {
    if (tool === 'pen') setHistory((h) => [...h, 'stroke']);
    else if (tool === 'eraser') setHistory((h) => [...h, 'erase']);
    else if (tool === 'crop' && crop === 'free') setHistory((h) => [...h, 'lasso']);
    drag.current = null;
  };

  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    setHistory((h) => h.slice(0, -1));
    if (last === 'stroke') setStrokes((s) => s.slice(0, -1));
    else if (last === 'erase') setErase((s) => s.slice(0, -1));
    else if (last === 'item') setItems((s) => s.slice(0, -1));
    else if (last === 'lasso') setLasso([]);
  };

  const zoom = (f: number) =>
    setTf((t) => {
      const s = Math.max(0.05, t.s * f);
      const cx = N / 2;
      return { s, x: cx - (cx - t.x) * (s / t.s), y: cx - (cx - t.y) * (s / t.s) };
    });

  const addText = () => {
    const t = draft.trim().slice(0, 40);
    if (!t) return;
    const st = TEXT_STYLES[textStyle]!;
    const it: TextItem = { id: uid(), kind: 'text', x: N / 2, y: N - 90, text: t, size: Math.max(44, Math.min(84, 640 / [...t].length)), fill: st.fill, outline: st.outline };
    setItems((s) => [...s, it]);
    setSelected(it.id);
    setHistory((h) => [...h, 'item']);
    setDraft('');
    setTool('move');
  };
  const addStamp = (emoji: string) => {
    const it: TextItem = { id: uid(), kind: 'emoji', x: 120 + Math.random() * 270, y: 120 + Math.random() * 270, text: emoji, size: 110, fill: palette.ink, outline: null };
    setItems((s) => [...s, it]);
    setSelected(it.id);
    setHistory((h) => [...h, 'item']);
  };
  const sel = items.find((i) => i.id === selected);
  const resizeSel = (f: number) => setItems((arr) => arr.map((it) => (it.id === selected ? { ...it, size: Math.max(20, Math.min(260, it.size * f)) } : it)));
  const deleteSel = () => {
    setItems((arr) => arr.filter((it) => it.id !== selected));
    setSelected(null);
  };

  const save = async (send: boolean) => {
    setSelected(null);
    setBusy('Creando tu sticker… ✂️');
    const text = items
      .filter((i) => i.kind === 'text')
      .map((i) => i.text)
      .join(' ');
    const emoji = items.find((i) => i.kind === 'emoji')?.text;
    const created = await rasterize(hostId, () => svgRef.current)
      .then((out) => create.mutateAsync({ base64: out.base64, mime: out.mime, text: text || undefined, emoji }))
      .catch((e: unknown) => {
        toast.error('No se pudo crear', errorMessage(e));
        return null;
      });
    if (created) {
      toast.success('¡Sticker creado! 🎉', 'Lo guardamos en "Mis stickers".');
      onCreated(created, send);
      reset();
    }
    setBusy(null);
  };

  // ---------- render ----------
  const clipD = shapePath(crop, lasso);
  const clipped = crop !== 'none' && !(crop === 'free' && lasso.length <= 6);
  const showLassoDraft = tool === 'crop' && crop === 'free' && lasso.length > 2;
  const fontFamily = `${fonts.display}, 'Arial Black', sans-serif`;

  const canvas = (
    <View
      nativeID={hostId}
      style={{ width: size, height: size, alignSelf: 'center', borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, overflow: 'hidden', backgroundColor: c.surfaceAlt }}
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={onGrant}
      onResponderMove={onMove}
      onResponderRelease={onRelease}
      onResponderTerminationRequest={() => false}
    >
      <Checkerboard size={size} color={c.borderSoft} />
      <View pointerEvents="none" style={{ width: size, height: size }}>
        <Svg ref={svgRef} width={size} height={size} viewBox={`0 0 ${N} ${N}`}>
          <Defs>
            <ClipPath id={`${hostId}-clip`}>
              <Path d={clipD} />
            </ClipPath>
            <Mask id={`${hostId}-erase`} maskUnits="userSpaceOnUse" x={0} y={0} width={N} height={N}>
              <Rect x={0} y={0} width={N} height={N} fill="#fff" />
              {erase.map((s, i) => (
                <StrokePath key={i} stroke={s} color="#000" />
              ))}
            </Mask>
          </Defs>
          {clipped && border && (
            <G>
              <Path d={clipD} stroke={palette.ink} strokeWidth={40} strokeLinejoin="round" fill="none" />
              <Path d={clipD} stroke={palette.paper} strokeWidth={30} strokeLinejoin="round" fill="none" />
            </G>
          )}
          <G clipPath={clipped ? `url(#${hostId}-clip)` : undefined}>
            <G mask={`url(#${hostId}-erase)`}>
              {paper && <Path d={clipped ? clipD : `M0 0 H${N} V${N} H0 Z`} fill={palette.paper} />}
              {photo && <SvgImage href={photo.href} x={tf.x} y={tf.y} width={photo.w * tf.s} height={photo.h * tf.s} preserveAspectRatio="none" />}
              {strokes.map((s, i) => (
                <StrokePath key={i} stroke={s} color={s.color} />
              ))}
            </G>
          </G>
          {items.map((it) => (
            <ItemArt key={it.id} it={it} selected={selected === it.id} fontFamily={fontFamily} />
          ))}
          {showLassoDraft && <Path d={pathOf(lasso)} stroke={palette.tangerine} strokeWidth={5} strokeDasharray="14 10" fill="none" />}
          {tool === 'crop' && crop === 'free' && lasso.length === 0 && <Circle cx={N / 2} cy={N / 2} r={2} fill="none" />}
        </Svg>
      </View>
    </View>
  );

  const toolBtn = (t: Tool, label: string, Icon: typeof Hand) => (
    <Chip key={t} label={label} icon={Icon} selected={tool === t} onPress={() => setTool(t)} small />
  );

  return (
    <AppModal visible={visible} onClose={close} title="Crear sticker" subtitle={step === 'source' ? 'Con una foto, tu dibujo o desde cero' : 'Recorta, dibuja y decora'} maxWidth={560}>
      {step === 'source' ? (
        <View style={{ gap: 12 }}>
          {Platform.OS !== 'web' && <Button label="Sacar una foto" icon={Camera} variant="mint" onPress={() => pick(true)} full />}
          <Button label={Platform.OS === 'web' ? 'Subir una foto o un dibujo' : 'Elegir de la galería'} icon={ImagePlus} onPress={() => pick(false)} full loading={!!busy} />
          <Button label="Dibujar desde cero" icon={PenLine} variant="secondary" onPress={blank} full />
          <Text variant="small" muted center>
            Tip: dibuja en tu cuaderno, sácale una foto y conviértela en sticker ✏️
          </Text>
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          {canvas}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {toolBtn('move', 'Mover', Hand)}
            {toolBtn('pen', 'Lápiz', PenLine)}
            {(photo || paper) && toolBtn('eraser', 'Goma', Eraser)}
            {toolBtn('crop', 'Recortar', Scissors)}
            {toolBtn('text', 'Texto', Type)}
            {toolBtn('emoji', 'Emoji', Smile)}
            <Chip label={border ? 'Borde ✓' : 'Borde'} icon={Sparkles} selected={border} onPress={toggleBorder} small />
            <Chip label="Deshacer" icon={Undo2} onPress={undo} small />
          </ScrollView>

          {tool === 'move' && !sel && photo && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="small" muted>
                Arrastra la foto ·
              </Text>
              <Button label="Achicar" icon={Minus} size="sm" variant="secondary" onPress={() => zoom(1 / 1.15)} />
              <Button label="Agrandar" icon={Plus} size="sm" variant="secondary" onPress={() => zoom(1.15)} />
            </View>
          )}
          {sel && (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
              <Button label="Más chico" icon={Minus} size="sm" variant="secondary" onPress={() => resizeSel(1 / 1.15)} />
              <Button label="Más grande" icon={Plus} size="sm" variant="secondary" onPress={() => resizeSel(1.15)} />
              <Button label="Quitar" icon={Trash2} size="sm" variant="danger" onPress={deleteSel} />
            </View>
          )}
          {(tool === 'pen' || tool === 'eraser') && (
            <View style={{ gap: 8 }}>
              {tool === 'pen' && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
                  {PEN_COLORS.map((col) => (
                    <Pressable
                      key={col}
                      onPress={() => setPenColor(col)}
                      accessibilityLabel={`Color ${col}`}
                      style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: col, borderWidth: penColor === col ? 4 : 2, borderColor: penColor === col ? palette.tangerine : c.border }}
                    />
                  ))}
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center' }}>
                <Text variant="small">Grosor</Text>
                {[6, 12, 22, 36].map((w) => (
                  <Chip key={w} label={w === 6 ? 'Fino' : w === 12 ? 'Medio' : w === 22 ? 'Grueso' : 'Mega'} selected={penWidth === w} onPress={() => setPenWidth(w)} small />
                ))}
              </View>
              {tool === 'eraser' && (
                <Text variant="small" muted center>
                  Pasa el dedo por lo que quieras borrar.
                </Text>
              )}
            </View>
          )}
          {tool === 'crop' && (
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                <Chip label="⭕ Círculo" selected={crop === 'circle'} onPress={() => setCrop('circle')} small />
                <Chip label="⬜ Cuadrado" selected={crop === 'square'} onPress={() => setCrop('square')} small />
                <Chip label="✍️ Libre" selected={crop === 'free'} onPress={() => setCrop('free')} small />
                <Chip label="🚫 Sin recorte" selected={crop === 'none'} onPress={() => setCrop('none')} small />
              </View>
              {crop === 'free' && (
                <Text variant="small" muted center>
                  Dibuja una línea alrededor de lo que quieres recortar.
                </Text>
              )}
              {photo && original && (
                <View style={{ gap: 6 }}>
                  <Text variant="bodyBold" center>
                    🪄 Quitar fondo
                  </Text>
                  {cutoutSupported ? (
                    <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                      <Button label="Dibujo en papel" icon={Wand2} size="sm" variant="sunshine" onPress={() => removeBg('paper')} loading={!!busy} />
                      <Button label="Persona (foto)" icon={Wand2} size="sm" variant="sunshine" onPress={() => removeBg('person')} loading={!!busy} />
                    </View>
                  ) : (
                    <Text variant="small" muted center>
                      En el celular usa “Libre” para recortar y la goma para limpiar el fondo.
                    </Text>
                  )}
                </View>
              )}
            </View>
          )}
          {tool === 'text' && (
            <View style={{ gap: 8 }}>
              <TextField placeholder="Escribe algo corto y amable…" value={draft} onChangeText={setDraft} maxLength={40} onSubmitEditing={addText} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
                {TEXT_STYLES.map((s, i) => (
                  <Chip key={s.label} label={s.label} selected={textStyle === i} onPress={() => setTextStyle(i)} small />
                ))}
              </View>
              <Button label="Agregar texto" icon={Type} size="sm" onPress={addText} disabled={!draft.trim()} />
            </View>
          )}
          {tool === 'emoji' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}>
              {STAMPS.map((e) => (
                <Pressable key={e} onPress={() => addStamp(e)} accessibilityLabel={`Agregar ${e}`} style={({ pressed }) => ({ width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: pressed ? c.surfaceAlt : 'transparent' })}>
                  <Text style={{ fontSize: 28, lineHeight: 34 }}>{e}</Text>
                </Pressable>
              ))}
            </View>
          )}

          {busy && (
            <Text variant="small" center muted>
              {busy}
            </Text>
          )}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button label="Reiniciar" variant="ghost" onPress={reset} style={{ flex: 1 }} />
            <Button label="Guardar" variant="secondary" onPress={() => save(false)} loading={create.isPending} style={{ flex: 1 }} />
            <Button label="Enviar" icon={Send} onPress={() => save(true)} loading={create.isPending} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </AppModal>
  );
}
