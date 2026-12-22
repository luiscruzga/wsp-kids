import { useRef, type RefObject } from 'react';
import { usePanGesture } from 'react-native-gesture-handler';

function setYaw(s: { yaw: number } | null, yaw: number) {
  if (s) s.yaw = yaw;
}

/** Horizontal drag → yaw (radians), written straight into the scene (no React re-renders). Wrap the view in a `GestureDetector`. */
export function useDragYaw(target: RefObject<{ yaw: number } | null>, enabled = true) {
  const start = useRef(0);
  return usePanGesture({
    runOnJS: true,
    enabled,
    // only horizontal drags: vertical ones keep scrolling the page
    activeOffsetX: [-4, 4],
    failOffsetY: [-6, 6],
    onActivate: () => {
      start.current = target.current?.yaw ?? 0;
    },
    onUpdate: (e) => {
      setYaw(target.current, start.current + e.translationX * 0.012);
    },
  });
}
