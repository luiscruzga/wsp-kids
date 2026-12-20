/**
 * Procedural math questions for 1° a 6° básico (Chilean curriculum, simplified).
 * Every computed question carries its equation in `explanation` ("7 × 8 = 56") so
 * `__checks__` can recompute and verify it independently.
 */
import type { StudyQuestion } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { Rng } from '../rng';
import { difficultyFor, term, type GlossaryItem } from './build';

export type MathTopic = 'sumas' | 'multiplicar' | 'dividir' | 'fracciones' | 'numeros' | 'geometria' | 'reloj' | 'problemas';

export const MATH_TOPICS: { id: MathTopic; title: string; emoji: string; world: string; minGrade: number; maxGrade?: number }[] = [
  { id: 'sumas', title: 'Sumas y restas', emoji: '➕', world: 'La isla de las sumas', minGrade: 1 },
  { id: 'numeros', title: 'Números y valor posicional', emoji: '🔟', world: 'El pueblo de los números', minGrade: 1 },
  { id: 'problemas', title: 'Problemas para pensar', emoji: '🧩', world: 'El mercado de los problemas', minGrade: 1 },
  { id: 'geometria', title: 'Figuras y medidas', emoji: '🔺', world: 'El castillo de las figuras', minGrade: 1 },
  { id: 'reloj', title: 'El reloj y la hora', emoji: '⏰', world: 'La torre del reloj', minGrade: 2 },
  { id: 'multiplicar', title: 'Tablas de multiplicar', emoji: '✖️', world: 'La selva de las tablas', minGrade: 2 },
  { id: 'dividir', title: 'Divisiones', emoji: '➗', world: 'El río de las divisiones', minGrade: 3 },
  { id: 'fracciones', title: 'Fracciones y decimales', emoji: '🍕', world: 'La pizzería de las fracciones', minGrade: 3 },
];

const NAMES = ['Sofía', 'Benjamín', 'Martina', 'Agustín', 'Isidora', 'Vicente', 'Josefa', 'Tomás', 'Florencia', 'Mateo', 'Antonella', 'Joaquín', 'Emilia', 'Lucas', 'Catalina', 'Maximiliano', 'Amanda', 'Gaspar'];
const THINGS: { w: string; f: boolean }[] = [
  { w: 'láminas', f: true },
  { w: 'bolitas', f: true },
  { w: 'lápices', f: false },
  { w: 'galletas', f: true },
  { w: 'manzanas', f: true },
  { w: 'stickers', f: false },
  { w: 'libros', f: false },
  { w: 'flores', f: true },
  { w: 'empanadas', f: true },
  { w: 'globos', f: false },
  { w: 'dulces', f: false },
  { w: 'autitos', f: false },
  { w: 'conchitas', f: true },
  { w: 'frutillas', f: true },
];
const SHOP = ['un cuaderno', 'un jugo', 'un helado', 'una pelota', 'un lápiz', 'un libro', 'una mochila', 'unos calcetines'];

const n = (x: number) => formatNumber(x);
const cuantos = (t: { f: boolean }) => (t.f ? 'Cuántas' : 'Cuántos');

interface Gen {
  prompt: string;
  /** numeric answer, or a string answer (time, fraction) with its own distractors */
  value: number | string;
  ex: string;
  /** display of a numeric answer (adds units / $) */
  fmt?: (v: number) => string;
  wrong?: string[];
  /** equation as `a op b` to build true/false variants */
  eq?: string;
  noFill?: boolean;
}

function numberDistractors(rng: Rng, ans: number, count: number, step = 1): number[] {
  const cands = new Set<number>();
  const deltas = [1, 2, 10, -1, -2, -10, step, -step, 3, -3, 5, -5, 20, -20, 100, -100];
  for (const d of rng.shuffle(deltas)) {
    const v = ans + d;
    if (v >= 0 && v !== ans) cands.add(v);
    if (cands.size >= count + 3) break;
  }
  // digit swap (e.g. 47 -> 74)
  const s = String(ans);
  if (s.length === 2 && s[0] !== s[1] && s[1] !== '0') cands.add(Number(s[1] + s[0]));
  return rng.shuffle([...cands]).slice(0, count);
}

