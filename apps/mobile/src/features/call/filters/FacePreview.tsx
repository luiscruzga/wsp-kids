/**
 * Cartoon face that previews a filter recipe in the studio (no camera needed): the deformation bends
 * the drawn face, stickers sit on the same spots the real filter uses and animate the same way.
 */
import { useEffect } from 'react';
import { Text as RNText, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming, type SharedValue } from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette } from '@/theme/tokens';
import { COLOR_FILTERS } from './catalog';
import type { Anchor, Recipe, Sticker } from './recipe';

interface Look {
  eye: number;
  nose: number;
  mouth: number;
  fx: number;
  fy: number;
  cheek: number;
  forehead: number;
  chin: number;
  spin: number;
  wobble: number;
}

function lookOf(r: Pick<Recipe, 'warp' | 'amount'>): Look {
  const a = r.warp === 'none' ? 0 : r.amount;
  const L: Look = { eye: 1, nose: 1, mouth: 1, fx: 1, fy: 1, cheek: 0, forehead: 0, chin: 0, spin: 0, wobble: 0 };
  switch (r.warp) {
    case 'ojos-grandes':
      return { ...L, eye: 1 + 0.9 * a };
    case 'ojos-chicos':
      return { ...L, eye: 1 - 0.5 * a };
    case 'nariz-grande':
      return { ...L, nose: 1 + 1.4 * a };
    case 'boca-grande':
      return { ...L, mouth: 1 + 0.9 * a };
    case 'boca-chica':
      return { ...L, mouth: 1 - 0.5 * a };
    case 'cabezon':
      return { ...L, fx: 1 + 0.22 * a, fy: 1 + 0.22 * a, eye: 1 + 0.2 * a };
    case 'cara-chica':
      return { ...L, fx: 1 - 0.25 * a, fy: 1 - 0.25 * a, eye: 1 - 0.2 * a, mouth: 1 - 0.2 * a };
    case 'alargado':
      return { ...L, fy: 1 + 0.35 * a, fx: 1 - 0.08 * a };
    case 'aplastado':
      return { ...L, fy: 1 - 0.28 * a, fx: 1 + 0.12 * a };
    case 'cachetes':
      return { ...L, cheek: a, fx: 1 + 0.1 * a };
    case 'frenton':
      return { ...L, forehead: 0.35 * a };
    case 'menton':
      return { ...L, chin: 0.35 * a };
    case 'remolino':
      return { ...L, spin: a };
    case 'gelatina':
      return { ...L, wobble: a };
    case 'marciano':
      return { ...L, eye: 1 + 0.8 * a, mouth: 1 - 0.45 * a, forehead: 0.3 * a, fx: 1 - 0.05 * a };
    case 'pecera':
      return { ...L, nose: 1 + 0.9 * a, eye: 1 + 0.25 * a, mouth: 1 + 0.25 * a };
    case 'bicho':
      return { ...L, eye: 1 + 0.6 * a, nose: 1 - 0.4 * a, mouth: 1 + 0.5 * a };
    default:
      return L;
  }
}

/** Anchor position in face units from the face centre (y down). */
function anchorOffset(a: Anchor, L: Look): { x: number; y: number } {
  const top = -0.62 * L.fy - L.forehead;
  const bottom = 0.62 * L.fy + L.chin;
  switch (a) {
    case 'cabeza':
      return { x: 0, y: top };
    case 'frente':
      return { x: 0, y: top * 0.62 };
    case 'ojo-izq':
      return { x: -0.19 * L.fx, y: -0.1 };
    case 'ojo-der':
      return { x: 0.19 * L.fx, y: -0.1 };
    case 'ojos':
      return { x: 0, y: -0.1 };
    case 'nariz':
      return { x: 0, y: 0.08 };
    case 'boca':
      return { x: 0, y: 0.3 * Math.max(0.8, L.fy) };
    case 'mejilla-izq':
      return { x: -0.3 * L.fx, y: 0.17 };
    case 'mejilla-der':
      return { x: 0.3 * L.fx, y: 0.17 };
    case 'barbilla':
      return { x: 0, y: bottom };
    case 'cara':
      return { x: 0, y: 0 };
  }
}

const ANIM_CODE = { quieto: 0, salta: 1, gira: 2, late: 3, baila: 4 } as const;

function StickerView({ s, i, cx, cy, fw, L, t }: { s: Sticker; i: number; cx: number; cy: number; fw: number; L: Look; t: SharedValue<number> }) {
  const o = anchorOffset(s.at, L);
  const size = s.s * fw;
  const x = cx + (o.x + s.dx) * fw;
  const y = cy + (o.y + s.dy) * fw;
  const code = ANIM_CODE[s.anim];
  const style = useAnimatedStyle(() => {
    const tt = t.value * 12;
    const ph = i * 0.9;
    let dy = 0;
    let rot = 0;
    let sc = 1;
    if (code === 1) dy = -Math.abs(Math.sin(tt * 4 + ph)) * 0.08 * fw;
    else if (code === 2) rot = tt * 2.2 + ph;
    else if (code === 3) sc = 1 + 0.16 * Math.sin(tt * 6 + ph);
    else if (code === 4) rot = Math.sin(tt * 5 + ph) * 0.32;
    return { transform: [{ translateY: dy }, { rotate: `${rot + (s.r * Math.PI) / 180}rad` }, { scale: sc }] };
  });
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      <RNText style={{ fontSize: size * 0.82, lineHeight: size, textAlign: 'center' }}>{s.e}</RNText>
    </Animated.View>
  );
}

