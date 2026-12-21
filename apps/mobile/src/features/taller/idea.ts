/**
 * Offline "idea → game" generator: reads a kid's sentence with keyword rules and builds (or
 * tweaks) a `GameSpec`. Used when the AI endpoint is not available (no key, no network) so
 * "Crear con IA" always gives something playable. Pure and deterministic.
 */
import { cleanText, DEFAULT_MESSAGES, defaultSpec, LIMITS, normalizeSpec, type ColorKey, type Effect, type GameSpec, type Mechanic, type SceneId } from './spec';

const plain = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9ñ\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Word stem → emoji. Stems match the start of a word ("empanad" → empanada, empanadas). */
const THINGS: [string, string][] = [
  ['panda', '🐼'], ['gat', '🐱'], ['perr', '🐶'], ['conej', '🐰'], ['dinosauri', '🦖'], ['dino', '🦖'], ['dragon', '🐉'], ['unicorni', '🦄'], ['robot', '🤖'],
  ['astronaut', '🧑‍🚀'], ['cohete', '🚀'], ['nave', '🚀'], ['pez', '🐠'], ['pec', '🐠'], ['tiburon', '🦈'], ['pulpo', '🐙'], ['ballen', '🐳'], ['delfin', '🐬'],
  ['pajar', '🐦'], ['pollit', '🐥'], ['gallin', '🐔'], ['pinguin', '🐧'], ['leon', '🦁'], ['tigre', '🐯'], ['mono', '🐵'], ['oso', '🐻'], ['zorr', '🦊'],
  ['rana', '🐸'], ['sapo', '🐸'], ['tortug', '🐢'], ['caracol', '🐌'], ['abej', '🐝'], ['maripos', '🦋'], ['aran', '🕷️'], ['murcielag', '🦇'], ['raton', '🐭'],
  ['caball', '🐴'], ['vaca', '🐮'], ['chanch', '🐷'], ['cerd', '🐷'], ['ovej', '🐑'], ['llama', '🦙'], ['condor', '🦅'], ['aguil', '🦅'], ['buho', '🦉'],
  ['fantasma', '👻'], ['monstru', '👾'], ['alien', '👽'], ['extraterrestre', '👽'], ['zombi', '🧟'], ['brujit', '🧙'], ['mago', '🧙'], ['hada', '🧚'], ['sirena', '🧜'],
  ['princes', '👸'], ['pirata', '🏴‍☠️'], ['ninja', '🥷'], ['futbolista', '⚽'], ['auto', '🚗'], ['carro', '🚗'], ['camion', '🚚'], ['tren', '🚂'], ['avion', '✈️'],
  ['barco', '⛵'], ['bici', '🚲'], ['empanad', '🥟'], ['pizza', '🍕'], ['hamburgues', '🍔'], ['complet', '🌭'], ['papas', '🍟'], ['helad', '🍦'], ['tort', '🎂'],
  ['pastel', '🧁'], ['dulce', '🍬'], ['caramel', '🍬'], ['chocolate', '🍫'], ['galleta', '🍪'], ['dona', '🍩'], ['pan', '🍞'], ['queso', '🧀'], ['huev', '🥚'],
  ['manzan', '🍎'], ['platan', '🍌'], ['frutill', '🍓'], ['fresa', '🍓'], ['sandia', '🍉'], ['uva', '🍇'], ['naranj', '🍊'], ['limon', '🍋'], ['palta', '🥑'],
  ['zanahori', '🥕'], ['fruta', '🍎'], ['cebolla', '🧅'], ['brocoli', '🥦'], ['aji', '🌶️'], ['tomate', '🍅'], ['choclo', '🌽'], ['verdura', '🥦'],
  ['estrell', '⭐'], ['luna', '🌙'], ['sol', '☀️'], ['planeta', '🪐'], ['meteorit', '☄️'], ['asteroide', '☄️'], ['cometa', '☄️'], ['nube', '☁️'], ['rayo', '⚡'],
  ['lluvia', '💧'], ['gota', '💧'], ['fuego', '🔥'], ['nieve', '❄️'], ['hielo', '🧊'], ['arcoiris', '🌈'], ['flor', '🌸'], ['arbol', '🌳'], ['hoja', '🍃'],
  ['cactus', '🌵'], ['hongo', '🍄'], ['piedra', '🪨'], ['roca', '🪨'], ['moneda', '🪙'], ['tesoro', '💎'], ['diamante', '💎'], ['joya', '💎'], ['corazon', '💖'],
  ['regalo', '🎁'], ['globo', '🎈'], ['pelota', '⚽'], ['balon', '⚽'], ['libro', '📚'], ['lapiz', '✏️'], ['nota', '🎵'], ['musica', '🎵'], ['llave', '🔑'],
  ['bomba', '💥'], ['basura', '🗑️'], ['bicho', '🐛'], ['gusano', '🐛'], ['mosquito', '🦟'], ['mosca', '🪰'], ['calcetin', '🧦'], ['burbuja', '🫧'], ['corona', '👑'],
];
const HERO_STEMS = new Set(['panda', 'gat', 'perr', 'conej', 'dinosauri', 'dino', 'dragon', 'unicorni', 'robot', 'astronaut', 'cohete', 'nave', 'pez', 'pec', 'pulpo', 'ballen', 'delfin', 'pajar', 'pollit', 'gallin', 'pinguin', 'leon', 'tigre', 'mono', 'oso', 'zorr', 'rana', 'sapo', 'tortug', 'caracol', 'abej', 'maripos', 'raton', 'caball', 'vaca', 'chanch', 'cerd', 'ovej', 'llama', 'condor', 'aguil', 'buho', 'fantasma', 'alien', 'hada', 'sirena', 'princes', 'pirata', 'ninja', 'mago', 'brujit', 'auto', 'carro', 'camion', 'tren', 'avion', 'barco', 'bici']);