// ---------- Generators by topic ----------

function genSumas(rng: Rng, g: number): Gen {
  const max = [20, 100, 1000, 10000, 100000, 1000000][g - 1]!;
  const add = rng.chance(0.5);
  // 1°: sin reserva mostly; 2°+: con reserva
  let a: number;
  let b: number;
  if (g === 1) {
    a = rng.int(1, 15);
    b = rng.int(1, 20 - a);
  } else {
    a = rng.int(Math.floor(max / 10), Math.floor(max * 0.6));
    b = rng.int(Math.floor(max / 20), Math.floor(max * 0.35));
  }
  if (add) return { prompt: `¿Cuánto es ${n(a)} + ${n(b)}?`, value: a + b, ex: `${n(a)} + ${n(b)} = ${n(a + b)}`, eq: `${n(a)} + ${n(b)}` };
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  return { prompt: `¿Cuánto es ${n(big)} − ${n(small)}?`, value: big - small, ex: `${n(big)} − ${n(small)} = ${n(big - small)}`, eq: `${n(big)} − ${n(small)}` };
}

function genMultiplicar(rng: Rng, g: number): Gen {
  const tables = g === 2 ? [2, 5, 10] : g === 3 ? [2, 3, 4, 5, 6, 10] : [2, 3, 4, 5, 6, 7, 8, 9, 10];
  let a = rng.pick(tables);
  let b = rng.int(1, 10);
  if (g >= 5 && rng.chance(0.4)) {
    a = rng.int(11, 40);
    b = rng.int(2, 9);
  }
  if (rng.chance(0.5)) [a, b] = [b, a];
  const v = a * b;
  if (rng.chance(0.15) && g >= 3) {
    // missing factor
    return { prompt: `¿Qué número falta? ${n(a)} × ___ = ${n(v)}`, value: b, ex: `${n(v)} ÷ ${n(a)} = ${n(b)}` };
  }
  return { prompt: `¿Cuánto es ${n(a)} × ${n(b)}?`, value: v, ex: `${n(a)} × ${n(b)} = ${n(v)}`, eq: `${n(a)} × ${n(b)}` };
}

function genDividir(rng: Rng, g: number): Gen {
  const b = g === 3 ? rng.pick([2, 3, 4, 5, 10]) : rng.int(2, 9);
  const q = g >= 5 ? rng.int(3, 60) : rng.int(1, 10);
  const a = b * q;
  if (rng.chance(0.2)) {
    return { prompt: `${n(a)} ÷ ${n(b)} = ___`, value: q, ex: `${n(a)} ÷ ${n(b)} = ${n(q)}`, eq: `${n(a)} ÷ ${n(b)}` };
  }
  return { prompt: `¿Cuánto es ${n(a)} ÷ ${n(b)}?`, value: q, ex: `${n(a)} ÷ ${n(b)} = ${n(q)}`, eq: `${n(a)} ÷ ${n(b)}` };
}

function gcd(a: number, b: number): number {
  return b ? gcd(b, a % b) : a;
}

