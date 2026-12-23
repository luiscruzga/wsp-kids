/**
 * Flashy-but-gentle effects for the learning games (learn-local; meant to be unified with the
 * arcade FX later). Everything is skipped with reduced motion.
 *
 *   <FxStage coins={n}> …scene… </FxStage>     overlay + coin counter (top-right)
 *   const fx = useFx(); fx.burst(x, y); fx.coins(x, y, 3); fx.text(x, y, '+100')
 *   <StreakFlame streak={s} />  <Sunburst />  useWobble(trigger)
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { learnFx } from './fx';

const CANDY = [palette.tangerine, palette.sunshine, palette.mint, palette.sky, palette.bubblegum, palette.grape, palette.lime];

type Effect =
  | { id: number; kind: 'burst'; x: number; y: number; emoji: string; big: boolean }
  | { id: number; kind: 'coin'; x: number; y: number; tx: number; ty: number; delay: number }
  | { id: number; kind: 'text'; x: number; y: number; text: string; color: string };

type DistributiveOmitId<T> = T extends unknown ? Omit<T, 'id'> : never;

export interface FxApi {
  /** star burst + emoji pop at (x, y) in stage coordinates */
  burst: (x: number, y: number, opts?: { emoji?: string; big?: boolean }) => void;
  /** n coins fly from (x, y) to the counter */
  coins: (x: number, y: number, n?: number) => void;
  /** floating text that rises and fades */
  text: (x: number, y: number, text: string, color?: string) => void;
  /** centre of the stage (handy default origin) */
  center: () => { x: number; y: number };
}

const noop: FxApi = { burst: () => {}, coins: () => {}, text: () => {}, center: () => ({ x: 0, y: 0 }) };
const FxCtx = createContext<FxApi>(noop);
const BumpCtx = createContext<SharedValue<number> | null>(null);
export const useFx = () => useContext(FxCtx);

// ---------- particles ----------

function BurstParticle({ i, n, big }: { i: number; n: number; big: boolean }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 650 + (i % 3) * 90, easing: Easing.out(Easing.cubic) }));
  }, [i, p]);
  const angle = (i / n) * Math.PI * 2 + (i % 2) * 0.3;
  const dist = (big ? 110 : 70) * (0.7 + ((i * 37) % 10) / 25);
  const size = (big ? 14 : 10) + (i % 3) * 3;
  const style = useAnimatedStyle(() => ({
    opacity: 1 - p.value,
    transform: [{ translateX: Math.cos(angle) * dist * p.value }, { translateY: Math.sin(angle) * dist * p.value + 30 * p.value * p.value }, { scale: 1 - p.value * 0.5 }, { rotate: `${p.value * 220}deg` }],
  }));
  const star = i % 2 === 0;
  return (
    <Animated.View style={[{ position: 'absolute', left: -size / 2, top: -size / 2 }, style]}>
      {star ? (
        <Svg width={size} height={size} viewBox="0 0 20 20">
          <Path d="M10 1 L12.6 7.2 L19 7.6 L14 11.8 L15.6 18.4 L10 14.8 L4.4 18.4 L6 11.8 L1 7.6 L7.4 7.2 Z" fill={CANDY[i % CANDY.length]} stroke={palette.ink} strokeWidth={1.5} strokeLinejoin="round" />
        </Svg>
      ) : (
        <View style={{ width: size * 0.8, height: size * 0.8, borderRadius: size, backgroundColor: CANDY[(i + 2) % CANDY.length], borderWidth: 1.5, borderColor: palette.ink }} />
      )}
    </Animated.View>
  );
}

function Burst({ x, y, emoji, big }: { x: number; y: number; emoji: string; big: boolean }) {
  const ring = useSharedValue(0);
  const pop = useSharedValue(0);
  useEffect(() => {
    ring.set(withTiming(1, { duration: 500, easing: Easing.out(Easing.quad) }));
    pop.set(withSequence(withSpring(1, { damping: 7, stiffness: 260, mass: 1 }), withDelay(250, withTiming(0, { duration: 250 }))));
  }, [pop, ring]);
  const ringStyle = useAnimatedStyle(() => ({ opacity: 1 - ring.value, transform: [{ scale: 0.2 + ring.value * (big ? 2.4 : 1.6) }] }));
  const popStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, pop.value * 1.5), transform: [{ scale: 0.3 + pop.value * (big ? 1.3 : 0.9) }, { translateY: -10 * pop.value }] }));
  const n = big ? 16 : 10;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x, top: y }}>
      <Animated.View style={[{ position: 'absolute', left: -40, top: -40, width: 80, height: 80, borderRadius: 40, borderWidth: 4, borderColor: palette.sunshine }, ringStyle]} />
      {Array.from({ length: n }, (_, i) => (
        <BurstParticle key={i} i={i} n={n} big={big} />
      ))}
      <Animated.View style={[{ position: 'absolute', left: -30, top: -34, width: 60, alignItems: 'center' }, popStyle]}>
        <Text style={{ fontSize: big ? 44 : 32, lineHeight: big ? 52 : 40 }}>{emoji}</Text>
      </Animated.View>
    </View>
  );
}

