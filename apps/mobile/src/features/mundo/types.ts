import type { StyleProp, ViewStyle } from 'react-native';

import type { MundoScene } from './scene';

export interface MundoCanvasProps {
  dark: boolean;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
  /** The scene is ready: keep it to edit the world, pick cells and take pictures. */
  onReady: (scene: MundoScene) => void;
  /** A tap at (x, y) pixels inside a view of w × h. */
  onTap: (x: number, y: number, w: number, h: number) => void;
  /** WebGL is not available on this device. */
  onFail: () => void;
}
