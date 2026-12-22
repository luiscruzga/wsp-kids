/**
 * "Crea tu filtro": kids build a video-call filter from Pandi's pieces (deformation, emoji stickers on
 * face spots, color, particles). Everything is a tap: no text to type. Saved on the server
 * (/v1/filters) so it follows the kid to any device and can be given to friends.
 */
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, RotateCw, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, Chip, IconButton, Segmented, Text, useToast } from '@/components/ui';
import { useSaveFilter } from '@/hooks/queries';
import { errorMessage } from '@/lib/api';
import type { CallFilter } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { CameraPreview } from './CameraPreview';
import { COLOR_FILTERS, NO_FILTERS, type FilterSelection } from './catalog';
import { FacePreview } from './FacePreview';
import {
  ANCHOR_DEFAULTS,
  ANCHOR_LABELS,
  ANCHORS,
  ANIM_LABELS,
  EMPTY_RECIPE,
  LIMITS,
  PARTICLE_KINDS,
  PARTICLE_LABELS,
  RECIPE_COLORS,
  recipeIsEmpty,
  renderPlan,
  STICKER_ANIMS,
  STICKER_GROUPS,
  STICKER_SIZES,
  WARPS,
  type Anchor,
  type Recipe,
  type Sticker,
} from './recipe';

const AMOUNTS = [
  { value: '0.4', label: 'Poquito' },
  { value: '0.7', label: 'Harto' },
  { value: '1', label: '¡Full!' },
] as const;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

function coverOf(r: Recipe): string {
  return r.stickers[0]?.e ?? r.particles?.e[0] ?? WARPS.find((w) => w.id === r.warp)?.emoji ?? COLOR_FILTERS.find((c) => c.id === r.color)?.emoji ?? '✨';
}

