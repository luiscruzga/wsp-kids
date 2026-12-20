/** Native: no audio engine bundled (no extra deps), feedback is haptic only. */
export type SfxName = 'tap' | 'good' | 'bad' | 'win' | 'bump';
export function playSfx(_name: SfxName): void {}
