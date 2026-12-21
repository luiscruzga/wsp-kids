/** Crisp display of an RGBA image on native: upscale (nearest) in JS to an integer factor and show a PNG data URI. */
import { Image } from 'expo-image';
import { useMemo } from 'react';
import { PixelRatio, View, type StyleProp, type ViewStyle } from 'react-native';

import { imgToPngDataUrl, resizeImg, type Img } from './pixels';

export function PixelImage({ img, width, height, style, smooth }: { img: Img; width: number; height?: number; style?: StyleProp<ViewStyle>; smooth?: boolean }) {
  const h = height ?? (width * img.h) / img.w;
  const uri = useMemo(() => {
    const target = Math.min(1024, width * Math.min(2, PixelRatio.get()));
    const k = smooth ? 1 : Math.max(1, Math.min(6, Math.floor(target / img.w)));
    return imgToPngDataUrl(k > 1 ? resizeImg(img, img.w * k, img.h * k, true) : img, 1);
  }, [img, width, smooth]);
  return (
    <View style={[{ width, height: h }, style]} pointerEvents="none">
      <Image source={{ uri }} style={{ width: '100%', height: '100%' }} contentFit="fill" cachePolicy="none" />
    </View>
  );
}
