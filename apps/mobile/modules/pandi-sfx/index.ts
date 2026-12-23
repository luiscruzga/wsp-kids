/** Android game sounds (SoundPool): `load` decodes a WAV in the background, `play` returns at once. */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface PandiSfxNative {
  /** Absolute path (no `file://`). Repeated names are ignored. */
  load(name: string, path: string): void;
  /** `volume` 0–1, `rate` 0.5–2 (pitch and speed). */
  play(name: string, volume: number, rate: number): void;
}

export const PandiSfx: PandiSfxNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PandiSfxNative>('PandiSfx') : null;
