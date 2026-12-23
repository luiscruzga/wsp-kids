/**
 * Floating "compartir rápido" bubble for kids while the app is open.
 * Drag it anywhere; it snaps to the nearest side and remembers its height.
 * Tap → source sheet (camera, gallery, screen capture/paste on web) → quick-share screen with the
 * current chat (or call) preselected.
 */
import { usePathname } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Camera } from 'lucide-react-native';
import { useEffect } from 'react';
import { Platform, StyleSheet, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useMe } from '@/hooks/queries';
import { prefs } from '@/lib/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { palette } from '@/theme/tokens';
import { useQuickShare } from './QuickShareProvider';

const SIZE = 60;
const MARGIN = 12;

/** Saved position, or null if it's missing or broken (outside the component so the compiler can optimize it). */
function parsePos(v: string): { side: 'l' | 'r'; ry: number } | null {
  try {
    const p = JSON.parse(v) as { side: 'l' | 'r'; ry: number } | null;
    return p && typeof p === 'object' ? p : null;
  } catch {
    return null;
  }
}
const HIDDEN_ON = [/^\/app\/call\//, /^\/app\/quick-share/, /^\/app\/arcade\/.+/, /^\/app\/mundo\/.+/, /^\/app\/taller\/.+/, /^\/app\/learn\/play\//];

export function QuickShareFab() {
  const me = useMe();
  const path = usePathname();
  const qs = useQuickShare();
  const { theme } = useTheme();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const x = useSharedValue(width - SIZE - MARGIN);
  const y = useSharedValue(height * 0.62);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const scale = useSharedValue(1);
  const wiggle = useSharedValue(0);

  const minY = insets.top + MARGIN;
  const maxY = height - SIZE - Math.max(insets.bottom, 8) - 84; // keep clear of the tab bar/composer

  // restore saved position (side + relative height)
  useEffect(() => {
    prefs.get('fabPos').then((v) => {
      if (!v) return;
      const p = parsePos(v);
      if (!p) return;
      x.set(p.side === 'l' ? MARGIN : width - SIZE - MARGIN);
      y.set(Math.min(maxY, Math.max(minY, p.ry * height)));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // keep it on screen when the window resizes (web) or rotates
  useEffect(() => {
    x.set(withSpring(x.value + SIZE / 2 < width / 2 ? MARGIN : width - SIZE - MARGIN));
    y.set(withSpring(Math.min(maxY, Math.max(minY, y.value))));
  }, [width, height, maxY, minY, x, y]);

  // a little wiggle every so often so kids discover it
  useEffect(() => {
    const t = setInterval(() => {
      wiggle.set(withSequence(withTiming(-12, { duration: 90 }), withTiming(12, { duration: 120 }), withTiming(-6, { duration: 90 }), withTiming(0, { duration: 90 })));
    }, 20000);
    return () => clearInterval(t);
  }, [wiggle]);

  const roomId = path.match(/^\/app\/chats\/([^/]+)$/)?.[1];
  const roomForShare = roomId && roomId !== 'new' ? roomId : undefined;

  const save = (side: 'l' | 'r', ry: number) => prefs.set('fabPos', JSON.stringify({ side, ry }));
  const open = () => {
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    qs.open({ roomId: roomForShare });
  };

  const pan = Gesture.Pan()
    .minDistance(6)
    .onStart(() => {
      startX.set(x.value);
      startY.set(y.value);
      scale.set(withSpring(1.12));
    })
    .onUpdate((e) => {
      x.set(startX.value + e.translationX);
      y.set(Math.min(maxY, Math.max(minY, startY.value + e.translationY)));
    })
    .onEnd((e) => {
      const toLeft = x.value + SIZE / 2 + e.velocityX * 0.1 < width / 2;
      x.set(withSpring(toLeft ? MARGIN : width - SIZE - MARGIN, { damping: 16, stiffness: 180, mass: 1 }));
      scale.set(withSpring(1));
      scheduleOnRN(save, toLeft ? 'l' : 'r', y.value / height);
    });
  const tap = Gesture.Tap().onEnd(() => {
    scale.set(withSequence(withTiming(0.88, { duration: 80 }), withSpring(1)));
    scheduleOnRN(open);
  });

  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { translateY: y.value }, { scale: scale.value }, { rotate: `${wiggle.value}deg` }],
  }));

  const visible = me.data?.role === 'child' && me.data.settings?.canImages !== false && !HIDDEN_ON.some((r) => r.test(path));
  if (!visible) return null;

  return (
    <GestureDetector gesture={Gesture.Exclusive(pan, tap)}>
      <Animated.View
        accessible
        accessibilityRole="button"
        accessibilityLabel="Compartir una imagen rápido"
        accessibilityHint="Mantén presionado y arrastra para moverlo"
        style={[styles.fab, { backgroundColor: palette.sunshine, borderColor: theme.colors.border, boxShadow: `4px 4px 0px ${theme.colors.shadow}` }, style]}
      >
        <Camera size={28} color={palette.ink} strokeWidth={2.5} />
        <Animated.View style={[styles.plus, { borderColor: theme.colors.border }]}>
          <Animated.Text style={styles.plusText}>+</Animated.Text>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  fab: { position: 'absolute', left: 0, top: 0, width: SIZE, height: SIZE, borderRadius: 22, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', zIndex: 900 },
  plus: { position: 'absolute', right: -6, top: -6, width: 24, height: 24, borderRadius: 12, borderWidth: 2, backgroundColor: palette.tangerine, alignItems: 'center', justifyContent: 'center' },
  plusText: { color: '#fff', fontSize: 16, lineHeight: 18, fontWeight: '900' },
});
