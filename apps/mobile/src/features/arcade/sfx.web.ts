/** Web: tiny synthesized blips with the Web Audio API (no audio files, works offline). */
export type SfxName = 'tap' | 'good' | 'bad' | 'win' | 'bump';

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'square', vol = 0.06) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playSfx(name: SfxName): void {
  try {
    switch (name) {
      case 'tap':
        tone(660, 0, 0.05, 'triangle', 0.05);
        break;
      case 'good':
        tone(784, 0, 0.08, 'triangle');
        tone(1046, 0.07, 0.12, 'triangle');
        break;
      case 'bad':
        tone(220, 0, 0.16, 'sawtooth', 0.04);
        break;
      case 'bump':
        tone(140, 0, 0.09, 'square', 0.05);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((f, i) => tone(f, i * 0.1, 0.16, 'triangle', 0.06));
        break;
    }
  } catch {
    // audio is a nice-to-have
  }
}
