import { and, eq } from 'drizzle-orm';
import { newId } from '../lib/ids.js';
import type { DB } from './client.js';
import { studyPackChildren, studyPacks, users, type StudyQuestionData, type StudyVocabData } from './schema.js';

type Q = Omit<StudyQuestionData, 'id'>;

const FRACTIONS_QUESTIONS: Q[] = [
  { type: 'mc', prompt: 'Una pizza se corta en 4 partes iguales y te comes 1. ¿Qué fracción comiste?', options: ['1/4', '1/2', '4/1', '3/4'], answer: 0, difficulty: 1, explanation: 'Comiste 1 parte de 4 partes iguales: 1/4.', topic: 'Leer fracciones' },
  { type: 'mc', prompt: 'En la fracción 3/5, ¿qué número es el denominador?', options: ['3', '5', '8'], answer: 1, difficulty: 1, explanation: 'El denominador va abajo y dice en cuántas partes iguales se divide el entero.', topic: 'Partes de una fracción' },
  { type: 'tf', prompt: 'El numerador indica cuántas partes del entero tomamos.', answer: true, difficulty: 1, explanation: 'El numerador (arriba) cuenta las partes que tomamos.', topic: 'Partes de una fracción' },
  { type: 'tf', prompt: '1/2 es menor que 1/4.', answer: false, difficulty: 2, explanation: 'Si un entero se divide en menos partes, cada parte es más grande: 1/2 es mayor que 1/4.', topic: 'Comparar fracciones' },
  { type: 'fill', prompt: 'Si divido una barra de chocolate en 8 partes iguales y como 3, comí ___ de la barra.', answer: ['3/8', 'tres octavos'], difficulty: 1, explanation: 'Son 3 partes de 8: 3/8.', topic: 'Leer fracciones' },
  { type: 'mc', prompt: '¿Cuál fracción es equivalente a 1/2?', options: ['2/4', '2/3', '1/3', '3/4'], answer: 0, difficulty: 2, explanation: '2/4 es la mitad del entero, igual que 1/2.', topic: 'Fracciones equivalentes' },
  { type: 'order', prompt: 'Ordena las fracciones de menor a mayor.', options: ['1/8', '1/4', '1/2', '1/1'], difficulty: 2, explanation: 'Con el mismo numerador, mientras más grande el denominador, más pequeña es la parte.', topic: 'Comparar fracciones' },
  { type: 'match', prompt: 'Une cada fracción con su nombre.', pairs: [{ a: '1/2', b: 'un medio' }, { a: '1/3', b: 'un tercio' }, { a: '1/4', b: 'un cuarto' }, { a: '3/4', b: 'tres cuartos' }], difficulty: 1, explanation: 'Así se leen las fracciones más comunes.', topic: 'Leer fracciones' },
  { type: 'tf', prompt: '4/4 es lo mismo que un entero completo.', answer: true, difficulty: 1, explanation: 'Si tomas las 4 partes de 4, tienes el entero completo.', topic: 'El entero' },
  { type: 'mc', prompt: '¿Cuánto es 1/5 + 2/5?', options: ['3/5', '3/10', '2/5', '1/5'], answer: 0, difficulty: 2, explanation: 'Con igual denominador se suman los numeradores: 1 + 2 = 3, queda 3/5.', topic: 'Sumar fracciones' },
  { type: 'fill', prompt: '5/6 − 2/6 = ___', answer: ['3/6', '1/2'], difficulty: 3, explanation: 'Con igual denominador se restan los numeradores: 5 − 2 = 3, queda 3/6 (que es igual a 1/2).', topic: 'Restar fracciones' },
  { type: 'mc', prompt: 'Una cuerda de 12 metros se divide en 3 partes iguales. ¿Cuántos metros mide 1/3 de la cuerda?', options: ['3 metros', '4 metros', '6 metros', '9 metros'], answer: 1, difficulty: 3, explanation: '12 dividido en 3 partes iguales da 4 metros cada parte.', topic: 'Fracción de una cantidad' },
  { type: 'tf', prompt: '2/3 y 2/5 tienen el mismo numerador.', answer: true, difficulty: 1, explanation: 'Las dos tienen 2 arriba, en el numerador.', topic: 'Partes de una fracción' },
  { type: 'order', prompt: 'Ordena de menor a mayor estas fracciones con el mismo denominador.', options: ['1/6', '2/6', '4/6', '5/6'], difficulty: 1, explanation: 'Con el mismo denominador, es mayor la que tiene el numerador más grande.', topic: 'Comparar fracciones' },
  { type: 'match', prompt: 'Une cada palabra con lo que significa.', pairs: [{ a: 'Numerador', b: 'Partes que tomamos' }, { a: 'Denominador', b: 'Partes iguales del entero' }, { a: 'Entero', b: 'La unidad completa' }], difficulty: 2, explanation: 'Son las palabras clave para hablar de fracciones.', topic: 'Partes de una fracción' },
];

