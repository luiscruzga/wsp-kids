/**
 * Pure-logic checks for Aprender (not imported by the app).
 *   cd apps/mobile && npx tsx src/features/learn/__checks__/checks.ts
 */
import type { StudyQuestion } from '@/lib/api-types';
import { allBuiltinIds, builtinCatalog, getBuiltinPack, MIN_QUESTIONS } from '../content/builtin';
import { CIENCIAS_BANK } from '../content/ciencias';
import { HISTORIA_BANK } from '../content/historia';
import { MATH_TOPICS, mathQuestions } from '../content/math';
import { availableGames, GAMES } from '../games';
import { adventureInit, adventureReducer } from '../logic/adventure';
import { duelInit, duelReducer } from '../logic/duel';
import { dueCards, flashcardsFor, grade as gradeCard, LEITNER_EMPTY } from '../logic/leitner';
import { memoryDone, memoryInit, memoryReducer } from '../logic/memory';
import { orderPool, pairPool, quizPool, starsFor, wordPool } from '../logic/pool';
import { hangmanGuess, hangmanInit, hangmanSolved, makeTiles } from '../logic/tiles';
import { triviaInit, triviaReducer } from '../logic/trivia';
import { createRoundQueue, isCorrect, scoreAnswer, toPublicRound } from '../multiplayer';
import { answersMatch, normalizeAnswer } from '../text';

let failures = 0;
let checks = 0;
function ok(cond: unknown, msg: string) {
  checks++;
  if (!cond) {
    failures++;
    console.error('✗', msg);
  }
}

