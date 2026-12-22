/**
 * Native video filter engine (Android): the local module `pandi-face-filters` registers a WebRTC
 * frame processor that draws filter recipes (deformation, stickers, color, particles) with ML Kit
 * face tracking. JS sends the RenderPlan and attaches the processor to the camera track.
 * Hand-drawn faces and backgrounds stay web-only. iOS (not shipped) has no engine.
 */
import type { LocalVideoTrack } from 'livekit-client';

import { PandiFaceFilters, PROCESSOR_NAME } from '../../../../modules/pandi-face-filters';
import { effectiveColor, type FilterSelection } from './catalog';

export interface VideoFilterEngine {
  /** Can this platform process camera frames? */
  readonly supported: boolean;
  /** Applies the selection to the local camera track (loads models lazily). Rejects if loading fails. */
  apply(track: LocalVideoTrack | undefined, sel: FilterSelection): Promise<void>;
  dispose(): void;
}

export const VIDEO_FILTERS_SUPPORTED = !!PandiFaceFilters;

type EffectsTrack = MediaStreamTrack & { _setVideoEffects?: (names: string[] | null) => void };

class NativeFilterEngine implements VideoFilterEngine {
  readonly supported = VIDEO_FILTERS_SUPPORTED;
  private track: LocalVideoTrack | undefined;
  /** mediaStreamTrack the processor is attached to (a camera restart creates a new one). */
  private attached: MediaStreamTrack | null = null;
  private active = false;
  private onRestart = () => {
    this.attached = null;
    if (this.active) this.attach();
  };

  async apply(track: LocalVideoTrack | undefined, sel: FilterSelection) {
    if (!PandiFaceFilters) return;
    const color = effectiveColor(sel);
    const plan = sel.recipe || color !== 'none' ? { warp: sel.recipe?.warp ?? [], stickers: sel.recipe?.stickers ?? [], particles: sel.recipe?.particles ?? null, color } : null;
    PandiFaceFilters.setPlan(plan ? JSON.stringify(plan) : null);
    this.active = !!plan;
    if (track !== this.track) {
      this.track?.off('restarted', this.onRestart);
      this.track = track;
      this.attached = null;
      track?.on('restarted', this.onRestart);
    }
    // once attached, the processor stays on: with no plan it passes frames through
    if (plan) this.attach();
  }

  private attach() {
    const mst = this.track?.mediaStreamTrack as EffectsTrack | undefined;
    if (!mst || mst === this.attached || typeof mst._setVideoEffects !== 'function') return;
    try {
      mst._setVideoEffects([PROCESSOR_NAME]);
      this.attached = mst;
    } catch (e) {
      console.warn('[filters] could not attach the native processor', e);
    }
  }

  dispose() {
    PandiFaceFilters?.setPlan(null);
    this.track?.off('restarted', this.onRestart);
    this.track = undefined;
    this.attached = null;
    this.active = false;
  }
}

export function createVideoFilterEngine(): VideoFilterEngine {
  return new NativeFilterEngine();
}
