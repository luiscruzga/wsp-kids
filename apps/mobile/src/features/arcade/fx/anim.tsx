/**
 * Reusable juicy motion: squash-and-stretch, juicy press, animated backdrops, star bursts and
 * count-up numbers. All driven by Reanimated on the UI thread; everything respects reduced
 * motion.
 */
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type HostInstance, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { fx } from '../fx';
import { juice } from './juice';

/* ───────────── squash & stretch ───────────── */

/**
 * `const j = useJuicy(); <Animated.View style={j.style}/>; j.squash()`.
 * squash: impact; stretch: launch; jump: hop with stretch/squash; wobble: shake no-no; pop: grow
 * and settle; hit: knockback + flash-like shrink.
 */
/** `true` while the game is paused: endless animations stop, so a paused game costs no battery. */
export const IdlePaused = createContext(false);

export function useJuicy(opts: { idle?: 'bob' | 'breathe' | 'none'; reducedMotion?: boolean } = {}) {
  const sysReduced = useReducedMotion();
  const reduced = opts.reducedMotion ?? sysReduced;
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ty = useSharedValue(0);
  const tx = useSharedValue(0);
  const rot = useSharedValue(0);
  const idle = useSharedValue(0);
  const resting = useContext(IdlePaused);

  useEffect(() => {
    if (resting || reduced || !opts.idle || opts.idle === 'none') return;
    idle.set(withRepeat(withTiming(1, { duration: opts.idle === 'bob' ? 900 : 1600, easing: Easing.inOut(Easing.sin) }), -1, true));
    return () => cancelAnimation(idle);
  }, [resting, reduced, opts.idle, idle]);

  const idleKind = opts.idle ?? 'none';
  const style = useAnimatedStyle(() => {
    const bob = idleKind === 'bob' ? -idle.value * 4 : 0;
    const breathe = idleKind === 'breathe' ? idle.value * 0.04 : 0;
    return {
      transform: [{ translateX: tx.value }, { translateY: ty.value + bob }, { rotate: `${rot.value}deg` }, { scaleX: sx.value + breathe }, { scaleY: sy.value - breathe * 0.5 }],
    };
  });

  // `mass` is explicit: Reanimated 4 changed the default from 1 to 4, which makes the same spring ring 4 times longer
  const spring = { damping: 6, stiffness: 320, mass: 1, energyThreshold: 1e-5 };
  return {
    style,
    squash(k = 0.28) {
      if (reduced) return;
      sx.set(withSequence(withTiming(1 + k, { duration: 60 }), withSpring(1, spring)));
      sy.set(withSequence(withTiming(1 - k, { duration: 60 }), withSpring(1, spring)));
    },
    stretch(k = 0.22) {
      if (reduced) return;
      sx.set(withSequence(withTiming(1 - k, { duration: 70 }), withSpring(1, spring)));
      sy.set(withSequence(withTiming(1 + k, { duration: 70 }), withSpring(1, spring)));
    },
    jump(h = 26) {
      if (reduced) return;
      sx.set(withSequence(withTiming(1.2, { duration: 60 }), withTiming(0.85, { duration: 90 }), withTiming(1, { duration: 140 }), withTiming(1.2, { duration: 60 }), withSpring(1, spring)));
      sy.set(withSequence(withTiming(0.8, { duration: 60 }), withTiming(1.2, { duration: 90 }), withTiming(1, { duration: 140 }), withTiming(0.8, { duration: 60 }), withSpring(1, spring)));
      ty.set(withSequence(withTiming(0, { duration: 60 }), withTiming(-h, { duration: 180, easing: Easing.out(Easing.quad) }), withTiming(0, { duration: 170, easing: Easing.in(Easing.quad) })));
    },
    wobble() {
      if (reduced) return;
      rot.set(withSequence(withTiming(-12, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-7, { duration: 70 }), withTiming(4, { duration: 70 }), withSpring(0, spring)));
    },
    pop(k = 0.35) {
      if (reduced) return;
      sx.set(withSequence(withTiming(1 + k, { duration: 90 }), withSpring(1, spring)));
      sy.set(withSequence(withTiming(1 + k, { duration: 90 }), withSpring(1, spring)));
    },
    hit(dir = 1) {
      if (reduced) return;
      tx.set(withSequence(withTiming(10 * dir, { duration: 50 }), withSpring(0, spring)));
      rot.set(withSequence(withTiming(14 * dir, { duration: 50 }), withSpring(0, spring)));
      sx.set(withSequence(withTiming(0.8, { duration: 50 }), withSpring(1, spring)));
    },
  };
}

/* ───────────── anchors (effects at an element) ───────────── */

/**
 * `const { ref: aRef, ...a } = useAnchor(); <View ref={aRef} collapsable={false}/>; a.at((x, y) => juice.sparkle(x, y))`
 * measures the element and calls back with its center in FxLayer coordinates.
 */
