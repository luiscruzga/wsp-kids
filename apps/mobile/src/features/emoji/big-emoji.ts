import { ANIMATED } from '@/features/rooms/IconPicker';
import { notoGif } from '@/features/rooms/RoomIcon';

/** Verified Google Noto animated emoji codepoints (same list as the room icon picker). */
export const ANIMATED_CODEPOINTS: readonly string[] = ANIMATED;
const ANIMATED_SET = new Set(ANIMATED);

export const emojiFromCodepoint = (cp: string) => String.fromCodePoint(...cp.split('_').map((h) => parseInt(h, 16)));

const codepointOf = (emoji: string) =>
  [...emoji]
    .map((ch) => ch.codePointAt(0)!.toString(16))
    .filter((h) => h !== 'fe0f')
    .join('_');

/** Animated GIF URL for a single emoji when Noto has a verified animation for it. */
export function animatedEmojiUrl(emoji: string): string | null {
  const cp = codepointOf(emoji);
  return ANIMATED_SET.has(cp) ? notoGif(cp) : null;
}

const ONLY_EMOJI = /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\p{Regional_Indicator}|[\u200d\ufe0f\u20e3#*0-9])+$/u;
const ONE_EMOJI = /\p{Regional_Indicator}{2}|[#*0-9]\ufe0f?\u20e3|\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?(?:\u200d\p{Extended_Pictographic}\ufe0f?\p{Emoji_Modifier}?)*/gu;

/** 1–3 emoji and nothing else → how many (big emoji message); otherwise 0. */
export function bigEmojiCount(text: string): number {
  const t = text.replace(/\s+/g, '');
  if (!t || t.length > 40 || /^[#*0-9]+$/.test(t) || !ONLY_EMOJI.test(t)) return 0;
  const n = t.match(ONE_EMOJI)?.length ?? 0;
  return n >= 1 && n <= 3 ? n : 0;
}