function genFracciones(rng: Rng, g: number): Gen {
  const kind = rng.int(0, g >= 6 ? 6 : g >= 5 ? 5 : g >= 4 ? 4 : 2);
  const fmtDec = (x: number) => formatNumber(x, 1);
  switch (kind) {
    case 0: {
      const d = rng.pick([2, 3, 4, 5, 6, 8]);
      const k = rng.int(1, d - 1);
      const thing = rng.pick(['una pizza', 'una torta', 'un queque', 'una pizarra', 'una barra de chocolate']);
      const wrong = [`${d}/${k}`, `${k}/${d + 1}`, `${Math.max(1, d - k)}/${d}`].filter((w) => w !== `${k}/${d}`);
      return { prompt: `Dividimos ${thing} en ${d} partes iguales y usamos ${k}. ¿Qué fracción usamos?`, value: `${k}/${d}`, ex: `Usamos ${k} de ${d} partes: ${k}/${d}.`, wrong: [...new Set(wrong)], noFill: true };
    }
    case 1: {
      const d = rng.pick([2, 3, 4, 5, 10]);
      const name = d === 2 ? 'La mitad' : d === 3 ? 'Un tercio' : d === 4 ? 'Un cuarto' : d === 5 ? 'Un quinto' : 'Un décimo';
      const q = rng.int(2, g >= 4 ? 25 : 10);
      const a = q * d;
      return { prompt: `${name} de ${n(a)} es…`, value: q, ex: `${n(a)} ÷ ${d} = ${n(q)}` };
    }
    case 2: {
      const d = rng.pick([4, 5, 6, 8, 10]);
      let a = rng.int(1, d - 1);
      let b = rng.int(1, d - 1);
      while (b === a) b = rng.int(1, d - 1);
      const big = Math.max(a, b);
      [a, b] = rng.shuffle([a, b]) as [number, number];
      return { prompt: `¿Qué fracción es mayor: ${a}/${d} o ${b}/${d}?`, value: `${big}/${d}`, wrong: [`${big === a ? b : a}/${d}`, 'Son iguales'], ex: `El mayor es ${big}/${d}: tiene más partes del mismo tamaño.`, noFill: true };
    }
    case 3: {
      const d = rng.pick([5, 6, 7, 8, 9, 10]);
      const a = rng.int(1, d - 2);
      const b = rng.int(1, d - 1 - a);
      const wrong = [`${a + b}/${d + d}`, `${a + b + 1}/${d}`, `${Math.abs(a - b) || 1}/${d}`].filter((w) => w !== `${a + b}/${d}`);
      return { prompt: `¿Cuánto es ${a}/${d} + ${b}/${d}?`, value: `${a + b}/${d}`, ex: `${a}/${d} + ${b}/${d} = ${a + b}/${d}`, wrong: [...new Set(wrong)], noFill: true };
    }
    case 4: {
      const a = rng.int(1, 8);
      const b = rng.int(1, 9 - a);
      const v = (a + b) / 10;
      return { prompt: `¿Cuánto es ${fmtDec(a / 10)} + ${fmtDec(b / 10)}?`, value: fmtDec(v), ex: `${fmtDec(a / 10)} + ${fmtDec(b / 10)} = ${fmtDec(v)}`, wrong: [fmtDec(v + 0.1), fmtDec((a + b) / 100), `${a + b}`].filter((w) => w !== fmtDec(v)), noFill: true };
    }
    case 5: {
      const base = rng.pick([[1, 2], [1, 3], [1, 4], [2, 3], [3, 4], [2, 5]] as const);
      const k = rng.int(2, 4);
      const right = `${base[0] * k}/${base[1] * k}`;
      const wrong = [`${base[0] * k}/${base[1] * k + 1}`, `${base[0] + k}/${base[1] + k}`, `${base[1]}/${base[0]}`].filter((w) => w !== right);
      return { prompt: `¿Qué fracción es equivalente a ${base[0]}/${base[1]}?`, value: right, ex: `${base[0]}/${base[1]} = ${right}`, wrong: [...new Set(wrong)], noFill: true };
    }
    default: {
      const pct = rng.pick([50, 25, 10]);
      const div = 100 / pct;
      const q = rng.int(2, 30);
      const a = q * div * (pct === 10 ? 1 : 1);
      return { prompt: `¿Cuánto es el ${pct}% de ${n(a)}?`, value: q, ex: `${n(a)} ÷ ${div} = ${n(q)}` };
    }
  }
}

