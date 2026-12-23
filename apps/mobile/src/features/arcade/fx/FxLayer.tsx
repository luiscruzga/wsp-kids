/**
 * Mounted by `GamePlayer` around every game. Listens to the `juice` bus and draws: screen
 * shake + camera punch (on the game wrapper), flashes, pooled particles, floating score
 * popups, the combo meter and big banners. The game element is passed as `children` and never
 * re-renders because of effects.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, StyleSheet, View, type HostInstance } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
  ZoomIn,
} from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { palette, radius } from '@/theme/tokens';
import { juice, type JuiceEvent } from './juice';
import { ParticleLayer } from './ParticleLayer';

/* ───────────── popups ───────────── */

interface PopupItem {
  id: number;
  text: string;
  x: number;
  y: number;
  color: string;
  big: boolean;
  rise?: number;
}

function Popup({ item, onDone }: { item: PopupItem; onDone: (id: number) => void }) {
  const t = useSharedValue(0);
  const s = useSharedValue(0.2);
  useEffect(() => {
    s.value = withSpring(1, { damping: 7, stiffness: 260, mass: 1 });
    t.value = withTiming(1, { duration: item.big ? 1300 : 950, easing: Easing.out(Easing.quad) });
    const h = setTimeout(() => onDone(item.id), item.big ? 1350 : 1000);
    return () => clearTimeout(h);
  }, [item.id, item.big, onDone, s, t]);
  const style = useAnimatedStyle(() => ({
    opacity: t.value > 0.7 ? (1 - t.value) / 0.3 : 1,
    transform: [{ translateX: item.x - 80 }, { translateY: item.y - 24 - t.value * (item.rise ?? (item.big ? 90 : 60)) }, { scale: s.value }, { rotate: `${(item.id % 2 ? -1 : 1) * 6 * (1 - s.value)}deg` }],
  }));
  const fs = item.big ? 34 : 24;
  return (
    <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, top: 0, width: 160, alignItems: 'center' }, style]}>
      <Text
        style={{
          fontFamily: 'BricolageGrotesque_800ExtraBold',
          fontSize: fs,
          lineHeight: fs * 1.2,
          color: item.color,
          textShadowColor: palette.ink,
          textShadowOffset: { width: 2, height: 2 },
          textShadowRadius: 0.1,
        }}
      >
        {item.text}
      </Text>
    </Animated.View>
  );
}

/* ───────────── combo meter ───────────── */

const COMBO_COLORS = [palette.sky, palette.mint, palette.lime, palette.sunshine, palette.tangerine, palette.bubblegum, palette.grape, palette.danger];
export const comboColor = (n: number) => COMBO_COLORS[Math.min(COMBO_COLORS.length - 1, Math.floor(Math.max(0, n - 2) / 2))];

function ComboMeter({ n }: { n: number }) {
  const s = useSharedValue(1);
  const fill = useSharedValue(1);
  useEffect(() => {
    if (n < 2) return;
    s.value = withSequence(withTiming(1.35, { duration: 70 }), withSpring(1, { damping: 6, stiffness: 300, mass: 1 }));
    fill.value = 1;
    fill.value = withTiming(0, { duration: 3200, easing: Easing.linear });
  }, [n, s, fill]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: s.value }, { rotate: `${(s.value - 1) * 25}deg` }] }));
  const bar = useAnimatedStyle(() => ({ transform: [{ translateX: `${(fill.value - 1) * 100}%` }] }));
  if (n < 2) return null;
  const color = comboColor(n);
  return (
    <Animated.View
      entering={ZoomIn.springify().damping(10).stiffness(220).mass(1)}
      exiting={FadeOut.duration(200)}
      pointerEvents="none"
      style={[{ position: 'absolute', right: 10, top: 8, minWidth: 74, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.md, borderWidth: 2, borderColor: palette.ink, backgroundColor: color, boxShadow: `3px 3px 0px ${palette.ink}`, overflow: 'hidden' }, style]}
    >
      <Text variant="tiny" color={palette.ink} center>
        COMBO
      </Text>
      <Text center color={palette.ink} style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: 22 + Math.min(10, n), lineHeight: 28 + Math.min(10, n) }}>
        x{n}
        {n >= 10 ? '🔥' : ''}
      </Text>
      <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(30,27,46,0.2)', marginTop: 2, overflow: 'hidden' }}>
        <Animated.View style={[{ height: 4, borderRadius: 2, backgroundColor: palette.ink }, bar]} />
      </View>
    </Animated.View>
  );
}

/* ───────────── banner ───────────── */

