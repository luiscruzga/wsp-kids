/**
 * Android video filters: a WebRTC frame processor ("pandi-face") that draws filter recipes on the
 * camera frames with ML Kit face detection. JS only sends the RenderPlan (recipe.ts) as JSON.
 */
import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

interface PandiFaceFiltersNative {
  /** RenderPlan JSON, or null to pass frames through untouched. */
  setPlan(json: string | null): void;
}

export const PROCESSOR_NAME = 'pandi-face';

export const PandiFaceFilters: PandiFaceFiltersNative | null = Platform.OS === 'android' ? requireOptionalNativeModule<PandiFaceFiltersNative>('PandiFaceFilters') : null;
