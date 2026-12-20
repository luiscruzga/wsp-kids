/**
 * Runtime loader for MediaPipe Tasks Vision (face landmarks + selfie segmentation).
 * Loaded from jsDelivr with a pinned version so it never enters the bundle (no npm dependency).
 */

const VERSION = '0.10.35';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const FACE_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const SEG_MODEL = 'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite';

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface FaceLandmarkerLike {
  detectForVideo(video: HTMLVideoElement, ts: number): { faceLandmarks: Landmark[][] };
  close(): void;
}

export interface MPMaskLike {
  width: number;
  height: number;
  getAsFloat32Array(): Float32Array;
  close(): void;
}

export interface ImageSegmenterLike {
  segmentForVideo(video: HTMLVideoElement, ts: number): { confidenceMasks?: MPMaskLike[]; close?: () => void };
  close(): void;
}

interface VisionModule {
  FilesetResolver: { forVisionTasks(path: string): Promise<unknown> };
  FaceLandmarker: { createFromOptions(fs: unknown, opts: object): Promise<FaceLandmarkerLike> };
  ImageSegmenter: { createFromOptions(fs: unknown, opts: object): Promise<ImageSegmenterLike> };
}

// Bundler-proof dynamic import (Metro would otherwise try to resolve the URL).
const dynamicImport = new Function('u', 'return import(u)') as (u: string) => Promise<VisionModule>;

let modP: Promise<{ mod: VisionModule; fileset: unknown }> | null = null;
let faceP: Promise<FaceLandmarkerLike> | null = null;
let segP: Promise<ImageSegmenterLike> | null = null;

export function visionSupported(): boolean {
  if (typeof window === 'undefined' || typeof WebAssembly !== 'object') return false;
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl')) && typeof c.captureStream === 'function';
  } catch {
    return false;
  }
}

function loadModule() {
  modP ??= (async () => {
    const mod = await dynamicImport(`${CDN}/vision_bundle.mjs`);
    const fileset = await mod.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
    return { mod, fileset };
  })().catch((e) => {
    modP = null;
    throw e;
  });
  return modP;
}

/** Tries the GPU delegate first, then CPU. */
async function withDelegate<T>(make: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await make('GPU');
  } catch {
    return make('CPU');
  }
}

export function loadFaceLandmarker(): Promise<FaceLandmarkerLike> {
  faceP ??= (async () => {
    const { mod, fileset } = await loadModule();
    return withDelegate((delegate) =>
      mod.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate },
        runningMode: 'VIDEO',
        numFaces: 4,
        outputFaceBlendshapes: false,
        minFaceDetectionConfidence: 0.5,
        minTrackingConfidence: 0.5,
      }),
    );
  })().catch((e) => {
    faceP = null;
    throw e;
  });
  return faceP;
}

export function loadSegmenter(): Promise<ImageSegmenterLike> {
  segP ??= (async () => {
    const { mod, fileset } = await loadModule();
    return withDelegate((delegate) =>
      mod.ImageSegmenter.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: SEG_MODEL, delegate },
        runningMode: 'VIDEO',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      }),
    );
  })().catch((e) => {
    segP = null;
    throw e;
  });
  return segP;
}
