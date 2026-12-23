/**
 * Chat wallpapers: static presets (gradient + emoji pattern), animated scenes (Reanimated particles)
 * and gallery photos. Ids are stored by the API as `{ kind, value }`; unknown ids fall back to none.
 */
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useIsFocused } from 'expo-router';
import { memo, useEffect, useMemo } from 'react';
import { StyleSheet, Text as RNText, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withTiming } from 'react-native-reanimated';

import type { Wallpaper } from '@/lib/api-types';
import { useTheme } from '@/theme/ThemeProvider';

export interface PresetDef {
  id: string;
  label: string;
  colors: [string, string, ...string[]];
  pattern?: string[];
  dark?: boolean;
}

export const PRESETS: PresetDef[] = [
  { id: 'papel', label: 'Papel', colors: ['#FFF7EC', '#FFEFD9'], pattern: ['·'] },
  { id: 'atardecer', label: 'Atardecer', colors: ['#FFB38A', '#FF7AA8', '#7C5CFF'] },
  { id: 'menta', label: 'Menta', colors: ['#D8FFF4', '#9BEBD8'], pattern: ['🍃'] },
  { id: 'cielo', label: 'Cielo', colors: ['#CFE8FF', '#8CC7FF'], pattern: ['☁️'] },
  { id: 'chicle', label: 'Chicle', colors: ['#FFE0EC', '#FFB3CF'], pattern: ['🍬', '💖'] },
  { id: 'limonada', label: 'Limonada', colors: ['#FFF6C2', '#FFD966'], pattern: ['🍋'] },
  { id: 'uva', label: 'Uva', colors: ['#E6DEFF', '#B9A6FF'], pattern: ['🍇'] },
  { id: 'gamer', label: 'Gamer', colors: ['#1E1B2E', '#2B2050'], pattern: ['🎮', '👾', '🕹️'], dark: true },
  { id: 'espacio', label: 'Espacio', colors: ['#0B0A1E', '#24185A'], pattern: ['⭐', '🪐', '🚀'], dark: true },
  { id: 'oceano', label: 'Océano', colors: ['#7FE0FF', '#2E7DD1'], pattern: ['🐠', '🫧', '🐚'] },
  { id: 'selva', label: 'Selva', colors: ['#C6F5A0', '#4CB86B'], pattern: ['🌴', '🦜', '🐒'] },
  { id: 'pizza', label: 'Pizza party', colors: ['#FFE7B8', '#FFC27A'], pattern: ['🍕', '🧃', '🍩'] },
  { id: 'unicornio', label: 'Unicornio', colors: ['#FFD6F5', '#D9C9FF', '#C2F0FF'], pattern: ['🦄', '🌈', '✨'] },
  { id: 'futbol', label: 'Fútbol', colors: ['#B8F2B0', '#5DBB63'], pattern: ['⚽', '🥅', '🏆'] },
  { id: 'gatitos', label: 'Gatitos', colors: ['#FFF0E0', '#FFD1B0'], pattern: ['🐱', '🐾', '🧶'] },
  { id: 'perritos', label: 'Perritos', colors: ['#F2E8DA', '#D9C2A0'], pattern: ['🐶', '🦴', '🐾'] },
  { id: 'dinos', label: 'Dinos', colors: ['#DFF7C8', '#9ED36A'], pattern: ['🦖', '🦕', '🌋'] },
  { id: 'noche', label: 'Noche', colors: ['#1A1838', '#3A2F6B'], pattern: ['🌙', '⭐'], dark: true },
  { id: 'helados', label: 'Helados', colors: ['#FFF3F8', '#C9F1FF'], pattern: ['🍦', '🍧', '🍨'] },
  { id: 'bloques', label: 'Bloques', colors: ['#9BD86B', '#6B4A2B'], pattern: ['🟩', '🟫', '⛏️'] },
  // progress rewards (unlock with the level)
  { id: 'bambu', label: 'Bambú', colors: ['#E4F7D2', '#A6E22E'], pattern: ['🎋', '🐼'] },
  { id: 'medallas', label: 'Medallas', colors: ['#FFF1C9', '#FFC83D'], pattern: ['🏅', '🥇', '🏆'] },
];

