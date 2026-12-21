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
import { ENGLISH_SETS, englishVocab } from '../content/english';
import { escapeChallenges, pictureRounds, splitPicture } from '../logic/extra';
import { boardAnswer, boardInit, boardNext, boardRoll, cookDone, cookInit, cookTap, petProgress, petStage, snailAnswer, snailInit, towersInit, towersTurn } from '../logic/race';
import { fillAsQuiz, matchAsQuiz, pickRun, quizPoolPlus, runInit, runReducer, runStars } from '../logic/run';
import { COINS_CLP, fewestCoins, gradeOf, shopLevel, shopRounds, sum } from '../logic/shop';
import { defaultPace, PACES, scaledTimer } from '../pace';
import { NEW_GAMES } from '../games';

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
  const pool = quizPool(pack, 9);
  let s = adventureInit(pool, 9);
  ok(s.stages.at(-1)!.hp >= 10 && s.stages[0]!.hp >= 3, 'monsters are tougher (boss 10 HP)');
  ok(s.pool.every((q, i) => i === 0 || s.pool[i - 1]!.difficulty <= q.difficulty), 'questions go from easy to hard');
  s = adventureReducer(s, { type: 'enter' });
  s = adventureReducer(s, { type: 'answer', choice: s.current!.answer });
  s = adventureReducer(s, { type: 'continue' });
  const before = s.monsterHp;
  const wrong = (s.current!.answer + 1) % s.current!.options.length;
  s = adventureReducer(s, { type: 'answer', choice: wrong });
  ok(s.healed && s.monsterHp === before + 1 && s.hearts === 4, 'a wrong answer lets the monster heal');
  ok(s.asked.length === 2, 'asked questions are tracked');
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
ok(Object.keys(GAMES).length === 20, 'twenty games');
ok(wordPool(getBuiltinPack('builtin:ingles:animals:3')!).length >= 8 && orderPool(getBuiltinPack('builtin:lenguaje:silabas:2')!).length >= 5, 'word/order pools');
ok(availableGames(getBuiltinPack('builtin:lenguaje:cuento-queque:4')!).includes('detective'), 'story packs offer Detective');