export function FilterStudio({
  initial,
  base,
  camera = false,
  onDone,
  onCancel,
}: {
  initial?: CallFilter | null;
  base?: Recipe;
  /** Offer the live camera preview (not inside a call: the camera is busy there). */
  camera?: boolean;
  onDone: (f: CallFilter) => void;
  onCancel: () => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const toast = useToast();
  const save = useSaveFilter();
  const [r, setR] = useState<Recipe>(() => structuredClone(initial?.recipe ?? base ?? EMPTY_RECIPE));
  const [sel, setSel] = useState<number | null>(null);
  const [group, setGroup] = useState(0);
  const [spot, setSpot] = useState<Anchor>('cabeza');
  const [section, setSection] = useState<'deformar' | 'stickers' | 'color' | 'magia'>('deformar');
  const [live, setLive] = useState(false);
  const liveSel = useMemo<FilterSelection>(() => ({ ...NO_FILTERS, recipeId: 'studio', recipe: renderPlan(r) }), [r]);

  const patch = (p: Partial<Recipe>) => setR((x) => ({ ...x, ...p }));
  const patchSticker = (i: number, p: Partial<Sticker>) => setR((x) => ({ ...x, stickers: x.stickers.map((s, j) => (j === i ? { ...s, ...p } : s)) }));
  const cur = sel != null ? r.stickers[sel] : null;

  const addSticker = (e: string) => {
    if (r.stickers.length >= LIMITS.stickers) {
      toast.show({ title: `Máximo ${LIMITS.stickers} stickers 🙈`, message: 'Borra uno para poner otro.', tone: 'info' });
      return;
    }
    const d = ANCHOR_DEFAULTS[spot];
    const next: Sticker = { e, at: spot, dx: d.dx, dy: d.dy, s: d.s, r: 0, anim: 'quieto' };
    setR((x) => ({ ...x, stickers: [...x.stickers, next] }));
    setSel(r.stickers.length);
  };

  const nudge = (dx: number, dy: number) => cur && sel != null && patchSticker(sel, { dx: round2(clamp(cur.dx + dx, -LIMITS.dxy, LIMITS.dxy)), dy: round2(clamp(cur.dy + dy, -LIMITS.dxy, LIMITS.dxy)) });
  const turn = (deg: number) => cur && sel != null && patchSticker(sel, { r: ((cur.r + deg + 540) % 360) - 180 });

  const toggleParticle = (e: string) => {
    const list = r.particles?.e ?? [];
    const has = list.includes(e);
    const next = has ? list.filter((x) => x !== e) : [...list, e].slice(-LIMITS.particleEmojis);
    patch({ particles: next.length ? { e: next, kind: r.particles?.kind ?? 'lluvia' } : null });
  };

  const submit = () => {
    if (recipeIsEmpty(r)) {
      toast.show({ title: 'Tu filtro está vacío 🫥', message: 'Deforma la cara, pon un sticker o elige un color.', tone: 'info' });
      return;
    }
    save.mutate(
      { id: initial?.mine ? initial.id : undefined, cover: coverOf(r), recipe: r },
      {
        onSuccess: (f) => {
          toast.success(initial?.mine ? '¡Filtro guardado! ✨' : '¡Filtro creado! ✨', 'Úsalo en tus videollamadas.');
          onDone(f);
        },
        onError: (e) => toast.error('No se pudo guardar', errorMessage(e)),
      },
    );
  };

  const tile = (active: boolean) => ({
    width: 50,
    height: 50,
    borderRadius: radius.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 2,
    borderColor: c.border,
    backgroundColor: active ? palette.sunshine : c.surfaceAlt,
    boxShadow: active ? `2px 2px 0px ${c.shadow}` : undefined,
  });

  return (
    <View style={{ gap: 14 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        {live ? <CameraPreview sel={liveSel} size={260} /> : <FacePreview recipe={r} highlight={section === 'stickers' ? sel : null} />}
        {camera ? (
          <Button size="sm" variant={live ? 'secondary' : 'sunshine'} label={live ? 'Volver al dibujo' : '📷 Probar con mi cámara'} onPress={() => setLive((v) => !v)} />
        ) : (
          <Text variant="tiny" muted center>
            Así se verá tu cara en la videollamada 📹
          </Text>
        )}
      </View>

      <Segmented
        options={[
          { value: 'deformar', label: 'Cara' },
          { value: 'stickers', label: 'Stickers' },
          { value: 'color', label: 'Color' },
          { value: 'magia', label: 'Magia' },
        ]}
        value={section}
        onChange={setSection}
      />

      {section === 'deformar' && (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {WARPS.map((w) => (
              <Chip key={w.id} label={`${w.emoji} ${w.label}`} selected={r.warp === w.id} onPress={() => patch({ warp: w.id })} />
            ))}
          </View>
          {r.warp !== 'none' && (
            <View style={{ gap: 6 }}>
              <Text variant="bodyBold">¿Cuánto?</Text>
              <Segmented options={[...AMOUNTS]} value={AMOUNTS.reduce((best, a) => (Math.abs(Number(a.value) - r.amount) < Math.abs(Number(best.value) - r.amount) ? a : best), AMOUNTS[0]).value} onChange={(v) => patch({ amount: Number(v) })} />
            </View>
          )}
        </View>
      )}

      {section === 'stickers' && (
        <View style={{ gap: 10 }}>
          <Text variant="bodyBold">1. ¿Dónde lo pones?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {ANCHORS.map((a) => (
              <Chip key={a} small label={ANCHOR_LABELS[a]} selected={spot === a} onPress={() => setSpot(a)} />
            ))}
          </View>
          <Text variant="bodyBold">2. Toca un sticker para ponerlo</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {STICKER_GROUPS.map((g, i) => (
              <Chip key={g.label} small label={g.label} selected={group === i} onPress={() => setGroup(i)} />
            ))}
          </ScrollView>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {STICKER_GROUPS[group].items.map((e) => (
              <Pressable key={e} onPress={() => addSticker(e)} accessibilityRole="button" accessibilityLabel={`Poner ${e}`} style={({ pressed }) => [tile(false), { transform: [{ scale: pressed ? 0.9 : 1 }] }]}>
                <Text style={{ fontSize: 26, lineHeight: 32 }}>{e}</Text>
              </Pressable>
            ))}
          </View>

          {r.stickers.length > 0 && (
            <View style={{ gap: 8, padding: 12, borderRadius: radius.lg, borderWidth: 2, borderColor: c.border, backgroundColor: c.surface }}>
              <Text variant="bodyBold">Tus stickers ({r.stickers.length}/{LIMITS.stickers})</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {r.stickers.map((s, i) => (
                  <Pressable key={i} onPress={() => setSel(sel === i ? null : i)} accessibilityRole="button" accessibilityLabel={`Elegir sticker ${s.e}`} accessibilityState={{ selected: sel === i }} style={tile(sel === i)}>
                    <Text style={{ fontSize: 24, lineHeight: 30 }}>{s.e}</Text>
                  </Pressable>
                ))}
              </View>
              {cur && sel != null && (
                <View style={{ gap: 10 }}>
                  <Text variant="small" muted>
                    {cur.e} · {ANCHOR_LABELS[cur.at]}
                  </Text>
                  <Segmented
                    options={STICKER_SIZES.map((z) => ({ value: z.id, label: z.label }))}
                    value={STICKER_SIZES.reduce((best, z) => (Math.abs(z.s - cur.s) < Math.abs(best.s - cur.s) ? z : best), STICKER_SIZES[0]).id}
                    onChange={(id) => patchSticker(sel, { s: STICKER_SIZES.find((z) => z.id === id)!.s })}
                  />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {STICKER_ANIMS.map((a) => (
                      <Chip key={a} small label={ANIM_LABELS[a]} selected={cur.anim === a} onPress={() => patchSticker(sel, { anim: a })} />
                    ))}
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                    <IconButton icon={ArrowLeft} label="Mover a la izquierda" onPress={() => nudge(-0.05, 0)} size={40} />
                    <IconButton icon={ArrowUp} label="Mover arriba" onPress={() => nudge(0, -0.05)} size={40} />
                    <IconButton icon={ArrowDown} label="Mover abajo" onPress={() => nudge(0, 0.05)} size={40} />
                    <IconButton icon={ArrowRight} label="Mover a la derecha" onPress={() => nudge(0.05, 0)} size={40} />
                    <IconButton icon={RotateCcw} label="Girar a la izquierda" onPress={() => turn(-15)} size={40} />
                    <IconButton icon={RotateCw} label="Girar a la derecha" onPress={() => turn(15)} size={40} />
                    <IconButton
                      icon={Trash2}
                      label="Quitar sticker"
                      color={palette.danger}
                      onPress={() => {
                        setR((x) => ({ ...x, stickers: x.stickers.filter((_, j) => j !== sel) }));
                        setSel(null);
                      }}
                      size={40}
                    />
                  </View>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {section === 'color' && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {RECIPE_COLORS.map((id) => {
            const it = COLOR_FILTERS.find((x) => x.id === id)!;
            return <Chip key={id} label={`${it.emoji} ${it.label}`} selected={r.color === id} onPress={() => patch({ color: id })} />;
          })}
        </View>
      )}

      {section === 'magia' && (
        <View style={{ gap: 10 }}>
          <Text variant="bodyBold">Cosas que vuelan a tu alrededor (hasta {LIMITS.particleEmojis})</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[...STICKER_GROUPS[4].items, ...STICKER_GROUPS[5].items.slice(0, 6), '👻', '🦋', '🐟', '💋'].map((e) => (
              <Pressable key={e} onPress={() => toggleParticle(e)} accessibilityRole="button" accessibilityLabel={`Partícula ${e}`} accessibilityState={{ selected: !!r.particles?.e.includes(e) }} style={tile(!!r.particles?.e.includes(e))}>
                <Text style={{ fontSize: 24, lineHeight: 30 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
          {r.particles && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {PARTICLE_KINDS.map((k) => (
                <Chip key={k} label={PARTICLE_LABELS[k]} selected={r.particles?.kind === k} onPress={() => patch({ particles: { e: r.particles!.e, kind: k } })} />
              ))}
            </View>
          )}
        </View>
      )}

      <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
        <Button label="Cancelar" variant="ghost" onPress={onCancel} />
        <Button label={initial?.mine ? 'Guardar cambios' : 'Crear filtro'} onPress={submit} loading={save.isPending} />
      </View>
    </View>
  );
}
