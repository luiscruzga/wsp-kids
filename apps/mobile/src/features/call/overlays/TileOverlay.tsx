/** Animated frames over a participant tile (RN + Reanimated, all platforms). Never intercepts touches. */
import { useEffect, useState } from 'react';
import { StyleSheet, Text as RNText, View, type LayoutChangeEvent } from 'react-native';
import Animated, { Easing, interpolate, interpolateColor, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withTiming } from 'react-native-reanimated';

import { palette } from '@/theme/tokens';
import type { OverlayId } from './catalog';

const rnd = (i: number) => {
  const x = Math.sin(i * 91.17) * 43758.5453;
  return x - Math.floor(x);
};

function useLoop(duration: number, delay = 0) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withDelay(delay, withRepeat(withTiming(1, { duration, easing: Easing.linear }), -1, false));
  }, [v, duration, delay]);
  return v;
}

function usePulse(duration: number) {
  const v = useSharedValue(0);
  useEffect(() => {
    v.value = withRepeat(withTiming(1, { duration, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [v, duration]);
  return v;
}

/** One falling/rising emoji (or colored chip) looping forever. */
function Particle({ i, H, W, dir, emoji, color, size, speed = 1 }: { i: number; H: number; W: number; dir: 'down' | 'up'; emoji?: string; color?: string; size: number; speed?: number }) {
  const p = useLoop((3500 + rnd(i) * 3000) / speed, rnd(i + 3) * 3000);
  const x = rnd(i + 7) * (W - size);
  const style = useAnimatedStyle(() => {
    const y = dir === 'down' ? interpolate(p.value, [0, 1], [-size, H]) : interpolate(p.value, [0, 1], [H, -size]);
    return {
      opacity: interpolate(p.value, [0, 0.1, 0.85, 1], [0, 1, 1, 0]),
      transform: [{ translateX: x + Math.sin(p.value * Math.PI * 4 + i) * 10 }, { translateY: y }, { rotate: `${p.value * 360 * (i % 2 ? 1 : -1)}deg` }],
    };
  });
  return (
    <Animated.View style={[styles.abs, style]}>
      {emoji ? (
        <RNText style={{ fontSize: size }}>{emoji}</RNText>
      ) : (
        <View style={{ width: size, height: size * 0.5, borderRadius: 2, backgroundColor: color }} />
      )}
    </Animated.View>
  );
}

function Rain({ W, H, n, dir, emojis, colors, size, speed }: { W: number; H: number; n: number; dir: 'down' | 'up'; emojis?: string[]; colors?: string[]; size: number; speed?: number }) {
  return (
    <>
      {Array.from({ length: n }, (_, i) => (
        <Particle key={i} i={i} W={W} H={H} dir={dir} emoji={emojis?.[i % emojis.length]} color={colors?.[i % colors.length]} size={size * (0.7 + rnd(i + 1) * 0.6)} speed={speed} />
      ))}
    </>
  );
}

/** Emojis along the four edges, twinkling. */
function Edge({ W, H, emojis, size }: { W: number; H: number; emojis: string[]; size: number }) {
  const pts: { x: number; y: number }[] = [];
  const nx = Math.max(2, Math.floor(W / (size * 1.6)));
  const ny = Math.max(2, Math.floor(H / (size * 1.6)));
  for (let k = 0; k <= nx; k++) {
    pts.push({ x: (k / nx) * (W - size), y: -size * 0.25 });
    pts.push({ x: (k / nx) * (W - size), y: H - size * 0.8 });
  }
  for (let k = 1; k < ny; k++) {
    pts.push({ x: -size * 0.25, y: (k / ny) * (H - size) });
    pts.push({ x: W - size * 0.8, y: (k / ny) * (H - size) });
  }
  return (
    <>
      {pts.map((p, i) => (
        <Twinkle key={i} i={i} x={p.x} y={p.y} emoji={emojis[i % emojis.length]} size={size} />
      ))}
    </>
  );
}

function Twinkle({ i, x, y, emoji, size }: { i: number; x: number; y: number; emoji: string; size: number }) {
  const p = useLoop(1400 + (i % 5) * 220, (i % 7) * 120);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x }, { translateY: y }, { scale: 0.8 + 0.3 * Math.sin(p.value * Math.PI * 2) }] }));
  return (
    <Animated.View style={[styles.abs, style]}>
      <RNText style={{ fontSize: size }}>{emoji}</RNText>
    </Animated.View>
  );
}

function NeonBorder() {
  const p = useLoop(3000);
  const style = useAnimatedStyle(() => ({
    borderColor: interpolateColor(p.value, [0, 0.33, 0.66, 1], ['#00F5D4', '#7C5CFF', '#FF2E93', '#00F5D4']),
  }));
  return <Animated.View style={[StyleSheet.absoluteFill, { borderWidth: 5, borderRadius: 24, boxShadow: 'inset 0px 0px 16px #7C5CFF' }, style]} />;
}

function RainbowBorder() {
  const cols = ['#FF4D6D', '#FF9F1C', '#FFE066', '#2EC4A6', '#4DA8FF', '#7C5CFF'];
  return (
    <>
      {cols.map((c, i) => (
        <View key={c} style={[StyleSheet.absoluteFill, { margin: i * 3, borderWidth: 3, borderColor: c, borderRadius: 26 - i * 3 }]} />
      ))}
    </>
  );
}

