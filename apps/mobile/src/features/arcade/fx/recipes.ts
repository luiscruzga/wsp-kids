/**
 * Original synthesized sound effects for the Arcade, described as data so the same recipe
 * plays through Web Audio (web) and through an offline PCM render → WAV file (Android).
 * No audio files are downloaded or bundled.
 */

export type Wave = 'sine' | 'square' | 'triangle' | 'sawtooth' | 'noise';

export interface Voice {
  /** Start frequency (Hz). Ignored for noise. */
  f: number;
  /** End frequency for a slide (Hz). */
  f2?: number;
  /** Start time (s). */
  t: number;
  /** Duration (s). */
  d: number;
  w: Wave;
  /** Peak volume (0–1, keep ≤ 0.12). */
  v: number;
  /** Attack time (s), default 0.005. */
  a?: number;
  /** Vibrato depth in Hz (wobbly sounds). */
  vib?: number;
}

export type SfxName =
  | 'tap'
  | 'good'
  | 'bad'
  | 'win'
  | 'bump'
  | 'flip'
  | 'whoosh'
  | 'match'
  | 'pop'
  | 'coin'
  | 'jump'
  | 'hit'
  | 'power'
  | 'tick'
  | 'go'
  | 'lose'
  | 'star'
  | 'splash'
  | 'boing'
  | 'click'
  | 'drop'
  | 'levelup'
  | 'combo1'
  | 'combo2'
  | 'combo3'
  | 'combo4'
  | 'combo5'
  | 'chomp'
  | 'buzz'
  | 'sparkle'
  | 'n0'
  | 'n1'
  | 'n2'
  | 'n3'
  | 'n4'
  | 'n5'
  | 'n6'
  | 'n7'
  | 'n8'
  | 'n9'
  | 'n10'
  | 'n11'
  | 'kick'
  | 'snare'
  | 'hat';

/** C major pentatonic from C4 (used by the rhythm game and the musical combo). */
export const PENTA = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

const note = (i: number): Voice[] => [
  { f: PENTA[i], t: 0, d: 0.32, w: 'triangle', v: 0.09, a: 0.004 },
  { f: PENTA[i] * 2, t: 0, d: 0.16, w: 'sine', v: 0.03 },
];

const combo = (k: number): Voice[] => {
  const base = [523.25, 587.33, 659.25, 783.99, 880][k - 1];
  return [
    { f: base, t: 0, d: 0.08, w: 'square', v: 0.045 },
    { f: base * 1.25, t: 0.06, d: 0.08, w: 'square', v: 0.045 },
    { f: base * 1.5, t: 0.12, d: 0.18, w: 'triangle', v: 0.07 },
    { f: base * 3, t: 0.12, d: 0.12, w: 'sine', v: 0.025 },
  ];
};

export const RECIPES: Record<SfxName, Voice[]> = {
  tap: [{ f: 660, t: 0, d: 0.05, w: 'triangle', v: 0.05 }],
  click: [{ f: 1200, f2: 900, t: 0, d: 0.03, w: 'square', v: 0.03 }],
  good: [
    { f: 784, t: 0, d: 0.08, w: 'triangle', v: 0.07 },
    { f: 1046, t: 0.07, d: 0.12, w: 'triangle', v: 0.07 },
  ],
  bad: [
    { f: 260, f2: 180, t: 0, d: 0.18, w: 'sawtooth', v: 0.035 },
    { f: 196, f2: 150, t: 0.1, d: 0.16, w: 'triangle', v: 0.05 },
  ],
  bump: [{ f: 160, f2: 90, t: 0, d: 0.09, w: 'square', v: 0.05 }],
  win: [523, 659, 784, 1046, 1318].map((f, i) => ({ f, t: i * 0.09, d: i === 4 ? 0.4 : 0.16, w: 'triangle' as const, v: 0.07 })),
  flip: [
    { f: 0, t: 0, d: 0.09, w: 'noise', v: 0.05, a: 0.02 },
    { f: 500, f2: 900, t: 0, d: 0.07, w: 'sine', v: 0.03 },
  ],
  whoosh: [
    { f: 0, t: 0, d: 0.22, w: 'noise', v: 0.06, a: 0.08 },
    { f: 300, f2: 120, t: 0, d: 0.2, w: 'sine', v: 0.03 },
  ],
  match: [
    { f: 880, t: 0, d: 0.07, w: 'square', v: 0.035 },
    { f: 1318, t: 0.06, d: 0.1, w: 'triangle', v: 0.07 },
    { f: 1760, t: 0.12, d: 0.18, w: 'sine', v: 0.05 },
  ],
  pop: [{ f: 420, f2: 900, t: 0, d: 0.07, w: 'sine', v: 0.09 }],
  coin: [
    { f: 988, t: 0, d: 0.06, w: 'square', v: 0.04 },
    { f: 1318, t: 0.055, d: 0.2, w: 'square', v: 0.04 },
  ],
  jump: [{ f: 300, f2: 760, t: 0, d: 0.16, w: 'square', v: 0.04 }],
  hit: [
    { f: 0, t: 0, d: 0.12, w: 'noise', v: 0.09 },
    { f: 180, f2: 60, t: 0, d: 0.16, w: 'square', v: 0.05 },
  ],
  power: [0, 1, 2, 3, 4, 5].map((i) => ({ f: 300 + i * 120, f2: 380 + i * 120, t: i * 0.05, d: 0.07, w: 'square' as const, v: 0.035 })),
  tick: [{ f: 1500, t: 0, d: 0.025, w: 'square', v: 0.025 }],
  go: [
    { f: 784, t: 0, d: 0.12, w: 'square', v: 0.04 },
    { f: 1568, t: 0, d: 0.3, w: 'triangle', v: 0.06 },
  ],
  lose: [
    { f: 392, t: 0, d: 0.18, w: 'triangle', v: 0.07 },
    { f: 349, t: 0.18, d: 0.18, w: 'triangle', v: 0.07 },
    { f: 294, f2: 260, t: 0.36, d: 0.4, w: 'triangle', v: 0.07, vib: 8 },
  ],
  star: [
    { f: 1318, t: 0, d: 0.1, w: 'triangle', v: 0.06 },
    { f: 1976, t: 0.05, d: 0.25, w: 'sine', v: 0.05 },
  ],
  splash: [
    { f: 0, t: 0, d: 0.3, w: 'noise', v: 0.07, a: 0.01 },
    { f: 600, f2: 200, t: 0, d: 0.15, w: 'sine', v: 0.04 },
  ],
  boing: [{ f: 220, f2: 520, t: 0, d: 0.28, w: 'sine', v: 0.09, vib: 18 }],
  drop: [{ f: 900, f2: 200, t: 0, d: 0.18, w: 'sine', v: 0.08 }],
  levelup: [...[392, 523, 659, 784, 1046].map((f, i): Voice => ({ f, t: i * 0.06, d: 0.1, w: 'square', v: 0.035 })), { f: 1568, t: 0.32, d: 0.35, w: 'triangle', v: 0.06 }],
  combo1: combo(1),
  combo2: combo(2),
  combo3: combo(3),
  combo4: combo(4),
  combo5: combo(5),
  chomp: [
    { f: 200, f2: 120, t: 0, d: 0.06, w: 'square', v: 0.05 },
    { f: 240, f2: 140, t: 0.08, d: 0.06, w: 'square', v: 0.05 },
  ],
  buzz: [{ f: 110, t: 0, d: 0.25, w: 'sawtooth', v: 0.04, vib: 12 }],
  sparkle: [2093, 2637, 3136].map((f, i) => ({ f, t: i * 0.04, d: 0.12, w: 'sine' as const, v: 0.03 })),
  n0: note(0),
  n1: note(1),
  n2: note(2),
  n3: note(3),
  n4: note(4),
  n5: note(5),
  n6: note(6),
  n7: note(7),
  n8: note(8),
  n9: note(9),
  n10: note(10),
  n11: note(11),
  kick: [{ f: 150, f2: 45, t: 0, d: 0.18, w: 'sine', v: 0.14 }],
  snare: [
    { f: 0, t: 0, d: 0.14, w: 'noise', v: 0.07 },
    { f: 220, f2: 180, t: 0, d: 0.08, w: 'triangle', v: 0.04 },
  ],
  hat: [{ f: 0, t: 0, d: 0.04, w: 'noise', v: 0.03 }],
};

