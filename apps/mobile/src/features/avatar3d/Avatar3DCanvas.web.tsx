/** Web host: a WebGL <canvas> driven by three.js. Loaded lazily (see Avatar3D.tsx). */
import { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import * as THREE from 'three';

import { AvatarScene } from './scene';
import type { Avatar3DProps } from './types';
import { useDragYaw } from './useDragYaw';

export default function Avatar3DCanvas({ config, texture, emote, interactive = true, framing = 'full', style, onReady, accessibilityLabel }: Avatar3DProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<AvatarScene | null>(null);
  const latest = useRef({ config, texture, onReady });
  useEffect(() => {
    latest.current = { config, texture, onReady };
  });
  const pan = useDragYaw(sceneRef, interactive);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
    } catch {
      return; // no WebGL: the parent keeps showing the 2D avatar
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const rect = canvas.getBoundingClientRect();
    const scene = new AvatarScene(renderer, Math.max(1, rect.width), Math.max(1, rect.height));
    scene.setFraming(framing);
    scene.setAvatar(latest.current.config, latest.current.texture);
    sceneRef.current = scene;
    latest.current.onReady?.({ snapshot: (size) => scene.snapshot(size) });

    const ro = new ResizeObserver(([entry]) => {
      if (entry) scene.resize(Math.max(1, entry.contentRect.width), Math.max(1, entry.contentRect.height));
    });
    ro.observe(canvas);
    let visible = true;
    const io = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting;
    });
    io.observe(canvas);
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!visible || document.hidden) return;
      scene.update(reduced ? dt * 0.3 : dt);
      scene.render();
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      sceneRef.current = null;
      scene.dispose();
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setAvatar(config, latest.current.texture);
  }, [config]);
  useEffect(() => {
    sceneRef.current?.setTextureImg(texture);
  }, [texture]);
  useEffect(() => {
    sceneRef.current?.setFraming(framing);
  }, [framing]);
  useEffect(() => {
    if (emote) sceneRef.current?.play(emote.name);
  }, [emote]);

  return (
    <GestureDetector gesture={pan} touchAction="pan-y">
      <View style={[{ overflow: 'hidden', cursor: interactive ? 'grab' : undefined } as object, style]} accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? 'Avatar 3D'}>
        <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'pan-y' }} />
      </View>
    </GestureDetector>
  );
}
