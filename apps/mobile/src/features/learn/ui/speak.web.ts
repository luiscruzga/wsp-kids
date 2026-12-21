/** Web: read-aloud with the browser's built-in Speech Synthesis (no deps, no network). */
const synth: SpeechSynthesis | null = typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

export const canSpeak = !!synth;

export function speak(text: string, lang: 'es-CL' | 'en-US' = 'es-CL'): void {
  if (!synth || !text.trim()) return;
  try {
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, ''));
    u.lang = lang;
    u.rate = 0.9;
    const voices = synth.getVoices();
    const short = lang.slice(0, 2);
    u.voice = voices.find((v) => v.lang === lang) ?? voices.find((v) => v.lang.startsWith(short)) ?? null;
    synth.speak(u);
  } catch {
    /* read-aloud is optional */
  }
}

export function stopSpeaking(): void {
  try {
    synth?.cancel();
  } catch {
    /* noop */
  }
}
