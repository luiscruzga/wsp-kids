/**
 * Funny critter voices for "Batalla de Bichos": the device's own text-to-speech (expo-speech;
 * the browser's speechSynthesis on web) with a high, quick pitch per team. No audio files, no network.
 * Respects the arcade sound toggle and never throws (voices are a bonus).
 */
import * as Speech from 'expo-speech';

import { getSettings } from '../../store';

const PITCH = [1.7, 1.25, 1.95, 0.85];
const RATE = [1.08, 1.0, 1.15, 0.95];

let lastAt = 0;

export function sayFunny(text: string, team: number, enabled: boolean) {
  if (!enabled || !getSettings().sound) return;
  const now = Date.now();
  // Don't pile up lines: a new one cuts the previous only if it has played a bit.
  if (now - lastAt < 450) return;
  lastAt = now;
  try {
    Speech.stop();
    Speech.speak(text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '').trim(), {
      language: 'es-CL',
      pitch: PITCH[team % PITCH.length],
      rate: RATE[team % RATE.length],
    });
  } catch {
    /* optional */
  }
}

export function hush() {
  try {
    Speech.stop();
  } catch {
    /* optional */
  }
}