function Coin({ x, y, tx, ty, delay, onArrive }: { x: number; y: number; tx: number; ty: number; delay: number; onArrive: () => void }) {
  const p = useSharedValue(0);
  const arrived = useRef(onArrive);
  useEffect(() => {
    p.set(withDelay(delay, withTiming(1, { duration: 650, easing: Easing.inOut(Easing.cubic) })));
    const t = setTimeout(() => arrived.current(), delay + 650);
    return () => clearTimeout(t);
  }, [delay, p]);
  const style = useAnimatedStyle(() => ({
    opacity: p.value < 0.02 ? 0 : p.value > 0.95 ? (1 - p.value) * 20 : 1,
    transform: [{ translateX: x + (tx - x) * p.value }, { translateY: y + (ty - y) * p.value - Math.sin(p.value * Math.PI) * 70 }, { scale: 1 + Math.sin(p.value * Math.PI) * 0.5 }, { rotate: `${p.value * 540}deg` }],
  }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: -12, top: -14 }, style]}>
      <Text style={{ fontSize: 22, lineHeight: 28 }}>🪙</Text>
    </Animated.View>
  );
}

function FloatText({ x, y, text, color }: { x: number; y: number; text: string; color: string }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.set(withTiming(1, { duration: 1000, easing: Easing.out(Easing.quad) }));
  }, [p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value < 0.7 ? 1 : (1 - p.value) / 0.3, transform: [{ translateY: -50 * p.value }, { scale: p.value < 0.15 ? 0.6 + p.value * 2.6 : 1 }] }));
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: x - 80, top: y - 20, width: 160, alignItems: 'center' }, style]}>
      <Text variant="h2" color={color} style={{ textShadowColor: palette.ink, textShadowOffset: { width: 2, height: 2 }, textShadowRadius: 0 }}>
        {text}
      </Text>
    </Animated.View>
  );
}

// ---------- stage ----------

/** Coin counter: put it at the top-right of the FxStage (that's where `fx.coins` fly to). */
export function CoinCounter({ value }: { value: number }) {
  const { theme } = useTheme();
  const ctxBump = useContext(BumpCtx);
  const fallback = useSharedValue(0);
  const bump = ctxBump ?? fallback;
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + bump.value * 0.35 }, { rotate: `${bump.value * -8}deg` }] }));
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: palette.sunshine }, style]} accessibilityLabel={`${value} monedas`}>
      <Text style={{ fontSize: 16, lineHeight: 20 }}>🪙</Text>
      <Text variant="bodyBold" color={palette.ink}>
        {value}
      </Text>
    </Animated.View>
  );
}

