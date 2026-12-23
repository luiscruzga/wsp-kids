import { useIsFocused } from 'expo-router';
import { memo, useEffect } from 'react';
import { Text as RNText, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Circle, Ellipse, G, Line, Path, Polygon, Rect, Text as SvgText } from 'react-native-svg';

import { fonts, palette } from '@/theme/tokens';
import { getSticker, type PandiExtra, type PandiEyes, type PandiMouth, type StickerAnim, type StickerArtSpec, type StickerDef } from './catalog';

const INK = palette.ink;
const W = palette.paper;

/** n-point star/burst polygon around (100,100). */
function starPoints(n: number, outer: number, inner: number, rot = -Math.PI / 2) {
  const pts: string[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer;
    const a = rot + (i * Math.PI) / n;
    pts.push(`${(100 + r * Math.cos(a)).toFixed(1)},${(100 + r * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

const HEART = 'M100 178 C40 140 14 104 22 70 C30 36 74 28 100 60 C126 28 170 36 178 70 C186 104 160 140 100 178 Z';
const BLOB = 'M100 16 C152 12 188 50 185 101 C182 153 147 187 97 184 C46 181 13 149 16 97 C19 47 50 20 100 16 Z';
const CLOUD = 'M52 150 C24 150 14 124 30 106 C18 82 40 58 66 66 C72 40 106 32 122 52 C140 36 172 48 170 76 C192 84 192 118 172 128 C178 150 156 162 136 152 C120 168 84 168 72 152 C66 152 60 152 52 150 Z';
const BUBBLE = 'M40 40 H160 Q184 40 184 64 V122 Q184 146 160 146 H96 L62 178 L68 146 H40 Q16 146 16 122 V64 Q16 40 40 40 Z';
const RIBBON = 'M30 62 H170 L160 100 L170 138 H30 L40 100 Z';
const RIBBON_ENDS = ['M30 62 L4 72 L16 100 L4 128 L30 138 Z', 'M170 62 L196 72 L184 100 L196 128 L170 138 Z'];
const TAG = 'M28 56 H160 Q178 56 186 72 L196 100 L186 128 Q178 144 160 144 H28 Q14 144 14 130 V70 Q14 56 28 56 Z';

type Shape = Extract<StickerArtSpec, { t: 'word' }>['shape'] | Extract<StickerArtSpec, { t: 'emoji' }>['shape'];

function ShapeEl({ shape, fill, stroke = INK, sw = 5 }: { shape: Shape; fill: string; stroke?: string; sw?: number }) {
  const common = { fill, stroke, strokeWidth: sw, strokeLinejoin: 'round' as const };
  switch (shape) {
    case 'circle':
      return <Circle cx={100} cy={100} r={82} {...common} />;
    case 'square':
      return <Rect x={20} y={20} width={160} height={160} rx={30} {...common} />;
    case 'star':
      return <Polygon points={starPoints(9, 90, 70)} {...common} />;
    case 'burst':
      return <Polygon points={starPoints(14, 94, 74)} {...common} />;
    case 'badge':
      return <Polygon points={starPoints(18, 90, 80)} {...common} />;
    case 'heart':
      return <Path d={HEART} {...common} />;
    case 'cloud':
      return <Path d={CLOUD} {...common} />;
    case 'bubble':
      return <Path d={BUBBLE} {...common} />;
    case 'ribbon':
      return (
        <G>
          {RIBBON_ENDS.map((d) => (
            <Path key={d} d={d} {...common} fill={palette.ink2} />
          ))}
          <Path d={RIBBON} {...common} />
        </G>
      );
    case 'tag':
      return (
        <G>
          <Path d={TAG} {...common} />
          <Circle cx={168} cy={100} r={7} fill={W} stroke={stroke} strokeWidth={3} />
        </G>
      );
    default:
      return <Path d={BLOB} {...common} />;
  }
}

/** Ink shadow + candy shape: the "sticker pop" base. */
function Base({ shape, color }: { shape: Shape; color: string }) {
  return (
    <G>
      <G transform="translate(6 7)">
        <ShapeEl shape={shape} fill={INK} sw={5} />
      </G>
      <ShapeEl shape={shape} fill={color} />
    </G>
  );
}

/** Outlined word-art (stroke pass + fill pass). */
function OutlinedText({ lines, y, size, fill, stroke = INK, sw, x = 100 }: { lines: string[]; y: number; size: number; fill: string; stroke?: string; sw?: number; x?: number }) {
  const lh = size * 1.02;
  const top = y - ((lines.length - 1) * lh) / 2;
  return (
    <G>
      {lines.map((l, i) => (
        <G key={i}>
          <SvgText x={x} y={top + i * lh} fontSize={size} fontFamily={fonts.display} fontWeight="800" textAnchor="middle" alignmentBaseline="middle" fill={stroke} stroke={stroke} strokeWidth={sw ?? Math.max(5, size / 5)} strokeLinejoin="round">
            {l}
          </SvgText>
          <SvgText x={x} y={top + i * lh} fontSize={size} fontFamily={fonts.display} fontWeight="800" textAnchor="middle" alignmentBaseline="middle" fill={fill}>
            {l}
          </SvgText>
        </G>
      ))}
    </G>
  );
}

function wrap(text: string, max = 10): string[] {
  if (text.length <= max) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > max && cur) {
      lines.push(cur);
      cur = w;
    } else cur = (cur + ' ' + w).trim();
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function fitSize(lines: string[], width: number, max: number) {
  const longest = Math.max(...lines.map((l) => [...l].length));
  return Math.min(max, (width / Math.max(1, longest)) * 2.15, 128 / lines.length);
}

// ---------------- Pandi ----------------

const EYE_L = { x: 74, y: 100 };
const EYE_R = { x: 126, y: 100 };

function Eye({ kind, x, y, right }: { kind: PandiEyes; x: number; y: number; right?: boolean }) {
  const white = { stroke: W, strokeWidth: 5, strokeLinecap: 'round' as const, fill: 'none' };
  switch (kind) {
    case 'happy':
      return <Path d={`M${x - 8} ${y + 4} Q${x} ${y - 9} ${x + 8} ${y + 4}`} {...white} />;
    case 'closed':
      return <Path d={`M${x - 8} ${y} Q${x} ${y + 8} ${x + 8} ${y}`} {...white} />;
    case 'heart':
      return <Path d={`M${x} ${y + 9} C${x - 14} ${y} ${x - 10} ${y - 12} ${x} ${y - 4} C${x + 10} ${y - 12} ${x + 14} ${y} ${x} ${y + 9} Z`} fill={palette.bubblegum} stroke={W} strokeWidth={2} />;
    case 'star':
      return <Polygon points={starPoints(5, 11, 5).replace(/([\d.]+),([\d.]+)/g, (_, a, b) => `${(+a - 100 + x).toFixed(1)},${(+b - 100 + y).toFixed(1)}`)} fill={palette.sunshine} stroke={W} strokeWidth={1.5} />;
    case 'wink':
      return right ? <Path d={`M${x - 8} ${y + 4} Q${x} ${y - 9} ${x + 8} ${y + 4}`} {...white} /> : <Eye kind="dot" x={x} y={y} />;
    case 'wide':
      return (
        <G>
          <Circle cx={x} cy={y} r={10} fill={W} />
          <Circle cx={x} cy={y} r={4.5} fill={INK} />
        </G>
      );
    case 'sad':
      return (
        <G>
          <Circle cx={x} cy={y + 2} r={7} fill={W} />
          <Circle cx={x} cy={y + 5} r={3.5} fill={INK} />
        </G>
      );
    case 'x':
      return (
        <G>
          <Line x1={x - 7} y1={y - 7} x2={x + 7} y2={y + 7} {...white} />
          <Line x1={x + 7} y1={y - 7} x2={x - 7} y2={y + 7} {...white} />
        </G>
      );
    case 'spiral':
      return <Path d={`M${x} ${y} m-1 0 a2 2 0 1 1 3 1 a5 5 0 1 1 -7 -3 a8 8 0 1 1 11 8`} {...white} strokeWidth={2.5} />;
    case 'side':
      return (
        <G>
          <Circle cx={x} cy={y} r={7.5} fill={W} />
          <Circle cx={x + 3.5} cy={y - 3} r={3.5} fill={INK} />
        </G>
      );
    case 'glasses':
      return null;
    default:
      return (
        <G>
          <Circle cx={x} cy={y} r={7.5} fill={W} />
          <Circle cx={x + 1} cy={y + 1} r={3.8} fill={INK} />
          <Circle cx={x - 2} cy={y - 3} r={1.8} fill={W} />
        </G>
      );
  }
}

function Mouth({ kind }: { kind: PandiMouth }) {
  const line = { stroke: INK, strokeWidth: 4.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  switch (kind) {
    case 'grin':
      return (
        <G>
          <Path d="M85 133 Q100 156 115 133 Z" fill={INK} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
          <Path d="M93 144 Q100 150 107 144 Q100 139 93 144 Z" fill={palette.bubblegum} />
        </G>
      );
    case 'open':
      return (
        <G>
          <Ellipse cx={100} cy={141} rx={13} ry={11} fill={INK} />
          <Ellipse cx={100} cy={146} rx={8} ry={5} fill={palette.bubblegum} />
        </G>
      );
    case 'o':
      return <Ellipse cx={100} cy={140} rx={6} ry={7} fill={INK} />;
    case 'frown':
      return <Path d="M88 144 Q100 132 112 144" {...line} />;
    case 'flat':
      return <Path d="M90 139 L110 139" {...line} />;
    case 'tongue':
      return (
        <G>
          <Path d="M86 134 Q100 146 114 134" {...line} />
          <Path d="M96 140 Q96 154 103 154 Q110 154 109 139" fill={palette.bubblegum} stroke={INK} strokeWidth={3} />
        </G>
      );
    case 'kiss':
      return <Path d="M96 132 Q106 135 99 139 Q107 143 96 146" {...line} strokeWidth={4} />;
    case 'wavy':
      return <Path d="M84 140 q4 -5 8 0 t8 0 t8 0 t8 0" {...line} strokeWidth={4} />;
    case 'teeth':
      return (
        <G>
          <Rect x={86} y={132} width={28} height={13} rx={5} fill={W} stroke={INK} strokeWidth={3.5} />
          <Line x1={86} y1={138.5} x2={114} y2={138.5} stroke={INK} strokeWidth={2} />
          <Line x1={95} y1={132} x2={95} y2={145} stroke={INK} strokeWidth={2} />
          <Line x1={105} y1={132} x2={105} y2={145} stroke={INK} strokeWidth={2} />
        </G>
      );
    case 'cat':
      return <Path d="M87 135 Q93 143 100 135 Q107 143 113 135" {...line} strokeWidth={4} />;
    default:
      return <Path d="M87 134 Q100 147 113 134" {...line} />;
  }
}

function Spark({ x, y, r = 9, fill = palette.sunshine }: { x: number; y: number; r?: number; fill?: string }) {
  return <Path d={`M${x} ${y - r} Q${x + r * 0.2} ${y - r * 0.2} ${x + r} ${y} Q${x + r * 0.2} ${y + r * 0.2} ${x} ${y + r} Q${x - r * 0.2} ${y + r * 0.2} ${x - r} ${y} Q${x - r * 0.2} ${y - r * 0.2} ${x} ${y - r} Z`} fill={fill} stroke={INK} strokeWidth={2.5} strokeLinejoin="round" />;
}

function SmallHeart({ x, y, s = 1, fill = palette.danger }: { x: number; y: number; s?: number; fill?: string }) {
  return <Path transform={`translate(${x} ${y}) scale(${s})`} d="M0 9 C-14 0 -10 -12 0 -4 C10 -12 14 0 0 9 Z" fill={fill} stroke={INK} strokeWidth={2.5 / s} />;
}

function Extra({ kind }: { kind: PandiExtra }) {
  switch (kind) {
    case 'blush':
      return (
        <G opacity={0.75}>
          <Ellipse cx={58} cy={124} rx={10} ry={6} fill={palette.bubblegum} />
          <Ellipse cx={142} cy={124} rx={10} ry={6} fill={palette.bubblegum} />
        </G>
      );
    case 'tears':
      return (
        <G>
          <Path d="M66 116 Q60 134 66 146 Q74 134 66 116 Z" fill={palette.sky} stroke={INK} strokeWidth={2.5} />
          <Path d="M134 116 Q128 134 134 146 Q142 134 134 116 Z" fill={palette.sky} stroke={INK} strokeWidth={2.5} />
        </G>
      );
    case 'sweat':
      return <Path d="M160 58 Q150 76 158 84 Q168 84 166 72 Z" fill={palette.sky} stroke={INK} strokeWidth={3} strokeLinejoin="round" />;
    case 'zzz':
      return (
        <G>
          <OutlinedText lines={['Z']} y={44} size={30} fill={W} sw={6} />
          <G transform="translate(42 -18)">
            <OutlinedText lines={['z']} y={44} size={22} fill={W} sw={5} />
          </G>
        </G>
      );
    case 'hat':
      return (
        <G transform="rotate(14 100 40)">
          <Polygon points="100,2 76,56 124,56" fill={palette.sunshine} stroke={INK} strokeWidth={4} strokeLinejoin="round" />
          <Path d="M88 30 L112 30 M82 44 L118 44" stroke={palette.bubblegum} strokeWidth={5} />
          <Circle cx={100} cy={4} r={7} fill={palette.bubblegum} stroke={INK} strokeWidth={3} />
        </G>
      );
    case 'crown':
      return <Polygon points="66,58 70,22 86,40 100,14 114,40 130,22 134,58" fill={palette.sunshine} stroke={INK} strokeWidth={4} strokeLinejoin="round" />;
    case 'hearts':
      return (
        <G>
          <SmallHeart x={166} y={42} s={1.3} />
          <SmallHeart x={34} y={44} s={1} fill={palette.bubblegum} />
          <SmallHeart x={176} y={88} s={0.8} fill={palette.bubblegum} />
        </G>
      );
    case 'question':
      return <OutlinedText lines={['?']} y={44} size={54} fill={palette.grape} sw={8} />;
    case 'bang':
      return (
        <G transform="translate(62 -6)">
          <OutlinedText lines={['!']} y={44} size={54} fill={palette.danger} sw={8} />
        </G>
      );
    case 'steam':
      return (
        <G>
          {[
            [26, 30, 9],
            [16, 46, 6],
            [174, 30, 9],
            [184, 46, 6],
          ].map(([x, y, r]) => (
            <Circle key={`${x}${y}`} cx={x} cy={y} r={r} fill={W} stroke={INK} strokeWidth={3} />
          ))}
        </G>
      );
    case 'sparkles':
      return (
        <G>
          <Spark x={28} y={36} />
          <Spark x={174} y={150} r={8} />
          <Spark x={176} y={40} r={6} fill={W} />
        </G>
      );
    case 'brows-angry':
      return (
        <G>
          <Path d="M58 74 L88 84" stroke={INK} strokeWidth={7} strokeLinecap="round" />
          <Path d="M142 74 L112 84" stroke={INK} strokeWidth={7} strokeLinecap="round" />
        </G>
      );
    case 'brows-sad':
      return (
        <G>
          <Path d="M60 84 L86 74" stroke={INK} strokeWidth={6} strokeLinecap="round" />
          <Path d="M140 84 L114 74" stroke={INK} strokeWidth={6} strokeLinecap="round" />
        </G>
      );
    case 'headphones':
      return (
        <G>
          <Path d="M36 104 Q36 26 100 26 Q164 26 164 104" stroke={INK} strokeWidth={9} fill="none" strokeLinecap="round" />
          <Rect x={24} y={92} width={22} height={36} rx={10} fill={palette.tangerine} stroke={INK} strokeWidth={4} />
          <Rect x={154} y={92} width={22} height={36} rx={10} fill={palette.tangerine} stroke={INK} strokeWidth={4} />
        </G>
      );
    case 'bow':
      return (
        <G transform="translate(146 46) rotate(-15)">
          <Path d="M0 0 L-22 -14 L-22 14 Z M0 0 L22 -14 L22 14 Z" fill={palette.bubblegum} stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
          <Circle cx={0} cy={0} r={6} fill={palette.bubblegum} stroke={INK} strokeWidth={3} />
        </G>
      );
    default:
      return null;
  }
}

function PandiFace({ spec }: { spec: Extract<StickerArtSpec, { t: 'pandi' }> }) {
  const extras = spec.extras ?? [];
  const front = extras.filter((e) => e !== 'headphones');
  return (
    <G>
      <Base shape="blob" color={spec.bg} />
      {/* ears */}
      <Circle cx={56} cy={58} r={22} fill={INK} />
      <Circle cx={144} cy={58} r={22} fill={INK} />
      {extras.includes('headphones') && <Extra kind="headphones" />}
      {/* face */}
      <Ellipse cx={100} cy={108} rx={66} ry={57} fill={W} stroke={INK} strokeWidth={5} />
      {/* eye patches */}
      <Ellipse cx={EYE_L.x} cy={EYE_L.y} rx={16} ry={21} fill={INK} transform={`rotate(28 ${EYE_L.x} ${EYE_L.y})`} />
      <Ellipse cx={EYE_R.x} cy={EYE_R.y} rx={16} ry={21} fill={INK} transform={`rotate(-28 ${EYE_R.x} ${EYE_R.y})`} />
      <Eye kind={spec.eyes} x={EYE_L.x} y={EYE_L.y} />
      <Eye kind={spec.eyes} x={EYE_R.x} y={EYE_R.y} right />
      {spec.eyes === 'glasses' && (
        <G>
          <Rect x={50} y={88} width={44} height={26} rx={10} fill={INK} />
          <Rect x={106} y={88} width={44} height={26} rx={10} fill={INK} />
          <Path d="M94 96 L106 96" stroke={INK} strokeWidth={5} />
          <Path d="M58 94 L70 94" stroke={palette.sky} strokeWidth={4} strokeLinecap="round" />
          <Path d="M114 94 L126 94" stroke={palette.sky} strokeWidth={4} strokeLinecap="round" />
        </G>
      )}
      {/* nose */}
      <Ellipse cx={100} cy={123} rx={8} ry={5.5} fill={INK} />
      <Mouth kind={spec.mouth} />
      {front.map((e) => (
        <Extra key={e} kind={e} />
      ))}
    </G>
  );
}

// ---------------- Word / emoji ----------------

function WordArt({ spec }: { spec: Extract<StickerArtSpec, { t: 'word' }> }) {
  const lines = wrap(spec.text, spec.shape === 'ribbon' ? 12 : 9);
  const width = spec.shape === 'ribbon' ? 136 : spec.shape === 'burst' || spec.shape === 'badge' ? 120 : spec.shape === 'tag' ? 124 : 140;
  const size = fitSize(lines, width, 64);
  const cy = spec.shape === 'bubble' ? 94 : 102;
  return (
    <G transform={spec.tilt ? `rotate(${spec.tilt} 100 100)` : undefined}>
      <Base shape={spec.shape} color={spec.color} />
      <OutlinedText lines={lines} y={cy} size={size} fill={spec.fg ?? W} x={spec.shape === 'tag' ? 90 : 100} />
    </G>
  );
}

function captionLayout(caption: string) {
  const lines = wrap(caption, 14).slice(0, 2);
  return { lines, size: Math.min(30, fitSize(lines, 170, 30)) };
}

function EmojiBase({ spec }: { spec: Extract<StickerArtSpec, { t: 'emoji' }> }) {
  const cap = spec.caption ? captionLayout(spec.caption) : null;
  if (!cap) return <Base shape={spec.shape} color={spec.color} />;
  return (
    <G>
      <Base shape={spec.shape} color={spec.color} />
      <OutlinedText lines={cap.lines} y={cap.lines.length > 1 ? 160 : 166} size={cap.size} fill={W} sw={7} />
    </G>
  );
}

// ---------------- Animation ----------------

function useLoop(anim: StickerAnim | undefined, enabled: boolean) {
  const v = useSharedValue(0);
  const reduced = useReducedMotion();
  // the chat stays mounted under a game or another screen: don't animate what nobody sees
  const on = useIsFocused() && enabled && !!anim && !reduced;
  useEffect(() => {
    if (!on) return;
    const d = anim === 'spin' ? 2600 : anim === 'float' ? 1400 : anim === 'shake' ? 90 : 520;
    if (anim === 'spin') v.value = withRepeat(withTiming(1, { duration: d, easing: Easing.linear }), -1, false);
    else if (anim === 'pop') v.value = withRepeat(withSequence(withSpring(1, { damping: 4, stiffness: 260, mass: 1 }), withTiming(1, { duration: 700 }), withTiming(0, { duration: 160 })), -1, false);
    else if (anim === 'shake') v.value = withRepeat(withSequence(withTiming(1, { duration: d }), withTiming(-1, { duration: d }), withTiming(1, { duration: d }), withTiming(0, { duration: d }), withTiming(0, { duration: 900 })), -1, false);
    else v.value = withRepeat(withTiming(1, { duration: d, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(v);
  }, [on, anim, v]);
  return useAnimatedStyle(() => {
    if (!on) return {};
    const x = v.value;
    switch (anim) {
      case 'bounce':
        return { transform: [{ translateY: -8 * x }, { scaleY: 1 - 0.04 * (1 - x) }] };
      case 'wiggle':
        return { transform: [{ rotate: `${-8 + 16 * x}deg` }] };
      case 'pulse':
        return { transform: [{ scale: 0.94 + 0.1 * x }] };
      case 'spin':
        return { transform: [{ rotate: `${360 * x}deg` }] };
      case 'float':
        return { transform: [{ translateY: -6 * x }, { rotate: `${-3 + 6 * x}deg` }] };
      case 'shake':
        return { transform: [{ translateX: 4 * x }, { rotate: `${3 * x}deg` }] };
      case 'pop':
        return { transform: [{ scale: 0.9 + 0.12 * x }] };
      default:
        return {};
    }
  });
}

// ---------------- Public component ----------------

export const StickerArt = memo(function StickerArt({ id, def, size = 96, animate = true }: { id?: string; def?: StickerDef | null; size?: number; animate?: boolean }) {
  const d = def ?? getSticker(id);
  const style = useLoop(d?.anim, animate);
  if (!d) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <RNText style={{ fontSize: size * 0.6 }}>✨</RNText>
      </View>
    );
  }
  const a = d.art;
  const emoji = a.t === 'emoji' ? a.emoji : null;
  const deco = a.t !== 'emoji' ? a.deco : undefined;
  return (
    <Animated.View style={[{ width: size, height: size }, style]} accessibilityLabel={`Sticker ${d.label}`} accessibilityRole="image">
      <Svg width={size} height={size} viewBox="-4 -4 212 212">
        {a.t === 'pandi' && <PandiFace spec={a} />}
        {a.t === 'word' && <WordArt spec={a} />}
        {a.t === 'emoji' && <EmojiBase spec={a} />}
      </Svg>
      {emoji && (
        <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: a.t === 'emoji' && a.caption ? size * 0.1 : size * 0.2, alignItems: 'center' }}>
          <RNText style={{ fontSize: size * (a.t === 'emoji' && a.caption ? 0.4 : 0.46), lineHeight: size * 0.56 }} allowFontScaling={false}>
            {emoji}
          </RNText>
        </View>
      )}
      {deco && (
        <View pointerEvents="none" style={{ position: 'absolute', right: -size * 0.02, bottom: a.t === 'pandi' ? size * 0.02 : size * 0.6, transform: [{ rotate: '12deg' }] }}>
          <RNText style={{ fontSize: size * 0.27, lineHeight: size * 0.34 }} allowFontScaling={false}>
            {deco}
          </RNText>
        </View>
      )}
    </Animated.View>
  );
});