function genNumeros(rng: Rng, g: number): Gen {
  const max = [100, 1000, 10000, 100000, 1000000, 10000000][g - 1]!;
  const kind = rng.int(0, 3);
  if (kind === 0) {
    const a = rng.int(10, max - 2);
    const after = rng.chance(0.5);
    const v = after ? a + 1 : a - 1;
    return { prompt: after ? `¿Qué número viene justo después de ${n(a)}?` : `¿Qué número viene justo antes de ${n(a)}?`, value: v, ex: after ? `${n(a)} + 1 = ${n(v)}` : `${n(a)} − 1 = ${n(v)}` };
  }
  if (kind === 1) {
    const digits = Math.max(2, String(max).length - 1);
    const num = rng.int(10 ** (digits - 1), 10 ** digits - 1);
    const s = String(num);
    // pick a non-zero digit position
    const all = [...s].map((d, i) => ({ d: Number(d), place: 10 ** (s.length - 1 - i) })).filter((p) => p.d > 0);
    // only digits that appear once, so the question is not ambiguous
    const unique = all.filter((p) => [...s].filter((c) => c === String(p.d)).length === 1);
    const positions = unique.length ? unique : all.slice(0, 1);
    const p = rng.pick(positions);
    const v = p.d * p.place;
    const wrong = [p.d, p.d * p.place * 10, p.place > 1 ? (p.d * p.place) / 10 : p.d * 100].filter((w) => w !== v);
    return { prompt: `¿Cuánto vale el dígito ${p.d} en el número ${n(num)}?`, value: v, ex: `${p.d} × ${n(p.place)} = ${n(v)}`, wrong: [...new Set(wrong)].map(n) };
  }
  if (kind === 2) {
    const nums = new Set<number>();
    while (nums.size < 4) nums.add(rng.int(Math.floor(max / 100) || 1, max - 1));
    const arr = [...nums];
    const wantMax = rng.chance(0.5);
    const v = wantMax ? Math.max(...arr) : Math.min(...arr);
    return { prompt: wantMax ? '¿Cuál es el número mayor?' : '¿Cuál es el número menor?', value: v, wrong: arr.filter((x) => x !== v).map(n), ex: `${wantMax ? 'El mayor' : 'El menor'} es ${n(v)}.`, noFill: true };
  }
  const tens = rng.int(1, 9);
  const units = rng.int(0, 9);
  if (g <= 2) {
    const v = tens * 10 + units;
    return { prompt: `¿Qué número tiene ${tens} decenas y ${units} unidades?`, value: v, ex: `${tens} × 10 + ${units} = ${n(v)}` };
  }
  const hundreds = rng.int(1, 9);
  const v = hundreds * 100 + tens * 10 + units;
  return { prompt: `¿Qué número tiene ${hundreds} centenas, ${tens} decenas y ${units} unidades?`, value: v, ex: `${hundreds} × 100 + ${tens} × 10 + ${units} = ${n(v)}` };
}

const SHAPES_2D: [string, number][] = [
  ['triángulo', 3],
  ['cuadrado', 4],
  ['rectángulo', 4],
  ['pentágono', 5],
  ['hexágono', 6],
  ['octágono', 8],
];

