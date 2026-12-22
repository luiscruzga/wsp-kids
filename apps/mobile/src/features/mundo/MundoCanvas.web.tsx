/** Web host: a WebGL <canvas> driven by three.js. Loaded lazily (see MundoView.tsx). */
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import * as THREE from 'three';

import { useWorldGestures } from './gestures';
import { MundoScene } from './scene';
import type { MundoCanvasProps } from './types';

export default function MundoCanvas({ dark, reducedMotion, style, onReady, onTap, onFail }: MundoCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<MundoScene | null>(null);
  const latest = useRef({ dark, reducedMotion, onReady, onFail });
  useEffect(() => {
    latest.current = { dark, reducedMotion, onReady, onFail };
  });

  const pan = useWorldGestures(
    () => sceneRef.current,
    (_x, _y, pageX, pageY) => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (r) onTap(pageX - window.scrollX - r.left, pageY - window.scrollY - r.top, r.width, r.height);
    },
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'low-power' });
    } catch {
      latest.current.onFail();
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const rect = canvas.getBoundingClientRect();
    const scene = new MundoScene(renderer, Math.max(1, rect.width), Math.max(1, rect.height), latest.current.dark);
    scene.reducedMotion = latest.current.reducedMotion;
    sceneRef.current = scene;
    latest.current.onReady(scene);

    const ro = new ResizeObserver(([entry]) => {
      if (entry) scene.resize(Math.max(1, entry.contentRect.width), Math.max(1, entry.contentRect.height));
    });
    ro.observe(canvas);

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      scene.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.0022));
    };
    // right button (or middle) drag slides the world on desktop
    let panning: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => {
      if (e.button === 0) return;
      panning = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    };
    const onMove = (e: PointerEvent) => {
      if (!panning) return;
      scene.pan(e.clientX - panning.x, e.clientY - panning.y);
      panning = { x: e.clientX, y: e.clientY };
    };
    const onUp = () => (panning = null);
    const noMenu = (e: Event) => e.preventDefault();
    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('contextmenu', noMenu);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      if (scene.tick(dt)) scene.render();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('contextmenu', noMenu);
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setDark(dark);
  }, [dark]);
  useEffect(() => {
    if (sceneRef.current) sceneRef.current.reducedMotion = reducedMotion;
  }, [reducedMotion]);

  return (
    <View style={[{ overflow: 'hidden', cursor: 'grab' } as object, style]} {...pan.panHandlers} accessibilityRole="image" accessibilityLabel="Tu mundo de bloques">
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
    </View>
  );
}
