/** "Skin desde un dibujo": photo of a drawing or an image → crop with 4 corners → clean paper → map to a skin (offline). */
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Brush, Camera, Check, ImagePlus, Maximize, RotateCcw, Save, Wand2 } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, useWindowDimensions, View } from 'react-native';
import Svg, { Polygon, Rect as SvgRect } from 'react-native-svg';

import { Button, Card, Chip, EmptyState, PandiLoader, Screen, Segmented, SectionTitle, Switch, Text, useToast } from '@/components/ui';
import { Avatar3D } from '@/features/avatar3d/Avatar3D';
import { normalizeConfig } from '@/features/avatar3d/catalog';
import { useAvatarTexture } from '@/features/avatar3d/hooks';
import { PixelImage } from '@/features/avatar3d/PixelImage';
import { rgbaToHex, type Img } from '@/features/avatar3d/pixels';
import { setSkinDraft } from '@/features/skins/draft';
import { BODY_GUIDE, guessQuad, processImage, warpQuad, type ImageSkinOptions, type Pt, type SkinMode } from '@/features/skins/imageToSkin';
import { loadImageRGBA } from '@/features/skins/loadImage';
import { SaveSkinModal } from '@/features/skins/SaveSkinModal';
import { useMe, useMyAvatar } from '@/hooks/queries';
import { pickImageUri } from '@/lib/media';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

type Step = 'pick' | 'crop' | 'adjust';
const HANDLE = 30;