function genGeometria(rng: Rng, g: number): Gen {
  const kind = rng.int(0, g >= 5 ? 4 : g >= 3 ? 3 : 1);
  if (kind === 0) {
    const pool = g <= 2 ? SHAPES_2D.slice(0, 3) : SHAPES_2D;
    const [name, sides] = rng.pick(pool);
    const sub = rng.int(0, 2);
    if (sub === 2) {
      // reverse: only shapes with a unique number of sides in the pool
      const unique = pool.filter(([, s]) => pool.filter(([, t]) => t === s).length === 1);
      const [rn, rs] = rng.pick(unique);
      return { prompt: `¿Qué figura tiene ${rs} lados?`, value: rn[0]!.toUpperCase() + rn.slice(1), wrong: ['Círculo', ...pool.filter(([n2]) => n2 !== rn).map(([n2]) => n2[0]!.toUpperCase() + n2.slice(1))], ex: `El ${rn} tiene ${rs} lados.`, noFill: true };
    }
    const what = sub === 0 ? 'lados' : 'vértices (esquinas)';
    return { prompt: `¿Cuántos ${what} tiene un ${name}?`, value: sides, ex: `Un ${name} tiene ${sides} ${sub === 0 ? 'lados' : 'vértices'}.`, wrong: ['2', '3', '4', '5', '6', '8'].filter((w) => w !== String(sides)) };
  }
  if (kind === 1) {
    const facts: [string, string, string[]][] = [
      ['¿Qué cuerpo geométrico tiene forma de pelota?', 'Esfera', ['Cubo', 'Cono', 'Cilindro']],
      ['¿Qué cuerpo geométrico tiene forma de dado?', 'Cubo', ['Esfera', 'Cono', 'Pirámide']],
      ['¿Qué cuerpo geométrico se parece a un gorro de cumpleaños?', 'Cono', ['Cubo', 'Esfera', 'Cilindro']],
      ['¿Qué cuerpo geométrico se parece a una lata de bebida?', 'Cilindro', ['Cono', 'Cubo', 'Esfera']],
      ['¿Cuántas caras tiene un cubo?', '6', ['4', '8', '12']],
      ['¿Qué figura tiene 4 lados iguales y 4 ángulos rectos?', 'Cuadrado', ['Triángulo', 'Círculo', 'Pentágono']],
      ['¿Qué figura no tiene lados ni vértices?', 'Círculo', ['Cuadrado', 'Triángulo', 'Rectángulo']],
      ['¿Qué figura tiene forma de rueda?', 'Círculo', ['Triángulo', 'Cuadrado', 'Rectángulo']],
      ['¿Qué cuerpo geométrico puede rodar en cualquier dirección?', 'Esfera', ['Cubo', 'Pirámide', 'Prisma']],
      ['¿Qué forma tiene la cara de un dado?', 'Cuadrado', ['Círculo', 'Triángulo', 'Hexágono']],
      ['¿Qué figura tiene 2 lados largos y 2 lados cortos?', 'Rectángulo', ['Cuadrado', 'Triángulo', 'Círculo']],
    ];
    const [q, ok, no] = rng.pick(facts);
    return { prompt: q, value: ok, wrong: no, ex: `La respuesta es: ${ok}.`, noFill: true };
  }
  if (kind === 2) {
    if (rng.chance(0.5)) {
      const s = rng.int(2, 15);
      return { prompt: `Un cuadrado tiene lados de ${s} cm. ¿Cuál es su perímetro?`, value: 4 * s, fmt: (v) => `${n(v)} cm`, ex: `4 × ${s} = ${4 * s}` };
    }
    const a = rng.int(3, 20);
    const b = rng.int(2, a);
    const p = 2 * a + 2 * b;
    return { prompt: `Un rectángulo mide ${a} cm de largo y ${b} cm de ancho. ¿Cuál es su perímetro?`, value: p, fmt: (v) => `${n(v)} cm`, ex: `${a} + ${b} + ${a} + ${b} = ${p}` };
  }
  if (kind === 3) {
    const [name, sides] = rng.pick(SHAPES_2D.filter(([, s]) => s >= 3));
    const side = rng.int(2, 12);
    const v = sides * side;
    return { prompt: `Un ${name} regular tiene lados de ${side} cm. ¿Cuál es su perímetro?`, value: v, fmt: (x) => `${n(x)} cm`, ex: `${sides} × ${side} = ${v}` };
  }
  const a = rng.int(3, 15);
  const b = rng.int(2, 12);
  if (g >= 6 && rng.chance(0.4)) {
    const base = a % 2 === 0 ? a : a + 1;
    const v = (base * b) / 2;
    return { prompt: `Un triángulo tiene base ${base} cm y altura ${b} cm. ¿Cuál es su área?`, value: v, fmt: (x) => `${n(x)} cm²`, ex: `${base} × ${b} ÷ 2 = ${n(v)}` };
  }
  return { prompt: `Un rectángulo mide ${a} cm por ${b} cm. ¿Cuál es su área?`, value: a * b, fmt: (x) => `${n(x)} cm²`, ex: `${a} × ${b} = ${a * b}` };
}