export type AnimatedKind = 'bubbles' | 'stars' | 'hearts' | 'snow' | 'confetti' | 'fireflies' | 'emoji-rain' | 'balloons' | 'leaves' | 'galaxy';

export interface AnimatedDef {
  id: string;
  label: string;
  colors: [string, string, ...string[]];
  kind: AnimatedKind;
  items?: string[];
  dark?: boolean;
}

export const ANIMATED: AnimatedDef[] = [
  { id: 'burbujas', label: 'Burbujas', colors: ['#BDEBFF', '#5FB7FF'], kind: 'bubbles' },
  { id: 'estrellas', label: 'Estrellas', colors: ['#0E0C26', '#2C1D6B'], kind: 'stars', dark: true },
  { id: 'corazones', label: 'Corazones', colors: ['#FFE3EE', '#FF9EC2'], kind: 'hearts', items: ['💖', '💗', '💕'] },
  { id: 'nieve', label: 'Nieve', colors: ['#2A3A6B', '#7FA3D9'], kind: 'snow', dark: true },
  { id: 'confeti', label: 'Confeti', colors: ['#FFF7EC', '#FFE5C2'], kind: 'confetti' },
  { id: 'luciernagas', label: 'Luciérnagas', colors: ['#0F2A22', '#18463A'], kind: 'fireflies', dark: true },
  { id: 'lluvia-gamer', label: 'Lluvia gamer', colors: ['#1E1B2E', '#3A2F6B'], kind: 'emoji-rain', items: ['🎮', '👾', '🕹️', '⭐', '💎'], dark: true },
  { id: 'globos', label: 'Globos', colors: ['#D6F1FF', '#FFF1C9'], kind: 'balloons', items: ['🎈', '🎈', '🎉'] },
  { id: 'otono', label: 'Hojitas', colors: ['#FFE9C7', '#FFB37A'], kind: 'leaves', items: ['🍂', '🍁', '🍃'] },
  { id: 'galaxia', label: 'Galaxia', colors: ['#120B2E', '#4B1F7A', '#0B3A6B'], kind: 'galaxy', items: ['🪐', '🌟', '☄️', '🛸'], dark: true },
  { id: 'dulces', label: 'Dulces', colors: ['#FFF0F6', '#E8DBFF'], kind: 'emoji-rain', items: ['🍬', '🍭', '🧁', '🍩'] },
  { id: 'mar', label: 'Bajo el mar', colors: ['#6FD3F5', '#1C5FA8'], kind: 'bubbles', items: ['🐠', '🐟', '🐡'] },
  // progress rewards (unlock with the level)
  { id: 'lluvia-pandas', label: 'Lluvia de pandas', colors: ['#F4E9DA', '#FFF7EC'], kind: 'emoji-rain', items: ['🐼', '🎋', '🐾'] },
  { id: 'cometas', label: 'Cometas', colors: ['#0E0C26', '#24185A'], kind: 'galaxy', items: ['☄️', '🌠', '✨'], dark: true },
  { id: 'lluvia-trofeos', label: 'Lluvia de trofeos', colors: ['#1E1B2E', '#3A2F6B'], kind: 'emoji-rain', items: ['🏆', '🥇', '⭐', '👑'], dark: true },
  { id: 'aurora', label: 'Aurora', colors: ['#0B1E3A', '#1C6B5A', '#7C5CFF'], kind: 'galaxy', items: ['✨', '💫', '🌠'], dark: true },
];

export const findPreset = (id: string) => PRESETS.find((p) => p.id === id);
export const findAnimated = (id: string) => ANIMATED.find((a) => a.id === id);

/** Is this wallpaper dark (so overlays/day pills can adapt)? */
export function isDarkWallpaper(w: Wallpaper | null | undefined) {
  if (!w) return false;
  if (w.kind === 'preset') return !!findPreset(w.value)?.dark;
  if (w.kind === 'animated') return !!findAnimated(w.value)?.dark;
  return true; // photos get a dark scrim
}

