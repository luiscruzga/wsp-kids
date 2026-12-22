/** Native host: expo-gl context + plain three.js (same approach as the 3D avatar). Loaded lazily (see MundoView.tsx). */
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import * as THREE from 'three';

import { useWorldGestures } from './gestures';
import { MundoScene } from './scene';
import type { MundoCanvasProps } from './types';

/** three expects a canvas; expo-gl only gives a context. */
function fakeCanvas(gl: ExpoWebGLRenderingContext) {
  return {
    width: gl.drawingBufferWidth,
    height: gl.drawingBufferHeight,
    style: {},
    clientWidth: gl.drawingBufferWidth,
    clientHeight: gl.drawingBufferHeight,
    addEventListener: () => {},
    removeEventListener: () => {},
    getContext: () => gl,
  } as unknown as HTMLCanvasElement;
}

export default function MundoCanvas({ dark, reducedMotion, style, onReady, onTap, onFail }: MundoCanvasProps) {
  const sceneRef = useRef<MundoScene | null>(null);
  const rafRef = useRef(0);
  const size = useRef({ w: 1, h: 1 });
  const active = useRef(true);
  const latest = useRef({ dark, reducedMotion, onReady, onFail });
  useEffect(() => {
    latest.current = { dark, reducedMotion, onReady, onFail };
  });

  const pan = useWorldGestures(
    () => sceneRef.current,
    (x, y) => onTap(x, y, size.current.w, size.current.h),
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => (active.current = s === 'active'));
    return () => {
      sub.remove();
      cancelAnimationFrame(rafRef.current);
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, []);

  const onContextCreate = (gl: ExpoWebGLRenderingContext) => {
    let scene: MundoScene;
    try {
      const renderer = new THREE.WebGLRenderer({ canvas: fakeCanvas(gl), context: gl as unknown as WebGL2RenderingContext, antialias: false, alpha: false });
      renderer.setPixelRatio(1);
      scene = new MundoScene(renderer, gl.drawingBufferWidth, gl.drawingBufferHeight, latest.current.dark);
    } catch {
      latest.current.onFail();
      return;
    }
    scene.reducedMotion = latest.current.reducedMotion;
    // snapshots render off-screen: flush them like any other frame
    const snap = scene.snapshot.bind(scene);
    scene.snapshot = (s?: number) => {
      const img = snap(s);
      gl.endFrameEXP();
      return img;
    };
    sceneRef.current = scene;
    latest.current.onReady(scene);
    let last = Date.now();
    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!active.current || !sceneRef.current) return;
      if (scene.tick(dt)) {
        scene.render();
        gl.endFrameEXP();
      }
    };
    loop();
  };

  useEffect(() => {
    sceneRef.current?.setDark(dark);
  }, [dark]);
  useEffect(() => {
    if (sceneRef.current) sceneRef.current.reducedMotion = reducedMotion;
  }, [reducedMotion]);

  return (
    <View
      style={[{ overflow: 'hidden' }, style]}
      onLayout={(e) => (size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      {...pan.panHandlers}
      accessibilityRole="image"
      accessibilityLabel="Tu mundo de bloques"
    >
      <GLView style={{ flex: 1 }} pointerEvents="none" onContextCreate={onContextCreate} />
    </View>
  );
}