export function FacePreview({ recipe, size = 260, highlight }: { recipe: Recipe; size?: number; highlight?: number | null }) {
  const reduced = useReducedMotion();
  const t = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    t.value = 0;
    t.value = withRepeat(withTiming(1, { duration: 12000, easing: Easing.linear }), -1, false);
  }, [reduced, t]);

  const L = lookOf(recipe);
  const fw = size * 0.46;
  const cx = size / 2;
  const cy = size * 0.56;
  const faceW = fw * 1.05 * L.fx;
  const faceH = fw * 1.3 * L.fy + (L.forehead + L.chin) * fw;
  const faceTop = cy - (0.65 * L.fy + L.forehead) * fw;

  const faceStyle = useAnimatedStyle(() => {
    const tt = t.value * 12;
    return {
      transform: [{ rotate: `${L.spin * Math.sin(tt * 1.5) * 0.25}rad` }, { scaleX: 1 + L.wobble * 0.06 * Math.sin(tt * 7) }, { scaleY: 1 - L.wobble * 0.06 * Math.sin(tt * 7) }],
    };
  });

  const eyeR = fw * 0.075 * L.eye;
  const noseR = fw * 0.06 * L.nose;
  const mouthW = fw * 0.32 * L.mouth;
  const ink = palette.ink;
  const eye = (dx: number) => (
    <View key={dx} style={{ position: 'absolute', left: cx + dx * fw * L.fx - eyeR, top: cy - 0.1 * fw - eyeR, width: eyeR * 2, height: eyeR * 2, borderRadius: eyeR, backgroundColor: '#fff', borderWidth: 2, borderColor: ink, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ width: eyeR, height: eyeR, borderRadius: eyeR / 2, backgroundColor: ink }} />
    </View>
  );
  const color = recipe.color !== 'none' ? COLOR_FILTERS.find((c) => c.id === recipe.color) : null;
  const particles = recipe.particles;

  return (
    <View style={{ width: size, height: size, borderRadius: 24, overflow: 'hidden', backgroundColor: palette.sky, borderWidth: 2, borderColor: ink }} accessibilityLabel="Vista previa del filtro">
      <Animated.View style={[{ position: 'absolute', left: 0, top: 0, width: size, height: size }, faceStyle]}>
        {/* body + face */}
        <View style={{ position: 'absolute', left: cx - fw * 0.9, top: cy + fw * 0.62, width: fw * 1.8, height: fw, borderTopLeftRadius: fw, borderTopRightRadius: fw, backgroundColor: palette.tangerine, borderWidth: 2, borderColor: ink }} />
        <View style={{ position: 'absolute', left: cx - faceW / 2, top: faceTop, width: faceW, height: faceH, borderRadius: faceW, backgroundColor: palette.cream, borderWidth: 2, borderColor: ink }} />
        {L.cheek > 0 &&
          [-1, 1].map((sd) => (
            <View key={sd} style={{ position: 'absolute', left: cx + sd * 0.3 * fw * L.fx - fw * (0.1 + 0.1 * L.cheek), top: cy + 0.17 * fw - fw * (0.08 + 0.08 * L.cheek), width: fw * (0.2 + 0.2 * L.cheek), height: fw * (0.16 + 0.16 * L.cheek), borderRadius: fw, backgroundColor: palette.bubblegum, opacity: 0.6 }} />
          ))}
        {eye(-0.19)}
        {eye(0.19)}
        <View style={{ position: 'absolute', left: cx - noseR, top: cy + 0.08 * fw - noseR, width: noseR * 2, height: noseR * 1.6, borderRadius: noseR, backgroundColor: palette.tangerine, borderWidth: 2, borderColor: ink }} />
        <View style={{ position: 'absolute', left: cx - mouthW / 2, top: cy + 0.3 * Math.max(0.8, L.fy) * fw - mouthW * 0.18, width: mouthW, height: mouthW * 0.45, borderBottomLeftRadius: mouthW, borderBottomRightRadius: mouthW, backgroundColor: palette.danger, borderWidth: 2, borderColor: ink }} />
        {recipe.stickers.map((s, i) => (
          <View key={i} pointerEvents="none" style={{ position: 'absolute', left: 0, top: 0, width: size, height: size, opacity: highlight == null || highlight === i ? 1 : 0.55 }}>
            <StickerView s={s} i={i} cx={cx} cy={cy} fw={fw} L={L} t={t} />
          </View>
        ))}
      </Animated.View>
      {particles &&
        Array.from({ length: 7 }, (_, i) => (
          <RNText key={i} style={{ position: 'absolute', left: ((i * 0.618 + 0.1) % 1) * (size - 30), top: particles.kind === 'orbita' ? size * 0.12 + (i % 2) * 14 : ((i * 0.37 + 0.2) % 1) * (size - 30), fontSize: 20, opacity: 0.9 }}>
            {particles.e[i % particles.e.length]}
          </RNText>
        ))}
      {color && (
        <View style={{ position: 'absolute', right: 8, top: 8, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: palette.sunshine, borderWidth: 2, borderColor: ink }}>
          <Text variant="tiny" color={ink}>
            {color.emoji} {color.label}
          </Text>
        </View>
      )}
    </View>
  );
}
