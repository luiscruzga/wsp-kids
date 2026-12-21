#!/usr/bin/env node
/**
 * Generates Pandi's ORIGINAL sticker sound effects (pure synthesis, no samples) into assets/sounds/*.wav.
 * Run: node scripts/gen-sounds.mjs   (deterministic: seeded noise)
 * Ids must match SOUND_IDS in apps/api/src/services/stickers.ts and SOUNDS in src/features/stickers/sounds.ts.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 22050;
const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/sounds');
fs.mkdirSync(out, { recursive: true });

let seed = 1234567;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * 2 - 1;
const TAU = Math.PI * 2;

/** Creates a buffer of `sec` seconds and lets `fn(t, i)` return a sample in -1..1. */
function render(sec, fn) {
  const n = Math.round(sec * RATE);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = fn(i / RATE, i);
  return a;
}

/** Phase-accumulating oscillator so frequency sweeps stay smooth. */
function osc(type = 'sine') {
  let ph = 0;
  return (freq) => {
    ph += freq / RATE;
    ph -= Math.floor(ph);
    if (type === 'sine') return Math.sin(TAU * ph);
    if (type === 'square') return ph < 0.5 ? 1 : -1;
    if (type === 'saw') return 2 * ph - 1;
    if (type === 'tri') return 1 - 4 * Math.abs(ph - 0.5);
    return 0;
  };
}

const env = (t, a, d, total) => (t < a ? t / a : t > total - d ? Math.max(0, (total - t) / d) : 1);
const lp = (k = 0.2) => {
  let y = 0;
  return (x) => (y += k * (x - y));
};

function mix(...tracks) {
  const n = Math.max(...tracks.map((t) => t.length));
  const a = new Float32Array(n);
  for (const t of tracks) for (let i = 0; i < t.length; i++) a[i] += t[i];
  return a;
}
function offset(track, sec) {
  const pad = Math.round(sec * RATE);
  const a = new Float32Array(track.length + pad);
  a.set(track, pad);
  return a;
}

function note(freq, sec, type = 'sine', { a = 0.01, d = 0.08, vib = 0, bend = 0 } = {}) {
  const o = osc(type);
  return render(sec, (t) => o(freq * (1 + bend * t) * (1 + vib * Math.sin(TAU * 6 * t))) * env(t, a, d, sec));
}

