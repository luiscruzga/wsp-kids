/** Native host: expo-gl context + plain three.js (no expo-three: it pins an older three). Loaded lazily (see Avatar3D.tsx). */
import { GLView, type ExpoWebGLRenderingContext } from 'expo-gl';
import { useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import * as THREE from 'three';

import { AvatarScene } from './scene';
import type { Avatar3DProps } from './types';
import { useDragYaw } from './useDragYaw';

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

export default function Avatar3DCanvas({ config, texture, emote, interactive = true, framing = 'full', style, onReady, accessibilityLabel }: Avatar3DProps) {
  const sceneRef = useRef<AvatarScene | null>(null);
  const rafRef = useRef(0);
  const latest = useRef({ config, texture, onReady, framing });
  useEffect(() => {
    latest.current = { config, texture, onReady, framing };
  });
  const pan = useDragYaw(sceneRef, interactive);
  const active = useRef(true);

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
    const renderer = new THREE.WebGLRenderer({ canvas: fakeCanvas(gl), context: gl as unknown as WebGL2RenderingContext, antialias: false, alpha: true });
    renderer.setPixelRatio(1);
    const scene = new AvatarScene(renderer, gl.drawingBufferWidth, gl.drawingBufferHeight);
    scene.setFraming(latest.current.framing);
    scene.setAvatar(latest.current.config, latest.current.texture);
    sceneRef.current = scene;
    latest.current.onReady?.({
      snapshot: (size) => {
        const img = scene.snapshot(size);
        gl.endFrameEXP();
        return img;
      },
    });
    let last = Date.now();
    const loop = () => {
      rafRef.current = requestAnimationFrame(loop);
      const now = Date.now();
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (!active.current || !sceneRef.current) return;
      scene.update(dt);
      scene.render();
      gl.endFrameEXP();
    };
    loop();
  };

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
    // own root view so the drag also works inside RN <Modal> (AppModal) on Android; nested roots are no-ops
    <GestureHandlerRootView style={[{ overflow: 'hidden' }, style]}>
      <GestureDetector gesture={pan}>
        <View style={{ flex: 1 }} accessibilityRole="image" accessibilityLabel={accessibilityLabel ?? 'Avatar 3D'}>
          <GLView style={{ flex: 1 }} onContextCreate={onContextCreate} />
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