export default function SkinFromImage() {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const me = useMe();
  const mine = useMyAvatar();
  const cfg = useMemo(() => ({ ...normalizeConfig(mine.data?.config), faceOverSkin: true }), [mine.data]);
  const [step, setStep] = useState<Step>('pick');
  const [uri, setUri] = useState<string | null>(null);
  const [src, setSrc] = useState<Img | null>(null);
  const [quad, setQuad] = useState<[Pt, Pt, Pt, Pt] | null>(null);
  const [loading, setLoading] = useState(false);
  const [warped, setWarped] = useState<Img | null>(null);
  const [opts, setOpts] = useState<ImageSkinOptions>({ mode: 'polera', enhance: true, removeBg: true, bgThreshold: 0.18, pixel: 2, colors: 12, tile: 24 });
  const [saving, setSaving] = useState(false);

  const imagesOff = me.data?.role === 'child' && me.data.settings?.canImages === false;

  const pick = async (camera: boolean) => {
    const u = await pickImageUri({ camera });
    if (!u) return;
    setLoading(true);
    try {
      const img = await loadImageRGBA(u);
      setUri(u);
      setSrc(img);
      setQuad(guessQuad(img));
      setStep('crop');
    } catch (e) {
      console.warn('[skin-from-image] load failed', e);
      toast.error('No pudimos abrir esa imagen', 'Prueba con otra foto 🙂');
    } finally {
      setLoading(false);
    }
  };

  const goAdjust = () => {
    if (!src || !quad) return;
    setWarped(warpQuad(src, quad, 256));
    setStep('adjust');
  };

  const result = useMemo(() => (warped ? processImage(warped, opts) : null), [warped, opts]);
  const texture = useAvatarTexture(cfg, result?.atlas ?? null);

  if (imagesOff) {
    return (
      <Screen title="Skin desde un dibujo" back>
        <EmptyState emoji="🖼️" title="Las imágenes están apagadas" message="Tus papás desactivaron las imágenes. Puedes pintar una skin en el editor 🎨" action={<Button label="Ir al editor" icon={Brush} onPress={() => router.replace('/app/avatar/editor')} />} />
      </Screen>
    );
  }

  const set = <K extends keyof ImageSkinOptions>(k: K, v: ImageSkinOptions[K]) => setOpts((o) => ({ ...o, [k]: v }));

  return (
    <Screen title="Skin desde un dibujo" subtitle="Saca una foto a tu dibujo y conviértelo en skin ✨" back maxWidth={1100}>
      {step === 'pick' && (
        <Card>
          <View style={{ gap: 16, alignItems: 'center', paddingVertical: 12 }}>
            <Text style={{ fontSize: 56 }}>🖍️</Text>
            <Text variant="h2" center>
              ¡Dibuja tu skin en tu cuaderno!
            </Text>
            <Text muted center>
              Usa colores fuertes sobre papel blanco. También puedes elegir una imagen que guardaste.
            </Text>
            {loading ? (
              <PandiLoader />
            ) : (
              <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
                {Platform.OS !== 'web' && <Button icon={Camera} label="Sacar foto" size="lg" onPress={() => pick(true)} />}
                <Button icon={ImagePlus} label="Elegir imagen" size="lg" variant={Platform.OS === 'web' ? 'primary' : 'secondary'} onPress={() => pick(false)} />
              </View>
            )}
            <Text variant="small" muted center>
              Tip: para «Todo el cuerpo» dibuja tu personaje de frente, con la cabeza arriba y las piernas abajo.
            </Text>
          </View>
        </Card>
      )}

      {step === 'crop' && src && quad && uri && (
        <Card>
          <View style={{ gap: 14 }}>
            <SectionTitle title="1. Ajusta las esquinas" subtitle="Mueve los puntos a las esquinas de tu dibujo" />
            <CornerCropper uri={uri} img={src} quad={quad} onChange={setQuad} maxWidth={Math.min(width - 64, 520)} />
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button icon={Maximize} label="Toda la imagen" size="sm" variant="secondary" onPress={() => setQuad([[0, 0], [src.w, 0], [src.w, src.h], [0, src.h]])} />
              <Button icon={RotateCcw} label="Otra imagen" size="sm" variant="ghost" onPress={() => setStep('pick')} />
              <View style={{ flex: 1 }} />
              <Button icon={Check} label="Siguiente" onPress={goAdjust} />
            </View>
          </View>
        </Card>
      )}

      {step === 'adjust' && result && (
        <View style={{ flexDirection: wide ? 'row' : 'column', gap: 16, alignItems: wide ? 'flex-start' : 'stretch' }}>
          <View style={{ flex: 1, gap: 12 }}>
            <View style={{ height: wide ? 420 : 300, borderRadius: radius.xl, borderWidth: 2, borderColor: c.border, backgroundColor: palette.mint, overflow: 'hidden', boxShadow: `4px 4px 0px ${c.shadow}` }}>
              <Avatar3D config={cfg} texture={texture} style={{ flex: 1 }} accessibilityLabel="Vista previa 3D de la skin hecha con tu dibujo" />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Button icon={RotateCcw} label="Esquinas" size="sm" variant="ghost" onPress={() => setStep('crop')} />
              <Button
                icon={Brush}
                label="Retocar en el editor"
                size="sm"
                variant="secondary"
                onPress={() => {
                  setSkinDraft({ img: result.atlas, source: 'image', name: 'Mi dibujo' });
                  router.push({ pathname: '/app/avatar/editor', params: { draft: '1' } });
                }}
              />
              <Button icon={Save} label="Guardar skin" size="sm" onPress={() => setSaving(true)} />
            </View>
          </View>
          <Card style={{ flex: 1 }}>
            <View style={{ gap: 14 }}>
              <SectionTitle title="2. ¿Dónde va tu dibujo?" />
              <Segmented<SkinMode>
                value={opts.mode}
                onChange={(m) => set('mode', m)}
                options={[
                  { value: 'polera', label: '👕 Polera' },
                  { value: 'cuerpo', label: '🧍 Todo el cuerpo' },
                  { value: 'patron', label: '🔁 Patrón' },
                ]}
              />
              <View style={{ alignItems: 'center' }}>
                <View>
                  <PixelImage img={result.processed} width={Math.min(260, width - 96)} smooth={opts.pixel === 1} style={{ backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: c.border, borderRadius: radius.sm }} />
                  {opts.mode === 'cuerpo' && <BodyGuide width={Math.min(260, width - 96)} height={(Math.min(260, width - 96) * result.processed.h) / result.processed.w} />}
                </View>
                {opts.mode === 'cuerpo' && (
                  <Text variant="tiny" muted center style={{ marginTop: 6 }}>
                    Las cajas muestran dónde queda cada parte. Si no calza, ajusta las esquinas.
                  </Text>
                )}
              </View>
              <SectionTitle title="3. Hazla más bonita" />
              <Switch label="Limpiar el papel" description="Quita lo gris de la foto y aviva los colores" value={opts.enhance} onChange={(v) => set('enhance', v)} />
              <Switch label="Quitar el fondo" description="Lo que es del color del papel queda transparente" value={opts.removeBg} onChange={(v) => set('removeBg', v)} />
              {opts.removeBg && (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {[
                    { v: 0.1, l: 'Poquito' },
                    { v: 0.18, l: 'Normal' },
                    { v: 0.3, l: 'Harto' },
                  ].map((t) => (
                    <Chip key={t.v} small label={t.l} selected={opts.bgThreshold === t.v} onPress={() => set('bgThreshold', t.v)} />
                  ))}
                </View>
              )}
              <Text variant="small">Estilo</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {([
                  { v: 1, l: 'Suave' },
                  { v: 2, l: 'Pixel' },
                  { v: 4, l: 'Súper pixel' },
                ] as const).map((t) => (
                  <Chip key={t.v} label={t.l} selected={opts.pixel === t.v} onPress={() => set('pixel', t.v)} />
                ))}
              </View>
              <Text variant="small">Colores</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {([
                  { v: 0, l: 'Todos' },
                  { v: 12, l: '12 colores' },
                  { v: 6, l: '6 colores' },
                ] as const).map((t) => (
                  <Chip key={t.v} label={t.l} selected={opts.colors === t.v} onPress={() => set('colors', t.v)} />
                ))}
              </View>
              {opts.mode === 'patron' && (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {[16, 24, 40].map((t) => (
                    <Chip key={t} small label={t === 16 ? 'Chiquito' : t === 24 ? 'Mediano' : 'Grande'} selected={opts.tile === t} onPress={() => set('tile', t)} />
                  ))}
                </View>
              )}
              {result.palette.length > 0 && (
                <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }} accessibilityLabel="Colores de tu dibujo">
                  {result.palette.map((p, i) => (
                    <View key={i} style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: rgbaToHex(p), borderWidth: 1.5, borderColor: c.border }} />
                  ))}
                </View>
              )}
              <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                <Wand2 size={16} color={c.textMuted} />
                <Text variant="tiny" muted style={{ flex: 1 }}>
                  Todo se hace en tu teléfono. Tus papás pueden ver las skins hechas con fotos.
                </Text>
              </View>
            </View>
          </Card>
        </View>
      )}

      <SaveSkinModal visible={saving} onClose={() => setSaving(false)} img={saving && result ? result.atlas : null} source="image" initialName="Mi dibujo" />
    </Screen>
  );
}

