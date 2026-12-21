/** Pure helpers for Escape room and Mira y escucha (no React). */
import type { StudyPack, StudyVocab } from '@/lib/api-types';
import { Rng } from '../rng';
import { orderPool, vocabId, type OrderItem, type QuizItem } from './pool';
import { pickRun } from './run';

export const ESCAPE_LOCKS = 5;

export type Challenge = { kind: 'quiz'; item: QuizItem } | { kind: 'order'; item: OrderItem };

export function escapeChallenges(pack: Pick<StudyPack, 'questions' | 'vocabulary'>, seed: number, missed: string[] = []): Challenge[] {
  const rng = new Rng(seed ^ 0xe5c);
  const quiz = pickRun(pack, seed, ESCAPE_LOCKS, { missed });
  const orders = rng.shuffle(orderPool(pack).filter((o) => o.items.length <= 6));
  const real = orders.filter((o) => !o.letters);
  const order = real[0] ?? orders[0];
  const out: Challenge[] = quiz.map((item) => ({ kind: 'quiz', item }));
  // lock 3 is an ordering puzzle when the pack has one
  if (order && out.length >= 3) out.splice(2, 1, { kind: 'order', item: order });
  else if (order && out.length < ESCAPE_LOCKS) out.push({ kind: 'order', item: order });
  return out.slice(0, ESCAPE_LOCKS);
}


const EMOJI_RE = /^(\p{Extended_Pictographic}|\p{Regional_Indicator}|[0-9]\uFE0F?\u20E3|[\u2B1B\u2B1C]|\d{1,3}(?=\s))[\uFE0F\u200D\p{Extended_Pictographic}\p{Regional_Indicator}]*\s+/u;

/** "🐶 perro" -> { pic: '🐶', es: 'perro' }; plain meanings have no picture. */
export function splitPicture(meaning: string): { pic: string | null; es: string } {
  const m = EMOJI_RE.exec(meaning);
  if (!m) return { pic: null, es: meaning };
  return { pic: m[0].trim(), es: meaning.slice(m[0].length).trim() || meaning };
}

export type PictureRound = QuizItem & { mode: 'see' | 'listen'; pic: string | null; word: string; es: string };

export function pictureRounds(vocab: StudyVocab[], seed: number, n: number, listen: boolean, missed: string[] = []): PictureRound[] {
  const rng = new Rng(seed ^ 0x9a1);
  const raw = vocab.map((v) => ({ v, ...splitPicture(v.meaning) })).filter((x) => x.v.term.trim());
  // a picture shared by several words (📅 for every weekday) can't be the question: use the Spanish word
  const count = new Map<string, number>();
  raw.forEach((x) => x.pic && count.set(x.pic, (count.get(x.pic) ?? 0) + 1));
  const list = raw.map((x) => (x.pic && count.get(x.pic)! > 1 ? { ...x, pic: null } : x));
  if (list.length < 4) return [];
  const miss = new Set(missed);
  const order = [...rng.shuffle(list.filter((x) => miss.has(vocabId(x.v)))), ...rng.shuffle(list.filter((x) => !miss.has(vocabId(x.v))))].slice(0, n);
  return order.map((x, k) => {
    const others = rng.sample(list.filter((o) => o.v.term !== x.v.term && o.es !== x.es), 3);
    const mode: PictureRound['mode'] = listen && k % 2 === 1 ? 'listen' : 'see';
    const pool = [x, ...others];
    const opts = rng.shuffle(pool);
    const options = mode === 'listen' ? opts.map((o) => (o.pic ? `${o.pic} ${o.es}` : o.es)) : opts.map((o) => o.v.term);
    return { id: vocabId(x.v), kind: 'mc', prompt: mode === 'listen' ? `Escucha y elige: ¿qué es "${x.v.term}"?` : x.pic ? `What is this?` : `¿Cómo se dice "${x.es}" en inglés?`, options, answer: opts.indexOf(x), explanation: `${x.pic ?? ''} ${x.v.term} = ${x.es}`.trim(), topic: 'vocabulario', difficulty: 1, mode, pic: x.pic, word: x.v.term, es: x.es };
  });
}

