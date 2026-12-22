/** "Mi avatar": 3D avatar creator (categories, randomize, undo, emotes) + save with a 2D snapshot as profile picture. */
import { router, useLocalSearchParams } from 'expo-router';
import { Brush, ImagePlus, Save, Shirt, Shuffle, Undo2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { Button, Card, Chip, EmptyState, Screen, SectionTitle, SkeletonCard, Switch, Text, useToast } from '@/components/ui';
import { Avatar3D, type Avatar3DHandle, type Emote } from '@/features/avatar3d/Avatar3D';
import {
  BACKS,
  BODY_PRESETS,
  BOTTOMS,
  BROWS,
  CLOTH_COLORS,
  EYE_COLORS,
  EYES,
  GLASSES,
  HAIR,
  HAIR_COLORS,
  HATS,
  MOUTHS,
  normalizeConfig,
  randomAvatar,
  SHOES,
  SKIN_TONES,
  TOPS,
  type Option,
} from '@/features/avatar3d/catalog';
import { uploadPng, useAvatarTexture, useSkinImg } from '@/features/avatar3d/hooks';
import { ColorRow, OptionGrid } from '@/features/avatar3d/ui';
import { useLocks } from '@/features/progress/cosmetics';
import { SkinTile } from '@/features/skins/SkinTile';
import { useMe, useMyAvatar, useSaveAvatar, useSkin, useSkins } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { AvatarConfig, AvatarPart } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

type Cat = 'cuerpo' | 'cara' | 'pelo' | 'ropa' | 'accesorios' | 'skins';
const CATS: { id: Cat; label: string; emoji: string }[] = [
  { id: 'cuerpo', label: 'Cuerpo', emoji: '🧸' },
  { id: 'cara', label: 'Cara', emoji: '😊' },
  { id: 'pelo', label: 'Pelo', emoji: '💇' },
  { id: 'ropa', label: 'Ropa', emoji: '👕' },
  { id: 'accesorios', label: 'Accesorios', emoji: '🎩' },
  { id: 'skins', label: 'Skins', emoji: '🎨' },
];
const EMOTES: { id: Emote; label: string; emoji: string }[] = [
  { id: 'saludar', label: 'Saludar', emoji: '👋' },
  { id: 'bailar', label: 'Bailar', emoji: '💃' },
  { id: 'saltar', label: 'Saltar', emoji: '🦘' },
];

export default function AvatarCreator() {
  const { trySkin } = useLocalSearchParams<{ trySkin?: string }>();
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const me = useMe();
  const mine = useMyAvatar();
  const save = useSaveAvatar();
  const [config, setConfig] = useState<AvatarConfig | null>(null);
  const [history, setHistory] = useState<AvatarConfig[]>([]);
  const [cat, setCat] = useState<Cat>(trySkin ? 'skins' : 'cuerpo');
  const [emote, setEmote] = useState<{ name: Emote; nonce: number } | null>(null);
  const [saving, setSaving] = useState(false);
  const handle = useRef<Avatar3DHandle | null>(null);

  useEffect(() => {
    if (config || mine.isLoading) return;
    const base = normalizeConfig(mine.data?.config);
    setConfig(trySkin ? { ...base, skinId: trySkin } : base);
  }, [mine.isLoading, mine.data, config, trySkin]);

  const cfg = config ?? normalizeConfig(null);
  const skin = useSkin(cfg.skinId ?? undefined);
  const skinImg = useSkinImg(skin.data?.textureUrl);
  const texture = useAvatarTexture(cfg, cfg.skinId ? skinImg.data : null);

  const update = (patch: Partial<AvatarConfig>) => {
    setHistory((h) => [...h.slice(-29), cfg]);
    setConfig({ ...cfg, ...patch });
  };
  const part = (key: 'hair' | 'top' | 'bottom' | 'shoes' | 'hat' | 'glasses' | 'back', p: Partial<AvatarPart>) => update({ [key]: { ...cfg[key], ...p } });
  // progress: some options unlock with the level (kept if the saved avatar already has them)
  const locks = useLocks();
  const saved = mine.data?.config as Record<string, unknown> | null | undefined;
  const savedStyle = (slot: string) => {
    const v = saved?.[slot];
    return typeof v === 'string' ? v : ((v as { style?: string } | undefined)?.style ?? null);
  };
  const lockFor = (slot: string) => (id: string) => (savedStyle(slot) === id ? null : locks.lockLevel(`avatar:${slot}:${id}`));
  const withoutLocked = (c: AvatarConfig): AvatarConfig => {
    const out = { ...c };
    if (lockFor('body')(out.body)) out.body = 'clasico';
    if (lockFor('eyes')(out.eyes)) out.eyes = 'happy';
    const fallback = { hair: 'short', top: 'tee', hat: 'none', glasses: 'none', back: 'none' } as const;
    for (const slot of Object.keys(fallback) as (keyof typeof fallback)[]) if (lockFor(slot)(out[slot].style)) out[slot] = { ...out[slot], style: fallback[slot] };
    return out;
  };
  const guard = (slot: string, id: string, apply: () => void) => {
    const lv = lockFor(slot)(id);
    if (lv) toast.error('🔒 Todavía no', `Se desbloquea en el nivel ${lv}. ¡Sigue jugando para conseguirlo!`);
    else apply();
  };
  const undo = () => {
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setConfig(prev);
  };

  const onSave = async () => {
    setSaving(true);
    const snapshotMediaId = await uploadSnapshot(handle.current);
    const note = snapshotMediaId ? 'Ahora es tu foto de perfil.' : undefined;
    try {
      await save.mutateAsync({ config: cfg, snapshotMediaId });
      setHistory([]);
      toast.success('¡Tu avatar quedó genial! 🎉', note);
    } catch (e) {
      toast.error('No se pudo guardar', errorMessage(e));
    }
    setSaving(false);
  };

  const preview = (
    <View style={{ gap: 10 }}>
      <View style={{ height: wide ? 460 : 320, borderRadius: radius.xl, borderWidth: 2, borderColor: c.border, backgroundColor: palette.sunshine, overflow: 'hidden', boxShadow: `4px 4px 0px ${c.shadow}` }}>
        {config ? (
          <Avatar3D
            config={cfg}
            texture={texture}
            emote={emote}
            style={{ flex: 1 }}
            onReady={(h) => (handle.current = h)}
            accessibilityLabel={`Avatar 3D de ${me.data?.displayName ?? 'ti'}. Desliza para girarlo.`}
          />
        ) : null}
        <View style={{ position: 'absolute', left: 10, bottom: 10, backgroundColor: c.surface, borderRadius: radius.sm, borderWidth: 2, borderColor: c.border, paddingHorizontal: 8, paddingVertical: 2 }} pointerEvents="none">
          <Text variant="tiny">↔ Desliza para girar</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
        {EMOTES.map((e) => (
          <Button key={e.id} label={`${e.emoji} ${e.label}`} size="sm" variant="secondary" onPress={() => setEmote({ name: e.id, nonce: Date.now() })} />
        ))}
      </View>
    </View>
  );

  const controls = (
    <View style={{ gap: 14 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
        {CATS.map((k) => (
          <Chip key={k.id} label={`${k.emoji} ${k.label}`} selected={cat === k.id} onPress={() => setCat(k.id)} />
        ))}
      </ScrollView>
      <Card>
        <View style={{ gap: 16 }}>
          {cat === 'cuerpo' && (
            <>
              <SectionTitle title="Forma del cuerpo" />
              <OptionGrid options={BODY_PRESETS} value={cfg.body} onChange={(body) => guard('body', body, () => update({ body }))} lockLevel={lockFor('body')} />
              <ColorRow label="Color de piel" colors={SKIN_TONES} value={cfg.skinTone} onChange={(skinTone) => update({ skinTone })} />
            </>
          )}
          {cat === 'cara' && (
            <>
              <SectionTitle title="Ojos" />
              <OptionGrid options={EYES} value={cfg.eyes} onChange={(eyes) => guard('eyes', eyes, () => update({ eyes }))} size={64} lockLevel={lockFor('eyes')} />
              <ColorRow label="Color de ojos" colors={EYE_COLORS} value={cfg.eyeColor} onChange={(eyeColor) => update({ eyeColor })} />
              <SectionTitle title="Boca" />
              <OptionGrid options={MOUTHS} value={cfg.mouth} onChange={(mouth) => update({ mouth })} size={64} />
              <SectionTitle title="Cejas" />
              <OptionGrid options={BROWS} value={cfg.brows ?? 'none'} onChange={(brows) => update({ brows })} size={64} />
              <Switch label="Mejillas rosadas" value={!!cfg.cheeks} onChange={(cheeks) => update({ cheeks })} />
            </>
          )}
          {cat === 'pelo' && (
            <>
              <SectionTitle title="Peinado" />
              <OptionGrid options={HAIR} value={cfg.hair.style} onChange={(style) => guard('hair', style, () => part('hair', { style }))} size={64} lockLevel={lockFor('hair')} />
              <ColorRow label="Color" colors={HAIR_COLORS} value={cfg.hair.color} onChange={(color) => part('hair', { color })} />
            </>
          )}
          {cat === 'ropa' && (
            <>
              <PartSection title="Arriba" options={TOPS} value={cfg.top} onChange={(p) => (p.style ? guard('top', p.style, () => part('top', p)) : part('top', p))} second="Detalles" lockLevel={lockFor('top')} />
              <PartSection title="Abajo" options={BOTTOMS} value={cfg.bottom} onChange={(p) => part('bottom', p)} />
              <PartSection title="Zapatos" options={SHOES} value={cfg.shoes} onChange={(p) => part('shoes', p)} second="Suela" />
              {cfg.skinId && <Text variant="small" muted>Tienes una skin puesta: la ropa se ve cuando la quitas en "Skins".</Text>}
            </>
          )}
          {cat === 'accesorios' && (
            <>
              <PartSection title="Cabeza" options={HATS} value={cfg.hat} onChange={(p) => (p.style ? guard('hat', p.style, () => part('hat', p)) : part('hat', p))} second="Detalles" lockLevel={lockFor('hat')} />
              <PartSection title="Lentes" options={GLASSES} value={cfg.glasses} onChange={(p) => (p.style ? guard('glasses', p.style, () => part('glasses', p)) : part('glasses', p))} lockLevel={lockFor('glasses')} />
              <PartSection title="Espalda" options={BACKS} value={cfg.back} onChange={(p) => (p.style ? guard('back', p.style, () => part('back', p)) : part('back', p))} second="Detalles" lockLevel={lockFor('back')} />
            </>
          )}
          {cat === 'skins' && <SkinsPicker cfg={cfg} onChange={update} loadingSkin={!!cfg.skinId && (skin.isLoading || skinImg.isLoading)} />}
        </View>
      </Card>
    </View>
  );

  return (
    <Screen
      title="Mi avatar"
      subtitle="Crea tu personaje 3D. ¡Gíralo y hazlo bailar!"
      back
      maxWidth={1100}
      actions={
        <>
          <Button icon={Undo2} label="Deshacer" size="sm" variant="secondary" disabled={!history.length} onPress={undo} />
          <Button icon={Shuffle} label="Al azar" size="sm" variant="sunshine" onPress={() => update({ ...withoutLocked(randomAvatar()), skinId: null })} />
          <Button icon={Save} label="Guardar" size="sm" loading={saving} disabled={!config} onPress={onSave} />
        </>
      }
    >
      {mine.isLoading ? (
        <SkeletonCard height={320} />
      ) : wide ? (
        <View style={{ flexDirection: 'row', gap: 20, alignItems: 'flex-start' }}>
          <View style={{ flex: 5 }}>{preview}</View>
          <View style={{ flex: 6 }}>{controls}</View>
        </View>
      ) : (
        <>
          {preview}
          {controls}
        </>
      )}
    </Screen>
  );
}

/** Renders the 3D avatar to a PNG and uploads it; undefined when it can't. */
async function uploadSnapshot(h: Avatar3DHandle | null): Promise<string | undefined> {
  try {
    const img = h?.snapshot(320);
    if (img) return (await uploadPng(img)).id;
  } catch (e) {
    console.warn('[avatar] snapshot failed', e);
  }
  return undefined;
}

function PartSection({ title, options, value, onChange, second, lockLevel }: { title: string; options: Option[]; value: AvatarPart; onChange: (p: Partial<AvatarPart>) => void; second?: string; lockLevel?: (id: string) => number | null }) {
  return (
    <View style={{ gap: 10 }}>
      <SectionTitle title={title} />
      <OptionGrid options={options} value={value.style} onChange={(style) => onChange({ style })} size={64} lockLevel={lockLevel} />
      {value.style !== 'none' && (
        <>
          <ColorRow label="Color" colors={CLOTH_COLORS} value={value.color} onChange={(color) => onChange({ color })} size={30} />
          {second && <ColorRow label={second} colors={CLOTH_COLORS} value={value.color2} onChange={(color2) => onChange({ color2 })} size={30} />}
        </>
      )}
    </View>
  );
}

function SkinsPicker({ cfg, onChange, loadingSkin }: { cfg: AvatarConfig; onChange: (p: Partial<AvatarConfig>) => void; loadingSkin: boolean }) {
  const mineSkins = useSkins('mine', 1, 24);
  const saved = useSkins('saved', 1, 24);
  const list = [...(mineSkins.data?.items ?? []), ...(saved.data?.items ?? [])];
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle title="Skins" subtitle="Una skin pinta todo tu personaje." />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button icon={Brush} label="Pintar una skin" size="sm" variant="sunshine" onPress={() => router.push('/app/avatar/editor')} />
        <Button icon={ImagePlus} label="Desde un dibujo" size="sm" variant="secondary" onPress={() => router.push('/app/avatar/from-image')} />
        <Button icon={Shirt} label="Galería y amigos" size="sm" variant="secondary" onPress={() => router.push('/app/avatar/skins')} />
      </View>
      {cfg.skinId && (
        <>
          <Switch label="Mostrar mi carita encima de la skin" value={cfg.faceOverSkin !== false} onChange={(faceOverSkin) => onChange({ faceOverSkin })} />
          <Button label="Quitar skin (usar mi ropa)" size="sm" variant="ghost" onPress={() => onChange({ skinId: null })} />
        </>
      )}
      {loadingSkin && <Text variant="small" muted>Cargando skin…</Text>}
      {mineSkins.isLoading ? (
        <SkeletonCard height={120} />
      ) : list.length === 0 ? (
        <EmptyState emoji="🎨" title="Aún no tienes skins" message="Pinta una o elige una de la galería." />
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {list.map((s) => (
            <SkinTile key={s.id} name={s.name} url={s.textureUrl} selected={cfg.skinId === s.id} onPress={() => onChange({ skinId: s.id })} badge={s.mine ? undefined : '💾'} />
          ))}
        </View>
      )}
    </View>
  );
}
