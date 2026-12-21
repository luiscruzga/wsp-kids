/** English vocabulary sets with emoji (picture-word games, spelling, memorice). */
import type { StudyQuestion, StudyVocab } from '@/lib/api-types';
import { hashString, Rng } from '../rng';

export interface Word {
  en: string;
  es: string;
  emoji: string;
}

export interface VocabSet {
  id: string;
  title: string;
  emoji: string;
  world: string;
  words: Word[];
}

const w = (en: string, es: string, emoji: string): Word => ({ en, es, emoji });

export const ENGLISH_SETS: VocabSet[] = [
  {
    id: 'animals',
    title: 'Animals · Animales',
    emoji: '🐶',
    world: 'The Happy Zoo',
    words: [
      w('dog', 'perro', '🐶'), w('cat', 'gato', '🐱'), w('bird', 'pájaro', '🐦'), w('fish', 'pez', '🐟'), w('horse', 'caballo', '🐴'),
      w('cow', 'vaca', '🐮'), w('pig', 'chancho', '🐷'), w('rabbit', 'conejo', '🐰'), w('lion', 'león', '🦁'), w('monkey', 'mono', '🐵'),
      w('elephant', 'elefante', '🐘'), w('duck', 'pato', '🦆'), w('frog', 'rana', '🐸'), w('bear', 'oso', '🐻'), w('sheep', 'oveja', '🐑'), w('mouse', 'ratón', '🐭'),
    ],
  },
  {
    id: 'colors',
    title: 'Colors · Colores',
    emoji: '🎨',
    world: 'Rainbow Valley',
    words: [
      w('red', 'rojo', '🟥'), w('blue', 'azul', '🟦'), w('green', 'verde', '🟩'), w('yellow', 'amarillo', '🟨'), w('orange', 'naranjo', '🟧'),
      w('purple', 'morado', '🟪'), w('black', 'negro', '⬛'), w('white', 'blanco', '⬜'), w('brown', 'café', '🟫'), w('pink', 'rosado', '🌸'), w('gray', 'gris', '🌫️'),
    ],
  },
  {
    id: 'numbers',
    title: 'Numbers · Números',
    emoji: '🔢',
    world: 'Number Town',
    words: [
      w('one', 'uno', '1️⃣'), w('two', 'dos', '2️⃣'), w('three', 'tres', '3️⃣'), w('four', 'cuatro', '4️⃣'), w('five', 'cinco', '5️⃣'),
      w('six', 'seis', '6️⃣'), w('seven', 'siete', '7️⃣'), w('eight', 'ocho', '8️⃣'), w('nine', 'nueve', '9️⃣'), w('ten', 'diez', '🔟'),
      w('eleven', 'once', '11'), w('twelve', 'doce', '12'), w('twenty', 'veinte', '20'), w('hundred', 'cien', '💯'),
    ],
  },
  {
    id: 'food',
    title: 'Food · Comida',
    emoji: '🍎',
    world: 'Yummy Market',
    words: [
      w('apple', 'manzana', '🍎'), w('banana', 'plátano', '🍌'), w('bread', 'pan', '🍞'), w('milk', 'leche', '🥛'), w('water', 'agua', '💧'),
      w('cheese', 'queso', '🧀'), w('egg', 'huevo', '🥚'), w('rice', 'arroz', '🍚'), w('chicken', 'pollo', '🍗'), w('carrot', 'zanahoria', '🥕'),
      w('orange', 'naranja', '🍊'), w('grapes', 'uvas', '🍇'), w('cake', 'torta', '🎂'), w('ice cream', 'helado', '🍦'), w('strawberry', 'frutilla', '🍓'), w('soup', 'sopa', '🍲'),
    ],
  },
  {
    id: 'family',
    title: 'Family · Familia',
    emoji: '👨‍👩‍👧',
    world: 'Family House',
    words: [
      w('mother', 'mamá', '👩'), w('father', 'papá', '👨'), w('sister', 'hermana', '👧'), w('brother', 'hermano', '👦'), w('grandmother', 'abuela', '👵'),
      w('grandfather', 'abuelo', '👴'), w('baby', 'guagua', '👶'), w('aunt', 'tía', '👩‍🦰'), w('uncle', 'tío', '🧔'), w('cousin', 'primo o prima', '🧒'), w('family', 'familia', '👨‍👩‍👧‍👦'), w('friend', 'amigo o amiga', '🤝'),
    ],
  },
  {
    id: 'school',
    title: 'School · Colegio',
    emoji: '🎒',
    world: 'Super School',
    words: [
      w('book', 'libro', '📕'), w('pencil', 'lápiz', '✏️'), w('eraser', 'goma', '🧽'), w('ruler', 'regla', '📏'), w('scissors', 'tijeras', '✂️'),
      w('backpack', 'mochila', '🎒'), w('teacher', 'profesor o profesora', '🧑‍🏫'), w('classroom', 'sala de clases', '🏫'), w('desk', 'escritorio', '🪑'), w('notebook', 'cuaderno', '📓'),
      w('glue', 'pegamento', '🧴'), w('computer', 'computador', '💻'), w('crayon', 'lápiz de cera', '🖍️'),
    ],
  },
  {
    id: 'body',
    title: 'My body · Mi cuerpo',
    emoji: '🖐️',
    world: 'Body Park',
    words: [
      w('head', 'cabeza', '🙂'), w('eyes', 'ojos', '👀'), w('ear', 'oreja', '👂'), w('nose', 'nariz', '👃'), w('mouth', 'boca', '👄'),
      w('hand', 'mano', '✋'), w('foot', 'pie', '🦶'), w('leg', 'pierna', '🦵'), w('arm', 'brazo', '💪'), w('teeth', 'dientes', '🦷'), w('hair', 'pelo', '💇'), w('tongue', 'lengua', '👅'),
    ],
  },
  {
    id: 'clothes',
    title: 'Clothes · Ropa',
    emoji: '👕',
    world: 'Fashion Island',
    words: [
      w('shirt', 'polera', '👕'), w('pants', 'pantalones', '👖'), w('dress', 'vestido', '👗'), w('shoes', 'zapatos', '👞'), w('socks', 'calcetines', '🧦'),
      w('hat', 'sombrero', '👒'), w('cap', 'jockey', '🧢'), w('jacket', 'chaqueta', '🧥'), w('scarf', 'bufanda', '🧣'), w('gloves', 'guantes', '🧤'), w('skirt', 'falda', '👗'), w('sneakers', 'zapatillas', '👟'),
    ],
  },
  {
    id: 'days',
    title: 'Days & months · Días y meses',
    emoji: '📅',
    world: 'Calendar Castle',
    words: [
      w('Monday', 'lunes', '📅'), w('Tuesday', 'martes', '📅'), w('Wednesday', 'miércoles', '📅'), w('Thursday', 'jueves', '📅'), w('Friday', 'viernes', '🎉'),
      w('Saturday', 'sábado', '⚽'), w('Sunday', 'domingo', '☀️'), w('January', 'enero', '🎆'), w('February', 'febrero', '🏖️'), w('March', 'marzo', '🎒'),
      w('September', 'septiembre', '🇨🇱'), w('December', 'diciembre', '🎄'), w('week', 'semana', '🗓️'), w('month', 'mes', '🗓️'),
    ],
  },
  {
    id: 'verbs',
    title: 'Action verbs · Verbos',
    emoji: '🏃',
    world: 'Action Planet',
    words: [
      w('run', 'correr', '🏃'), w('jump', 'saltar', '🦘'), w('swim', 'nadar', '🏊'), w('eat', 'comer', '🍽️'), w('drink', 'beber', '🥤'),
      w('sleep', 'dormir', '😴'), w('read', 'leer', '📖'), w('write', 'escribir', '✍️'), w('sing', 'cantar', '🎤'), w('dance', 'bailar', '💃'),
      w('play', 'jugar', '⚽'), w('draw', 'dibujar', '🎨'), w('walk', 'caminar', '🚶'), w('listen', 'escuchar', '👂'), w('talk', 'hablar', '🗣️'),
    ],
  },
  {
    id: 'weather',
    title: 'Weather · El tiempo',
    emoji: '🌦️',
    world: 'Sky Island',
    words: [
      w('sun', 'sol', '☀️'), w('rain', 'lluvia', '🌧️'), w('cloud', 'nube', '☁️'), w('snow', 'nieve', '❄️'), w('wind', 'viento', '🌬️'),
      w('rainbow', 'arcoíris', '🌈'), w('storm', 'tormenta', '⛈️'), w('hot', 'caluroso', '🥵'), w('cold', 'frío', '🥶'), w('umbrella', 'paraguas', '☂️'), w('moon', 'luna', '🌙'), w('star', 'estrella', '⭐'),
    ],
  },
  {
    id: 'house',
    title: 'My house · Mi casa',
    emoji: '🏠',
    world: 'Cozy House',
    words: [
      w('house', 'casa', '🏠'), w('door', 'puerta', '🚪'), w('window', 'ventana', '🪟'), w('bed', 'cama', '🛏️'), w('chair', 'silla', '🪑'),
      w('bathtub', 'tina', '🛁'), w('kitchen', 'cocina', '🍳'), w('sofa', 'sillón', '🛋️'), w('lamp', 'lámpara', '💡'), w('key', 'llave', '🔑'), w('clock', 'reloj', '⏰'), w('garden', 'jardín', '🌷'),
    ],
  },
  {
    id: 'toys',
    title: 'Toys · Juguetes',
    emoji: '🧸',
    world: 'Toy Land',
    words: [
      w('ball', 'pelota', '⚽'), w('teddy bear', 'osito de peluche', '🧸'), w('kite', 'volantín', '🪁'), w('doll', 'muñeca', '🪆'), w('puzzle', 'rompecabezas', '🧩'),
      w('balloon', 'globo', '🎈'), w('bubbles', 'burbujas', '🫧'), w('drum', 'tambor', '🥁'), w('yo-yo', 'yoyó', '🪀'), w('dice', 'dado', '🎲'), w('car', 'auto', '🚗'), w('blocks', 'bloques', '🧱'),
    ],
  },
  {
    id: 'transport',
    title: 'Transport · Transporte',
    emoji: '🚌',
    world: 'Busy Road',
    words: [
      w('bus', 'micro', '🚌'), w('train', 'tren', '🚆'), w('plane', 'avión', '✈️'), w('boat', 'bote', '⛵'), w('bike', 'bicicleta', '🚲'),
      w('truck', 'camión', '🚚'), w('helicopter', 'helicóptero', '🚁'), w('van', 'furgón', '🚐'), w('rocket', 'cohete', '🚀'), w('ship', 'barco', '🚢'), w('motorcycle', 'moto', '🏍️'), w('ambulance', 'ambulancia', '🚑'),
    ],
  },
  {
    id: 'nature',
    title: 'Nature · Naturaleza',
    emoji: '🌳',
    world: 'Green Forest',
    words: [
      w('tree', 'árbol', '🌳'), w('flower', 'flor', '🌸'), w('leaf', 'hoja', '🍃'), w('mountain', 'montaña', '⛰️'), w('river', 'río', '🏞️'),
      w('sea', 'mar', '🌊'), w('volcano', 'volcán', '🌋'), w('beach', 'playa', '🏖️'), w('island', 'isla', '🏝️'), w('mushroom', 'hongo', '🍄'), w('fire', 'fuego', '🔥'), w('rock', 'roca', '🪨'),
    ],
  },
  {
    id: 'feelings',
    title: 'Feelings · Emociones',
    emoji: '😊',
    world: 'Heart Town',
    words: [
      w('happy', 'feliz', '😄'), w('sad', 'triste', '😢'), w('angry', 'enojado', '😠'), w('scared', 'asustado', '😨'), w('tired', 'cansado', '😴'),
      w('surprised', 'sorprendido', '😮'), w('hungry', 'con hambre', '🤤'), w('sick', 'enfermo', '🤒'), w('calm', 'tranquilo', '😌'), w('silly', 'chistoso', '🤪'), w('shy', 'tímido', '🙈'), w('proud', 'orgulloso', '🦚'),
    ],
  },
  {
    id: 'jobs',
    title: 'Jobs · Oficios',
    emoji: '👩‍🚒',
    world: 'Work City',
    words: [
      w('doctor', 'médico', '🩺'), w('teacher', 'profesor', '🧑‍🏫'), w('firefighter', 'bombero', '🚒'), w('police officer', 'policía', '👮'), w('farmer', 'agricultor', '🧑‍🌾'),
      w('cook', 'cocinero', '🧑‍🍳'), w('pilot', 'piloto', '🧑‍✈️'), w('artist', 'artista', '🧑‍🎨'), w('astronaut', 'astronauta', '🧑‍🚀'), w('mechanic', 'mecánico', '🧑‍🔧'), w('scientist', 'científico', '🧑‍🔬'), w('singer', 'cantante', '🎤'),
    ],
  },
  {
    id: 'sports',
    title: 'Sports · Deportes',
    emoji: '🏅',
    world: 'Sports Park',
    words: [
      w('soccer', 'fútbol', '⚽'), w('basketball', 'básquetbol', '🏀'), w('tennis', 'tenis', '🎾'), w('swimming', 'natación', '🏊'), w('running', 'correr', '🏃'),
      w('volleyball', 'vóleibol', '🏐'), w('skating', 'patinaje', '⛸️'), w('skiing', 'esquí', '⛷️'), w('cycling', 'ciclismo', '🚴'), w('surfing', 'surf', '🏄'), w('boxing', 'boxeo', '🥊'), w('baseball', 'béisbol', '⚾'),
    ],
  },
];