const FRACTIONS_VOCAB: StudyVocabData[] = [
  { term: 'Fracción', meaning: 'Número que muestra partes iguales de un entero.', example: '3/4 de una torta.' },
  { term: 'Numerador', meaning: 'Número de arriba: cuántas partes tomamos.', example: 'En 3/4 el numerador es 3.' },
  { term: 'Denominador', meaning: 'Número de abajo: en cuántas partes iguales se divide el entero.', example: 'En 3/4 el denominador es 4.' },
  { term: 'Entero', meaning: 'La unidad completa, sin dividir.', example: '4/4 es un entero.' },
  { term: 'Fracciones equivalentes', meaning: 'Fracciones distintas que representan la misma cantidad.', example: '1/2 y 2/4.' },
];

export const DEMO_STORY = `El faro de Lucía

Lucía vivía con su abuelo Tomás en una caleta pequeña, al lado de un faro blanco con franjas rojas. Cada tarde, el abuelo subía los ciento veinte escalones para encender la luz que guiaba a los botes de los pescadores.

Una mañana de invierno, el abuelo se torció el tobillo. —Hoy no podré subir —dijo preocupado—. Y esta noche viene neblina.

Lucía miró la escalera en caracol. Le daba un poco de miedo, porque nunca había subido sola. —Yo puedo hacerlo, abuelo. Tú me enseñas desde abajo.

Al atardecer, la neblina cubrió el mar como una frazada gris. Lucía tomó la linterna y empezó a subir, contando los escalones en voz alta para darse ánimo. En el escalón sesenta se detuvo a descansar y escuchó a las gaviotas.

Arriba, recordó los pasos que le había enseñado el abuelo: primero limpiar el vidrio, después revisar el aceite y, al final, girar la manivela. La gran luz se encendió y empezó a dar vueltas sobre el agua.

Desde lejos, el bote de don Ramiro tocó la bocina tres veces. Era la señal de que habían visto el faro. —¡Llegaron bien! —gritó Lucía.

Esa noche, el abuelo le regaló su gorro de lana azul. —Ahora eres la guardiana del faro —le dijo sonriendo. Lucía se durmió feliz, escuchando el sonido de las olas.`;

const STORY_QUESTIONS: Q[] = [
  { type: 'mc', prompt: '¿Con quién vivía Lucía?', options: ['Con su abuelo Tomás', 'Con don Ramiro', 'Con su tía', 'Sola'], answer: 0, difficulty: 1, explanation: 'El cuento dice que vivía con su abuelo Tomás.', topic: 'personajes' },
  { type: 'mc', prompt: '¿Dónde estaba el faro?', options: ['En una caleta pequeña', 'En una montaña', 'En una ciudad grande'], answer: 0, difficulty: 1, explanation: 'El faro estaba al lado de una caleta pequeña.', topic: 'lugar' },
  { type: 'tf', prompt: 'El abuelo no pudo subir porque se torció el tobillo.', answer: true, difficulty: 1, explanation: 'Una mañana de invierno el abuelo se torció el tobillo.', topic: 'hechos' },
  { type: 'mc', prompt: '¿Quién dijo "Yo puedo hacerlo, abuelo"?', options: ['Lucía', 'El abuelo Tomás', 'Don Ramiro'], answer: 0, difficulty: 2, explanation: 'Lucía se ofreció a subir al faro.', topic: 'quien-lo-dijo' },
  { type: 'order', prompt: 'Ordena los pasos para encender el faro.', options: ['Limpiar el vidrio', 'Revisar el aceite', 'Girar la manivela'], difficulty: 2, explanation: 'Primero limpiar, después revisar el aceite y al final girar la manivela.', topic: 'orden' },
  { type: 'order', prompt: 'Ordena lo que pasó en el cuento.', options: ['El abuelo se torció el tobillo', 'Lucía subió la escalera contando', 'La luz del faro se encendió', 'El bote tocó la bocina tres veces', 'El abuelo le regaló su gorro'], difficulty: 3, explanation: 'Ese es el orden en que pasan las cosas en el cuento.', topic: 'orden' },
  { type: 'fill', prompt: 'El bote de don Ramiro tocó la bocina ___ veces.', answer: ['tres', '3'], difficulty: 2, explanation: 'Tocó la bocina tres veces como señal.', topic: 'hechos' },
  { type: 'match', prompt: 'Une cada personaje con lo que hizo.', pairs: [{ a: 'Lucía', b: 'Encendió el faro' }, { a: 'Abuelo Tomás', b: 'Regaló su gorro azul' }, { a: 'Don Ramiro', b: 'Tocó la bocina' }], difficulty: 2, explanation: 'Cada personaje hizo algo importante en el cuento.', topic: 'personajes' },
];

