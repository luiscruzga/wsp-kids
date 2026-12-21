/**
 * Native: no pixel access without extra native modules, so automatic background removal is web-only.
 * Kids use the crop shapes (círculo, cuadrado, libre) and the eraser brush instead.
 * Export uses react-native-svg's toDataURL and re-encodes to WebP with expo-image-manipulator.
 */
import { File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

export const cutoutSupported = false;

export interface Cutout {
  dataUrl: string;
  width: number;
  height: number;
}

const unsupported = async (): Promise<Cutout> => {
  throw new Error('Disponible en la versión web');
};
export const removePaperBackground = unsupported as (src: string, tolerance?: number) => Promise<Cutout>;
export const removePersonBackground = unsupported as (src: string) => Promise<Cutout>;
export const addDieCutOutline = unsupported as (src: string) => Promise<Cutout>;

interface SvgLike {
  toDataURL(cb: (base64: string) => void, options?: { width: number; height: number }): void;
}

export async function exportSvgElement(_hostId: string, svgRef: SvgLike | null): Promise<{ base64: string; mime: 'image/png' | 'image/webp' }> {
  if (!svgRef) throw new Error('No encontramos el sticker');
  const png = await new Promise<string>((resolve) => svgRef.toDataURL(resolve, { width: 512, height: 512 }));
  try {
    const file = new File(Paths.cache, `sticker-${Date.now()}.png`);
    file.create({ overwrite: true });
    await file.write(png, { encoding: 'base64' });
    const img = await ImageManipulator.manipulate(file.uri).renderAsync();
    const out = await img.saveAsync({ format: SaveFormat.WEBP, compress: 0.9, base64: true });
    file.delete();
    if (out.base64) return { base64: out.base64, mime: 'image/webp' };
  } catch (e) {
    console.warn('[stickers] webp re-encode failed, using PNG', (e as Error).message);
  }
  return { base64: png, mime: 'image/png' };
}
