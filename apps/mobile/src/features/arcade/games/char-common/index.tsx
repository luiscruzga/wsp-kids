/**
 * Helpers shared by the character games (pandi-salta, carrera, laberinto, torre):
 * field → juice-layer coordinates, a d-pad, and the bobbing thumbnail wrapper.
 */
import { useRef, type ReactNode } from 'react';
import { Pressable, View, type HostInstance } from 'react-native';
import Animated from 'react-native-reanimated';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import { useJuicy } from '../../fx/anim';
import { juice } from '../../fx/juice';

/**
 * Measures a field view in window coordinates so game code can send juice effects (popups,
 * banners) to the right spot: `toLayer(fieldPxX, fieldPxY)`.
 */
export function useFieldOrigin() {
  const ref = useRef<HostInstance>(null);
  const origin = useRef({ x: 0, y: 0 });
  const measure = () => {
    ref.current?.measureInWindow((x: number, y: number) => {
      origin.current = { x, y };
    });
  };
  const toLayer = (px: number, py: number) => juice.fromWindow(origin.current.x + px, origin.current.y + py);
  return { ref, onLayout: measure, measure, toLayer };
}

/** Bobbing character for the hub card. */
export function ThumbBob({ children, reducedMotion }: { children: ReactNode; reducedMotion: boolean }) {
  const j = useJuicy({ idle: 'bob', reducedMotion });
  return <Animated.View style={j.style}>{children}</Animated.View>;
}

export type Dir = 0 | 1 | 2 | 3; // up, right, down, left
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

/** Four big sticker arrows. */
export function DPad({ onDir, size = 56, color }: { onDir: (d: Dir) => void; size?: number; color?: string }) {
  const { theme } = useTheme();
  const btn = (d: Dir, label: string, arrow: string) => (
    <Pressable
      onPressIn={() => onDir(d)}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: theme.colors.border,
        backgroundColor: color ?? palette.sunshine,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ translateX: pressed ? 3 : 0 }, { translateY: pressed ? 3 : 0 }],
        boxShadow: pressed ? undefined : `3px 3px 0px ${theme.colors.shadow}`,
      })}
    >
      <Text style={{ fontSize: size * 0.45, lineHeight: size * 0.55 }} color={palette.ink}>
        {arrow}
      </Text>
    </Pressable>
  );
  return (
    <View style={{ alignItems: 'center', gap: 4 }}>
      {btn(0, 'Arriba', '▲')}
      <View style={{ flexDirection: 'row', gap: size + 8 }}>
        {btn(3, 'Izquierda', '◀')}
        {btn(1, 'Derecha', '▶')}
      </View>
      {btn(2, 'Abajo', '▼')}
    </View>
  );
}