const BAD_MARKERS = ['esquiva', 'esquivar', 'evita', 'evitar', 'escapa', 'huye', 'cuidado', 'sin', 'no toca', 'no toques', 'no choca', 'no chocar', 'lejos', 'salta', 'saltar', 'saltando'];

const MECHANIC_WORDS: [Mechanic, string[]][] = [
  ['salta', ['salta', 'saltar', 'saltando', 'corre', 'correr', 'carrera', 'brinca', 'obstaculo', 'trota']],
  ['toca', ['toca', 'tocar', 'revienta', 'reventar', 'aplasta', 'aplastar', 'golpea', 'pincha', 'explota', 'rapido con el dedo', 'apreta', 'aprieta']],
  ['atrapa', ['atrapa', 'atrapar', 'recoge', 'recolecta', 'cae', 'caen', 'llueve', 'llueven', 'lluvia', 'canasta', 'come', 'comer', 'junta']],
  ['esquiva', ['vuela', 'volar', 'nada', 'nadar', 'persigue', 'laberinto', 'se mueve', 'explora', 'viaja', 'esquiva', 'escapa', 'huye']],
];

const SCENE_WORDS: [SceneId, string[]][] = [
  ['espacio', ['espacio', 'espacial', 'cohete', 'nave', 'planeta', 'galaxia', 'astronauta', 'alien', 'meteorit', 'asteroide']],
  ['mar', ['mar', 'oceano', 'pez', 'peces', 'tiburon', 'agua', 'playa', 'sirena', 'pulpo', 'barco', 'pirata']],
  ['noche', ['noche', 'luna', 'fantasma', 'murcielago', 'oscuro', 'bruj', 'zombi']],
  ['bosque', ['bosque', 'selva', 'arbol', 'conej', 'zorro', 'hongo', 'granja', 'campo']],
  ['dulce', ['dulce', 'caramelo', 'helado', 'chocolate', 'torta', 'pastel', 'cumple', 'globo']],
  ['desierto', ['desierto', 'cactus', 'dino', 'arena', 'llama']],
];

