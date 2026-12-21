/** Native: no speech module is installed (expo-speech is not a dependency), so read-aloud is off. */
export const canSpeak = false;
export function speak(_text: string, _lang: 'es-CL' | 'en-US' = 'es-CL'): void {}
export function stopSpeaking(): void {}