// deterministic pseudo random so layouts don't jump between renders
function rand(seed: number) {
  const x = Math.sin(seed * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}

const Pattern = memo(function Pattern({ items, width, height, size = 26 }: { items: string[]; width: number; height: number; size?: number }) {
  const step = size * 3.2;
  const cols = Math.ceil(width / step) + 1;
  const rows = Math.min(Math.ceil(height / step) + 1, 30);
  const cells = [];
  for (let r = 0; r < rows; r++)
    for (let col = 0; col < cols; col++) {
      const i = r * cols + col;
      cells.push(
        <RNText
          key={i}
          style={{
            position: 'absolute',
            left: col * step + (r % 2 ? step / 2 : 0) - size / 2,
            top: r * step,
            fontSize: items[0] === '·' ? 40 : size,
            opacity: items[0] === '·' ? 0.25 : 0.22,
            color: '#1E1B2E',
            transform: [{ rotate: `${Math.round((rand(i) - 0.5) * 50)}deg` }],
          }}
        >
          {items[i % items.length]}
        </RNText>,
      );
    }
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {cells}
    </View>
  );
});

function Particle({ index, kind, items, width, height }: { index: number; kind: AnimatedKind; items?: string[]; width: number; height: number }) {
  const r1 = rand(index + 1);
  const r2 = rand(index + 101);
  const r3 = rand(index + 202);
  const p = useSharedValue(0);
  // the chat stays mounted under a game or another screen: don't animate what nobody sees
  const focused = useIsFocused();
  const rising = kind === 'bubbles' || kind === 'hearts' || kind === 'balloons';
  const twinkle = kind === 'stars' || kind === 'fireflies' || kind === 'galaxy';
  const duration = twinkle ? 1800 + r2 * 2600 : 6000 + r2 * 9000;

  useEffect(() => {
    if (!focused) return;
    p.value = withDelay(r3 * duration, withRepeat(twinkle ? withSequence(withTiming(1, { duration: duration / 2 }), withTiming(0, { duration: duration / 2 })) : withTiming(1, { duration, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(p);
  }, [p, duration, r3, twinkle, focused]);

  const x0 = r1 * width;
  const y0 = r3 * height;
  const size = kind === 'stars' ? 2 + r2 * 4 : kind === 'snow' ? 4 + r2 * 7 : kind === 'confetti' ? 8 + r2 * 6 : kind === 'fireflies' ? 4 + r2 * 4 : 16 + r2 * 18;

  const style = useAnimatedStyle(() => {
    if (twinkle) {
      const drift = kind === 'fireflies' ? Math.sin(p.value * Math.PI * 2) * 14 : 0;
      return { opacity: 0.2 + p.value * 0.8, transform: [{ translateX: x0 + drift }, { translateY: y0 - drift }, { scale: 0.6 + p.value * 0.6 }] };
    }
    const travel = height + 80;
    const y = rising ? height + 40 - p.value * travel : -40 + p.value * travel;
    const sway = Math.sin(p.value * Math.PI * 4 + index) * (kind === 'leaves' || kind === 'snow' ? 26 : 10);
    return { opacity: 1, transform: [{ translateX: x0 + sway }, { translateY: y }, { rotate: `${kind === 'confetti' || kind === 'leaves' ? p.value * 720 : 0}deg` }] };
  });

  let body;
  if (items && kind !== 'stars' && kind !== 'snow' && kind !== 'confetti' && kind !== 'fireflies') {
    body = <RNText style={{ fontSize: size, opacity: kind === 'emoji-rain' || kind === 'galaxy' ? 0.55 : 0.75 }}>{items[index % items.length]}</RNText>;
  } else if (kind === 'bubbles') {
    body = <View style={{ width: size, height: size, borderRadius: size, borderWidth: 2, borderColor: 'rgba(255,255,255,0.85)', backgroundColor: 'rgba(255,255,255,0.18)' }} />;
  } else if (kind === 'confetti') {
    const colors = ['#FF6B3D', '#FFC83D', '#2EC4A6', '#4DA8FF', '#FF7AA8', '#7C5CFF'];
    body = <View style={{ width: size, height: size * 0.45, borderRadius: 2, backgroundColor: colors[index % colors.length], opacity: 0.8 }} />;
  } else if (kind === 'fireflies') {
    body = <View style={{ width: size, height: size, borderRadius: size, backgroundColor: '#FFE97A', boxShadow: '0px 0px 10px 4px rgba(255,233,122,0.7)' }} />;
  } else {
    body = <View style={{ width: size, height: size, borderRadius: size, backgroundColor: '#fff', opacity: kind === 'snow' ? 0.85 : 1 }} />;
  }
  return <Animated.View style={[{ position: 'absolute', left: 0, top: 0 }, style]}>{body}</Animated.View>;
}

const Particles = memo(function Particles({ def, width, height }: { def: AnimatedDef; width: number; height: number }) {
  const reduced = useReducedMotion();
  const count = def.kind === 'stars' ? 46 : def.kind === 'snow' || def.kind === 'confetti' ? 34 : def.kind === 'fireflies' ? 22 : 16;
  if (reduced) return def.items ? <Pattern items={def.items} width={width} height={height} /> : null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {def.kind === 'galaxy' && Array.from({ length: 30 }, (_, i) => <Particle key={`s${i}`} index={i + 500} kind="stars" width={width} height={height} />)}
      {Array.from({ length: count }, (_, i) => (
        <Particle key={i} index={i} kind={def.kind} items={def.items} width={width} height={height} />
      ))}
    </View>
  );
});

/** Full-bleed background for the chat. Renders nothing for `null`. */
export function ChatWallpaper({ wallpaper, width: w, height: h, preview }: { wallpaper: Wallpaper | null | undefined; width?: number; height?: number; preview?: boolean }) {
  const win = useWindowDimensions();
  const { theme } = useTheme();
  const width = w ?? win.width;
  const height = h ?? win.height;
  const content = useMemo(() => {
    if (!wallpaper) return null;
    if (wallpaper.kind === 'photo')
      return (
        <>
          <Image source={{ uri: wallpaper.value }} style={StyleSheet.absoluteFill} contentFit="cover" transition={250} />
          <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(20,16,40,0.28)' }]} />
        </>
      );
    if (wallpaper.kind === 'preset') {
      const p = findPreset(wallpaper.value);
      if (!p) return null;
      return (
        <LinearGradient colors={p.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill}>
          {p.pattern && <Pattern items={p.pattern} width={width} height={height} />}
        </LinearGradient>
      );
    }
    const a = findAnimated(wallpaper.value);
    if (!a) return null;
    return (
      <LinearGradient colors={a.colors} start={{ x: 0, y: 0 }} end={{ x: 0.4, y: 1 }} style={StyleSheet.absoluteFill}>
        {preview ? <Pattern items={a.items ?? (a.kind === 'stars' || a.kind === 'galaxy' ? ['✦'] : a.kind === 'snow' ? ['❄️'] : a.kind === 'bubbles' ? ['🫧'] : a.kind === 'fireflies' ? ['✨'] : ['🎊'])} width={width} height={height} size={16} /> : <Particles def={a} width={width} height={height} />}
      </LinearGradient>
    );
  }, [wallpaper, width, height, preview]);
  if (!content) return null;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      {content}
      {/* soften bright wallpapers in dark mode so bubbles stay readable */}
      {theme.name === 'dark' && !isDarkWallpaper(wallpaper) && <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15,12,30,0.35)' }]} />}
    </View>
  );
}

/** Small swatch used in pickers. */
export function WallpaperSwatch({ wallpaper, size = 92, preview }: { wallpaper: Wallpaper; size?: number; preview?: boolean }) {
  return (
    <View style={{ width: size, height: size * 1.4, overflow: 'hidden' }}>
      <ChatWallpaper wallpaper={wallpaper} width={size} height={size * 1.4} preview={preview} />
    </View>
  );
}
