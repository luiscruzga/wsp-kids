/** Web: original synthesized sounds with the Web Audio API (no audio files, works offline). */
import { RECIPES, type SfxName, type Voice } from './fx/recipes';

export type { SfxName } from './fx/recipes';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    // soft limiter so stacked sounds never clip
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function noise(a: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  const b = a.createBuffer(1, a.sampleRate, a.sampleRate);
  const d = b.getChannelData(0);
  let s = 12345;
  for (let i = 0; i < d.length; i++) {
    s = (Math.imul(s, 1103515245) + 12345) | 0;
    d[i] = ((s >>> 16) & 0x7fff) / 16384 - 1;
  }
  noiseBuf = b;
  return b;
}

function voice(a: AudioContext, v: Voice, rate: number, vol: number) {
  const t = a.currentTime + v.t / rate;
  const d = v.d / rate;
  const gain = a.createGain();
  const peak = Math.max(0.0002, v.v * vol);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.linearRampToValueAtTime(peak, t + (v.a ?? 0.005));
  gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
  gain.connect(master!);
  if (v.w === 'noise') {
    const src = a.createBufferSource();
    src.buffer = noise(a);
    const filt = a.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1800;
    filt.Q.value = 0.6;
    src.connect(filt).connect(gain);
    src.start(t, Math.random() * 0.5);
    src.stop(t + d + 0.02);
    return;
  }
  const osc = a.createOscillator();
  osc.type = v.w;
  osc.frequency.setValueAtTime(v.f * rate, t);
  if (v.f2 !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.f2 * rate), t + d);
  if (v.vib) {
    const lfo = a.createOscillator();
    const lg = a.createGain();
    lfo.frequency.value = 7;
    lg.gain.value = v.vib;
    lfo.connect(lg).connect(osc.frequency);
    lfo.start(t);
    lfo.stop(t + d + 0.02);
  }
  osc.connect(gain);
  osc.start(t);
  osc.stop(t + d + 0.02);
}

/** `pitch` > 1 plays higher and faster (used for escalating combos). */
export function playSfx(name: SfxName, opts: { pitch?: number; volume?: number } = {}): void {
  try {
    const a = audio();
    const r = RECIPES[name];
    if (!a || !r) return;
    const rate = opts.pitch ?? 1;
    for (const v of r) voice(a, v, rate, opts.volume ?? 1);
  } catch {
    // audio is a nice-to-have
  }
}

export function preloadSfx(_names?: SfxName[]): void {}