export function useAnchor() {
  const ref = useRef<HostInstance>(null);
  const at = (fn: (x: number, y: number, w: number, h: number) => void) => {
    const node = ref.current;
    if (!node) return;
    node.measureInWindow((x, y, w, h) => {
      const p = juice.fromWindow(x + w / 2, y + h / 2);
      fn(p.x, p.y, w, h);
    });
  };
  return {
    ref,
    at,
    sparkle: (colors?: string[]) => at((x, y) => juice.sparkle(x, y, colors)),
    popup: (text: string, color?: string) => at((x, y) => juice.popup(text, x, y, { color })),
    burst: (o?: Parameters<typeof juice.burst>[2]) => at((x, y) => juice.burst(x, y, o)),
    ring: (color?: string, size?: number) => at((x, y, w) => juice.ring(x, y, color, size ?? w * 1.6)),
  };
}

/* ───────────── juicy pressable ───────────── */

/** Sticker button that squishes into its shadow, overshoots back and clicks. */
export function JuicyPressable({
  children,
  onPress,
  disabled,
  label,
  style,
  bg,
  lift = 3,
  r = radius.md,
  sound = true,
}: {
  children: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  label: string;
  style?: StyleProp<ViewStyle>;
  bg?: string;
  lift?: number;
  r?: number;
  sound?: boolean;
}) {
  const { theme } = useTheme();
  const p = useSharedValue(0);
  const s = useSharedValue(1);
  const anim = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * lift }, { translateY: p.value * lift }, { scale: s.value }] }));
  return (
    <Pressable
      onPress={() => {
        if (sound) fx.play('click');
        onPress?.();
      }}
      onPressIn={() => {
        p.set(withTiming(1, { duration: 60 }));
        s.set(withTiming(0.94, { duration: 60 }));
      }}
      onPressOut={() => {
        p.set(withSpring(0, { damping: 8, stiffness: 300, mass: 1 }));
        s.set(withSequence(withTiming(1.06, { duration: 90 }), withSpring(1, { damping: 7, stiffness: 300, mass: 1 })));
      }}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
    >
      {/* the hard shadow is its own still view: animating `boxShadow` forces a full tree commit per frame */}
      {!disabled && <View pointerEvents="none" style={{ position: 'absolute', left: lift, top: lift, right: -lift, bottom: -lift, borderRadius: r, backgroundColor: theme.colors.shadow }} />}
      <Animated.View style={[{ borderRadius: r, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: bg ?? theme.colors.surface, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.5 : 1 }, style, anim]}>{children}</Animated.View>
    </Pressable>
  );
}

/* ───────────── animated backdrop ───────────── */

const SHAPES = ['●', '★', '▲', '◆', '✦', '●', '★', '♥'];

function Floater({ i, w, h, color, reduced }: { i: number; w: number; h: number; color: string; reduced: boolean }) {
  const seed = (i * 7919) % 97;
  const t = useSharedValue(reduced ? (seed % 10) / 10 : 0);
  useEffect(() => {
    if (reduced) return;
    t.set(withDelay((seed * 61) % 2000, withRepeat(withTiming(1, { duration: 7000 + seed * 90, easing: Easing.inOut(Easing.sin) }), -1, true)));
    return () => cancelAnimation(t);
  }, [reduced, seed, t]);
  const x = ((seed * 37) % 100) / 100;
  const y = ((seed * 53 + i * 13) % 100) / 100;
  const size = 26 + ((seed * 11) % 40);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x * w + Math.sin(t.value * Math.PI * 2) * 18 }, { translateY: y * h - t.value * 30 }, { rotate: `${t.value * (seed % 2 ? 160 : -160)}deg` }, { scale: 0.85 + t.value * 0.3 }] }));
  return (
    <Animated.Text style={[{ position: 'absolute', left: 0, top: 0, fontSize: size, lineHeight: size * 1.1, color, opacity: 0.16 }, style]} pointerEvents="none">
      {SHAPES[i % SHAPES.length]}
    </Animated.Text>
  );
}

/**
 * Candy shapes behind a game. They drift on web; on phones they stay still: an endless animation keeps the
 * screen redrawing at 60 fps (battery and heat) even while the kid is just thinking.
 */
export function Backdrop({ count = 12, colors, reducedMotion }: { count?: number; colors?: string[]; reducedMotion?: boolean }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const still = Platform.OS !== 'web' || !!reducedMotion;
  const list = colors ?? [palette.tangerine, palette.sky, palette.mint, palette.bubblegum, palette.grape, palette.sunshine];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {size.w > 0 && Array.from({ length: count }, (_, i) => <Floater key={i} i={i} w={size.w} h={size.h} color={list[i % list.length]} reduced={still} />)}
    </View>
  );
}

/* ───────────── star burst (sunburst rays) ───────────── */

