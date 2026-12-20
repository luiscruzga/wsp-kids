import { BASE_TERMS, type Category, type Severity, type TermDef } from './terms.js';

export { CATEGORY_LABELS } from './terms.js';
export type { Category, Severity, TermDef } from './terms.js';

const LEET: Record<string, string> = { '4': 'a', '@': 'a', '3': 'e', '1': 'i', '!': 'i', '0': 'o', '5': 's', '$': 's', '7': 't', '+': 't' };

/** Normalizes one word: lowercase, strip accents, leetspeak, drop non-letters, collapse repeats. */
export function normalizeWord(w: string): string {
  let s = w.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  s = s.replace(/ñ/g, 'n');
  // only translate leet chars when the token has letters (keeps pure numbers out)
  if (/[a-z]/.test(s)) s = s.replace(/[4@3105$7+!]/g, (c) => LEET[c] ?? c);
  s = s.replace(/[^a-z0-9]/g, '');
  s = s.replace(/(.)\1+/g, '$1');
  return s;
}

/** Joins single characters separated by dots/dashes/spaces ("p.u.t.a", "p u t a") into a word. */
function joinSpelled(text: string): string {
  return text
    .replace(/(?<![\p{L}\d])((?:[\p{L}\d@$][.\-_*]){2,}[\p{L}\d@$])(?![\p{L}\d])/gu, (m) => m.replace(/[.\-_*]/g, ''))
    .replace(/(?<![\p{L}\d])((?:[\p{L}@$] ){3,}[\p{L}@$])(?![\p{L}\d])/gu, (m) => m.replace(/ /g, ''));
}

