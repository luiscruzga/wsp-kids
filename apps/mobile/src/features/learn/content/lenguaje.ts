/** Lenguaje y comunicación: sílabas, sinónimos/antónimos, ortografía, clases de palabras y cuentos. */
import { fill, mc, order, term, tf, type BankItem, type GlossaryItem } from './build';

export type LenguajeTopic = 'silabas' | 'sinonimos' | 'ortografia' | 'palabras';

export const LENGUAJE_TOPICS: { id: LenguajeTopic; title: string; emoji: string; world: string; minGrade: number }[] = [
  { id: 'silabas', title: 'Sílabas', emoji: '🧱', world: 'La fábrica de sílabas', minGrade: 1 },
  { id: 'ortografia', title: 'Ortografía', emoji: '✍️', world: 'El bosque de las letras', minGrade: 1 },
  { id: 'sinonimos', title: 'Sinónimos y antónimos', emoji: '🔁', world: 'El espejo de las palabras', minGrade: 2 },
  { id: 'palabras', title: 'Clases de palabras', emoji: '🏷️', world: 'La ciudad de las palabras', minGrade: 2 },
];

// [word, syllables]
const SYL: [string, string[]][] = [
  ['casa', ['ca', 'sa']],
  ['perro', ['pe', 'rro']],
  ['pelota', ['pe', 'lo', 'ta']],
  ['zapato', ['za', 'pa', 'to']],
  ['camisa', ['ca', 'mi', 'sa']],
  ['ventana', ['ven', 'ta', 'na']],
  ['mochila', ['mo', 'chi', 'la']],
  ['tortuga', ['tor', 'tu', 'ga']],
  ['conejo', ['co', 'ne', 'jo']],
  ['caballo', ['ca', 'ba', 'llo']],
  ['estrella', ['es', 'tre', 'lla']],
  ['montaña', ['mon', 'ta', 'ña']],
  ['caracol', ['ca', 'ra', 'col']],
  ['mariposa', ['ma', 'ri', 'po', 'sa']],
  ['elefante', ['e', 'le', 'fan', 'te']],
  ['chocolate', ['cho', 'co', 'la', 'te']],
  ['bicicleta', ['bi', 'ci', 'cle', 'ta']],
  ['empanada', ['em', 'pa', 'na', 'da']],
  ['cuaderno', ['cua', 'der', 'no']],
  ['paraguas', ['pa', 'ra', 'guas']],
  ['hipopótamo', ['hi', 'po', 'pó', 'ta', 'mo']],
  ['teléfono', ['te', 'lé', 'fo', 'no']],
  ['pájaro', ['pá', 'ja', 'ro']],
  ['árbol', ['ár', 'bol']],
  ['ratón', ['ra', 'tón']],
  ['sol', ['sol']],
  ['flor', ['flor']],
  ['pan', ['pan']],
];

const COUNT_WORD = ['', 'una', 'dos', 'tres', 'cuatro', 'cinco'];

function silabas(): BankItem[] {
  const out: BankItem[] = [];
  SYL.forEach(([word, s], i) => {
    const g = s.length >= 5 ? 3 : s.some((x) => /[áéíóú]/.test(x)) ? 2 : 1;
    const nums = ['1', '2', '3', '4', '5'];
    out.push(mc(g, 'silabas', `¿Cuántas sílabas tiene "${word}"?`, String(s.length), nums.filter((x) => x !== String(s.length)).slice(0, 3), `${s.join('-')}: ${COUNT_WORD[s.length]} ${s.length === 1 ? 'sílaba' : 'sílabas'}.`));
    if (s.length >= 3) out.push(order(g, 'silabas', `Ordena las sílabas para formar "${word}"`, s, s.join('-')));
    if (s.length >= 2 && i % 2 === 0) {
      const right = s.join('-');
      const joined = s.join('');
      const wrong1 = `${joined.slice(0, s[0]!.length + 1)}-${joined.slice(s[0]!.length + 1)}`;
      const wrong2 = s.length > 2 ? `${s[0]}${s[1]}-${s.slice(2).join('-')}` : `${joined[0]}-${joined.slice(1)}`;
      const wrongs = [...new Set([wrong1, wrong2])].filter((x) => x !== right);
      if (wrongs.length) out.push(mc(g, 'silabas', `¿Cómo se separa "${word}" en sílabas?`, right, wrongs, right));
    }
  });
  out.push(
    mc(3, 'silabas', '¿Cuál es la sílaba tónica (la que suena más fuerte) de "árbol"?', 'ár', ['bol']),
    mc(3, 'silabas', '¿Cuál es la sílaba tónica de "ventana"?', 'ta', ['ven', 'na']),
    mc(3, 'silabas', '¿Cuál es la sílaba tónica de "ratón"?', 'tón', ['ra']),
    mc(3, 'silabas', '¿Cuál es la sílaba tónica de "pájaro"?', 'pá', ['ja', 'ro']),
    mc(4, 'silabas', '"Camión" es una palabra…', 'Aguda', ['Grave', 'Esdrújula'], 'La sílaba tónica es la última: ca-MIÓN.'),
    mc(4, 'silabas', '"Lápiz" es una palabra…', 'Grave', ['Aguda', 'Esdrújula'], 'La sílaba tónica es la penúltima: LÁ-piz.'),
    mc(4, 'silabas', '"Música" es una palabra…', 'Esdrújula', ['Aguda', 'Grave'], 'La sílaba tónica es la antepenúltima: MÚ-si-ca.'),
    tf(4, 'silabas', 'Todas las palabras esdrújulas llevan tilde.', true, 'Por ejemplo: pájaro, música, plátano.'),
  );
  return out;
}

