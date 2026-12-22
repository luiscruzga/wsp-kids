/**
 * Web video filter engine: a LiveKit TrackProcessor that draws each camera frame on a canvas,
 * applies background → color → face stickers, and publishes `canvas.captureStream()`.
 * Everyone sees the result (it's baked into the published video), on any platform.
 *
 * - MediaPipe is loaded lazily from the CDN only when a face or background filter is chosen.
 * - Detection is throttled (~16 fps) while drawing keeps the camera fps.
 * - The loop is driven by a Worker timer so it keeps running in background tabs.
 * - Nothing here touches React state.
 */
import type { LocalVideoTrack, Track, TrackProcessor, VideoProcessorOptions } from 'livekit-client';

import { effectiveColor, hasVideoFilter, needsFace, NO_FILTERS, type FilterSelection } from './catalog';
import { applyColor, blurInto, drawBackground } from './effects.web';
import type { VideoFilterEngine } from './engine';
import { FACE_DRAW, poseFromLandmarks, smoothPose, type FacePose } from './faces.web';
import { drawParticles, drawStickers, Warper } from './recipe-render.web';
import { loadFaceLandmarker, loadSegmenter, visionSupported, type FaceLandmarkerLike, type ImageSegmenterLike } from './mediapipe.web';

export type { VideoFilterEngine } from './engine';

export const VIDEO_FILTERS_SUPPORTED = typeof document !== 'undefined' && visionSupported();

const FPS = 30;
const DETECT_EVERY_MS = 60;
const MAX_SIDE = 960;

/** Interval ticks from a Worker: not throttled like rAF/timers when the tab is hidden. */
function workerTicker(ms: number, cb: () => void): () => void {
  try {
    const src = `let id;onmessage=e=>{clearInterval(id);if(e.data>0)id=setInterval(()=>postMessage(0),e.data)}`;
    const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
    const w = new Worker(url);
    w.onmessage = cb;
    w.postMessage(ms);
    return () => {
      w.postMessage(0);
      w.terminate();
      URL.revokeObjectURL(url);
    };
  } catch {
    const id = setInterval(cb, ms);
    return () => clearInterval(id);
  }
}

class Renderer {
  sel: FilterSelection = NO_FILTERS;
  face: FaceLandmarkerLike | null = null;
  seg: ImageSegmenterLike | null = null;
  readonly canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private person = document.createElement('canvas');
  private pctx = this.person.getContext('2d')!;
  private maskCanvas = document.createElement('canvas');
  private mctx = this.maskCanvas.getContext('2d')!;
  private maskImg: ImageData | null = null;
  private maskReady = false;
  private poses: FacePose[] = [];
  private warper: Warper | null = null;
  private lastFace = 0;
  private lastSeg = 0;
  private lastTs = 0;
  video: HTMLVideoElement | null = null;

  constructor() {
    this.canvas.width = 640;
    this.canvas.height = 480;
  }

  render() {
    const v = this.video;
    if (!v || v.readyState < 2 || !v.videoWidth) return;
    const scale = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
    const W = Math.round(v.videoWidth * scale);
    const H = Math.round(v.videoHeight * scale);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = this.person.width = W;
      this.canvas.height = this.person.height = H;
    }
    const ctx = this.ctx;
    let now = performance.now();
    if (now <= this.lastTs) now = this.lastTs + 1; // MediaPipe needs strictly increasing timestamps
    this.lastTs = now;
    const t = now / 1000;
    const { face, bg, recipe } = this.sel;
    const color = effectiveColor(this.sel);

    // 1) detection (throttled, staggered)
    if (needsFace(this.sel) && this.face && now - this.lastFace >= DETECT_EVERY_MS) {
      this.lastFace = now;
      try {
        const res = this.face.detectForVideo(v, now);
        const next = res.faceLandmarks.map((lm) => poseFromLandmarks(lm, W, H));
        this.poses = next.map((p, i) => smoothPose(this.poses[i], p));
      } catch {
        this.poses = [];
      }
    }
    if (bg !== 'none' && this.seg && now - this.lastSeg >= DETECT_EVERY_MS && now - this.lastFace > 10) {
      this.lastSeg = now;
      try {
        const res = this.seg.segmentForVideo(v, now);
        const m = res.confidenceMasks?.[0];
        if (m) {
          this.writeMask(m.getAsFloat32Array(), m.width, m.height);
          res.confidenceMasks!.forEach((x) => x.close());
        }
        res.close?.();
      } catch {
        this.maskReady = false;
      }
    }