function Banner({ text, color, emoji, id, at }: { text: string; color: string; emoji?: string; id: number; at: 'top' | 'center' }) {
  const s = useSharedValue(0);
  useEffect(() => {
    s.value = withSequence(withSpring(1, { damping: 9, stiffness: 240, mass: 1 }), withTiming(1, { duration: 700 }), withTiming(0, { duration: 220 }));
  }, [id, s]);
  const center = at === 'center';
  const centerStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value * 2), transform: [{ scale: 0.4 + s.value * 0.6 }, { rotate: `${(1 - s.value) * -12 - 3}deg` }] }));
  // top ribbon: drops in from above with a little swing, so the playfield stays visible
  const topStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, s.value * 2), transform: [{ translateY: (s.value - 1) * 48 }, { scale: 0.8 + s.value * 0.2 }, { rotate: `${(1 - s.value) * 8 - 1.5}deg` }] }));
  const fs = center ? 34 : 19;
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: center ? 'center' : 'flex-start', paddingTop: center ? 0 : 6, paddingHorizontal: 12 }]}>
      <Animated.View
        style={[
          {
            maxWidth: '100%',
            paddingHorizontal: center ? 20 : 12,
            paddingVertical: center ? 10 : 4,
            borderRadius: center ? radius.lg : radius.md,
            borderWidth: center ? 3 : 2,
            borderColor: palette.ink,
            backgroundColor: color,
            boxShadow: `${center ? 6 : 3}px ${center ? 6 : 3}px 0px ${palette.ink}`,
            flexDirection: 'row',
            alignItems: 'center',
            gap: center ? 8 : 6,
          },
          center ? centerStyle : topStyle,
        ]}
      >
        {emoji ? <Text style={{ fontSize: fs, lineHeight: fs * 1.2 }}>{emoji}</Text> : null}
        <Text color={palette.ink} numberOfLines={1} style={{ fontFamily: 'BricolageGrotesque_800ExtraBold', fontSize: fs, lineHeight: fs * 1.2, flexShrink: 1 }}>
          {text}
        </Text>
      </Animated.View>
    </View>
  );
}

/* ───────────── overlay (popups + combo + banner) ───────────── */

function Overlay() {
  const [popups, setPopups] = useState<PopupItem[]>([]);
  const [combo, setCombo] = useState(0);
  const [banner, setBanner] = useState<{ text: string; color: string; emoji?: string; id: number; at: 'top' | 'center' } | null>(null);
  const ids = useRef(0);
  const done = (id: number) => setPopups((p) => p.filter((x) => x.id !== id));

  useEffect(() => {
    let bannerTimer: ReturnType<typeof setTimeout> | undefined;
    const off = juice.subscribe((e: JuiceEvent) => {
      if (e.type === 'popup') {
        const id = ++ids.current;
        setPopups((p) => [...p.slice(-5), { id, text: e.text, x: e.x, y: e.y, color: e.color, big: e.big, rise: e.rise }]);
      } else if (e.type === 'combo') {
        setCombo(e.n);
      } else if (e.type === 'banner') {
        const id = ++ids.current;
        setBanner({ text: e.text, color: e.color, emoji: e.emoji, id, at: e.at });
        clearTimeout(bannerTimer);
        bannerTimer = setTimeout(() => setBanner(null), 1300);
      }
    });
    return () => {
      off();
      clearTimeout(bannerTimer);
    };
  }, []);

  // combo decays on its own after the window
  useEffect(() => {
    if (combo < 2) return;
    const t = setTimeout(() => setCombo(0), 3300);
    return () => clearTimeout(t);
  }, [combo]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {popups.map((p) => (
        <Popup key={p.id} item={p} onDone={done} />
      ))}
      <ComboMeter n={combo} />
      {banner && <Banner key={banner.id} {...banner} />}
    </View>
  );
}

/* ───────────── layer ───────────── */

export function FxLayer({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const ref = useRef<HostInstance>(null);
  const shakeT = useSharedValue(1);
  const shakeAmp = useSharedValue(0);
  const zoom = useSharedValue(1);
  const flashA = useSharedValue(0);
  const [flashColor, setFlashColor] = useState('#FFFFFF');

  useEffect(() => {
    juice._config({ reducedMotion });
  }, [reducedMotion]);

  useEffect(
    () =>
      juice.subscribe((e) => {
        if (e.type === 'shake') {
          shakeAmp.value = Math.max(e.amp, shakeAmp.value * (1 - shakeT.value));
          shakeT.value = 0;
          shakeT.value = withTiming(1, { duration: 380, easing: Easing.out(Easing.quad) });
        } else if (e.type === 'flash') {
          setFlashColor(e.color);
          flashA.value = withSequence(withTiming(e.alpha, { duration: 40 }), withTiming(0, { duration: 260 }));
        } else if (e.type === 'zoom') {
          zoom.value = withSequence(withTiming(1 + e.amount, { duration: 60 }), withSpring(1, { damping: 9, stiffness: 240, mass: 1 }));
        }
      }),
    [shakeAmp, shakeT, flashA, zoom],
  );

  const measure = () => {
    ref.current?.measureInWindow((x, y, w, h) => juice._setLayer({ x, y, w, h }));
  };

  const shake = useAnimatedStyle(() => {
    const k = 1 - shakeT.value;
    const a = shakeAmp.value * k;
    return {
      transform: [{ translateX: Math.sin(shakeT.value * 47) * a }, { translateY: Math.cos(shakeT.value * 39) * a * 0.7 }, { rotate: `${Math.sin(shakeT.value * 31) * a * 0.08}deg` }, { scale: zoom.value }],
    };
  });
  const flash = useAnimatedStyle(() => ({ opacity: flashA.value }));

  const onTouch = (x: number, y: number) => juice._touch(x, y);

  return (
    <View
      ref={ref}
      collapsable={false}
      style={{ flex: 1 }}
      onLayout={measure}
      onTouchStart={(e) => {
        const t = e.nativeEvent.touches?.[0] ?? e.nativeEvent;
        onTouch(t.pageX, t.pageY);
      }}
      {...(Platform.OS === 'web'
        ? {
            onPointerDown: (e: { nativeEvent: { pageX: number; pageY: number } }) => {
              measure();
              onTouch(e.nativeEvent.pageX, e.nativeEvent.pageY);
            },
          }
        : null)}
    >
      <Animated.View style={[{ flex: 1 }, shake]}>{children}</Animated.View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: flashColor }, flash]} />
      <ParticleLayer emitter={juice.particles} />
      <Overlay />
    </View>
  );
}