const pad2 = (x: number) => String(x).padStart(2, '0');
const hhmm = (h: number, m: number) => `${pad2(h)}:${pad2(m)}`;

function genReloj(rng: Rng, g: number): Gen {
  const kind = rng.int(0, g >= 4 ? 3 : g >= 3 ? 2 : 1);
  if (kind === 0) {
    const h = rng.int(1, 11);
    const m = g <= 2 ? rng.pick([0, 30]) : rng.pick([0, 15, 30, 45]);
    const words = m === 0 ? `las ${h} en punto` : m === 30 ? `las ${h} y media` : m === 15 ? `las ${h} y cuarto` : `un cuarto para las ${h + 1}`;
    const right = hhmm(h, m);
    const wrong = [hhmm(m === 0 ? h : h, m === 0 ? 30 : 0), hhmm(h + 1, m), hhmm(h, m === 45 ? 15 : 45)].filter((w) => w !== right);
    if (h > 1) wrong.push(hhmm(h - 1, m));
    return { prompt: `¿Cómo se escribe "${words}" en un reloj digital?`, value: right, wrong: [...new Set(wrong)], ex: `${words[0]!.toUpperCase()}${words.slice(1)} es ${right}.`, noFill: true };
  }
  if (kind === 1) {
    const facts: [string, number, string][] = [
      ['¿Cuántos minutos tiene una hora?', 60, '1 hora = 60 minutos'],
      ['¿Cuántos minutos son media hora?', 30, '60 ÷ 2 = 30'],
      ['¿Cuántos minutos son un cuarto de hora?', 15, '60 ÷ 4 = 15'],
      ['¿Cuántas horas tiene un día?', 24, '1 día = 24 horas'],
      ['¿Cuántos días tiene una semana?', 7, '1 semana = 7 días'],
      ['¿Cuántos meses tiene un año?', 12, '1 año = 12 meses'],
      ['¿Cuántos segundos tiene un minuto?', 60, '1 minuto = 60 segundos'],
    ];
    const [q, v, ex] = rng.pick(g <= 2 ? facts.slice(0, 6) : facts);
    return { prompt: q, value: v, ex };
  }
  if (kind === 2) {
    const h = rng.int(7, 18);
    const m = rng.pick([0, 10, 15, 20, 30]);
    const add = rng.pick([15, 20, 30, 45]);
    const total = h * 60 + m + add;
    const right = hhmm(Math.floor(total / 60), total % 60);
    const wrong = [hhmm(h, m + add >= 60 ? m : m + add), hhmm(Math.floor(total / 60) + 1, total % 60), hhmm(h + 1, m)].filter((w) => w !== right);
    return { prompt: `La clase empieza a las ${hhmm(h, m)} y dura ${add} minutos. ¿A qué hora termina?`, value: right, wrong: [...new Set(wrong)], ex: `${hhmm(h, m)} + ${add} min = ${right}`, noFill: true };
  }
  const h = rng.int(1, 11);
  return { prompt: `En formato de 24 horas, ¿cómo se escriben las ${h} de la tarde?`, value: hhmm(h + 12, 0), wrong: [hhmm(h, 0), hhmm(h + 10, 0), hhmm(h + 2, 0)], ex: `${h} + 12 = ${h + 12}`, noFill: true };
}