const SYN: [string, string, string[]][] = [
  ['feliz', 'contento', ['triste', 'enojado', 'cansado']],
  ['rápido', 'veloz', ['lento', 'tranquilo', 'pesado']],
  ['bonito', 'lindo', ['feo', 'chico', 'viejo']],
  ['comenzar', 'empezar', ['terminar', 'dormir', 'parar']],
  ['mirar', 'observar', ['escuchar', 'cerrar', 'olvidar']],
  ['cansado', 'agotado', ['descansado', 'alegre', 'rápido']],
  ['enorme', 'gigante', ['pequeño', 'delgado', 'liviano']],
  ['hablar', 'conversar', ['callar', 'correr', 'comer']],
  ['regalo', 'obsequio', ['castigo', 'juguete', 'paquete']],
  ['alumno', 'estudiante', ['profesor', 'director', 'vecino']],
  ['asustado', 'temeroso', ['valiente', 'feliz', 'aburrido']],
  ['sabroso', 'delicioso', ['desabrido', 'frío', 'duro']],
];
const ANT: [string, string, string[]][] = [
  ['alto', 'bajo', ['grande', 'largo', 'fuerte']],
  ['frío', 'caliente', ['helado', 'fresco', 'mojado']],
  ['día', 'noche', ['tarde', 'mañana', 'sol']],
  ['abrir', 'cerrar', ['mirar', 'empujar', 'saltar']],
  ['lleno', 'vacío', ['grande', 'pesado', 'completo']],
  ['rápido', 'lento', ['veloz', 'ágil', 'listo']],
  ['alegre', 'triste', ['contento', 'feliz', 'risueño']],
  ['limpio', 'sucio', ['ordenado', 'brillante', 'nuevo']],
  ['entrar', 'salir', ['pasar', 'llegar', 'volver']],
  ['encender', 'apagar', ['prender', 'brillar', 'mover']],
  ['cerca', 'lejos', ['junto', 'aquí', 'al lado']],
  ['ganar', 'perder', ['jugar', 'lograr', 'triunfar']],
  ['duro', 'blando', ['firme', 'fuerte', 'áspero']],
  ['subir', 'bajar', ['trepar', 'saltar', 'escalar']],
  ['mucho', 'poco', ['bastante', 'harto', 'todo']],
];

function sinonimos(): BankItem[] {
  const out: BankItem[] = [];
  SYN.forEach(([a, b, no], i) => {
    out.push(mc(i < 6 ? 2 : 3, 'sinonimos', `¿Cuál es un sinónimo (significa lo mismo) de "${a}"?`, b, no, `"${a}" y "${b}" significan casi lo mismo.`));
  });
  ANT.forEach(([a, b, no], i) => {
    out.push(mc(i < 8 ? 2 : 3, 'sinonimos', `¿Cuál es el antónimo (lo contrario) de "${a}"?`, b, no, `Lo contrario de "${a}" es "${b}".`));
  });
  out.push(
    tf(2, 'sinonimos', '"Grande" y "pequeño" son sinónimos.', false, 'Son antónimos: significan lo contrario.'),
    tf(2, 'sinonimos', '"Contento" y "alegre" son sinónimos.', true),
    tf(3, 'sinonimos', '"Subir" y "bajar" son antónimos.', true),
    tf(3, 'sinonimos', '"Empezar" y "terminar" son sinónimos.', false, 'Son antónimos.'),
  );
  return out;
}

// [right, wrong, hint emoji, grade, rule]
const SPELL: [string, string, string, number, string][] = [
  ['vaca', 'baca', '🐮', 1, 'b/v'],
  ['burro', 'vurro', '🫏', 1, 'b/v'],
  ['ballena', 'vallena', '🐋', 1, 'b/v'],
  ['vela', 'bela', '🕯️', 1, 'b/v'],
  ['nube', 'nuve', '☁️', 1, 'b/v'],
  ['uva', 'uba', '🍇', 1, 'b/v'],
  ['bota', 'vota', '👢', 2, 'b/v'],
  ['volcán', 'bolcán', '🌋', 2, 'b/v'],
  ['invierno', 'imvierno', '❄️', 3, 'b/v'],
  ['abeja', 'aveja', '🐝', 2, 'b/v'],
  ['zapato', 'sapato', '👞', 1, 'c/s/z'],
  ['cielo', 'sielo', '🌤️', 2, 'c/s/z'],
  ['sopa', 'zopa', '🍲', 1, 'c/s/z'],
  ['zorro', 'sorro', '🦊', 1, 'c/s/z'],
  ['cereza', 'sereza', '🍒', 2, 'c/s/z'],
  ['taza', 'tasa', '☕', 2, 'c/s/z'],
  ['cocina', 'cosina', '🍳', 2, 'c/s/z'],
  ['huevo', 'uevo', '🥚', 1, 'h'],
  ['helado', 'elado', '🍦', 1, 'h'],
  ['hoja', 'oja', '🍃', 1, 'h'],
  ['hormiga', 'ormiga', '🐜', 2, 'h'],
  ['hielo', 'ielo', '🧊', 2, 'h'],
  ['búho', 'búo', '🦉', 3, 'h'],
  ['zanahoria', 'zanaoria', '🥕', 3, 'h'],
  ['llave', 'yave', '🔑', 2, 'll/y'],
  ['lluvia', 'yuvia', '🌧️', 2, 'll/y'],
  ['pollo', 'poyo', '🐥', 2, 'll/y'],
  ['playa', 'plalla', '🏖️', 2, 'll/y'],
  ['payaso', 'pallaso', '🤡', 2, 'll/y'],
  ['silla', 'siya', '🪑', 2, 'll/y'],
  ['camión', 'camion', '🚚', 3, 'tilde'],
  ['árbol', 'arbol', '🌳', 3, 'tilde'],
  ['lápiz', 'lapiz', '✏️', 3, 'tilde'],
  ['canción', 'cancion', '🎵', 3, 'tilde'],
  ['sofá', 'sofa', '🛋️', 3, 'tilde'],
  ['música', 'musica', '🎶', 4, 'tilde'],
  ['teléfono', 'telefono', '📞', 4, 'tilde'],
  ['campana', 'canpana', '🔔', 2, 'mp/mb'],
  ['hombre', 'honbre', '🧑', 3, 'mp/mb'],
  ['sombrero', 'sonbrero', '👒', 2, 'mp/mb'],
];

