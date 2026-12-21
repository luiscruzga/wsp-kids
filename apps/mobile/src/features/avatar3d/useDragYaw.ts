import { useMemo, useRef } from 'react';
import { PanResponder } from 'react-native';

/** Horizontal drag → yaw (radians), written straight into the scene (no React re-renders). */
export function useDragYaw(get: () => { yaw: number } | null, enabled = true) {
  const start = useRef(0);
  return useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_e, g) => enabled && Math.abs(g.dx) > 4 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          start.current = get()?.yaw ?? 0;
        },
        onPanResponderMove: (_e, g) => {
          const s = get();
          if (s) s.yaw = start.current + g.dx * 0.012;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled],
  );
}
