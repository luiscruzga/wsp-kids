/** Crisp (nearest-neighbour) display of an RGBA image on web: a canvas + putImageData. */
import { useEffect, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import type { Img } from './pixels';

export function PixelImage({ img, width, height, style, smooth }: { img: Img; width: number; height?: number; style?: StyleProp<ViewStyle>; smooth?: boolean }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const h = height ?? (width * img.h) / img.w;
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = img.w;
    c.height = img.h;
    c.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(img.data), img.w, img.h), 0, 0);
  }, [img]);
  return (
    <View style={[{ width, height: h }, style]} pointerEvents="none">
      <canvas ref={ref} style={{ width: '100%', height: '100%', imageRendering: smooth ? 'auto' : 'pixelated', display: 'block' }} />
    </View>
  );
}
