/** Web: a short "bzzz" synthesized with the Web Audio API (no audio files). */
let ctx: AudioContext | null = null;

export function playBuzzSound(): void {
  try {
    if (typeof window === 'undefined') return;
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx ??= new AC();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const t = ctx.currentTime;
    // two low sawtooth pulses with a fast wobble, like an old phone vibrating on a table
    for (const start of [0, 0.32]) {
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(110, t + start);
      lfo.frequency.setValueAtTime(28, t + start);
      lfoGain.gain.setValueAtTime(40, t + start);
      lfo.connect(lfoGain).connect(osc.frequency);
      gain.gain.setValueAtTime(0.0001, t + start);
      gain.gain.exponentialRampToValueAtTime(0.07, t + start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + start + 0.26);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + start);
      lfo.start(t + start);
      osc.stop(t + start + 0.28);
      lfo.stop(t + start + 0.28);
    }
  } catch {
    // sound is a nice-to-have
  }
}