function genProblemas(rng: Rng, g: number): Gen {
  const name = rng.pick(NAMES);
  const t = rng.pick(THINGS);
  const kinds = g === 1 ? [0, 1] : g === 2 ? [0, 1, 2] : [0, 1, 2, 3, 4];
  const kind = rng.pick(kinds);
  const scale = g <= 1 ? 10 : g === 2 ? 50 : g === 3 ? 200 : 1000;
  if (kind === 0) {
    const a = rng.int(2, scale);
    const b = rng.int(1, scale);
    return { prompt: `${name} tiene ${n(a)} ${t.w}. Le regalan ${n(b)} más. ¿${cuantos(t)} ${t.w} tiene ahora?`, value: a + b, ex: `${n(a)} + ${n(b)} = ${n(a + b)}` };
  }
  if (kind === 1) {
    const a = rng.int(3, scale + 5);
    const b = rng.int(1, a - 1);
    return { prompt: `${name} tenía ${n(a)} ${t.w} y regaló ${n(b)}. ¿${cuantos(t)} le quedan?`, value: a - b, ex: `${n(a)} − ${n(b)} = ${n(a - b)}` };
  }
  if (kind === 2) {
    const a = rng.int(2, g <= 2 ? 5 : 9);
    const b = rng.int(2, 10);
    return { prompt: `Hay ${a} cajas con ${b} ${t.w} cada una. ¿${cuantos(t)} ${t.w} hay en total?`, value: a * b, ex: `${a} × ${b} = ${a * b}` };
  }
  if (kind === 3) {
    const b = rng.int(2, 9);
    const q = rng.int(2, g >= 5 ? 25 : 10);
    return { prompt: `${name} reparte ${n(b * q)} ${t.w} en partes iguales entre ${b} amigos. ¿${cuantos(t)} recibe cada uno?`, value: q, ex: `${n(b * q)} ÷ ${b} = ${n(q)}` };
  }
  const price = rng.int(3, 40) * (g >= 5 ? 100 : 50);
  const pay = Math.ceil((price + 1) / 1000) * 1000 + (g >= 5 ? rng.pick([0, 1000]) : 0);
  const item = rng.pick(SHOP);
  return { prompt: `${name} compra ${item} que cuesta $${n(price)} y paga con $${n(pay)}. ¿Cuánto vuelto recibe?`, value: pay - price, fmt: (v) => `$${n(v)}`, ex: `${n(pay)} − ${n(price)} = ${n(pay - price)}` };
}

const GENERATORS: Record<MathTopic, (rng: Rng, g: number) => Gen> = {
  sumas: genSumas,
  multiplicar: genMultiplicar,
  dividir: genDividir,
  fracciones: genFracciones,
  numeros: genNumeros,
  geometria: genGeometria,
  reloj: genReloj,
  problemas: genProblemas,
};

function toStudy(gen: Gen, id: string, rng: Rng, g: number, topic: string): StudyQuestion {
  const difficulty = difficultyFor(g);
  const base = { id, prompt: gen.prompt, explanation: gen.ex, difficulty, topic };
  const numeric = typeof gen.value === 'number';
  const display = numeric ? (gen.fmt ?? n)(gen.value as number) : (gen.value as string);
  // true/false variant for plain equations
  if (gen.eq && numeric && rng.chance(0.18)) {
    const v = gen.value as number;
    const truth = rng.chance(0.5);
    const shown = truth ? v : rng.pick(numberDistractors(rng, v, 3));
    return { ...base, type: 'tf', prompt: `¿Es correcto? ${gen.eq} = ${n(shown)}`, answer: truth };
  }
  // fill-in for short plain integers
  if (numeric && !gen.noFill && !gen.fmt && rng.chance(0.2) && String(gen.value).length <= 4) {
    return { ...base, type: 'fill', prompt: gen.prompt, answer: [String(gen.value)] };
  }
  let wrong = gen.wrong?.slice() ?? [];
  if (numeric && wrong.length < 3) wrong = [...wrong, ...numberDistractors(rng, gen.value as number, 3).map((x) => (gen.fmt ?? n)(x))];
  wrong = rng.shuffle([...new Set(wrong.filter((w) => w !== display))]).slice(0, 3);
  const options = rng.shuffle([display, ...wrong]);
  return { ...base, type: 'mc', options, answer: options.indexOf(display) };
}