function BodyGuide({ width, height }: { width: number; height: number }) {
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width, height }}>
      <Svg width={width} height={height}>
        {Object.entries(BODY_GUIDE).map(([k, g]) => (
          <SvgRect key={k} x={g.x * width} y={g.y * height} width={g.w * width} height={g.h * height} fill="rgba(124,92,255,0.08)" stroke="#7C5CFF" strokeWidth={2} strokeDasharray="6 4" rx={4} />
        ))}
      </Svg>
    </View>
  );
}

function CornerCropper({ uri, img, quad, onChange, maxWidth }: { uri: string; img: Img; quad: [Pt, Pt, Pt, Pt]; onChange: (q: [Pt, Pt, Pt, Pt]) => void; maxWidth: number }) {
  const { theme } = useTheme();
  const w = maxWidth;
  const h = (w * img.h) / img.w;
  const k = w / img.w;
  const latest = useRef(quad);
  latest.current = quad;
  return (
    <View style={{ alignSelf: 'center', width: w, height: h }}>
      <Image source={{ uri }} style={{ width: w, height: h, borderRadius: radius.sm }} contentFit="fill" />
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0 }}>
        <Svg width={w} height={h}>
          <Polygon points={quad.map((p) => `${p[0] * k},${p[1] * k}`).join(' ')} fill="rgba(255,200,61,0.18)" stroke={palette.tangerine} strokeWidth={3} />
        </Svg>
      </View>
      {quad.map((p, i) => (
        <Corner
          key={i}
          x={p[0] * k}
          y={p[1] * k}
          color={theme.colors.border}
          onMove={(x, y) => {
            const q = [...latest.current] as [Pt, Pt, Pt, Pt];
            q[i] = [Math.max(0, Math.min(img.w, x / k)), Math.max(0, Math.min(img.h, y / k))];
            onChange(q);
          }}
        />
      ))}
    </View>
  );
}

function Corner({ x, y, onMove, color }: { x: number; y: number; onMove: (x: number, y: number) => void; color: string }) {
  const start = useRef<[number, number]>([x, y]);
  const pos = useRef<[number, number]>([x, y]);
  pos.current = [x, y];
  const cb = useRef(onMove);
  cb.current = onMove;
  const [responder] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        start.current = pos.current;
      },
      onPanResponderMove: (_e, g) => cb.current(start.current[0] + g.dx, start.current[1] + g.dy),
    }),
  );
  return (
    <View
      {...responder.panHandlers}
      accessibilityRole="adjustable"
      accessibilityLabel="Esquina del recorte"
      style={{
        position: 'absolute',
        left: x - HANDLE / 2,
        top: y - HANDLE / 2,
        width: HANDLE,
        height: HANDLE,
        borderRadius: HANDLE / 2,
        backgroundColor: palette.sunshine,
        borderWidth: 3,
        borderColor: color,
        boxShadow: `2px 2px 0px ${color}`,
        cursor: 'grab',
      } as object}
    />
  );
}
