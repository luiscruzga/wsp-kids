/**
 * "Velocidad" for the learning games: how much time a kid gets to read, answer and look.
 * Per kid (keyed by user id) and stored on the device. Pure helpers + a small React hook.
 * Rule of thumb: nobody is ever punished for reading slowly. Tranquilo removes the answer
 * timers, Normal is generous and Rápido is for kids who want the challenge.
 */

export type PaceId = 'calm' | 'normal' | 'fast';

export interface Pace {
  id: PaceId;
  /** multiplier for answer timers; null = no timer at all */
  timerScale: number | null;
  /** multiplier for timers that can't be removed (2-player buzzers) */
  hardTimerScale: number;
  /** Memorice: all cards face up at the start (ms) */
  memoryPreviewMs: number;
  /** Memorice: how long a wrong pair stays visible (ms) */
  mismatchMs: number;
  /** wait after a right answer before the next question (ms) */
  advanceMs: number;
  /** time to read the question before things start moving (ms) */
  readMs: number;
  /** speed of moving things (fish, gates, asteroids): 1 = base */
  motion: number;
  /** CPU opponent: chance to move each turn */
  cpuSkill: number;
}

export const PACES: Record<PaceId, Pace> = {
  calm: { id: 'calm', timerScale: null, hardTimerScale: 2, memoryPreviewMs: 5000, mismatchMs: 2200, advanceMs: 1700, readMs: 3500, motion: 0.55, cpuSkill: 0.45 },
  normal: { id: 'normal', timerScale: 1.5, hardTimerScale: 1.5, memoryPreviewMs: 3500, mismatchMs: 1700, advanceMs: 1300, readMs: 2000, motion: 0.8, cpuSkill: 0.55 },
  fast: { id: 'fast', timerScale: 1, hardTimerScale: 1, memoryPreviewMs: 2000, mismatchMs: 1100, advanceMs: 900, readMs: 900, motion: 1, cpuSkill: 0.65 },
};

export const PACE_OPTIONS: { value: PaceId; label: string; emoji: string; blurb: string }[] = [
  { value: 'calm', label: 'Tranquilo', emoji: '🐢', blurb: 'Sin reloj, con tiempo para leer' },
  { value: 'normal', label: 'Normal', emoji: '🙂', blurb: 'Con reloj, pero con harto tiempo' },
  { value: 'fast', label: 'Rápido', emoji: '⚡', blurb: 'Para los que quieren un desafío' },
];

/** Tranquilo for 1°–3° básico, Normal from 4°. */
export function defaultPace(grade: number | null | undefined): PaceId {
  return grade != null && grade <= 3 ? 'calm' : 'normal';
}

export function isPaceId(x: unknown): x is PaceId {
  return x === 'calm' || x === 'normal' || x === 'fast';
}

/** Scales an answer timer. null = untimed (Tranquilo). */
export function scaledTimer(baseMs: number, pace: Pace): number | null {
  return pace.timerScale == null ? null : Math.round(baseMs * pace.timerScale);
}