// ---------- tiny exact evaluator: numbers (1.234 / 0,5 / 3/4), + − × ÷, precedence ----------
type Rat = [number, number];
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : Math.abs(a));
const norm = ([n, d]: Rat): Rat => {
  const g = gcd(n, d) || 1;
  return d < 0 ? [-n / g, -d / g] : [n / g, d / g];
};
function parseNum(tok: string): Rat | null {
  const t = tok.replace(/^\$/, '').trim();
  let m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return norm([Number(m[1]), Number(m[2])]);
  m = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?$/.exec(t);
  if (!m) return null;
  const int = Number(m[1]!.replace(/\./g, ''));
  if (!m[2]) return [int, 1];
  const den = 10 ** m[2].length;
  return norm([int * den + Number(m[2]), den]);
}
function evalExpr(expr: string): Rat | null {
  const toks = expr.trim().split(/\s+/);
  if (toks.length % 2 === 0) return null;
  const nums: Rat[] = [];
  const ops: string[] = [];
  for (let i = 0; i < toks.length; i++) {
    if (i % 2 === 0) {
      const n = parseNum(toks[i]!);
      if (!n) return null;
      nums.push(n);
    } else {
      if (!['+', '−', '-', '×', '÷'].includes(toks[i]!)) return null;
      ops.push(toks[i]!);
    }
  }
  // × ÷ first
  const n2: Rat[] = [nums[0]!];
  const o2: string[] = [];
  ops.forEach((op, i) => {
    const b = nums[i + 1]!;
    if (op === '×' || op === '÷') {
      const a = n2.pop()!;
      n2.push(norm(op === '×' ? [a[0] * b[0], a[1] * b[1]] : [a[0] * b[1], a[1] * b[0]]));
    } else {
      n2.push(b);
      o2.push(op);
    }
  });
  let acc = n2[0]!;
  o2.forEach((op, i) => {
    const b = n2[i + 1]!;
    acc = norm(op === '+' ? [acc[0] * b[1] + b[0] * acc[1], acc[1] * b[1]] : [acc[0] * b[1] - b[0] * acc[1], acc[1] * b[1]]);
  });
  return acc;
}
const eq = (a: Rat, b: Rat) => a[0] * b[1] === b[0] * a[1];
/** "7 × 8 = 56" -> lhs, rhs strings; null if the explanation isn't a plain equation */
function splitEquation(ex: string): [string, string] | null {
  const m = /^([\d.,/$ +−×÷-]+?)\s*=\s*([\d.,/$]+)$/.exec(ex.trim());
  return m ? [m[1]!, m[2]!] : null;
}
const numberIn = (s: string) => {
  const m = /\$?(\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?(?:\/\d+)?/.exec(s);
  return m ? parseNum(m[0]) : null;
};

// ---------- 1) math generator answers ----------
let verified = 0;
let timeChecks = 0;
for (const t of MATH_TOPICS) {
  for (let g = t.minGrade; g <= 6; g++) {
    for (const seed of [1, 42, 999, 123456]) {
      const qs = mathQuestions(t.id, g, seed, 40);
      ok(qs.length >= 15, `math ${t.id} ${g}° seed ${seed}: only ${qs.length} questions`);
      for (const q of qs) {
        const ex = q.explanation ?? '';
        const right = q.type === 'mc' ? q.options![q.answer as number] : q.type === 'fill' ? (q.answer as string[])[0] : null;
        if (q.type === 'mc') ok(new Set(q.options).size === q.options!.length, `duplicate options: ${q.prompt} ${JSON.stringify(q.options)}`);
        // times "08:15 + 30 min = 08:45"
        const tm = /^(\d\d):(\d\d) \+ (\d+) min = (\d\d):(\d\d)$/.exec(ex);
        if (tm) {
          const total = Number(tm[1]) * 60 + Number(tm[2]) + Number(tm[3]);
          ok(total === Number(tm[4]) * 60 + Number(tm[5]) && right === `${tm[4]}:${tm[5]}`, `time: ${q.prompt} -> ${right}`);
          timeChecks++;
          continue;
        }
        if (q.type === 'order') {
          const vals = q.options!.map((o) => parseNum(o)!);
          ok(vals.every((v, i) => i === 0 || v[0] / v[1] > vals[i - 1]![0] / vals[i - 1]![1]), `order not ascending: ${q.options}`);
          verified++;
          continue;
        }
        if (/^El (mayor|menor) es/.test(ex) && q.type === 'mc') {
          const want = /mayor/.test(ex) ? 1 : -1;
          const vals = q.options!.map((o) => numberIn(o)).filter(Boolean) as Rat[];
          const best = vals.reduce((a, b) => (want * (b[0] / b[1] - a[0] / a[1]) > 0 ? b : a));
          if (/fracción/.test(q.prompt) || /^¿Cuál es el número/.test(q.prompt)) {
            ok(right !== 'Son iguales' && eq(numberIn(right!)!, best), `compare: ${q.prompt} -> ${right}`);
            verified++;
          }
          continue;
        }
        const parts = splitEquation(ex);
        if (!parts) continue;
        const lhs = evalExpr(parts[0]);
        const rhs = parseNum(parts[1]);
        ok(lhs && rhs && eq(lhs, rhs), `equation false: "${ex}" (${q.prompt})`);
        if (q.type === 'tf') {
          const shown = /= (\S+)$/.exec(q.prompt)?.[1];
          const shownVal = shown ? parseNum(shown) : null;
          ok(shownVal && lhs && (q.answer === eq(lhs, shownVal)), `tf wrong: ${q.prompt} answer=${q.answer} (${ex})`);
        } else if (right != null && rhs) {
          const r = parseNum(right.replace(/ cm²?$/, '')) ?? numberIn(right);
          ok(r && eq(r, rhs), `answer mismatch: ${q.prompt} -> "${right}" but ${ex}`);
        }
        verified++;
      }
    }
  }
}
console.log(`math: ${verified} computed answers verified, ${timeChecks} clock sums verified`);

// ---------- 2) every built-in question is well-formed; no duplicate ids ----------
function validQuestion(q: StudyQuestion): string | null {
  if (!q.id || !q.prompt?.trim()) return 'missing id/prompt';
  switch (q.type) {
    case 'mc':
      if (!q.options || q.options.length < 2 || q.options.length > 4) return 'mc needs 2–4 options';
      if (typeof q.answer !== 'number' || q.answer < 0 || q.answer >= q.options.length) return 'mc answer index out of range';
      if (new Set(q.options).size !== q.options.length) return 'mc duplicate options';
      return null;
    case 'tf':
      return typeof q.answer === 'boolean' ? null : 'tf answer must be boolean';
    case 'fill':
      return Array.isArray(q.answer) && q.answer.length > 0 && q.answer.every((a) => typeof a === 'string' && a.trim()) ? null : 'fill answers';
    case 'order':
      return q.options && q.options.length >= 2 ? null : 'order needs 2+ items';
    case 'match':
      return q.pairs && q.pairs.length >= 2 ? null : 'match needs 2+ pairs';
  }
}

const ids = allBuiltinIds().filter((id) => (getBuiltinPack(id)?.questionCount ?? 0) >= MIN_QUESTIONS);
ok(new Set(ids).size === ids.length, 'duplicate built-in pack ids');
const sizes: Record<string, Record<number, number>> = {};
for (const id of ids) {
  const pack = getBuiltinPack(id);
  ok(pack, `pack ${id} not found`);
  if (!pack) continue;
  const qIds = new Set<string>();
  for (const q of pack.questions) {
    const err = validQuestion(q);
    ok(!err, `${id} ${q.id}: ${err} — ${q.prompt}`);
    ok(!qIds.has(q.id), `${id}: duplicate question id ${q.id}`);
    qIds.add(q.id);
  }
  ok(pack.questionCount === pack.questions.length, `${id}: questionCount`);
  ok(availableGames(pack).length >= 3, `${id}: only ${availableGames(pack).join(',')} games`);
  const g = Number(id.split(':')[3]);
  sizes[pack.subject] ??= {};
  sizes[pack.subject]![g] = (sizes[pack.subject]![g] ?? 0) + pack.questions.length;
}
ok(HISTORIA_BANK.length >= 60, `historia bank has ${HISTORIA_BANK.length} (< 60)`);
ok(CIENCIAS_BANK.length >= 60, `ciencias bank has ${CIENCIAS_BANK.length} (< 60)`);
console.log(`banks: historia ${HISTORIA_BANK.length}, ciencias ${CIENCIAS_BANK.length}`);
console.log('questions per subject and grade (all built-in packs of that grade):');
for (const [s, byG] of Object.entries(sizes)) console.log(`  ${s.padEnd(12)} ${Object.entries(byG).map(([g, n]) => `${g}°:${n}`).join('  ')}`);
for (let g = 1; g <= 6; g++) console.log(`  packs ${g}°: ${builtinCatalog(g).length}`);

// ---------- 3) round queue determinism ----------
const pack = getBuiltinPack('builtin:historia:geografia:4')!;
const a = createRoundQueue(pack, 777, 10);
const b = createRoundQueue(pack, 777, 10);
const c = createRoundQueue(pack, 778, 10);
ok(JSON.stringify(a) === JSON.stringify(b), 'round queue not deterministic for the same seed');
ok(JSON.stringify(a) !== JSON.stringify(c), 'round queue identical for different seeds');
ok(a.length === 10 && new Set(a.map((r) => r.id)).size === 10, 'round queue should have 10 distinct rounds');
ok(!('answer' in toPublicRound(a[0]!)), 'public round leaks the answer');
ok(a.every((r) => r.answer >= 0 && r.answer < r.options.length), 'round answer out of range');
const s1 = scoreAnswer(a[0]!, a[0]!.answer, 0);
const s2 = scoreAnswer(a[0]!, a[0]!.answer, a[0]!.timeLimitMs);
const s3 = scoreAnswer(a[0]!, (a[0]!.answer + 1) % a[0]!.options.length, 10);
ok(s1.correct && s1.points === 200 && s2.points === 100 && !s3.correct && s3.points === 0, 'scoreAnswer points');
ok(isCorrect({ id: 'x', type: 'fill', prompt: '', answer: ['árbol'], difficulty: 1 }, 'ARBOL'), 'fill accepts no accents/case');
ok(isCorrect({ id: 'x', type: 'order', prompt: '', options: ['a', 'b'], difficulty: 1 }, ['a', 'b']), 'order correct');
ok(answersMatch(' 1.000 ', ['1000']) && normalizeAnswer('¡Hola!') === 'hola', 'normalize');

// ---------- 4) game reducers ----------
{
  const pool = quizPool(pack, 3).slice(0, 5);
  let s = triviaInit(pool, 3);
  for (const q of pool) {
    s = triviaReducer(s, { type: 'answer', choice: q.answer, ms: 1000 });
    s = triviaReducer(s, { type: 'next' });
  }
  ok(s.phase === 'done' && s.correct === 5 && s.maxCombo === 5 && s.score > 500, 'trivia perfect run');
  let t = triviaInit(pool, 2);
  t = triviaReducer(t, { type: 'timeout' });
  t = triviaReducer(t, { type: 'next' });
  t = triviaReducer(t, { type: 'answer', choice: (pool[1]!.answer + 1) % pool[1]!.options.length, ms: 0 });
  t = triviaReducer(t, { type: 'next' });
  ok(t.phase === 'done' && t.lives === 0 && t.missed.length === 2, 'trivia game over by lives');
}
{
  let s = adventureInit(quizPool(pack, 5), 5);
  let guard = 0;
  while (s.phase !== 'won' && s.phase !== 'lost' && guard++ < 500) {
    if (s.phase === 'map') s = adventureReducer(s, { type: 'enter' });
    else if (s.phase === 'battle') s = adventureReducer(s, { type: 'answer', choice: s.current!.answer });
    else s = adventureReducer(s, { type: 'continue' });
  }
  ok(s.phase === 'won' && s.hearts === 5 && s.coins > 0 && s.stages.length >= 5 && s.stages.length <= 8 && s.stages.at(-1)!.boss, 'adventure perfect run wins');
}
{
  const pairs = pairPool(getBuiltinPack('builtin:ingles:animals:3')!);
  let s = memoryInit(pairs, 9, 6);
  for (const pid of [...new Set(s.cards.map((c) => c.pairId))]) {
    const [i, j] = s.cards.map((c, k) => (c.pairId === pid ? k : -1)).filter((k) => k >= 0);
    s = memoryReducer(s, { type: 'flip', index: i! });
    s = memoryReducer(s, { type: 'flip', index: j! });
  }
  ok(memoryDone(s) && s.moves === 6, 'memory perfect run');
}
{
  const items = quizPool(pack, 1).slice(0, 2);
  let s = duelInit(items);
  s = duelReducer(s, { type: 'buzz', player: 1, choice: (items[0]!.answer + 1) % items[0]!.options.length });
  s = duelReducer(s, { type: 'buzz', player: 1, choice: items[0]!.answer });
  s = duelReducer(s, { type: 'buzz', player: 0, choice: items[0]!.answer });
  ok(s.scores[0] === 1 && s.scores[1] === 0 && s.phase === 'reveal', 'duel: locked player cannot buzz again');
}
{
  const cards = flashcardsFor(pack);
  let d = LEITNER_EMPTY;
  const first = dueCards(cards, d, 5, 1);
  ok(first.length === 5, 'leitner first session');
  for (const c of first) d = gradeCard(d, c.id, true);
  d = { ...d, session: 1 };
  const second = dueCards(cards, d, 5, 1);
  ok(second.every((c) => !first.some((f) => f.id === c.id)), 'known cards (box 2) skip an odd session');
}
{
  const { answer, tiles } = makeTiles('Niño', 3, 3);
  ok(answer.join('') === 'NIÑO' && tiles.length === 7, 'tiles keep Ñ');
  let r = hangmanInit('Sol');
  for (const ch of ['S', 'O', 'L']) r = hangmanGuess(r, ch);
  ok(hangmanSolved(r) && r.wrong === 0, 'hangman solve');
}
ok(starsFor(9, 10) === 3 && starsFor(7, 10) === 2 && starsFor(4, 10) === 1 && starsFor(1, 10) === 0, 'stars');
ok(Object.keys(GAMES).length === 9, 'nine games');
ok(wordPool(getBuiltinPack('builtin:ingles:animals:3')!).length >= 8 && orderPool(getBuiltinPack('builtin:lenguaje:silabas:2')!).length >= 5, 'word/order pools');
ok(availableGames(getBuiltinPack('builtin:lenguaje:cuento-queque:4')!).includes('detective'), 'story packs offer Detective');

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