function ortografia(): BankItem[] {
  const out: BankItem[] = [];
  SPELL.forEach(([ok, no, emoji, g, rule], i) => {
    out.push(mc(g, 'ortografia', `${emoji} ¿Cuál está bien escrita?`, ok, [no], `Se escribe "${ok}" (${rule}).`));
    if (i % 2 === 0 && rule !== 'tilde') {
      // hide the tricky letter(s)
      const tricky = rule === 'h' ? 'h' : rule === 'mp/mb' ? 'm' : null;
      const masked = tricky ? ok.replace(tricky, '_') : ok.replace(/[bvcszy]|ll/, '_');
      out.push(fill(g, 'ortografia', `${emoji} Completa la palabra: ${masked}`, ok, `Se escribe "${ok}".`));
    }
  });
  out.push(
    tf(2, 'ortografia', 'Antes de "p" y "b" se escribe "m", como en "campo" y "hombre".', true),
    tf(1, 'ortografia', 'Los nombres de personas, como "Sofía", empiezan con mayúscula.', true),
    tf(1, 'ortografia', 'Los nombres de ciudades, como "Valparaíso", se escriben con minúscula.', false, 'Los nombres propios van con mayúscula.'),
    tf(2, 'ortografia', 'Después de un punto seguido se empieza con mayúscula.', true),
    mc(3, 'ortografia', '¿Cuál es el plural de "lápiz"?', 'lápices', ['lápizes', 'lápiz', 'lápis']),
    mc(3, 'ortografia', '¿Cuál es el plural de "pez"?', 'peces', ['pezes', 'pez', 'peses']),
    mc(2, 'ortografia', '¿Qué signos van en una pregunta en español?', '¿ ?', ['¡ !', '« »', '( )']),
    mc(2, 'ortografia', '¿Qué signos van en una exclamación?', '¡ !', ['¿ ?', '« »', '( )']),
    tf(4, 'ortografia', 'Las palabras agudas terminadas en n, s o vocal llevan tilde, como "camión".', true),
    tf(4, 'ortografia', 'Las palabras graves terminadas en n, s o vocal llevan tilde.', false, 'Las graves llevan tilde cuando NO terminan en n, s o vocal, como "lápiz" o "árbol".'),
  );
  return out;
}

function palabras(): BankItem[] {
  const S = 'Sustantivo';
  const A = 'Adjetivo';
  const V = 'Verbo';
  const kinds = [S, A, V];
  const items: [string, string, number][] = [
    ['mesa', S, 2], ['perro', S, 2], ['escuela', S, 2], ['manzana', S, 2], ['Chile', S, 3], ['amistad', S, 4],
    ['azul', A, 2], ['feliz', A, 2], ['grande', A, 2], ['suave', A, 3], ['valiente', A, 3], ['ruidoso', A, 4],
    ['saltar', V, 2], ['comer', V, 2], ['cantamos', V, 3], ['dibuja', V, 3], ['corrieron', V, 4], ['leer', V, 2],
  ];
  const out: BankItem[] = items.map(([w, k, g]) => mc(g, 'palabras', `¿Qué tipo de palabra es "${w}"?`, k, kinds.filter((x) => x !== k), k === S ? 'Nombra personas, animales, cosas, lugares o ideas.' : k === A ? 'Dice cómo es algo o alguien.' : 'Indica una acción.'));
  out.push(
    mc(2, 'palabras', 'En "El perro corre en el parque", ¿cuál es el verbo?', 'corre', ['perro', 'parque', 'el']),
    mc(2, 'palabras', 'En "La casa roja es grande", ¿cuál es el sustantivo?', 'casa', ['roja', 'grande', 'es']),
    mc(3, 'palabras', 'En "La gata blanca duerme", ¿cuál es el adjetivo?', 'blanca', ['gata', 'duerme', 'la']),
    mc(3, 'palabras', 'En "Los niños juegan felices", ¿cuál es el verbo?', 'juegan', ['niños', 'felices', 'los']),
    mc(2, 'palabras', '¿Cuál de estas palabras es un artículo?', 'la', ['mesa', 'saltar', 'verde']),
    mc(3, 'palabras', '¿Cuál es un sustantivo propio?', 'Valparaíso', ['ciudad', 'puerto', 'barco']),
    mc(3, 'palabras', '¿Cuál es el femenino de "león"?', 'leona', ['leóna', 'leones', 'leoncito']),
    mc(3, 'palabras', '¿Cuál es el femenino de "caballo"?', 'yegua', ['caballa', 'potro', 'vaca']),
    mc(3, 'palabras', '¿Cuál es el plural de "flor"?', 'flores', ['flors', 'floras', 'flor']),
    mc(4, 'palabras', 'En "Ayer jugué fútbol", ¿en qué tiempo está el verbo?', 'Pasado', ['Presente', 'Futuro']),
    mc(4, 'palabras', 'En "Mañana viajaremos al sur", ¿en qué tiempo está el verbo?', 'Futuro', ['Presente', 'Pasado']),
    mc(4, 'palabras', 'En "Hoy leo un cuento", ¿en qué tiempo está el verbo?', 'Presente', ['Pasado', 'Futuro']),
    tf(2, 'palabras', '"Correr" es un verbo.', true),
    tf(2, 'palabras', '"Bonito" es un sustantivo.', false, '"Bonito" es un adjetivo: dice cómo es algo.'),
    tf(3, 'palabras', 'Los adjetivos dicen cómo son los sustantivos.', true),
    order(3, 'palabras', 'Ordena las palabras para formar una oración', ['El', 'gato', 'toma', 'leche'], 'El gato toma leche.'),
    order(3, 'palabras', 'Ordena las palabras para formar una oración', ['Mi', 'abuela', 'cocina', 'empanadas'], 'Mi abuela cocina empanadas.'),
  );
  return out;
}

export const LENGUAJE_BANKS: Record<LenguajeTopic, BankItem[]> = {
  silabas: silabas(),
  sinonimos: sinonimos(),
  ortografia: ortografia(),
  palabras: palabras(),
};

