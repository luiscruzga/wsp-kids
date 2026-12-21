/** Skin tile with a flat front preview (no WebGL, cheap enough for long lists). */
import { useMemo } from 'react';
import { Pressable, View } from 'react-native';

import { Skeleton, Text } from '@/components/ui';
import { useSkinImg } from '@/features/avatar3d/hooks';
import { PixelImage } from '@/features/avatar3d/PixelImage';
import type { Img } from '@/features/avatar3d/pixels';
import { frontView } from '@/features/avatar3d/preview';
import { baseBody } from '@/features/avatar3d/texture';
import { drawImg } from '@/features/avatar3d/pixels';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';

const BASE_TONE = '#F8CBA6';

export function skinPreview(img: Img, tone = BASE_TONE) {
  const base = baseBody(tone);
  drawImg(base, img, 0, 0);
  return frontView(base);
}

export function SkinPreview({ img, width = 72 }: { img: Img; width?: number }) {
  const pv = useMemo(() => skinPreview(img), [img]);
  return <PixelImage img={pv} width={width} />;
}

export function SkinTile({
  name,
  url,
  img,
  selected,
  onPress,
  badge,
  width = 96,
  footer,
}: {
  name: string;
  url?: string;
  img?: Img;
  selected?: boolean;
  onPress?: () => void;
  badge?: string;
  width?: number;
  footer?: React.ReactNode;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const q = useSkinImg(img ? null : url);
  const data = img ?? q.data;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={`Skin ${name}`}
      accessibilityState={{ selected }}
      style={({ pressed }) => ({
        width,
        borderRadius: radius.md,
        borderWidth: 2,
        borderColor: c.border,
        backgroundColor: selected ? palette.sunshine : c.surface,
        padding: 8,
        alignItems: 'center',
        gap: 6,
        boxShadow: selected ? undefined : `3px 3px 0px ${c.shadow}`,
        transform: [{ translateX: pressed || selected ? 2 : 0 }, { translateY: pressed || selected ? 2 : 0 }],
      })}
    >
      <View style={{ width: width - 32, aspectRatio: 26 / 37, alignItems: 'center', justifyContent: 'center' }}>
        {data ? <SkinPreview img={data} width={width - 32} /> : q.isError ? <Text>🫥</Text> : <Skeleton width={width - 32} height={((width - 32) * 37) / 26} />}
      </View>
      <Text variant="tiny" numberOfLines={1} color={selected ? palette.ink : c.text}>
        {name}
      </Text>
      {badge && (
        <View style={{ position: 'absolute', top: 4, right: 4 }}>
          <Text style={{ fontSize: 14 }}>{badge}</Text>
        </View>
      )}
      {footer}
    </Pressable>
  );
}