    // 2) background + person
    if (bg !== 'none' && this.maskReady) {
      if (bg === 'blur') blurInto(ctx, v, W, H);
      else drawBackground(ctx, bg, W, H, t);
      const p = this.pctx;
      p.globalCompositeOperation = 'copy';
      p.imageSmoothingEnabled = true;
      p.drawImage(this.maskCanvas, 0, 0, W, H);
      p.globalCompositeOperation = 'source-in';
      p.drawImage(v, 0, 0, W, H);
      p.globalCompositeOperation = 'source-over';
      ctx.drawImage(this.person, 0, 0);
    } else {
      ctx.drawImage(v, 0, 0, W, H);
    }

    // 3) deformation (WebGL), 4) color, 5) face stickers
    if (recipe?.warp.length && this.poses.length) {
      this.warper ??= new Warper();
      if (this.warper.apply(this.canvas, W, H, recipe.warp, this.poses, t)) ctx.drawImage(this.warper.canvas, 0, 0, W, H);
    }
    applyColor(ctx, color, W, H, t);
    if (face !== 'none') {
      const draw = FACE_DRAW[face];
      for (const pose of this.poses) {
        try {
          draw(ctx, pose, t);
        } catch {
          /* a bad frame shouldn't kill the stream */
        }
      }
    }
    if (recipe) {
      for (const pose of this.poses) drawStickers(ctx, pose, recipe.stickers, t);
      drawParticles(ctx, recipe, W, H, t, this.poses[0]);
    }
  }

  private writeMask(conf: Float32Array, w: number, h: number) {
    if (this.maskCanvas.width !== w || this.maskCanvas.height !== h || !this.maskImg) {
      this.maskCanvas.width = w;
      this.maskCanvas.height = h;
      this.maskImg = this.mctx.createImageData(w, h);
    }
    const d = this.maskImg.data;
    for (let i = 0, j = 0; i < conf.length; i++, j += 4) {
      // soften the edge a little: 0.25 → 0, 0.75 → 1
      const a = Math.min(1, Math.max(0, (conf[i] - 0.25) * 2));
      d[j] = d[j + 1] = d[j + 2] = 255;
      d[j + 3] = a * 255;
    }
    this.mctx.putImageData(this.maskImg, 0, 0);
    this.maskReady = true;
  }

  clearDetections() {
    this.poses = [];
    this.maskReady = false;
  }
}

class PandiProcessor implements TrackProcessor<Track.Kind.Video, VideoProcessorOptions> {
  name = 'pandi-filters';
  processedTrack?: MediaStreamTrack;
  private stopTicker: (() => void) | null = null;
  private video = document.createElement('video');

  constructor(private renderer: Renderer) {
    this.video.muted = true;
    this.video.playsInline = true;
    this.video.autoplay = true;
  }

  async init(opts: VideoProcessorOptions) {
    this.video.srcObject = new MediaStream([opts.track]);
    await this.video.play().catch(() => {});
    this.renderer.video = this.video;
    this.processedTrack = this.renderer.canvas.captureStream(FPS).getVideoTracks()[0];
    this.stopTicker?.();
    this.stopTicker = workerTicker(1000 / FPS, () => this.renderer.render());
  }

  async restart(opts: VideoProcessorOptions) {
    // camera was restarted (mute/unmute, device change): swap the source, keep the canvas track
    this.video.srcObject = new MediaStream([opts.track]);
    await this.video.play().catch(() => {});
    this.renderer.video = this.video;
    this.renderer.clearDetections();
  }

  async destroy() {
    this.stopTicker?.();
    this.stopTicker = null;
    this.video.pause();
    this.video.srcObject = null;
    if (this.renderer.video === this.video) this.renderer.video = null;
    this.processedTrack?.stop();
  }
}

class WebFilterEngine implements VideoFilterEngine {
  readonly supported = VIDEO_FILTERS_SUPPORTED;
  private renderer = new Renderer();
  private processor: PandiProcessor | null = null;
  private disposed = false;

  async apply(track: LocalVideoTrack | undefined, sel: FilterSelection) {
    if (!this.supported || this.disposed) return;
    if (!hasVideoFilter(sel)) {
      this.renderer.sel = sel;
      if (track && track.getProcessor() === this.processor && this.processor) await track.stopProcessor().catch(() => {});
      this.processor = null;
      return;
    }
    // load models first so a failure leaves the video untouched
    const [face, seg] = await Promise.all([needsFace(sel) ? loadFaceLandmarker() : null, sel.bg !== 'none' ? loadSegmenter() : null]);
    if (this.disposed) return;
    if (face) this.renderer.face = face;
    if (seg) this.renderer.seg = seg;
    this.renderer.sel = sel;
    if (!track) return;
    if (!this.processor || track.getProcessor() !== this.processor) {
      this.processor = new PandiProcessor(this.renderer);
      await track.setProcessor(this.processor, true);
    }
  }

  dispose() {
    this.disposed = true;
    this.processor?.destroy().catch(() => {});
    this.processor = null;
  }
}

export function createVideoFilterEngine(): VideoFilterEngine {
  return new WebFilterEngine();
}