export function StarBurst({ color = palette.sunshine, size = 260, reducedMotion }: { color?: string; size?: number; reducedMotion?: boolean }) {
  const spin = useSharedValue(0);
  const grow = useSharedValue(0);
  useEffect(() => {
    grow.set(withSpring(1, { damping: 10, stiffness: 120, mass: 1 }));
    if (!reducedMotion) spin.set(withRepeat(withTiming(1, { duration: 9000, easing: Easing.linear }), -1, false));
    return () => cancelAnimation(spin);
  }, [reducedMotion, spin, grow]);
  const style = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value * 360}deg` }, { scale: grow.value }] }));
  const rays = 12;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}>
      {Array.from({ length: rays }, (_, i) => (
        <View key={i} style={{ position: 'absolute', width: size * 0.16, height: size, alignItems: 'center', transform: [{ rotate: `${(i * 360) / rays}deg` }] }}>
          <View style={{ width: 0, height: 0, borderLeftWidth: size * 0.06, borderRightWidth: size * 0.06, borderTopWidth: size * 0.5, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: color, opacity: i % 2 ? 0.35 : 0.6 }} />
        </View>
      ))}
    </Animated.View>
  );
}

/* ───────────── count-up number ───────────── */

/** Counts from 0 to `value` with ticks (re-renders ~20 times, only on result screens). */
export function CountUp({ value, format = String, duration = 900, onTick }: { value: number; format?: (n: number) => string; duration?: number; onTick?: () => void }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (value <= 0) {
      setShown(value);
      return;
    }
    const steps = Math.min(24, Math.max(1, value));
    let i = 0;
    const h = setInterval(() => {
      i += 1;
      setShown(Math.round((value * i) / steps));
      onTick?.();
      if (i >= steps) clearInterval(h);
    }, duration / steps);
    return () => clearInterval(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, duration]);
  return <Text variant="h2">{format(shown)}</Text>;
}

/* ───────────── FxSpot ───────────── */

export type SpotEffect = 'sparkle' | 'ring' | 'burst' | 'confetti' | 'smoke' | 'pop';

/**
 * Wraps a cell/card/piece and plays an effect AT it whenever `when` turns true (or `trigger`
 * changes): the element squashes/pops and particles burst from its center. Cheap: measures
 * only when the effect fires.
 *   <FxSpot when={isWinCell} effect="sparkle" color={player.color}>…</FxSpot>
 */
export function FxSpot({
  when,
  trigger,
  effect = 'sparkle',
  color,
  popup,
  anim = 'pop',
  children,
  style,
  reducedMotion,
  immediate,
}: {
  /** Also fire when mounting with `when` already true (elements re-keyed per move). */
  immediate?: boolean;
  when?: boolean;
  trigger?: string | number;
  effect?: SpotEffect;
  color?: string;
  popup?: string;
  anim?: 'pop' | 'squash' | 'jump' | 'wobble' | 'none';
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  reducedMotion?: boolean;
}) {
  const { ref: anchorRef, at } = useAnchor();
  const j = useJuicy({ reducedMotion });
  const mounted = useRef(false);
  const fire = when === undefined ? trigger !== undefined : when;
  const key = `${fire ? 1 : 0}|${trigger ?? ''}`;
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      if (!immediate) return;
    }
    if (!fire) return;
    if (anim !== 'none') j[anim === 'pop' ? 'pop' : anim]();
    at((x, y, w) => {
      const colors = color ? [color, palette.sunshine, palette.cream] : undefined;
      if (effect === 'sparkle') juice.sparkle(x, y, colors);
      else if (effect === 'ring') juice.ring(x, y, color ?? palette.sunshine, w * 1.8);
      else if (effect === 'burst') juice.burst(x, y, { colors, count: 14, speed: 300 });
      else if (effect === 'confetti') juice.burst(x, y, { kind: 'confetti', colors, count: 16, speed: 340, angle: -Math.PI / 2, spread: 2 });
      else if (effect === 'smoke') juice.smoke(x, y);
      if (popup) juice.popup(popup, x, y - 10, { color: color ?? palette.sunshine });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return (
    <Animated.View ref={anchorRef} collapsable={false} style={[style, j.style]}>
      {children}
    </Animated.View>
  );
}

/** Calls `fn(prev, next)` when `value` changes (identity). Handy for turn-board transitions. */
export function useOnChange<T>(value: T, fn: (prev: T, next: T) => void) {
  const prev = useRef(value);
  const cb = useRef(fn);
  useEffect(() => {
    cb.current = fn;
  });
  useEffect(() => {
    const p = prev.current;
    prev.current = value;
    if (p !== value) cb.current(p, value);
  }, [value]);
}

/**
 * Maps a play field's local pixels to FxLayer coordinates (for global juice from game loops).
 * `<View ref={f.ref} onLayout={f.onLayout} collapsable={false}>` then `juice.sparkle(...f.map(px, py))`.
 */
export function useFieldMap() {
  const ref = useRef<HostInstance>(null);
  const origin = useRef({ x: 0, y: 0 });
  const onLayout = () => {
    ref.current?.measureInWindow((x, y) => {
      origin.current = juice.fromWindow(x, y);
    });
  };
  const map = (x: number, y: number): [number, number] => [origin.current.x + x, origin.current.y + y];
  return { ref, onLayout, map };
}
