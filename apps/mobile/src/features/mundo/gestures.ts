/**
 * Touch / mouse gestures for the world view, shared by web and native (PanResponder):
 * one finger drags = orbit (or slides the view in the scene's 'pan' mode), two fingers = zoom
 * (pinch) + pan, a short still touch = tap.
 * Everything is written straight into the scene (no React re-renders).
 */
import { useEffect, useState } from 'react';
import { PanResponder, type GestureResponderEvent } from 'react-native';

import type { MundoScene } from './scene';

const TAP_SLOP = 9;
const TAP_MS = 450;

type TapHandler = (x: number, y: number, pageX: number, pageY: number) => void;
interface Handlers {
  get: () => MundoScene | null;
  onTap: TapHandler;
}

export function useWorldGestures(get: () => MundoScene | null, onTap: TapHandler) {
  const [g] = useState(() => {
    const handlers: Handlers = { get, onTap };
    return { handlers, responder: createWorldResponder(handlers) };
  });
  useEffect(() => {
    setHandlers(g.handlers, get, onTap);
  });
  return g.responder;
}

/** Keeps the latest callbacks (a module helper so the hook doesn't mutate its own state inline). */
function setHandlers(h: Handlers, get: Handlers['get'], onTap: TapHandler) {
  h.get = get;
  h.onTap = onTap;
}

/** Built once per view; reads the latest callbacks from `handlers` when a touch happens. */
function createWorldResponder(handlers: Handlers) {
  const s = { x: 0, y: 0, lx: 0, ly: 0, moved: 0, t: 0, multi: false, pinch: 0, mx: 0, my: 0, startX: 0, startY: 0 };
  const two = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches;
    if (!t || t.length < 2) return null;
    const a = t[0]!;
    const b = t[1]!;
    return { d: Math.hypot(a.pageX - b.pageX, a.pageY - b.pageY), x: (a.pageX + b.pageX) / 2, y: (a.pageY + b.pageY) / 2 };
  };
  return PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: (e) => {
      s.x = s.lx = e.nativeEvent.pageX;
      s.y = s.ly = e.nativeEvent.pageY;
      // position inside the view (same element that owns the responder)
      s.startX = e.nativeEvent.locationX;
      s.startY = e.nativeEvent.locationY;
      s.moved = 0;
      s.t = Date.now();
      s.multi = false;
      s.pinch = 0;
    },
    onPanResponderMove: (e) => {
      const scene = handlers.get();
      const p = two(e);
      if (p) {
        if (!s.multi || !s.pinch) {
          s.multi = true;
          s.pinch = p.d;
          s.mx = p.x;
          s.my = p.y;
          return;
        }
        if (scene) {
          if (p.d > 0 && s.pinch > 0) scene.zoom(s.pinch / p.d);
          scene.pan(p.x - s.mx, p.y - s.my);
        }
        s.pinch = p.d;
        s.mx = p.x;
        s.my = p.y;
        return;
      }
      const { pageX, pageY } = e.nativeEvent;
      if (s.pinch) {
        // went from two fingers back to one: restart the drag from here
        s.pinch = 0;
        s.lx = pageX;
        s.ly = pageY;
        return;
      }
      const dx = pageX - s.lx;
      const dy = pageY - s.ly;
      s.lx = pageX;
      s.ly = pageY;
      s.moved = Math.max(s.moved, Math.hypot(pageX - s.x, pageY - s.y));
      if (s.moved > TAP_SLOP && scene) {
        if (scene.dragMode === 'pan') scene.pan(dx, dy);
        else scene.rotate(dx, dy);
      }
    },
    onPanResponderRelease: () => {
      if (!s.multi && s.moved <= TAP_SLOP && Date.now() - s.t < TAP_MS) handlers.onTap(s.startX, s.startY, s.x, s.y);
    },
  });
}