// ---------- 5) new character games ----------
{
  // fill / match as multiple choice: right answer present, options distinct, answer accepted
  let n = 0;
  for (const id of ids) {
    const p = getBuiltinPack(id)!;
    for (const it of [...fillAsQuiz(p, 7), ...matchAsQuiz(p, 7)]) {
      n++;
      ok(it.answer >= 0 && it.answer < it.options.length && new Set(it.options).size === it.options.length && it.options.length >= 3, `${id} plus-quiz ${it.id}: ${JSON.stringify(it.options)}`);
      const q = p.questions.find((x) => x.id === it.id);
      if (q?.type === 'fill') ok(answersMatch(it.options[it.answer]!, q.answer as string[]), `${id} fill-as-mc answer ${it.id}`);
      if (q?.type === 'fill') ok(it.options.filter((o) => answersMatch(o, q.answer as string[])).length === 1, `${id} fill-as-mc has 2 right answers ${it.id}`);
    }
    // every built-in pack offers several of the new games
    const games = availableGames(p);
    ok(games.filter((g) => NEW_GAMES.includes(g)).length >= 3, `${id}: few new games (${games.join(',')})`);
    if (p.subject === 'matematicas') ok(games.includes('shop'), `${id}: math pack without La tiendita`);
    if (p.subject === 'ingles') ok(games.includes('picture'), `${id}: english pack without Mira y escucha`);
  }
  console.log(`plus-quiz: ${n} fill/match items checked`);
  ok(Object.keys(GAMES).every((g) => /^[a-z0-9_-]{1,30}$/.test(g)), 'game ids must match the API pattern');
  ok(NEW_GAMES.length >= 8, 'at least 8 new games');
}
{
  const items = pickRun(pack, 11, 6);
  ok(items.length === 6 && items.every((q) => q.options.length <= 4), 'pickRun size / max options');
  let s = runInit(items);
  for (const q of items) {
    s = runReducer(s, { type: 'answer', choice: q.answer });
    s = runReducer(s, { type: 'next' });
  }
  ok(s.phase === 'done' && s.firstTry === 6 && s.best === 6 && runStars(s) === 3 && s.coins >= 6 && s.missed.length === 0, 'run perfect');
  const mcItem = items.find((q) => q.options.length >= 3)!;
  let r = runInit([mcItem]);
  const wrong = (mcItem.answer + 1) % mcItem.options.length;
  r = runReducer(r, { type: 'answer', choice: wrong }, { retry: true });
  ok(r.phase === 'retry' && r.missed.length === 1 && r.removed.includes(wrong), 'run retry after a wrong try');
  r = runReducer(r, { type: 'answer', choice: wrong }, { retry: true });
  ok(r.phase === 'retry', 'removed option cannot be chosen again');
  r = runReducer(r, { type: 'answer', choice: mcItem.answer }, { retry: true });
  ok(r.phase === 'right' && r.firstTry === 0 && r.correct === 1 && r.lastCoins === 0, 'run right on second try: no first-try credit');
  let r2 = runReducer(runInit([mcItem]), { type: 'answer', choice: wrong });
  ok(r2.phase === 'wrong', 'run without retry reveals');
  r2 = runReducer(r2, { type: 'next' });
  ok(r2.phase === 'done', 'run ends');
}
{
  // shop: money math re-checked
  let rounds = 0;
  for (let g = 1; g <= 6; g++) {
    const lv = shopLevel(g);
    ok(lv.coins.every((c) => (COINS_CLP as readonly number[]).includes(c)), `shop ${g}: unknown denomination`);
    for (const seed of [1, 2, 3, 99, 2024]) {
      for (const r of shopRounds(g, seed, 9)) {
        rounds++;
        ok(r.items.every((it) => it.price > 0 && it.price % lv.step === 0), `shop ${g}: price step ${JSON.stringify(r.items)}`);
        if (r.kind === 'total') {
          const total = r.items[0]!.price + r.items[1]!.price;
          ok(r.options[r.answer] === total && new Set(r.options).size === r.options.length && r.options.every((o) => o > 0), `shop total ${g}/${seed}`);
        } else if (r.kind === 'change') {
          ok(r.change === r.paid - r.items[0]!.price && r.change > 0, `shop change ${g}/${seed}`);
          const coins = fewestCoins(r.change, r.coins);
          ok(coins.length > 0 && sum(coins) === r.change, `shop change not payable ${r.change} with ${r.coins}`);
        } else {
          ok(r.answer === r.have >= r.items[0]!.price + r.items[1]!.price && r.have > 0, `shop afford ${g}/${seed}`);
        }
      }
    }
  }
  ok(gradeOf({ grade: '2° básico' }) === 2 && gradeOf({ grade: null }) === 3 && gradeOf({ grade: '1° medio' }) === 6, 'gradeOf');
  console.log(`shop: ${rounds} money rounds verified`);
}
{
  // snails: perfect kid always beats the CPU; friend mode alternates turns
  for (const seed of [1, 5, 77, 1234]) {
    let s = snailInit('cpu', seed, 8);
    let guard = 0;
    while (s.winner === null && guard++ < 50) s = snailAnswer(s, true, PACES.fast.cpuSkill);
    ok(s.winner === 0, `snails perfect run seed ${seed}`);
    const a = snailAnswer(snailInit('cpu', seed), false, 0.5);
    const b = snailAnswer(snailInit('cpu', seed), false, 0.5);
    ok(JSON.stringify(a) === JSON.stringify(b), 'snails deterministic');
  }
  let f = snailInit('friend', 3);
  f = snailAnswer(f, true, 0.5);
  ok(f.turn === 1 && f.pos[0] === 1 && f.pos[1] === 0, 'snails friend turn');
  // board: always finishes, nobody goes backwards
  for (const players of [2, 3, 4]) {
    let b = boardInit(players, 42 + players);
    let guard = 0;
    let back = false;
    while (b.winner === null && guard++ < 400) {
      const before = b.pos.slice();
      b = boardRoll(b);
      b = boardAnswer(b, guard % 3 !== 0);
      if (b.pos.some((p, i) => p < before[i]!)) back = true;
      b = boardNext(b);
    }
    ok(b.winner !== null && !back && b.squares[0] === 'start' && b.squares.at(-1) === 'goal', `board ${players} players`);
  }
  // towers
  let t = towersInit(10);
  for (let i = 0; i < 10; i++) t = towersTurn(t, true);
  ok(t.shields === 3 && t.towers === 5 && t.friends >= 8, `towers all right (${JSON.stringify(t)})`);
  let t2 = towersInit(10);
  for (let i = 0; i < 12; i++) t2 = towersTurn(t2, false);
  ok(t2.shields === 0 && t2.towers === 0, 'towers all wrong: shields bottom at 0');
  // cooking
  let c = cookInit(['a', 'b', 'c']);
  c = cookTap(c, 'b');
  ok(c.mistakes === 1 && c.done === 0, 'cook wrong step bounces');
  for (const x of ['a', 'b', 'c']) c = cookTap(c, x);
  ok(cookDone(c) && c.mistakes === 1, 'cook done');
  // pet
  ok(petStage(0) === 0 && petStage(15) === 1 && petStage(49) === 1 && petStage(50) === 2 && petStage(500) === 3 && petProgress(500) === 1 && petProgress(30) > 0 && petProgress(30) < 1, 'pet stages');
  // escape
  const story = getBuiltinPack('builtin:lenguaje:cuento-queque:4')!;
  const ch = escapeChallenges(story, 5);
  ok(ch.length === 5 && ch.some((x) => x.kind === 'order'), 'escape: 5 locks with an order lock');
  ok(escapeChallenges(getBuiltinPack('builtin:matematicas:' + MATH_TOPICS[0]!.id + ':3') ?? story, 1).length === 5, 'escape: math pack');
  // picture-word
  ok(splitPicture('🐶 perro').pic === '🐶' && splitPicture('🐶 perro').es === 'perro' && splitPicture('perro').pic === null, 'splitPicture');
  for (const set of ENGLISH_SETS) {
    const vocab = englishVocab(set);
    ok(vocab.every((v) => splitPicture(v.meaning).pic), `english ${set.id}: a word without picture`);
    ok(new Set(set.words.map((x) => x.en)).size === set.words.length, `english ${set.id}: duplicate word`);
    for (const seed of [1, 2]) {
      const rs = pictureRounds(vocab, seed, 10, true);
      ok(rs.length === 10 && rs.every((r) => r.answer >= 0 && r.answer < r.options.length && new Set(r.options).size === r.options.length), `picture rounds ${set.id}`);
    }
  }
  // pace
  ok(defaultPace(1) === 'calm' && defaultPace(3) === 'calm' && defaultPace(4) === 'normal' && defaultPace(null) === 'normal', 'default pace by grade');
  ok(scaledTimer(10000, PACES.calm) === null && scaledTimer(10000, PACES.normal)! > 10000 && PACES.calm.memoryPreviewMs >= 3000 && PACES.calm.mismatchMs >= 2000, 'pace timings');
}

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures) process.exit(1);