export function tokenize(text: string): { raw: string; norm: string; start: number; end: number }[] {
  const out: { raw: string; norm: string; start: number; end: number }[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    // split "hola,weon" style tokens on punctuation that is not leet
    const parts = m[0].split(/(?<=[\p{L}])[,.;:¡?¿()"'\-]+(?=[\p{L}])/u);
    let offset = m.index;
    for (const raw of parts) {
      const idx = text.indexOf(raw, offset);
      const norm = normalizeWord(raw);
      if (norm) out.push({ raw, norm, start: idx, end: idx + raw.length });
      offset = idx + raw.length;
    }
  }
  return out;
}

interface CompiledTerm extends TermDef {
  words: string[]; // normalized words
  prefix: boolean;
}

function compile(defs: TermDef[]): CompiledTerm[] {
  return defs
    .map((d) => {
      const prefix = d.term.endsWith('*');
      const words = d.term.replace(/\*$/, '').split(/\s+/).map(normalizeWord).filter(Boolean);
      return { ...d, words, prefix };
    })
    .filter((d) => d.words.length > 0);
}

let compiledBase = compile(BASE_TERMS);
let compiledExtra: CompiledTerm[] = [];

/** Replace the DB-managed custom terms (called by the term cache). */
export function setExtraTerms(defs: TermDef[]) {
  compiledExtra = compile(defs);
}

export function setBaseTerms(defs: TermDef[]) {
  compiledBase = compile(defs);
}

const PHONE_RE = /(?:\+?\s?56[\s.-]?)?(?:\(?9\)?[\s.-]?)\d{4}[\s.-]?\d{4}\b|\b\d{8,11}\b/g;
const EMAIL_RE = /[\w.+-]+@[\w-]+\.[\w.-]{2,}/g;
const ADDRESS_RE = /\b(?:calle|avenida|av\.?|pasaje|psje\.?|depto\.?|departamento|block)\s+[\p{L}\d\s]{2,30}?\d{1,5}\b/giu;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+|\b(?:discord\.gg|wa\.me|t\.me)\/\S+/gi;

const SEV_RANK: Record<Severity, number> = { low: 1, medium: 2, high: 3 };
export const severityRank = (s: Severity) => SEV_RANK[s];
export const rankToSeverity = (n: number): Severity | null => (n >= 3 ? 'high' : n === 2 ? 'medium' : n === 1 ? 'low' : null);

export interface ModerationHit {
  term: string;
  category: Category;
  severity: Severity;
}

export interface ModerationResult {
  flagged: boolean;
  categories: Category[];
  severity: Severity | null;
  hits: ModerationHit[];
  masked: string; // text with bad words / personal data masked
  maskedChanged: boolean;
}

const maskWord = (w: string) => (w.length <= 1 ? '*' : w[0] + '*'.repeat(Math.max(2, w.length - 1)));

export function analyze(text: string): ModerationResult {
  const input = (text ?? '').slice(0, 4000);
  const prepared = joinSpelled(input);
  const tokens = tokenize(prepared);
  const norms = tokens.map((t) => t.norm);
  const hits: ModerationHit[] = [];
  const maskRanges: [number, number][] = [];

  for (const term of [...compiledBase, ...compiledExtra]) {
    const n = term.words.length;
    for (let i = 0; i + n <= norms.length; i++) {
      let ok = true;
      for (let j = 0; j < n; j++) {
        const w = norms[i + j]!;
        const tw = term.words[j]!;
        const isLast = j === n - 1;
        if (!(w === tw || (isLast && term.prefix && w.startsWith(tw) && tw.length >= 3))) {
          ok = false;
          break;
        }
      }
      if (ok) {
        hits.push({ term: term.term.replace(/\*$/, ''), category: term.category, severity: term.severity });
        if (term.category === 'profanity' || (term.category === 'sexual' && n === 1)) {
          for (let j = 0; j < n; j++) maskRanges.push([tokens[i + j]!.start, tokens[i + j]!.end]);
        }
      }
    }
  }

  // Regex detectors run on the original text.
  let masked = prepared;
  const regexMask: [RegExp, string, Severity, string][] = [
    [EMAIL_RE, 'personal_info', 'medium', 'email'],
    [PHONE_RE, 'personal_info', 'medium', 'teléfono'],
    [ADDRESS_RE, 'personal_info', 'medium', 'dirección'],
  ];
  for (const [re, category, severity, label] of regexMask) {
    re.lastIndex = 0;
    if (re.test(prepared)) {
      hits.push({ term: label, category: category as Category, severity });
      re.lastIndex = 0;
    }
  }
  URL_RE.lastIndex = 0;
  if (URL_RE.test(prepared) && /discord|wa\.me|t\.me|whatsapp|instagram|tiktok/i.test(prepared)) {
    hits.push({ term: 'enlace externo', category: 'stranger_danger', severity: 'medium' });
  }

  // Apply word masks (right to left to keep offsets valid)
  const ranges = maskRanges.sort((a, b) => b[0] - a[0]);
  let last = Infinity;
  for (const [s, e] of ranges) {
    if (e > last) continue;
    masked = masked.slice(0, s) + maskWord(masked.slice(s, e)) + masked.slice(e);
    last = s;
  }
  const hasPersonal = hits.some((h) => h.category === 'personal_info');
  if (!ranges.length && !hasPersonal) masked = input;
  masked = masked
    .replace(EMAIL_RE, '•••@•••')
    .replace(PHONE_RE, (m) => m.replace(/\d/g, '•'));

  // dedupe hits
  const seen = new Set<string>();
  const uniq = hits.filter((h) => {
    const k = `${h.category}:${h.term}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  // drop prefix duplicates (e.g. "conchetu" when "conchetumare" also matched)
  const pruned = uniq.filter((h) => !uniq.some((o) => o !== h && o.category === h.category && o.term.length > h.term.length && o.term.startsWith(h.term)));
  uniq.length = 0;
  uniq.push(...pruned);
  const maxRank = uniq.reduce((m, h) => Math.max(m, SEV_RANK[h.severity]), 0);
  const categories = [...new Set(uniq.map((h) => h.category))];
  return {
    flagged: uniq.length > 0,
    categories,
    severity: rankToSeverity(maxRank),
    hits: uniq,
    masked,
    maskedChanged: masked !== input,
  };
}

/** Does an alert of `severity` deserve a push for a parent with the given sensitivity? */
export function shouldNotify(severity: Severity, sensitivity: 'low' | 'medium' | 'high') {
  const threshold = sensitivity === 'high' ? 1 : sensitivity === 'medium' ? 2 : 3;
  return SEV_RANK[severity] >= threshold;
}

export function kidWarning(categories: Category[]): string | null {
  if (!categories.length) return null;
  if (categories.includes('self_harm')) return 'Parece que no te sientes bien 💛. Tus papás quieren ayudarte: habla con ellos o con un adulto de confianza.';
  if (categories.includes('scam')) return '¡Cuidado! Nunca compartas tu contraseña ni creas en Robux gratis. Avisamos a tus papás.';
  if (categories.includes('stranger_danger')) return 'Ojo: no compartas secretos ni fotos con nadie. Si algo te incomoda, cuéntale a tus papás.';
  if (categories.includes('personal_info')) return 'Tus datos personales son secretos 🔒. Los ocultamos para cuidarte.';
  if (categories.includes('sexual')) return 'Ese tema no es para este chat. Tus papás recibirán un aviso.';
  if (categories.includes('bullying')) return 'Las palabras pueden doler 💔. ¡Seamos buenos amigos!';
  if (categories.includes('violence')) return 'Nada de amenazas, ni en broma. ¡Juguemos en buena!';
  return 'Ups, esa palabra no está permitida en Pandi 🙊. Tus papás recibirán un aviso.';
}