/** Idempotent demo study packs: one published (Fracciones, Sofía y Emilia) and one draft book (Sofía). */
export async function seedStudyDemo(db: DB) {
  const [luis] = await db.select().from(users).where(eq(users.email, 'papa.luis@pandi.dev')).limit(1);
  const [sofia] = await db.select().from(users).where(eq(users.username, 'sofia')).limit(1);
  const [emi] = await db.select().from(users).where(eq(users.username, 'emi')).limit(1);
  if (!luis || !sofia || !emi) return;
  const ensure = async (title: string, values: Omit<typeof studyPacks.$inferInsert, 'id' | 'ownerId' | 'title'>, kidIds: string[]) => {
    const [exists] = await db.select({ id: studyPacks.id }).from(studyPacks).where(and(eq(studyPacks.ownerId, luis.id), eq(studyPacks.title, title))).limit(1);
    if (exists) return;
    const id = newId();
    await db.insert(studyPacks).values({ id, ownerId: luis.id, title, ...values });
    await db.insert(studyPackChildren).values(kidIds.map((childId) => ({ packId: id, childId })));
  };
  const withIds = (qs: Q[]) => qs.map((q) => ({ ...q, id: newId() }) as StudyQuestionData);
  await ensure(
    'Fracciones — 4° básico',
    {
      subject: 'matematicas',
      grade: '4° básico',
      kind: 'material',
      status: 'published',
      summary: 'Una fracción muestra partes iguales de un entero. El número de abajo (denominador) dice en cuántas partes se divide y el de arriba (numerador), cuántas tomamos. ¡Con el mismo denominador es fácil comparar, sumar y restar!',
      theme: { emoji: '🍕', color: '#4DA8FF', world: 'El bosque de las fracciones' },
      vocabulary: FRACTIONS_VOCAB,
      questions: withIds(FRACTIONS_QUESTIONS),
      sourceText: 'Guía de fracciones (datos demo).',
      generatedAt: new Date(),
      model: 'demo',
    },
    [sofia.id, emi.id],
  );
  await ensure(
    'Libro: El faro de Lucía',
    {
      subject: 'lenguaje',
      grade: '3° básico',
      kind: 'book',
      status: 'draft',
      summary: 'Lucía vive con su abuelo junto a un faro. Cuando él se lastima, ella sube sola la escalera y enciende la luz para que los pescadores vuelvan seguros en la neblina.',
      theme: { emoji: '🗼', color: '#FF7AA8', world: 'La caleta del faro' },
      vocabulary: [
        { term: 'Caleta', meaning: 'Pequeño puerto donde llegan los botes de pescadores.', example: 'Lucía vivía en una caleta.' },
        { term: 'Neblina', meaning: 'Nube baja que no deja ver bien.', example: 'La neblina cubrió el mar.' },
        { term: 'Manivela', meaning: 'Palanca que se gira con la mano para mover algo.', example: 'Lucía giró la manivela.' },
      ],
      questions: withIds(STORY_QUESTIONS),
      sourceText: DEMO_STORY,
      generatedAt: new Date(),
      model: 'demo',
    },
    [sofia.id],
  );
}