export const noteName = (i: number): SfxName => `n${Math.max(0, Math.min(11, i | 0))}` as SfxName;
export const comboName = (n: number): SfxName => `combo${Math.max(1, Math.min(5, n | 0))}` as SfxName;

/** Total length of a recipe (s). */
export function recipeLength(voices: Voice[]): number {
  return voices.reduce((m, v) => Math.max(m, v.t + v.d), 0) + 0.03;
}

/**
 * Offline render to mono PCM floats (used on Android). Deterministic noise (LCG) so the
 * same recipe always sounds the same.
 */
export function renderRecipe(voices: Voice[], rate = 22050): Float32Array {
  const n = Math.ceil(recipeLength(voices) * rate);
  const out = new Float32Array(n);
  let seed = 12345;
  for (const v of voices) {
    const start = Math.floor(v.t * rate);
    const len = Math.floor(v.d * rate);
    const attack = Math.max(1, Math.floor((v.a ?? 0.005) * rate));
    let phase = 0;
    for (let i = 0; i < len && start + i < n; i++) {
      const p = i / len;
      const f = (v.f2 !== undefined ? v.f * Math.pow(v.f2 / v.f, p) : v.f) + (v.vib ? Math.sin((i / rate) * Math.PI * 2 * 7) * v.vib : 0);
      phase += f / rate;
      const ph = phase - Math.floor(phase);
      let s: number;
      switch (v.w) {
        case 'sine':
          s = Math.sin(ph * Math.PI * 2);
          break;
        case 'square':
          s = ph < 0.5 ? 1 : -1;
          break;
        case 'triangle':
          s = 1 - 4 * Math.abs(ph - 0.5);
          break;
        case 'sawtooth':
          s = 2 * ph - 1;
          break;
        default:
          seed = (Math.imul(seed, 1103515245) + 12345) | 0;
          s = ((seed >>> 16) & 0x7fff) / 16384 - 1;
      }
      // exponential-ish decay after the attack
      const env = i < attack ? i / attack : Math.pow(1 - p, 2.2);
      out[start + i] += s * env * v.v * 2.2;
    }
  }
  for (let i = 0; i < n; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

/** 16-bit PCM WAV bytes. */
export function wavBytes(samples: Float32Array, rate = 22050): Uint8Array {
  const data = samples.length * 2;
  const buf = new ArrayBuffer(44 + data);
  const dv = new DataView(buf);
  const str = (o: number, s: string) => {
    for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i));
  };
  str(0, 'RIFF');
  dv.setUint32(4, 36 + data, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, 1, true);
  dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true);
  dv.setUint16(32, 2, true);
  dv.setUint16(34, 16, true);
  str(36, 'data');
  dv.setUint32(40, data, true);
  for (let i = 0; i < samples.length; i++) dv.setInt16(44 + i * 2, Math.round(samples[i] * 32767), true);
  return new Uint8Array(buf);
}
