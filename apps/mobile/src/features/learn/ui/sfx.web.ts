/** Web: soft synthesized sounds for Aprender (Web Audio API, no files, works offline). Never harsh. */
export type LearnSfx = 'tap' | 'good' | 'streak' | 'coin' | 'oops' | 'win' | 'level' | 'pop' | 'zap' | 'splash';

let ctx: AudioContext | null = null;
function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx ??= new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'triangle', vol = 0.05, slideTo?: number) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + start;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(a.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

export function playLearnSfx(name: LearnSfx): void {
  try {
    switch (name) {
      case 'tap':
        tone(700, 0, 0.05, 'triangle', 0.04);
        break;
      case 'good':
        tone(784, 0, 0.09);
        tone(1175, 0.08, 0.16);
        break;
      case 'streak':
        [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.06, 0.12, 'triangle', 0.045));
        break;
      case 'coin':
        tone(1318, 0, 0.06, 'square', 0.025);
        tone(1760, 0.05, 0.14, 'square', 0.025);
        break;
      case 'oops':
        // gentle "hmm": two soft low notes, no buzzer
        tone(392, 0, 0.12, 'sine', 0.05);
        tone(330, 0.11, 0.18, 'sine', 0.05);
        break;
      case 'pop':
        tone(500, 0, 0.08, 'sine', 0.06, 900);
        break;
      case 'zap':
        tone(1400, 0, 0.14, 'sawtooth', 0.02, 300);
        break;
      case 'splash':
        tone(300, 0, 0.18, 'sine', 0.05, 120);
        tone(900, 0.02, 0.1, 'triangle', 0.02, 1500);
        break;
      case 'level':
        [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.08, 0.2, 'triangle', 0.05));
        break;
      case 'win':
        [523, 659, 784].forEach((f, i) => tone(f, i * 0.12, 0.18, 'triangle', 0.05));
        tone(1046, 0.36, 0.5, 'triangle', 0.06);
        tone(1318, 0.36, 0.5, 'sine', 0.03);
        break;
    }
  } catch {
    // audio is a nice-to-have
  }
}