export const LENGUAJE_GLOSSARY: GlossaryItem[] = [
  term(1, 'silabas', 'Sílaba', 'Cada golpe de voz de una palabra', 'ca-sa'),
  term(3, 'silabas', 'Sílaba tónica', 'La sílaba que suena más fuerte'),
  term(4, 'silabas', 'Palabra aguda', 'Su sílaba tónica es la última', 'ca-MIÓN'),
  term(4, 'silabas', 'Palabra grave', 'Su sílaba tónica es la penúltima', 'LÁ-piz'),
  term(4, 'silabas', 'Esdrújula', 'Su sílaba tónica es la antepenúltima', 'PÁ-ja-ro'),
  term(2, 'sinonimos', 'Sinónimo', 'Palabra que significa lo mismo que otra'),
  term(2, 'sinonimos', 'Antónimo', 'Palabra que significa lo contrario de otra'),
  term(2, 'palabras', 'Sustantivo', 'Nombra personas, animales, cosas o lugares'),
  term(2, 'palabras', 'Adjetivo', 'Dice cómo es un sustantivo'),
  term(2, 'palabras', 'Verbo', 'Palabra que indica una acción'),
  term(2, 'palabras', 'Artículo', 'Acompaña al sustantivo: el, la, los, las, un, una'),
  term(3, 'ortografia', 'Tilde', 'Rayita que marca la sílaba que suena más fuerte'),
  term(1, 'ortografia', 'Mayúscula', 'Letra grande al inicio de nombres y oraciones'),
  term(2, 'ortografia', 'Punto', 'Signo que marca el final de una oración'),
];

// ---------- Mini-cuentos originales (packs tipo "libro") ----------

export interface Story {
  id: string;
  title: string;
  emoji: string;
  world: string;
  minGrade: number;
  text: string;
  questions: BankItem[];
  vocab: GlossaryItem[];
}