const COLORS: ColorKey[] = ['tangerine', 'sunshine', 'mint', 'sky', 'bubblegum', 'grape', 'lime'];
const hash = (s: string) => {
  let h = 7;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

interface Found {
  stem: string;
  emoji: string;
  pos: number;
}

function findThings(text: string): Found[] {
  const words = text.split(' ');
  const out: Found[] = [];
  let pos = 0;
  for (const w of words) {
    const hit = THINGS.find(([stem]) => (stem.length <= 3 ? w === stem || w === `${stem}s` || w === `${stem}es` : w.startsWith(stem)));
    if (hit && !out.some((o) => o.emoji === hit[1])) out.push({ stem: hit[0], emoji: hit[1], pos });
    pos += w.length + 1;
  }
  return out;
}

const has = (text: string, words: string[]) => words.some((w) => new RegExp(`(^| )${w}`).test(text));
const GOOD_MARKERS = ['junta', 'juntar', 'atrapa', 'atrapar', 'recoge', 'recolecta', 'come', 'comer', 'busca', 'colecciona', 'agrega', 'pon', 'revienta', 'gana'];
/** Sorted word-start positions of markers that switch between "good things" and "bad things". */
function markers(text: string): { pos: number; bad: boolean }[] {
  const out: { pos: number; bad: boolean }[] = [];
  const scan = (words: string[], bad: boolean) => {
    for (const w of words) {
      const re = new RegExp(`(^| )${w}( |$)`, 'g');
      for (let m = re.exec(text); m; m = re.exec(text)) out.push({ pos: m.index + (m[1] ? 1 : 0), bad });
    }
  };
  scan(GOOD_MARKERS, false);
  scan(BAD_MARKERS, true);
  // a bad marker wins a tie ("no toca" vs "toca"); later markers override earlier ones
  return out.sort((x, y) => x.pos - y.pos || Number(x.bad) - Number(y.bad));
}
/** A thing is "bad" when the closest marker before it is a bad one ("esquiva cebollas", "salta piedras"). */
function isBad(ms: { pos: number; bad: boolean }[], pos: number): boolean {
  let bad = false;
  for (const m of ms) if (m.pos < pos) bad = m.bad;
  return bad;
}
/** First words of the idea as a title (cut at a word, ≤ 30 chars). */
function titleFrom(idea: string): string {
  const words = cleanText(idea, 120, '').split(' ');
  let t = '';
  for (const w of words) {
    if (Array.from(`${t} ${w}`.trim()).length > LIMITS.title) break;
    t = `${t} ${w}`.trim();
  }
  t = t.replace(/^(un|una|el|la|los|las|juego de|juego donde|quiero)\s+/i, '').replace(/(\s+(y|de|que|con|en|sin|los|las|el|la|un|una|a|al|del))+$/i, '');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : 'Mi juego';
}

const POWER_DEFAULT: Record<Effect, string> = { escudo: '🛡️', vida: '💖', lento: '🐢', doble: '💎' };

/** Applies "hazlo más rápido / más vidas / agrega un escudo…" style requests to an existing game. */
function tweak(base: GameSpec, text: string): { spec: GameSpec; changed: boolean } {
  const s: GameSpec = JSON.parse(JSON.stringify(base));
  let changed = false;
  const bump = (key: 'speed' | 'amount' | 'lives' | 'gravity', d: number, max: number) => {
    const next = Math.max(1, Math.min(max, s[key] + d));
    if (next !== s[key]) {
      s[key] = next;
      changed = true;
    }
  };
  const less = has(text, ['menos', 'baja', 'quita', 'saca', 'reduce']);
  if (has(text, ['rapido', 'veloz', 'velocidad'])) bump('speed', less ? -1 : 1, 5);
  if (has(text, ['lento', 'despacio', 'tranquilo'])) bump('speed', -1, 5);
  if (has(text, ['dificil', 'desafio', 'desafiante'])) (bump('speed', 1, 5), bump('amount', 1, 5));
  if (has(text, ['facil', 'sencillo'])) (bump('speed', -1, 5), bump('lives', 1, 5));
  if (has(text, ['vida', 'vidas', 'corazon'])) bump('lives', less ? -1 : 1, 5);
  if (has(text, ['cosas', 'objetos', 'cantidad', 'muchos', 'muchas'])) bump('amount', less ? -1 : 1, 5);
  if (has(text, ['luna', 'lunar', 'flota', 'liviano'])) bump('gravity', 1, 3);
  if (has(text, ['pesado', 'gravedad'])) bump('gravity', less ? 1 : -1, 3);
  const wantPower = has(text, ['potenciador', 'poder', 'power', 'escudo', 'camara lenta', 'doble', 'dobles']);
  if (wantPower && !less) {
    const effect: Effect = has(text, ['escudo']) ? 'escudo' : has(text, ['lenta', 'lento']) ? 'lento' : has(text, ['doble', 'dobles']) ? 'doble' : has(text, ['vida']) ? 'vida' : (['escudo', 'doble', 'lento', 'vida'] as Effect[]).find((e) => !s.powerups.some((p) => p.effect === e)) ?? 'escudo';
    if (!s.powerups.some((p) => p.effect === effect)) {
      if (s.powerups.length >= LIMITS.powerups) s.powerups.pop();
      s.powerups.push({ emoji: POWER_DEFAULT[effect], effect });
      changed = true;
    }
  }
  const m = text.match(/(\d{2,4}) ?(puntos|segundos|seg)/);
  if (m) {
    s.goal = m[2] === 'puntos' ? { type: 'puntos', value: Number(m[1]) } : { type: 'tiempo', value: Number(m[1]) };
    changed = true;
  }
  for (const [scene, words] of SCENE_WORDS) {
    if (has(text, ['en el', 'en la', 'fondo', 'escenario', 'mundo']) && has(text, words) && s.scene !== scene) {
      s.scene = scene;
      changed = true;
    }
  }
  // "agrega/pon un X" → new good thing; "esquiva/cuidado con X" → new bad thing
  const things = findThings(text);
  const ms = markers(text);
  for (const t of things) {
    const used = [...s.good, ...s.bad, ...s.powerups].some((x) => x.emoji === t.emoji) || s.hero.emoji === t.emoji;
    if (used) continue;
    if (isBad(ms, t.pos)) {
      if (s.bad.length >= LIMITS.bad) s.bad.shift();
      s.bad.push({ emoji: t.emoji });
    } else if (has(text, ['heroe', 'personaje', 'protagonista', 'jugador'])) {
      s.hero = { ...s.hero, kind: 'emoji', emoji: t.emoji };
    } else {
      if (s.good.length >= LIMITS.good) s.good.shift();
      s.good.push({ emoji: t.emoji, points: 15 });
    }
    changed = true;
  }
  return { spec: normalizeSpec(s), changed };
}

/** Builds a game from an idea, or tweaks `base` when given. */
export function localGenerate(idea: string, base?: GameSpec): GameSpec {
  const text = plain(idea).slice(0, LIMITS.idea);
  if (base) {
    const t = tweak(base, text);
    if (t.changed) return t.spec;
    // nothing recognized: a small surprise so the kid sees a change
    return normalizeSpec({ ...base, speed: Math.min(5, base.speed + 1), scene: base.scene });
  }

  const mechanic = MECHANIC_WORDS.find(([, words]) => has(text, words))?.[0] ?? 'atrapa';
  const scene = SCENE_WORDS.find(([, words]) => has(text, words))?.[0] ?? 'cielo';
  const things = findThings(text);
  const ms = markers(text);

  // the hero is the first character named before any "do this / avoid that" word
  const firstMarker = ms[0]?.pos ?? Infinity;
  const heroThing = things.find((t) => HERO_STEMS.has(t.stem) && t.pos < firstMarker) ?? things.find((t) => HERO_STEMS.has(t.stem) && !isBad(ms, t.pos) && !ms.length);
  const rest = things.filter((t) => t !== heroThing);
  const good = rest.filter((t) => !isBad(ms, t.pos)).slice(0, LIMITS.good);
  const bad = rest.filter((t) => isBad(ms, t.pos)).slice(0, LIMITS.bad);

  const d = defaultSpec(mechanic);
  const h = hash(text);
  const goodItems = good.length ? good.map((g, i) => ({ emoji: g.emoji, points: [10, 20, 30, 40][i] ?? 10 })) : d.good;
  const badItems = bad.length ? bad.map((b) => ({ emoji: b.emoji })) : mechanic === 'salta' ? [{ emoji: '🪨' }, { emoji: '🌵' }] : scene === 'espacio' ? [{ emoji: '☄️' }] : [{ emoji: '🪨' }];
  const rapido = has(text, ['rapido', 'veloz', 'dificil']);
  const facil = has(text, ['facil', 'lento', 'tranquilo']);

  return normalizeSpec({
    v: 1,
    title: titleFrom(idea),
    emoji: heroThing?.emoji ?? goodItems[0]!.emoji,
    mechanic,
    scene,
    hero: heroThing && heroThing.emoji !== '🐼' ? { kind: 'emoji', emoji: heroThing.emoji, color: COLORS[h % COLORS.length] } : { kind: 'bicho', emoji: '🐼', color: COLORS[h % COLORS.length] },
    good: goodItems,
    bad: badItems,
    powerups: [{ emoji: POWER_DEFAULT[(['escudo', 'doble', 'lento', 'vida'] as Effect[])[h % 4]!], effect: (['escudo', 'doble', 'lento', 'vida'] as Effect[])[h % 4]! }],
    speed: rapido ? 4 : facil ? 2 : 3,
    amount: 3,
    gravity: has(text, ['luna', 'espacio', 'flota']) ? 3 : 2,
    lives: facil ? 4 : 3,
    goal: mechanic === 'salta' || mechanic === 'esquiva' ? { type: 'tiempo', value: 40 } : { type: 'puntos', value: 200 },
    messages: DEFAULT_MESSAGES[mechanic],
  });
}