export function englishVocab(set: VocabSet): StudyVocab[] {
  return set.words.map((x) => ({ term: x.en, meaning: `${x.emoji} ${x.es}`, example: null }));
}

/** Picture-word, translation, true/false, spelling and matching questions for one set. */
export function englishQuestions(set: VocabSet, grade: number): StudyQuestion[] {
  const rng = new Rng(hashString(`en-${set.id}`));
  const out: StudyQuestion[] = [];
  const difficulty: 1 | 2 | 3 = grade <= 2 ? 1 : grade <= 4 ? 2 : 3;
  const others = (word: Word) => rng.sample(set.words.filter((x) => x.en !== word.en && x.es !== word.es && x.emoji !== word.emoji), 3);
  set.words.forEach((word, i) => {
    const base = { difficulty, topic: set.id, explanation: `${word.emoji} ${word.en} = ${word.es}` };
    // 1) Spanish -> English
    {
      const opts = rng.shuffle([word.en, ...others(word).map((x) => x.en)]);
      out.push({ ...base, id: `en-${set.id}-${i}-a`, type: 'mc', prompt: `¿Cómo se dice "${word.es}" en inglés?`, options: opts, answer: opts.indexOf(word.en) });
    }
    // 2) English -> Spanish with picture
    {
      const opts = rng.shuffle([word.es, ...others(word).map((x) => x.es)]);
      out.push({ ...base, id: `en-${set.id}-${i}-b`, type: 'mc', prompt: `¿Qué significa "${word.en}"?`, options: opts, answer: opts.indexOf(word.es) });
    }
    // 3) What is this? (emoji)
    if (!/^\d+$/.test(word.emoji)) {
      const opts = rng.shuffle([word.en, ...others(word).map((x) => x.en)]);
      const unique = set.id !== 'days' && set.id !== 'family' && set.words.filter((x) => x.emoji === word.emoji).length === 1;
      out.push({ ...base, id: `en-${set.id}-${i}-c`, type: 'mc', prompt: unique ? `What is this? ${word.emoji}` : `What is this? ${word.emoji} (${word.es})`, options: opts, answer: opts.indexOf(word.en) });
    }
    // 4) true / false
    {
      const truth = rng.chance(0.5);
      const shown = truth ? word.es : others(word)[0]!.es;
      out.push({ ...base, id: `en-${set.id}-${i}-d`, type: 'tf', prompt: `"${word.en}" significa "${shown}"`, answer: truth });
    }
    // 5) spelling (single words only)
    if (grade >= 2 && !word.en.includes(' ')) {
      out.push({ ...base, id: `en-${set.id}-${i}-e`, type: 'fill', prompt: `Escribe en inglés: ${word.emoji} ${word.es}`, answer: [word.en.toLowerCase()] });
    }
  });
  // matching groups of 4
  const shuffled = rng.shuffle(set.words);
  for (let k = 0; k + 4 <= shuffled.length && k < 12; k += 4) {
    const group = shuffled.slice(k, k + 4);
    out.push({ id: `en-${set.id}-m${k}`, type: 'match', prompt: 'Une cada palabra con su significado', pairs: group.map((x) => ({ a: x.en, b: x.es })), difficulty, topic: set.id, explanation: null });
  }
  if (set.id === 'days') {
    out.push({ id: `en-days-o1`, type: 'order', prompt: 'Order the days of the week', options: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], difficulty, topic: 'days', explanation: 'Monday, Tuesday, Wednesday, Thursday, Friday' });
  }
  if (set.id === 'numbers') {
    out.push({ id: `en-num-o1`, type: 'order', prompt: 'Ordena de menor a mayor', options: ['two', 'five', 'seven', 'ten'], difficulty, topic: 'numbers', explanation: '2, 5, 7, 10' });
  }
  return out;
}
