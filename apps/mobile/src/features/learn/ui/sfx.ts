/** Native: no audio engine bundled for Aprender (no extra deps); feedback is haptic only. */
export type LearnSfx = 'tap' | 'good' | 'streak' | 'coin' | 'oops' | 'win' | 'level' | 'pop' | 'zap' | 'splash';
export function playLearnSfx(_name: LearnSfx): void {}
