import type { StyleProp, ViewStyle } from 'react-native';

import type { AvatarConfig } from '@/lib/api-types';

import type { Img } from './pixels';
import type { Emote } from './scene';

export type { Emote };

export interface Avatar3DHandle {
  /** Square bust portrait, RGBA top-down. */
  snapshot: (size?: number) => Img;
}

export interface Avatar3DProps {
  config: AvatarConfig;
  /** Composed atlas (see texture.ts buildTexture). */
  texture: Img;
  /** Change `nonce` to replay the same emote. */
  emote?: { name: Emote; nonce: number } | null;
  /** Drag to rotate (default true). */
  interactive?: boolean;
  framing?: 'full' | 'bust';
  style?: StyleProp<ViewStyle>;
  onReady?: (api: Avatar3DHandle) => void;
  accessibilityLabel?: string;
}