const S = {
  boing: () => {
    const o = osc('sine');
    return render(0.9, (t) => o(180 + 160 * Math.sin(TAU * 9 * t) * Math.exp(-3 * t) + 120 * t) * Math.exp(-3.2 * t));
  },
  pop: () => {
    const o = osc('sine');
    return render(0.12, (t) => o(900 * Math.exp(-28 * t) + 160) * Math.exp(-30 * t) + rnd() * 0.25 * Math.exp(-120 * t));
  },
  tada: () => {
    const f = lp(0.25);
    const ch = (fs, len) => mix(...fs.map((x) => note(x, len, 'saw', { a: 0.02, d: 0.25 })));
    const a = ch([392, 494, 587], 0.16);
    const b = ch([523, 659, 784, 1047], 0.9);
    return mix(a, offset(b, 0.18)).map((x) => f(x * 0.3));
  },
  risa: () => {
    const f = lp(0.18);
    const parts = [0, 1, 2, 3, 4].map((k) => offset(note(330 - k * 22, 0.13, 'saw', { a: 0.015, d: 0.06, vib: 0.02 }), k * 0.17));
    return mix(...parts).map((x) => f(x * 0.9));
  },
  redoble: () => {
    const f = lp(0.35);
    let hit = 0;
    let next = 0;
    const roll = render(1.1, (t) => {
      if (t >= next) {
        hit = t;
        next = t + Math.max(0.035, 0.11 - t * 0.08);
      }
      return rnd() * Math.exp(-60 * (t - hit)) * 0.8;
    }).map(f);
    const crash = render(0.6, (t) => rnd() * Math.exp(-5 * t) * 0.6);
    const boom = note(70, 0.4, 'sine', { a: 0.005, d: 0.35 });
    return mix(roll, offset(crash, 1.1), offset(boom, 1.1));
  },
  silbido: () => {
    const o = osc('sine');
    return render(1.0, (t) => o(t < 0.55 ? 600 + 2200 * t : 1810 - 1500 * (t - 0.55)) * env(t, 0.03, 0.12, 1.0) * 0.8);
  },
  laser: () => {
    const o = osc('square');
    const f = lp(0.3);
    return render(0.35, (t) => f(o(2400 * Math.exp(-9 * t) + 120)) * Math.exp(-4 * t) * 0.6);
  },
  moneda: () => mix(note(988, 0.08, 'square', { d: 0.01 }), offset(note(1319, 0.32, 'square', { d: 0.28 }), 0.08)).map((x) => x * 0.25),
  burbuja: () => mix(...[0, 0.12, 0.2, 0.34, 0.42].map((s, k) => offset(render(0.09, ((o) => (t) => o(400 + k * 90 + 2400 * t) * Math.sin((Math.PI * t) / 0.09))(osc('sine'))), s))).map((x) => x * 0.7),
  ding: () => {
    const parts = [
      [880, 1],
      [2420, 0.4],
      [3990, 0.18],
      [5300, 0.08],
    ];
    const os = parts.map(() => osc('sine'));
    return render(1.4, (t) => parts.reduce((acc, [fr, g], k) => acc + os[k](fr) * g * Math.exp(-(3 + k * 2) * t), 0) * 0.55);
  },
  bocina: () => {
    const f = lp(0.4);
    const o1 = osc('saw');
    const o2 = osc('square');
    return render(0.85, (t) => f(o1(420 + 30 * Math.min(1, t * 10)) * 0.5 + o2(423) * 0.3) * env(t, 0.03, 0.1, 0.85) * (1 + 0.15 * Math.sin(TAU * 18 * t)) * 0.6);
  },
  triste: () => {
    const f = lp(0.2);
    const ns = [
      [392, 0.3, 0],
      [370, 0.3, 0],
      [349, 0.3, 0],
      [330, 0.9, 0.025],
    ];
    let at = 0;
    const parts = ns.map(([fr, len, vib]) => {
      const p = offset(note(fr, len, 'saw', { a: 0.03, d: 0.1, vib }), at);
      at += len + 0.03;
      return p;
    });
    return mix(...parts).map((x) => f(x * 0.8));
  },
  aplausos: () => {
    const f = lp(0.5);
    const claps = [];
    for (let i = 0; i < 26; i++) claps.push(offset(render(0.05, (t) => rnd() * Math.exp(-90 * t)), Math.abs(rnd()) * 1.2));
    return mix(...claps).map((x) => f(x * 0.5));
  },
  grillos: () => {
    const o = osc('sine');
    return render(1.3, (t) => {
      const ph = (t % 0.45) / 0.45;
      const on = ph < 0.3 ? Math.max(0, Math.sin(TAU * 40 * t)) : 0;
      return o(4400) * on * 0.35;
    });
  },
  beso: () => {
    const o = osc('sine');
    const smack = render(0.05, (t) => rnd() * Math.exp(-70 * t) * 0.6);
    const mwah = render(0.35, (t) => o(500 + 900 * t) * Math.sin((Math.PI * t) / 0.35) * 0.5);
    return mix(mwah, offset(smack, 0.32));
  },
  magia: () => {
    const fs = [784, 988, 1175, 1568, 1976, 2349, 3136];
    return mix(...fs.map((fr, k) => offset(note(fr, 0.5, 'sine', { a: 0.005, d: 0.45, vib: 0.01 }), k * 0.06))).map((x) => x * 0.3);
  },
};

function writeWav(file, samples) {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  const g = peak > 0 ? 0.89 / peak : 1;
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i] * g)) * 32767), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(RATE, 24);
  h.writeUInt32LE(RATE * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([h, data]));
}

for (const [id, make] of Object.entries(S)) {
  const s = make();
  writeWav(path.join(out, `${id}.wav`), s);
  console.log(`${id}.wav ${(s.length / RATE).toFixed(2)} s`);
}