function PartyLights() {
  const p = useLoop(1600);
  const style = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 0.25, 0.5, 0.75, 1], ['#FF2E93', '#FFC83D', '#00F5D4', '#7C5CFF', '#FF2E93']) }));
  const bob = usePulse(700);
  const ball = useAnimatedStyle(() => ({ transform: [{ translateY: bob.value * 6 }, { rotate: `${bob.value * 20 - 10}deg` }] }));
  return (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: 0.18 }, style]} />
      <Animated.View style={[{ position: 'absolute', top: 4, alignSelf: 'center' }, ball]}>
        <RNText style={{ fontSize: 34 }}>🪩</RNText>
      </Animated.View>
    </>
  );
}

function Corners({ emojis, size }: { emojis: [string, string, string, string]; size: number }) {
  const pos = [{ top: 4, left: 4 }, { top: 4, right: 4 }, { bottom: 4, left: 4 }, { bottom: 4, right: 4 }];
  return (
    <>
      {pos.map((p, i) => (
        <View key={i} style={[{ position: 'absolute' }, p]}>
          <RNText style={{ fontSize: size }}>{emojis[i]}</RNText>
        </View>
      ))}
    </>
  );
}

function GamerCorners() {
  const s = 26;
  const b = { position: 'absolute' as const, width: s, height: s, borderColor: '#00F5D4' };
  return (
    <>
      <View style={[b, { top: 10, left: 10, borderTopWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[b, { top: 10, right: 10, borderTopWidth: 4, borderRightWidth: 4 }]} />
      <View style={[b, { bottom: 10, left: 10, borderBottomWidth: 4, borderLeftWidth: 4 }]} />
      <View style={[b, { bottom: 10, right: 10, borderBottomWidth: 4, borderRightWidth: 4 }]} />
    </>
  );
}

function Fire({ W }: { W: number }) {
  const n = Math.max(4, Math.floor(W / 34));
  return (
    <View style={{ position: 'absolute', left: 0, right: 0, bottom: -6, flexDirection: 'row', justifyContent: 'space-between' }}>
      {Array.from({ length: n }, (_, i) => (
        <Flame key={i} i={i} />
      ))}
    </View>
  );
}

function Flame({ i }: { i: number }) {
  const p = usePulse(300 + (i % 4) * 90);
  const style = useAnimatedStyle(() => ({ transform: [{ scaleY: 0.85 + p.value * 0.35 }, { translateY: -p.value * 4 }] }));
  return (
    <Animated.View style={style}>
      <RNText style={{ fontSize: 30 }}>🔥</RNText>
    </Animated.View>
  );
}

export function TileOverlay({ id }: { id: OverlayId }) {
  const [size, setSize] = useState({ W: 0, H: 0 });
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (Math.abs(width - size.W) > 1 || Math.abs(height - size.H) > 1) setSize({ W: width, H: height });
  };
  if (id === 'none') return null;
  const { W, H } = size;
  const ready = W > 0 && H > 0;
  const unit = Math.max(16, Math.min(28, W / 12));
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} onLayout={onLayout}>
      {ready && (
        <>
          {id === 'corazones' && (
            <>
              <Edge W={W} H={H} emojis={['💖', '💕', '❤️', '💗']} size={unit} />
              <Rain W={W} H={H} n={6} dir="up" emojis={['💕', '💖', '💗']} size={unit} />
            </>
          )}
          {id === 'estrellas' && <Edge W={W} H={H} emojis={['⭐', '✨', '🌟']} size={unit} />}
          {id === 'gamer' && (
            <>
              <NeonBorder />
              <GamerCorners />
              <View style={{ position: 'absolute', top: 12, alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.55)', borderWidth: 2, borderColor: '#00F5D4' }}>
                <RNText style={{ color: '#00F5D4', fontWeight: '900', fontSize: 12, letterSpacing: 2 }}>PLAYER 1</RNText>
              </View>
            </>
          )}
          {id === 'arcoiris' && (
            <>
              <RainbowBorder />
              <Corners emojis={['🌈', '☁️', '☁️', '🌈']} size={unit * 1.2} />
            </>
          )}
          {id === 'nieve' && <Rain W={W} H={H} n={14} dir="down" emojis={['❄️', '❄️', '⛄']} size={unit * 0.8} speed={0.8} />}
          {id === 'confeti' && <Rain W={W} H={H} n={22} dir="down" colors={[palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum, palette.grape]} size={12} speed={1.4} />}
          {id === 'burbujas' && <Rain W={W} H={H} n={10} dir="up" emojis={['🫧']} size={unit} speed={0.9} />}
          {id === 'emojis' && <Rain W={W} H={H} n={9} dir="up" emojis={['😂', '🤩', '🥳', '😎', '🤪', '😍']} size={unit} />}
          {id === 'fiesta' && (
            <>
              <PartyLights />
              <Rain W={W} H={H} n={8} dir="down" emojis={['🎉', '🎊', '🎈']} size={unit} />
            </>
          )}
          {id === 'flores' && (
            <>
              <Corners emojis={['🌷', '🌸', '🌼', '🌺']} size={unit * 1.4} />
              <Rain W={W} H={H} n={8} dir="down" emojis={['🌸', '🌼']} size={unit * 0.8} speed={0.7} />
            </>
          )}
          {id === 'fuego' && <Fire W={W} />}
          {id === 'espacio' && (
            <>
              <Rain W={W} H={H} n={7} dir="up" emojis={['🚀', '🪐', '⭐', '☄️', '🛸']} size={unit} speed={0.6} />
              <Edge W={W} H={H} emojis={['✨', '⭐']} size={unit * 0.6} />
            </>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ abs: { position: 'absolute', left: 0, top: 0 } });