export const STORIES: Story[] = [
  {
    id: 'semilla',
    title: 'Lupe y la semilla',
    emoji: '🌱',
    world: 'El huerto de Lupe',
    minGrade: 1,
    text:
      'Lupe encontró una semilla pequeñita en el patio de su abuela Rosa. "¿Qué será?", preguntó Lupe. "Plántala y lo sabrás", le respondió la abuela.\n\n' +
      'Lupe hizo un hoyito en la tierra, puso la semilla y la tapó. Todos los días la regaba con su regadera amarilla. Su perro Canela la miraba moviendo la cola.\n\n' +
      'Pasaron muchos días y no pasaba nada. Lupe estaba un poco triste. Pero una mañana vio un brote verde. "¡Está creciendo!", gritó feliz.\n\n' +
      'Con el sol y el agua, la planta creció y creció. Al final del verano tenía un girasol enorme, más alto que Lupe. "La paciencia también se riega", dijo la abuela Rosa, y las dos se rieron.',
    questions: [
      mc(1, 'personajes', '¿Quién encontró la semilla?', 'Lupe', ['La abuela Rosa', 'Canela', 'El jardinero'], 'Lupe la encontró en el patio de su abuela.'),
      mc(1, 'lugar', '¿Dónde encontró Lupe la semilla?', 'En el patio de su abuela', ['En el colegio', 'En la playa', 'En una tienda']),
      mc(1, 'personajes', '¿Cómo se llama el perro?', 'Canela', ['Rosa', 'Lupe', 'Girasol']),
      mc(1, 'hechos', '¿De qué color era la regadera?', 'Amarilla', ['Roja', 'Azul', 'Verde']),
      mc(1, 'hechos', '¿En qué se convirtió la semilla?', 'En un girasol', ['En un árbol de manzanas', 'En una rosa', 'En un cactus']),
      mc(2, 'quien-lo-dijo', '¿Quién dijo "Plántala y lo sabrás"?', 'La abuela Rosa', ['Lupe', 'Canela', 'La mamá de Lupe']),
      mc(2, 'quien-lo-dijo', '¿Quién gritó "¡Está creciendo!"?', 'Lupe', ['La abuela Rosa', 'Canela', 'Un vecino']),
      mc(2, 'hechos', '¿Cómo se sentía Lupe cuando no pasaba nada?', 'Un poco triste', ['Muy enojada', 'Asustada', 'Aburrida de su perro']),
      tf(1, 'hechos', 'Lupe regaba la semilla todos los días.', true),
      tf(1, 'hechos', 'El girasol quedó más bajito que Lupe.', false, 'Quedó más alto que Lupe.'),
      mc(2, 'hechos', '¿Qué quiso decir la abuela con "la paciencia también se riega"?', 'Que hay que saber esperar', ['Que hay que regar más', 'Que la planta estaba seca', 'Que la paciencia es una flor']),
      order(1, 'orden', 'Ordena lo que pasó en el cuento', ['Lupe encuentra una semilla', 'Lupe planta la semilla', 'Aparece un brote verde', 'Crece un girasol enorme']),
    ],
    vocab: [term(1, 'cuento', 'Semilla', 'Parte de la planta de donde nace una nueva planta'), term(1, 'cuento', 'Brote', 'Planta muy pequeña que recién sale de la tierra'), term(1, 'cuento', 'Regadera', 'Recipiente para regar las plantas'), term(2, 'cuento', 'Paciencia', 'Saber esperar con calma')],
  },
  {
    id: 'pinguino',
    title: 'Tito, el pingüino que quería volar',
    emoji: '🐧',
    world: 'La costa de Tito',
    minGrade: 2,
    text:
      'Tito era un pingüino de Humboldt que vivía en una isla frente a la costa del norte de Chile. Cada tarde miraba a las gaviotas volar y suspiraba: "Yo también quiero volar".\n\n' +
      'Un día subió a una roca alta, abrió sus aletas y saltó. ¡Splash! Cayó al mar. Su amiga, la nutria Chungungo, se rio con cariño: "Tito, tus aletas no son para el cielo".\n\n' +
      'Tito se sintió desanimado. Pero entonces vio un cardumen de peces plateados y nadó detrás de ellos. Iba tan rápido que parecía una flecha bajo el agua.\n\n' +
      '"¡Estás volando!", le gritó Chungungo. "Sí", dijo Tito sonriendo, "¡vuelo debajo del agua!". Desde ese día, Tito dejó de mirar el cielo con pena y se convirtió en el nadador más veloz de la isla.',
    questions: [
      mc(2, 'personajes', '¿Qué animal es Tito?', 'Un pingüino', ['Una gaviota', 'Una nutria', 'Un pez']),
      mc(2, 'lugar', '¿Dónde vivía Tito?', 'En una isla frente al norte de Chile', ['En la Antártica', 'En un zoológico', 'En un lago del sur']),
      mc(2, 'personajes', '¿Quién era la amiga de Tito?', 'La nutria Chungungo', ['Una gaviota', 'Un delfín', 'Una ballena']),
      mc(2, 'hechos', '¿Qué quería hacer Tito?', 'Volar', ['Cantar', 'Dormir todo el día', 'Comer gaviotas']),
      mc(2, 'hechos', '¿Qué pasó cuando Tito saltó desde la roca?', 'Cayó al mar', ['Voló hasta las nubes', 'Se quedó en la roca', 'Aterrizó en la playa']),
      mc(2, 'quien-lo-dijo', '¿Quién dijo "Tus aletas no son para el cielo"?', 'Chungungo', ['Tito', 'Una gaviota', 'El narrador']),
      mc(2, 'quien-lo-dijo', '¿Quién dijo "¡Vuelo debajo del agua!"?', 'Tito', ['Chungungo', 'Una gaviota', 'Un pez']),
      mc(3, 'hechos', '¿A qué se parecía Tito nadando?', 'A una flecha', ['A una piedra', 'A una tortuga', 'A un globo']),
      mc(3, 'hechos', '¿Cuál es la enseñanza del cuento?', 'Cada uno tiene sus propios talentos', ['Hay que saltar de las rocas', 'Los pingüinos no saben nadar', 'Es mejor no tener amigos']),
      tf(2, 'hechos', 'Al final, Tito se convirtió en el nadador más veloz de la isla.', true),
      tf(2, 'hechos', 'Chungungo se burló de Tito con maldad.', false, 'Se rio con cariño.'),
      order(2, 'orden', 'Ordena lo que pasó en el cuento', ['Tito mira volar a las gaviotas', 'Tito salta desde una roca', 'Tito persigue un cardumen', 'Tito descubre que "vuela" bajo el agua']),
    ],
    vocab: [term(2, 'cuento', 'Aletas', 'Las "alas" que usan los pingüinos para nadar'), term(2, 'cuento', 'Cardumen', 'Grupo grande de peces que nadan juntos'), term(3, 'cuento', 'Desanimado', 'Sin ganas, un poco triste'), term(2, 'cuento', 'Veloz', 'Muy rápido')],
  },
  {
    id: 'faro',
    title: 'El faro de los libros',
    emoji: '🗼',
    world: 'El faro de Chiloé',
    minGrade: 3,
    text:
      'Amanda pasó las vacaciones de invierno en Chiloé, en la casa de su abuelo Efraín, que cuidaba un viejo faro. Afuera llovía sin parar y Amanda se aburría.\n\n' +
      '"Sube a lo más alto del faro", le dijo el abuelo. "Ahí guardo un tesoro". Amanda subió los ciento veinte escalones, contándolos uno por uno. Arriba encontró un baúl de madera lleno de libros.\n\n' +
      'Había libros de piratas, de volcanes, de estrellas y de animales del bosque. Amanda empezó a leer uno sobre una niña que navegaba entre islas. Leyó tanto que se le olvidó la lluvia.\n\n' +
      'Esa noche, mientras la luz del faro giraba sobre el mar, Amanda le preguntó al abuelo: "¿Por qué guardas los libros aquí arriba?". Él sonrió: "Porque el faro guía a los barcos, y los libros guían a las personas". Amanda decidió que, cuando volviera a Santiago, abriría una pequeña biblioteca en su curso.',
    questions: [
      mc(3, 'personajes', '¿Cómo se llama el abuelo de Amanda?', 'Efraín', ['Rosa', 'Tito', 'Santiago']),
      mc(3, 'lugar', '¿Dónde pasó Amanda las vacaciones?', 'En Chiloé', ['En Arica', 'En Santiago', 'En Punta Arenas']),
      mc(3, 'hechos', '¿En qué estación del año ocurre el cuento?', 'Invierno', ['Verano', 'Primavera', 'Otoño']),
      mc(3, 'hechos', '¿Cuántos escalones subió Amanda?', '120', ['12', '200', '1.000']),
      mc(3, 'hechos', '¿Qué tesoro encontró Amanda?', 'Un baúl lleno de libros', ['Monedas de oro', 'Un mapa pirata', 'Un telescopio']),
      mc(3, 'quien-lo-dijo', '¿Quién dijo "Ahí guardo un tesoro"?', 'El abuelo Efraín', ['Amanda', 'Un pirata', 'La mamá de Amanda']),
      mc(3, 'quien-lo-dijo', '¿Quién preguntó "¿Por qué guardas los libros aquí arriba?"?', 'Amanda', ['El abuelo', 'Un marinero', 'Una profesora']),
      mc(4, 'hechos', 'Según el abuelo, ¿qué hacen los libros?', 'Guían a las personas', ['Guían a los barcos', 'Apagan la luz', 'Hacen llover']),
      mc(4, 'hechos', '¿Qué decidió hacer Amanda al volver a Santiago?', 'Abrir una biblioteca en su curso', ['Comprar un faro', 'Ser pirata', 'No leer nunca más']),
      tf(3, 'hechos', 'Amanda se aburría porque llovía mucho.', true),
      tf(3, 'hechos', 'El libro que leyó Amanda era sobre dinosaurios.', false, 'Era sobre una niña que navegaba entre islas.'),
      order(3, 'orden', 'Ordena lo que pasó en el cuento', ['Amanda se aburre por la lluvia', 'Sube los escalones del faro', 'Encuentra el baúl con libros', 'Decide abrir una biblioteca']),
    ],
    vocab: [term(3, 'cuento', 'Faro', 'Torre con una luz que guía a los barcos de noche'), term(3, 'cuento', 'Baúl', 'Caja grande con tapa para guardar cosas'), term(3, 'cuento', 'Navegar', 'Viajar en barco por el agua'), term(3, 'cuento', 'Biblioteca', 'Lugar donde se guardan y prestan libros')],
  },
  {
    id: 'queque',
    title: 'El misterio del queque',
    emoji: '🔍',
    world: 'La casa del misterio',
    minGrade: 4,
    text:
      'El domingo, la mamá de Benjamín horneó un queque de naranja para la once. Lo dejó enfriando sobre la mesa de la cocina y salió a comprar pan.\n\n' +
      'Cuando volvió, ¡el queque no estaba! Solo quedaba el plato con algunas migas. "Esto es un caso para la detective Isidora", dijo Benjamín, y llamó a su hermana mayor.\n\n' +
      'Isidora sacó su lupa. En el suelo había huellas pequeñas y redondas que iban hacia el patio. "No son de zapato", dijo. "Son de patitas". Junto a la puerta encontró un pelo largo y blanco.\n\n' +
      'Siguieron las huellas hasta la casita del perro Copito, que dormía con la guata llena y migas en los bigotes. "Caso resuelto", anunció Isidora. Todos se rieron, menos Copito, que solo bostezó. Esa tarde, la mamá horneó otro queque y esta vez lo guardó en una alacena alta.',
    questions: [
      mc(4, 'hechos', '¿De qué era el queque?', 'De naranja', ['De chocolate', 'De limón', 'De frutilla']),
      mc(4, 'personajes', '¿Quién es la detective del cuento?', 'Isidora', ['Benjamín', 'La mamá', 'Copito']),
      mc(4, 'personajes', '¿Qué relación tiene Isidora con Benjamín?', 'Es su hermana mayor', ['Es su prima', 'Es su vecina', 'Es su profesora']),
      mc(4, 'hechos', '¿Por qué salió la mamá de la casa?', 'A comprar pan', ['A pasear al perro', 'A trabajar', 'A buscar a Isidora']),
      mc(4, 'hechos', '¿Qué pista encontró Isidora junto a la puerta?', 'Un pelo largo y blanco', ['Un zapato', 'Una llave', 'Una nota']),
      mc(4, 'hechos', '¿Cómo eran las huellas?', 'Pequeñas y redondas, de patitas', ['Grandes, de zapato', 'De bicicleta', 'No había huellas']),
      mc(4, 'personajes', '¿Quién se comió el queque?', 'Copito, el perro', ['Benjamín', 'Isidora', 'Un vecino']),
      mc(4, 'quien-lo-dijo', '¿Quién dijo "Esto es un caso para la detective Isidora"?', 'Benjamín', ['La mamá', 'Isidora', 'Copito']),
      mc(4, 'quien-lo-dijo', '¿Quién anunció "Caso resuelto"?', 'Isidora', ['Benjamín', 'La mamá', 'El papá']),
      mc(5, 'hechos', '¿Qué hizo la mamá para que no volviera a pasar?', 'Guardó el queque en una alacena alta', ['Castigó a Copito', 'No horneó más', 'Cerró la cocina con llave']),
      tf(4, 'hechos', 'El misterio ocurrió un domingo.', true),
      tf(4, 'hechos', 'Copito estaba despierto y ladrando cuando lo encontraron.', false, 'Estaba durmiendo con la guata llena.'),
      order(4, 'orden', 'Ordena las pistas como las encontró Isidora', ['Plato con migas', 'Huellas de patitas', 'Pelo largo y blanco', 'Copito con migas en los bigotes']),
    ],
    vocab: [term(4, 'cuento', 'Detective', 'Persona que investiga misterios'), term(4, 'cuento', 'Lupa', 'Lente que hace ver las cosas más grandes'), term(4, 'cuento', 'Pista', 'Señal que ayuda a resolver un misterio'), term(4, 'cuento', 'Alacena', 'Mueble de cocina para guardar alimentos'), term(4, 'cuento', 'Once', 'Comida de la tarde en Chile')],
  },
  {
    id: 'nube',
    title: 'Nubecita quiere jugar',
    emoji: '☁️',
    world: 'El cielo de Nubecita',
    minGrade: 1,
    text:
      'Nubecita era una nube blanca y chiquitita. Un día vio a unos niños jugando a la pelota en el parque. "¡Yo también quiero jugar!", dijo.\n\n' +
      'Bajó un poquito y tapó el sol. Los niños sintieron frío. "Uy, qué nube tan grande", dijo Tomás. Nubecita se puso triste: ella no quería molestar.\n\n' +
      'Entonces el viento le sopló una idea al oído. Nubecita se movió y dejó pasar el sol. Después hizo formas en el cielo: un conejo, un barco y una estrella.\n\n' +
      '"¡Miren, la nube está jugando con nosotros!", gritó Ema. Desde ese día, Nubecita juega a las adivinanzas con los niños del parque.',
    questions: [
      mc(1, 'personajes', '¿Quién es el personaje principal?', 'Nubecita', ['Tomás', 'Ema', 'El sol']),
      mc(1, 'hechos', '¿De qué color era Nubecita?', 'Blanca', ['Gris', 'Rosada', 'Azul']),
      mc(1, 'lugar', '¿Dónde jugaban los niños?', 'En el parque', ['En la playa', 'En el colegio', 'En la casa']),
      mc(1, 'hechos', '¿A qué jugaban los niños?', 'A la pelota', ['A las escondidas', 'Al luche', 'A la cuerda']),
      mc(1, 'hechos', '¿Qué pasó cuando Nubecita tapó el sol?', 'Los niños sintieron frío', ['Empezó a nevar', 'Salió un arcoíris', 'Los niños se fueron a dormir']),
      mc(1, 'personajes', '¿Quién le dio una idea a Nubecita?', 'El viento', ['La luna', 'Tomás', 'Un pájaro']),
      mc(1, 'hechos', '¿Qué forma NO hizo Nubecita?', 'Un perro', ['Un conejo', 'Un barco', 'Una estrella']),
      mc(2, 'quien-lo-dijo', '¿Quién gritó "¡Miren, la nube está jugando con nosotros!"?', 'Ema', ['Tomás', 'Nubecita', 'El viento']),
      mc(2, 'hechos', '¿Por qué se puso triste Nubecita?', 'Porque no quería molestar a los niños', ['Porque se perdió', 'Porque tenía hambre', 'Porque llovió']),
      tf(1, 'hechos', 'Nubecita era una nube muy grande.', false, 'Era chiquitita.'),
      tf(1, 'hechos', 'Al final, Nubecita juega a las adivinanzas con los niños.', true),
      order(1, 'orden', 'Ordena lo que pasó en el cuento', ['Nubecita ve a los niños jugar', 'Nubecita tapa el sol', 'El viento le da una idea', 'Nubecita hace formas en el cielo']),
    ],
    vocab: [term(1, 'cuento', 'Nube', 'Montón de gotitas de agua que flota en el cielo'), term(1, 'cuento', 'Parque', 'Lugar con árboles y juegos para pasear'), term(1, 'cuento', 'Adivinanza', 'Juego de descubrir algo con pistas')],
  },
  {
    id: 'bicicleta',
    title: 'Benja y la bicicleta roja',
    emoji: '🚲',
    world: 'La calle de Benja',
    minGrade: 2,
    text:
      'Para su cumpleaños, Benja recibió una bicicleta roja con un timbre plateado. Estaba feliz, pero tenía un problema: todavía no sabía andar sin rueditas.\n\n' +
      'El sábado, su tía Carmen le sacó las rueditas. Benja se subió, pedaleó dos veces y ¡paf!, se cayó al pasto. "No sirvo para esto", dijo con los ojos llorosos.\n\n' +
      '"Todos nos caemos al aprender", le dijo la tía. "Mira hacia adelante, no a tus pies, y pedalea con fuerza". Benja respiró hondo y lo intentó otra vez. Se cayó una vez más, pero se levantó.\n\n' +
      'Al tercer intento, la bicicleta avanzó derechita por la vereda. "¡Lo logré!", gritó Benja, y tocó el timbre: ¡rin, rin! Esa tarde dio diez vueltas a la plaza con su tía aplaudiendo.',
    questions: [
      mc(2, 'hechos', '¿De qué color era la bicicleta?', 'Roja', ['Azul', 'Verde', 'Amarilla']),
      mc(2, 'hechos', '¿Cuándo recibió Benja la bicicleta?', 'Para su cumpleaños', ['Para Navidad', 'Al terminar el colegio', 'Se la encontró']),
      mc(2, 'personajes', '¿Quién ayudó a Benja?', 'Su tía Carmen', ['Su abuelo', 'Su profesora', 'Un vecino']),
      mc(2, 'hechos', '¿Qué le sacaron a la bicicleta?', 'Las rueditas', ['El timbre', 'El asiento', 'Los pedales']),
      mc(2, 'hechos', '¿Dónde se cayó Benja la primera vez?', 'En el pasto', ['En una poza', 'En la calle', 'En la arena']),
      mc(2, 'hechos', '¿Qué consejo le dio la tía?', 'Mirar hacia adelante y pedalear con fuerza', ['Cerrar los ojos', 'Ir muy despacio mirando los pies', 'Volver a poner las rueditas']),
      mc(2, 'hechos', '¿En qué intento logró andar Benja?', 'En el tercero', ['En el primero', 'En el segundo', 'En el décimo']),
      mc(2, 'quien-lo-dijo', '¿Quién dijo "Todos nos caemos al aprender"?', 'La tía Carmen', ['Benja', 'La mamá', 'Un amigo']),
      mc(3, 'hechos', '¿Cómo se sentía Benja cuando dijo "No sirvo para esto"?', 'Frustrado y triste', ['Muy contento', 'Con sueño', 'Enojado con la tía']),
      mc(3, 'hechos', '¿Qué enseñanza deja el cuento?', 'Hay que seguir intentando aunque nos equivoquemos', ['Las bicicletas son peligrosas', 'Es mejor no intentar cosas nuevas', 'Solo los grandes andan en bicicleta']),
      tf(2, 'hechos', 'Benja dio diez vueltas a la plaza.', true),
      tf(2, 'hechos', 'El timbre de la bicicleta era dorado.', false, 'Era plateado.'),
      order(2, 'orden', 'Ordena lo que pasó', ['Benja recibe la bicicleta', 'La tía saca las rueditas', 'Benja se cae al pasto', 'Benja anda solo y toca el timbre']),
    ],
    vocab: [term(2, 'cuento', 'Pedalear', 'Mover los pedales con los pies'), term(2, 'cuento', 'Vereda', 'Camino para peatones al lado de la calle'), term(2, 'cuento', 'Intento', 'Cada vez que tratamos de hacer algo')],
  },
  {
    id: 'biblioteca',
    title: 'El libro que se escapaba',
    emoji: '📚',
    world: 'La biblioteca encantada',
    minGrade: 3,
    text:
      'En la biblioteca del colegio había un libro muy travieso: un atlas de tapa verde. Cada mañana, la bibliotecaria Rosa lo encontraba en un estante distinto.\n\n' +
      '—Alguien lo está cambiando de lugar —pensó Rosa. Le pidió ayuda a Matías y a Valentina, de tercero básico, para resolver el misterio.\n\n' +
      'Los niños pusieron una campanita junto al estante y se escondieron detrás de un sillón. Al rato, la campanita sonó: ¡tilín! Pero no había nadie... solo un gato atigrado que había entrado por la ventana y se acomodaba sobre el atlas, que estaba tibio por el sol.\n\n' +
      'El gato buscaba el rincón más calentito, y siempre empujaba el libro. Rosa se rió y puso un cojín junto a la ventana. Desde entonces, el gato duerme en su cojín y el atlas se queda quieto en su lugar.',
    questions: [
      mc(3, 'hechos', '¿Qué libro cambiaba de lugar?', 'Un atlas de tapa verde', ['Un diccionario rojo', 'Un cuento de hadas', 'Un libro de recetas']),
      mc(3, 'personajes', '¿Cómo se llama la bibliotecaria?', 'Rosa', ['Valentina', 'Carmen', 'Isidora']),
      mc(3, 'personajes', '¿Quiénes ayudaron a resolver el misterio?', 'Matías y Valentina', ['Benja y Ema', 'Tomás y Lupe', 'Rosa y su hermana']),
      mc(3, 'hechos', '¿Qué pusieron los niños junto al estante?', 'Una campanita', ['Una cámara', 'Una trampa', 'Un letrero']),
      mc(3, 'lugar', '¿Dónde se escondieron?', 'Detrás de un sillón', ['Debajo de una mesa', 'En el baño', 'En la sala de profesores']),
      mc(3, 'personajes', '¿Quién movía el libro?', 'Un gato atigrado', ['Un fantasma', 'Un niño de sexto', 'La bibliotecaria']),
      mc(3, 'hechos', '¿Por qué el gato se acomodaba sobre el atlas?', 'Porque estaba tibio por el sol', ['Porque le gustaban los mapas', 'Porque tenía hambre', 'Porque se perdió']),
      mc(3, 'hechos', '¿Cómo solucionó Rosa el problema?', 'Puso un cojín junto a la ventana', ['Cerró la biblioteca', 'Escondió el atlas', 'Llamó a un veterinario']),
      mc(4, 'hechos', '¿Qué es un atlas?', 'Un libro de mapas', ['Un libro de chistes', 'Un libro de canciones', 'Un cuaderno de dibujo']),
      tf(3, 'hechos', 'El gato entró por la ventana.', true),
      tf(3, 'hechos', 'Al final, el atlas sigue cambiando de lugar.', false, 'Ahora se queda quieto en su lugar.'),
      order(3, 'orden', 'Ordena los hechos del misterio', ['Rosa nota que el atlas cambia de lugar', 'Los niños ponen una campanita', 'Suena la campanita', 'Descubren al gato', 'Rosa pone un cojín']),
    ],
    vocab: [term(3, 'cuento', 'Atlas', 'Libro con mapas'), term(3, 'cuento', 'Estante', 'Mueble con repisas para guardar libros'), term(3, 'cuento', 'Atigrado', 'Con rayas como un tigre'), term(3, 'cuento', 'Tibio', 'Ni frío ni caliente')],
  },
  {
    id: 'volcan',
    title: 'La expedición al volcán dormido',
    emoji: '🌋',
    world: 'El sendero del volcán',
    minGrade: 5,
    text:
      'El curso de quinto básico partió temprano hacia el parque nacional. La guía, una vulcanóloga llamada Antonia, les explicó que el volcán que veían a lo lejos estaba "dormido": no había hecho erupción en cientos de años, pero los científicos lo vigilaban igual.\n\n' +
      'Durante la caminata, Joaquín encontró una piedra liviana y llena de agujeros. "¡Flota en el agua!", exclamó al ponerla en un arroyo. Antonia sonrió: "Es piedra pómez. Se forma cuando la lava se enfría muy rápido y quedan atrapadas burbujas de gas".\n\n' +
      'Más arriba, el sendero se volvió empinado y Florencia se cansó. Sus compañeros decidieron esperarla y repartieron agua y fruta. "Una expedición avanza al ritmo del más lento", dijo Antonia, "así nadie se queda atrás".\n\n' +
      'Desde el mirador, vieron el cráter cubierto de nieve y un valle verde a sus pies. De vuelta en el bus, todos acordaron que lo mejor del viaje no había sido solo el volcán, sino haber llegado juntos.',
    questions: [
      mc(5, 'personajes', '¿Cuál es la profesión de Antonia?', 'Vulcanóloga', ['Profesora de música', 'Bombera', 'Doctora']),
      mc(5, 'hechos', '¿Por qué dicen que el volcán está "dormido"?', 'Porque no ha hecho erupción en cientos de años', ['Porque está apagado para siempre', 'Porque solo funciona de noche', 'Porque está cubierto de nieve']),
      mc(5, 'hechos', '¿Qué encontró Joaquín?', 'Una piedra pómez', ['Un fósil de dinosaurio', 'Una pluma de cóndor', 'Una moneda antigua']),
      mc(5, 'hechos', '¿Qué tenía de especial la piedra?', 'Era liviana y flotaba en el agua', ['Brillaba en la oscuridad', 'Estaba caliente', 'Era de oro']),
      mc(5, 'hechos', '¿Cómo se forma la piedra pómez, según Antonia?', 'Cuando la lava se enfría rápido con burbujas de gas atrapadas', ['Cuando el agua se congela', 'Cuando los árboles se vuelven piedra', 'Cuando cae un meteorito']),
      mc(5, 'personajes', '¿Quién se cansó en el sendero?', 'Florencia', ['Joaquín', 'Antonia', 'El chofer del bus']),
      mc(5, 'hechos', '¿Qué hicieron los compañeros cuando Florencia se cansó?', 'La esperaron y repartieron agua y fruta', ['Siguieron sin ella', 'Volvieron al bus', 'Llamaron a sus papás']),
      mc(6, 'hechos', '¿Qué significa "una expedición avanza al ritmo del más lento"?', 'Que el grupo se cuida y nadie se queda atrás', ['Que hay que caminar muy lento siempre', 'Que el más lento debe ir adelante', 'Que las expediciones son aburridas']),
      mc(5, 'lugar', '¿Qué vieron desde el mirador?', 'El cráter con nieve y un valle verde', ['El mar y un puerto', 'Una ciudad grande', 'Un desierto de arena']),
      mc(6, 'hechos', 'Según el final, ¿qué fue lo mejor del viaje?', 'Haber llegado juntos', ['Comer en el bus', 'Encontrar la piedra', 'Ver nieve por primera vez']),
      tf(5, 'hechos', 'Los científicos ya no vigilan el volcán porque está dormido.', false, 'Lo vigilan igual.'),
      tf(5, 'hechos', 'Joaquín probó la piedra en un arroyo.', true),
      order(5, 'orden', 'Ordena la expedición', ['Llegan al parque nacional', 'Joaquín encuentra la piedra pómez', 'Florencia se cansa y la esperan', 'Ven el cráter desde el mirador', 'Vuelven en el bus']),
    ],
    vocab: [term(5, 'cuento', 'Expedición', 'Viaje para explorar o investigar un lugar'), term(5, 'cuento', 'Cráter', 'Abertura en la cima de un volcán'), term(5, 'cuento', 'Empinado', 'Que sube con mucha inclinación'), term(5, 'cuento', 'Vulcanólogo', 'Científico que estudia los volcanes')],
  },
];
