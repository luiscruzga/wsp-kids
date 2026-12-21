/**
 * Recommended term packs that an admin can load into `moderation_terms` with one click
 * (POST /v1/admin/terms/import). Once loaded they are regular admin terms: editable, can be turned off or deleted.
 *
 * Words that are also innocent (animals, colors, "pico" in "las tres y pico"…) go as PHRASES
 * ("eres un chancho") so a kid talking about a farm is not flagged. Same normalization as messages:
 * accents, leetspeak and repeated letters don't matter; a trailing `*` is a prefix match.
 */
import type { Category, Severity } from './terms.js';

export interface PackTerm {
  term: string;
  category: Category;
  severity: Severity;
}

const t = (category: Category, severity: Severity, list: string[]): PackTerm[] => list.map((term) => ({ term, category, severity }));

export const TERM_PACKS: Record<string, { title: string; description: string; terms: PackTerm[] }> = {
  recomendado: {
    title: 'Lista recomendada: garabatos y bullying',
    description: 'Garabatos chilenos y latinos, burlas, insultos de juegos, exclusión del grupo y frases hirientes.',
    terms: [
      // ── Garabatos (Chile y Latinoamérica) ──
      ...t('profanity', 'medium', [
        'conchesumare', 'conchasumadre', 'concha de tu madre', 'concha tu madre', 'ctmre', 'chuchesumare', 'chupapico', 'chupa el pico',
        'pal pico', 'culiaito', 'culiaa', 'qliaos', 'kuliao', 'weona culia', 'hueona', 'aweonao', 'aweona',
        'pajero', 'pajera', 'pajeros', 'culo', 'culos', 'cagon', 'cagona', 'mamon', 'mamona', 'mongolico', 'mongolica',
        'boludo', 'boluda', 'pelotud*', 'gilipollas', 'chinga*', 'culero', 'culera', 'mamada', 'hijueputa', 'hijo e puta',
        'malparido', 'malparida', 'gonorrea', 'carechimba', 'mierdero', 'cabrones',
        'bullshit', 'dumbass', 'jackass', 'son of a bitch', 'dipshit', 'piss off', 'screw you', 'wtf bro',
      ]),
      ...t('profanity', 'low', [
        'hueva', 'huevada', 'huevadas', 'wea culia', 'cagar', 'cagado', 'cagada', 'la cago', 'puchacha', 'mierdita', 'que wea',
        'pucha la wea', 'longi', 'chuta la wea', 'capullo', 'menso', 'mensa', 'baboso', 'babosa',
      ]),
      // ── Bullying: insultos ──
      ...t('bullying', 'low', [
        'imbecil', 'imbeciles', 'zopenco', 'tontorron', 'tontorrona', 'guaton', 'guatona', 'guatones', 'cuatro ojos', 'cuatrojos',
        'dientudo', 'dientuda', 'orejon', 'orejona', 'narigon', 'narigona', 'lloron', 'llorona', 'llorones', 'cobarde', 'chupamedias',
        'lameculo', 'cahuinero', 'cahuinera', 'copion', 'copiona', 'eres malisimo', 'eres malisima', 'eres pesimo', 'eres pesima',
        'juegas como guagua', 'eres una guagua', 'eres un bebe', 'eres un gallina', 'eres una gallina', 'eres un chancho', 'eres una chancha',
        'eres un cerdo', 'eres una cerda', 'cara de chancho', 'cara de rata', 'eres un enano', 'eres una enana', 'eres un burro', 'eres una burra',
        'me caes mal', 'me cae mal', 'eres patetico', 'eres patetica', 'eres insoportable', 'que fome eres', 'eres raro', 'eres rara',
        'bicho raro', 'desinstala el juego', 'go away', 'shut up', 'you suck', 'fatty', 'freak', 'weirdo', 'crybaby', 'no one cares',
      ]),
      ...t('bullying', 'medium', [
        'retrasado', 'retrasada', 'retrasados', 'subnormal', 'mongo', 'mongolo', 'fleto', 'colipato', 'eres autista', 'naco', 'naca',
        'fracasado', 'fracasada', 'eres un fracasado', 'eres una fracasada', 'muerto de hambre', 'muerta de hambre', 'pobreton*',
        'eres basura', 'eres una basura', 'no sirves para nada', 'no vales nada', 'das pena', 'das verguenza', 'que verguenza das',
        'nadie juega contigo', 'nadie quiere jugar contigo', 'no juegues con nosotros', 'no puedes jugar con nosotros', 'fuera del grupo',
        'te vamos a sacar', 'te sacamos del grupo', 'te sacaron del grupo', 'nadie te soporta', 'todos se rien de ti', 'nos reimos de ti',
        'se rien de ti', 'te vamos a funar', 'te funamos', 'nadie te habla', 'no te hablen', 'no le hablen', 'ignorenlo', 'ignorenla',
        'hagamos un grupo sin', 'no la invites', 'no lo invites', 'nadie te invito', 'mejor no vengas', 'eres un estorbo',
        'retard*', 'you are worthless', 'you are a loser', 'nobody wants you',
      ]),
      ...t('bullying', 'high', [
        'ojala te mueras', 'muerete', 'matate', 'deberias morirte', 'ojala no existieras', 'nadie te extrañaria', 'deberias desaparecer',
        'mejor no hubieras nacido', 'kill yourself', 'go die',
      ]),
    ],
  },
};

export const PACK_IDS = Object.keys(TERM_PACKS);
