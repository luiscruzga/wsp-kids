/**
 * "Ritmo Pandi": original tunes generated from a seed (C major pentatonic melodies with an
 * A A' B A form plus kick/snare/hat backing) and pure judging logic. No clocks here: the
 * screen passes the song time in seconds.
 */
import { Rng } from '../../rng';
import type { Difficulty } from '../../types';

export interface SongInfo {
  id: string;
  name: string;
  emoji: string;
  bpm: number;
  /** Melody seed so each song always sounds the same. */
  seed: number;
  /** Base pitch index in the pentatonic scale (0–11). */
  base: number;
}

export const SONGS: SongInfo[] = [
  { id: 'bambu', name: 'Bambú Bailarín', emoji: '🎋', bpm: 92, seed: 1201, base: 2 },
  { id: 'nube', name: 'Nube Saltarina', emoji: '☁️', bpm: 108, seed: 3407, base: 4 },
  { id: 'galaxia', name: 'Galaxia Pandi', emoji: '🪐', bpm: 122, seed: 9001, base: 3 },
];

export interface Note {
  /** Seconds from song start. */
  t: number;
  lane: number;
  /** Pentatonic index 0–11 (sound n0…n11). */
  pitch: number;
  /** 0 pending · 1 perfect · 2 good · 3 miss */
  judged: 0 | 1 | 2 | 3;
}

export interface Beat {
  t: number;
  kind: 'kick' | 'snare' | 'hat';
}

export interface Song {
  info: SongInfo;
  lanes: number;
  notes: Note[];
  beats: Beat[];
  /** Seconds a note takes to fall to the hit line. */
  travel: number;
  end: number;
}

export const LEAD_IN = 2;

export const TIMING = {
  facil: { perfect: 0.09, good: 0.18, travel: 2.3, lanes: 3, density: 0.45 },
  normal: { perfect: 0.07, good: 0.14, travel: 1.75, lanes: 3, density: 0.7 },
  dificil: { perfect: 0.05, good: 0.11, travel: 1.35, lanes: 4, density: 0.9 },
} as const;

/** 8 bars of 8 eighth-notes; returns pitch per eighth (or -1 = rest). */
function phrase(rng: Rng, base: number, density: number): number[] {
  const out: number[] = [];
  let p = base + 2;
  for (let i = 0; i < 16; i++) {
    const strong = i % 2 === 0;
    if (!strong && rng.next() > density * 0.6) {
      out.push(-1);
      continue;
    }
    if (strong && i % 4 === 2 && rng.next() > density + 0.2) {
      out.push(-1);
      continue;
    }
    const step = rng.pick([-2, -1, -1, 0, 1, 1, 2]);
    p = Math.max(base, Math.min(base + 7, p + step));
    out.push(p);
  }
  // phrases end on a long-ish tonic
  out[14] = base + (rng.next() < 0.5 ? 0 : 2);
  out[15] = -1;
  return out;
}

export function makeSong(songId: string, difficulty: Difficulty): Song {
  const info = SONGS.find((s) => s.id === songId) ?? SONGS[0];
  const cfg = TIMING[difficulty];
  const rng = new Rng(info.seed);
  const eighth = 60 / info.bpm / 2;
  const a = phrase(rng, info.base, cfg.density);
  const a2 = a.slice(0, 12).concat(phrase(rng, info.base, cfg.density).slice(12));
  const bPart = phrase(rng, Math.min(4, info.base + 2), cfg.density);
  const form = [a, a2, bPart, a, a2, bPart, a, a2];
  const notes: Note[] = [];
  const beats: Beat[] = [];
  let idx = 0;
  let lastT = -1;
  const minGap = difficulty === 'facil' ? eighth * 2 : eighth * 0.99;
  for (const ph of form) {
    for (const p of ph) {
      const t = LEAD_IN + idx * eighth;
      if (p >= 0 && t - lastT >= minGap) {
        // higher notes → lanes to the right (feels like a keyboard)
        const lane = Math.min(cfg.lanes - 1, Math.floor(((p - info.base) / 8) * cfg.lanes));
        notes.push({ t, lane, pitch: Math.min(11, p), judged: 0 });
        lastT = t;
      }
      if (idx % 8 === 0 || idx % 8 === 5) beats.push({ t, kind: 'kick' });
      if (idx % 8 === 4) beats.push({ t, kind: 'snare' });
      if (idx % 2 === 1) beats.push({ t, kind: 'hat' });
      idx++;
    }
  }
  const end = LEAD_IN + idx * eighth + 1.5;
  return { info, lanes: cfg.lanes, notes, beats, travel: cfg.travel, end };
}

export type Judgment = 'perfect' | 'good' | 'miss';

export interface RitmoScore {
  score: number;
  combo: number;
  bestCombo: number;
  perfect: number;
  good: number;
  miss: number;
}

export const newScore = (): RitmoScore => ({ score: 0, combo: 0, bestCombo: 0, perfect: 0, good: 0, miss: 0 });

export const multiplier = (combo: number) => Math.min(3, 1 + Math.floor(combo / 10) * 0.5);

function apply(sc: RitmoScore, j: Judgment) {
  if (j === 'miss') {
    sc.combo = 0;
    sc.miss++;
    return;
  }
  sc.combo++;
  sc.bestCombo = Math.max(sc.bestCombo, sc.combo);
  if (j === 'perfect') sc.perfect++;
  else sc.good++;
  sc.score += Math.round((j === 'perfect' ? 100 : 50) * multiplier(sc.combo));
}

/** A tap on `lane` at song time `t`. Returns the judged note (or null if nothing was close). Mutates. */
export function judgeTap(song: Song, sc: RitmoScore, lane: number, t: number, difficulty: Difficulty): { note: Note; j: Judgment } | null {
  const w = TIMING[difficulty];
  let best: Note | null = null;
  let bestD = Infinity;
  for (const n of song.notes) {
    if (n.judged || n.lane !== lane) continue;
    const d = Math.abs(n.t - t);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
    if (n.t - t > w.good) break;
  }
  if (!best || bestD > w.good) return null;
  const j: Judgment = bestD <= w.perfect ? 'perfect' : 'good';
  best.judged = j === 'perfect' ? 1 : 2;
  apply(sc, j);
  return { note: best, j };
}

/** Marks notes that passed the window as missed. Returns them. Mutates. */
export function sweepMisses(song: Song, sc: RitmoScore, t: number, difficulty: Difficulty): Note[] {
  const w = TIMING[difficulty].good;
  const out: Note[] = [];
  for (const n of song.notes) {
    if (n.t > t) break;
    if (!n.judged && t - n.t > w) {
      n.judged = 3;
      apply(sc, 'miss');
      out.push(n);
    }
  }
  return out;
}

/** Max possible score (all perfect) for star thresholds. */
export function maxScore(song: Song): number {
  const sc = newScore();
  for (let i = 0; i < song.notes.length; i++) apply(sc, 'perfect');
  return sc.score;
}

export function starsFor(score: number, max: number): number {
  const r = max ? score / max : 0;
  return r >= 0.75 ? 3 : r >= 0.45 ? 2 : r >= 0.2 ? 1 : 0;
}
