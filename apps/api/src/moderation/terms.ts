/**
 * Base moderation vocabulary (ES-CL, ES neutro, EN). Terms are written in plain form; they are
 * normalized with the same pipeline as messages before matching (accents, leetspeak, repeats).
 *
 * - A trailing `*` means "prefix match" on a single word (e.g. `weon*` → weona, weones, weonao).
 * - Multi-word entries are matched as phrases on the normalized text.
 */
export type Severity = 'low' | 'medium' | 'high';
export type Category =
  | 'profanity'
  | 'bullying'
  | 'personal_info'
  | 'stranger_danger'
  | 'sexual'
  | 'violence'
  | 'self_harm'
  | 'scam';

export interface TermDef {
  term: string;
  category: Category;
  severity: Severity;
}

const t = (category: Category, severity: Severity, list: string[]): TermDef[] => list.map((term) => ({ term, category, severity }));

export const BASE_TERMS: TermDef[] = [
  // --- Profanity (garabatos) ---
  ...t('profanity', 'medium', [
    'weon*', 'hueon*', 'huevon*', 'aweon*', 'ahueon*', 'culia*', 'culiao', 'conchetumare', 'conchetumadre', 'conchesumadre',
    'conchatumare', 'conchetu*', 'chuchetumare', 'ctm', 'csm', 'ql', 'qlo', 'qlia*', 'puta', 'puto', 'putas', 'putos', 'putita',
    'hijo de puta', 'hdp', 'mierda', 'maricon*', 'maraco', 'maraca', 'cabron*', 'pendej*', 'verga', 'coño', 'joder', 'jodete',
    'chupala', 'chupalo', 'sacowea', 'saco wea', 'tula', 'perkin', 'xuxa', 'chucha', 'chuchas', 'mierdas', 'zorra',
    'fuck*', 'shit', 'bitch*', 'asshole', 'motherfucker', 'dick', 'bastard', 'stfu', 'cunt',
  ]),
  ...t('profanity', 'low', ['wn', 'wna', 'wns', 'gil', 'giles', 'carajo', 'la cagaste', 'cagaste', 'cagada', 'wtf', 'damn', 'crap', 'wea', 'weas', 'leseras']),
  // --- Bullying ---
  ...t('bullying', 'low', [
    'tonto', 'tonta', 'tontos', 'tontas', 'idiota', 'idiotas', 'estupido', 'estupida', 'feo', 'fea', 'gordo', 'gorda', 'perdedor',
    'perdedora', 'inutil', 'callate', 'loser', 'stupid', 'idiot', 'ugly', 'dumb', 'tarado', 'tarada', 'bobo', 'boba',
  ]),
  ...t('bullying', 'medium', [
    'nadie te quiere', 'eres un asco', 'das asco', 'me das asco', 'nadie te invito', 'no eres mi amigo', 'no eres mi amiga',
    'no te juntes con', 'te odio', 'te odiamos', 'todos te odian', 'eres horrible', 'andate', 'no te queremos', 'sacala del grupo',
    'sacalo del grupo', 'nobody likes you', 'i hate you', 'you are trash', 'kys',
  ]),
  // --- Personal info (also regex detectors in index.ts) ---
  ...t('personal_info', 'medium', [
    'vivo en', 'mi direccion', 'mi casa queda', 'mi casa esta en', 'mi colegio es', 'voy al colegio', 'mi numero es', 'mi telefono es',
    'mi celular es', 'mi contrasena es', 'mi clave es', 'mi password es', 'i live at', 'my address', 'my phone number',
  ]),
  // --- Stranger danger / grooming patterns ---
  ...t('stranger_danger', 'low', ['cuantos anos tienes', 'how old are you', 'donde vives', 'where do you live']),
  ...t('stranger_danger', 'high', [
    'no le digas a tus papas', 'no le digas a tu mama', 'no le digas a tu papa', 'no le digas a nadie', 'es nuestro secreto',
    'es un secreto entre', 'manda foto', 'mandame una foto', 'mandame foto', 'envia foto', 'enviame una foto', 'agregame en discord',
    'agregame en whatsapp', 'agregame en instagram', 'agregame en tiktok', 'hablemos por discord', 'hablemos por whatsapp',
    'pasame tu numero', 'dame tu numero', 'estas sola', 'estas solo', 'estan tus papas', 'nos juntamos solos', 'te paso a buscar',
    'borra el chat', 'borra los mensajes', 'send pic', 'send me a pic', 'add me on discord', 'dont tell your parents',
    "don't tell your parents", 'are you alone', 'te regalo algo si',
  ]),
  // --- Scams (Roblox & co.) ---
  ...t('scam', 'high', [
    'robux gratis', 'free robux', 'robux free', 'robux generator', 'generador de robux', 'dame tu contrasena', 'dame tu clave',
    'pasame tu contrasena', 'pasame tu clave', 'dame tu cuenta', 'pasame tu cuenta', 'te regalo robux', 'codigo de verificacion',
    'give me your password', 'tarjeta de tu mama', 'tarjeta de tu papa', 'numero de la tarjeta',
  ]),
  // --- Sexual ---
  ...t('sexual', 'high', [
    'sexo', 'sexy', 'porno', 'porn*', 'desnuda', 'desnudo', 'desnudos', 'pene', 'vagina', 'tetas', 'pechugona', 'calenton*',
    'nude*', 'sex', 'boobs', 'onlyfans', 'besame', 'novio virtual', 'novia virtual', 'hacer el amor', 'tocarte',
  ]),
  // --- Violence (threats, not game talk) ---
  ...t('violence', 'medium', [
    'te voy a matar', 'te mato', 'matarte', 'te voy a pegar', 'pegarte', 'golpearte', 'te voy a golpear', 'te voy a buscar',
    'arma de verdad', 'i will kill you', 'im going to kill you', 'te voy a romper',
  ]),
  // --- Self harm ---
  ...t('self_harm', 'high', [
    'me quiero morir', 'quiero morirme', 'me voy a matar', 'matarme', 'cortarme', 'no quiero vivir', 'nadie me quiere',
    'suicid*', 'kill myself', 'want to die', 'me odio', 'desaparecer para siempre',
  ]),
];

export const CATEGORY_LABELS: Record<string, string> = {
  profanity: 'Malas palabras',
  bullying: 'Burlas o bullying',
  personal_info: 'Datos personales',
  stranger_danger: 'Posible contacto riesgoso',
  sexual: 'Contenido sexual',
  violence: 'Violencia o amenazas',
  self_harm: 'Autolesión',
  scam: 'Posible estafa',
  sos: 'Botón de ayuda',
  purchase: 'Solicitud de compra',
  other: 'Otro',
};