/** Wraps a game scene with an effects overlay. Coins fly to the top-right corner (put a `CoinCounter` there). */
export function FxStage({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const [effects, setEffects] = useState<Effect[]>([]);
  const seq = useRef(0);
  const bump = useSharedValue(0);
  const sizeRef = useRef({ w: 320, h: 400 });

  const remove = useCallback((id: number) => setEffects((list) => list.filter((e) => e.id !== id)), []);
  const add = useCallback(
    (e: DistributiveOmitId<Effect>, ttl: number) => {
      const id = ++seq.current;
      setEffects((list) => [...list.slice(-40), { ...e, id } as Effect]);
      setTimeout(() => remove(id), ttl);
    },
    [remove],
  );
  const onArrive = useCallback(() => {
    bump.set(withSequence(withTiming(1, { duration: 90 }), withSpring(0, { damping: 6, stiffness: 200, mass: 1 })));
    learnFx.coin();
  }, [bump]);

  const api = useMemo<FxApi>(
    () => ({
      burst: (x, y, opts) => {
        if (reduced) return;
        add({ kind: 'burst', x, y, emoji: opts?.emoji ?? '⭐', big: !!opts?.big }, 1100);
      },
      coins: (x, y, n = 1) => {
        if (reduced) {
          onArrive();
          return;
        }
        const tx = sizeRef.current.w - 34;
        const ty = 16;
        for (let i = 0; i < Math.min(n, 8); i++) add({ kind: 'coin', x: x + (i % 3) * 8 - 8, y, tx, ty, delay: i * 90 }, 900 + i * 90);
      },
      text: (x, y, text, color = palette.tangerine) => {
        if (reduced) return;
        add({ kind: 'text', x, y, text, color }, 1100);
      },
      center: () => ({ x: sizeRef.current.w / 2, y: sizeRef.current.h / 2 }),
    }),
    [add, onArrive, reduced],
  );

  const onLayout = (e: LayoutChangeEvent) => {
    sizeRef.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  };

  return (
    <FxCtx.Provider value={api}>
      <BumpCtx.Provider value={bump}>
      <View onLayout={onLayout} style={[{ position: 'relative' }, style]}>
        {children}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {effects.map((e) =>
            e.kind === 'burst' ? <Burst key={e.id} x={e.x} y={e.y} emoji={e.emoji} big={e.big} /> : e.kind === 'coin' ? <Coin key={e.id} x={e.x} y={e.y} tx={e.tx} ty={e.ty} delay={e.delay} onArrive={onArrive} /> : <FloatText key={e.id} x={e.x} y={e.y} text={e.text} color={e.color} />,
          )}
        </View>
      </View>
      </BumpCtx.Provider>
    </FxCtx.Provider>
  );
}

// ---------- streak flame ----------

/** 🔥 that grows and flickers with the streak. Hidden below 2. */
export function StreakFlame({ streak }: { streak: number }) {
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const pulse = useSharedValue(0);
  const flick = useSharedValue(0);
  useEffect(() => {
    if (reduced || streak < 2) return;
    pulse.set(withSequence(withTiming(1, { duration: 120 }), withSpring(0, { damping: 5, stiffness: 200, mass: 1 })));
  }, [pulse, reduced, streak]);
  useEffect(() => {
    if (reduced || streak < 3) return;
    flick.set(withRepeat(withSequence(withTiming(1, { duration: 180 }), withTiming(-1, { duration: 180 })), -1, true));
  }, [flick, reduced, streak]);
  const hot = streak >= 5;
  const style = useAnimatedStyle(() => ({ transform: [{ scale: 1 + pulse.value * 0.45 }, { rotate: `${flick.value * 6}deg` }] }));
  if (streak < 2) return null;
  return (
    <Animated.View style={[{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: hot ? palette.tangerine : palette.sunshine }, style]} accessibilityLabel={`Racha de ${streak}`}>
      <Text style={{ fontSize: hot ? 22 : 18, lineHeight: hot ? 28 : 24 }}>{hot ? '🔥🔥' : '🔥'}</Text>
      <Text variant="bodyBold" color={palette.ink}>
        x{streak}
      </Text>
    </Animated.View>
  );
}

// ---------- sunburst & wobble ----------

/** Slowly rotating candy sunburst (celebrations, level-ups). */
export function Sunburst({ size = 260, color = palette.sunshine, style }: { size?: number; color?: string; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const r = useSharedValue(0);
  useEffect(() => {
    if (reduced) return;
    r.set(withRepeat(withTiming(360, { duration: 14000, easing: Easing.linear }), -1));
  }, [r, reduced]);
  const anim = useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value}deg` }] }));
  const rays = 14;
  const d = Array.from({ length: rays }, (_, i) => {
    const a0 = (i / rays) * Math.PI * 2;
    const a1 = a0 + Math.PI / rays;
    return `M50 50 L${50 + Math.cos(a0) * 50} ${50 + Math.sin(a0) * 50} L${50 + Math.cos(a1) * 50} ${50 + Math.sin(a1) * 50} Z`;
  }).join(' ');
  return (
    <Animated.View pointerEvents="none" style={[{ width: size, height: size, opacity: 0.55 }, anim, style]}>
      <Svg width={size} height={size} viewBox="0 0 100 100">
        <Path d={d} fill={color} />
      </Svg>
    </Animated.View>
  );
}

/** Gentle wobble when `trigger` changes (wrong answer): a little tilt, never a hard shake. */
export function useWobble(trigger: unknown) {
  const reduced = useReducedMotion();
  const r = useSharedValue(0);
  useEffect(() => {
    if (reduced || !trigger) return;
    r.set(withSequence(withTiming(-1, { duration: 90 }), withTiming(1, { duration: 120 }), withTiming(-0.6, { duration: 110 }), withSpring(0, { damping: 8, stiffness: 200, mass: 1 })));
  }, [reduced, trigger, r]);
  return useAnimatedStyle(() => ({ transform: [{ rotate: `${r.value * 3}deg` }, { translateX: r.value * 5 }] }));
}

/** Bounce (scale pop) when `trigger` changes (right answer). */
export function usePop(trigger: unknown, amount = 0.15) {
  const reduced = useReducedMotion();
  const s = useSharedValue(0);
  useEffect(() => {
    if (reduced || !trigger) return;
    s.set(withSequence(withTiming(1, { duration: 110 }), withSpring(0, { damping: 6, stiffness: 200, mass: 1 })));
  }, [reduced, trigger, s]);
  return useAnimatedStyle(() => ({ transform: [{ scale: 1 + s.value * amount }] }));
}

/**
 * Self-contained burst for screens without an FxStage: renders a star burst at the centre of its
 * parent each time `trigger` changes to a new truthy value.
 */
export function BurstOnChange({ trigger, emoji = '⭐', big }: { trigger: string | number | null | undefined | false; emoji?: string; big?: boolean }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<string | number | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    if (!trigger || reduced) return;
    setShown(trigger);
    const t = setTimeout(() => setShown(null), 1100);
    return () => clearTimeout(t);
  }, [trigger, reduced]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {shown !== null && box.w > 0 && <Burst key={String(shown)} x={box.w / 2} y={box.h / 2} emoji={emoji} big={!!big} />}
    </View>
  );
}