/** `count` questions for a topic and grade. Deterministic for a given seed. */
export function mathQuestions(topic: MathTopic, grade: number, seed: number, count = 40, idPrefix = `m-${topic}-${grade}`): StudyQuestion[] {
  const rng = new Rng(seed);
  const gen = GENERATORS[topic];
  const out: StudyQuestion[] = [];
  const seen = new Set<string>();
  let guard = 0;
  while (out.length < count && guard++ < count * 8) {
    const q = gen(rng, grade);
    if (seen.has(q.prompt)) continue;
    seen.add(q.prompt);
    out.push(toStudy(q, `${idPrefix}-${out.length}`, rng, grade, topic));
  }
  // a couple of "order" questions for the numbers topic
  if (topic === 'numeros' || topic === 'sumas') {
    const max = [50, 500, 5000, 50000, 500000, 5000000][grade - 1]!;
    for (let k = 0; k < 4; k++) {
      const set = new Set<number>();
      while (set.size < 4) set.add(rng.int(1, max));
      const sorted = [...set].sort((a, b) => a - b);
      out.push({ id: `${idPrefix}-o${k}`, type: 'order', prompt: 'Ordena de menor a mayor', options: sorted.map(n), explanation: sorted.map(n).join(' < '), difficulty: difficultyFor(grade), topic });
    }
  }
  return out;
}

export const MATH_GLOSSARY: GlossaryItem[] = [
  term(1, 'sumas', 'Suma', 'Juntar cantidades para saber cuántas hay en total', '3 + 2 = 5'),
  term(1, 'sumas', 'Resta', 'Quitar una cantidad a otra', '5 − 2 = 3'),
  term(1, 'numeros', 'Unidad', 'Cada uno de los elementos que contamos'),
  term(1, 'numeros', 'Decena', 'Grupo de 10 unidades'),
  term(2, 'numeros', 'Centena', 'Grupo de 100 unidades'),
  term(4, 'numeros', 'Unidad de mil', 'Grupo de 1.000 unidades'),
  term(2, 'sumas', 'Sumando', 'Cada número que se suma'),
  term(2, 'sumas', 'Diferencia', 'El resultado de una resta'),
  term(2, 'multiplicar', 'Producto', 'El resultado de una multiplicación'),
  term(2, 'multiplicar', 'Doble', 'Multiplicar por 2'),
  term(3, 'multiplicar', 'Triple', 'Multiplicar por 3'),
  term(3, 'dividir', 'Cociente', 'El resultado de una división'),
  term(3, 'dividir', 'Divisor', 'El número por el que se divide'),
  term(3, 'fracciones', 'Numerador', 'El número de arriba de la fracción: las partes que tomamos'),
  term(3, 'fracciones', 'Denominador', 'El número de abajo de la fracción: en cuántas partes iguales se divide el entero'),
  term(3, 'fracciones', 'Mitad', 'Una de dos partes iguales'),
  term(4, 'fracciones', 'Décima', 'Una de diez partes iguales (0,1)'),
  term(1, 'geometria', 'Triángulo', 'Figura de 3 lados'),
  term(1, 'geometria', 'Círculo', 'Figura redonda sin lados'),
  term(2, 'geometria', 'Vértice', 'Punto donde se juntan dos lados'),
  term(2, 'geometria', 'Cubo', 'Cuerpo con 6 caras cuadradas'),
  term(3, 'geometria', 'Perímetro', 'La medida del contorno de una figura'),
  term(4, 'geometria', 'Arista', 'Línea donde se juntan dos caras de un cuerpo'),
  term(5, 'geometria', 'Área', 'La medida de la superficie de una figura'),
  term(4, 'geometria', 'Ángulo recto', 'Ángulo de 90 grados, como la esquina de un cuaderno'),
  term(2, 'reloj', 'Minutero', 'La manilla larga del reloj'),
  term(2, 'reloj', 'Horario', 'La manilla corta del reloj'),
  term(2, 'reloj', 'Media hora', '30 minutos'),
  term(3, 'reloj', 'Cuarto de hora', '15 minutos'),
  term(1, 'problemas', 'Total', 'Cuánto hay en todo'),
  term(2, 'problemas', 'Vuelto', 'El dinero que te devuelven al pagar de más'),
];
