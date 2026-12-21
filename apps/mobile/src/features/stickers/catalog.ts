/**
 * Built-in sticker library. 100 % original art drawn in code (no characters or brands):
 * Pandi (the app mascot), word-art and emoji die-cuts in the "sticker pop" style.
 * Ids are `pack:slug` (validated by the API with ^[a-z]{2,16}:[a-z0-9-]{1,40}$).
 */
import { palette } from '@/theme/tokens';

export type StickerAnim = 'bounce' | 'wiggle' | 'pulse' | 'spin' | 'float' | 'shake' | 'pop';

export type PandiEyes = 'dot' | 'happy' | 'closed' | 'heart' | 'star' | 'wink' | 'wide' | 'sad' | 'x' | 'glasses' | 'spiral' | 'side';
export type PandiMouth = 'smile' | 'grin' | 'open' | 'o' | 'frown' | 'flat' | 'tongue' | 'kiss' | 'wavy' | 'teeth' | 'cat';
export type PandiExtra = 'blush' | 'tears' | 'sweat' | 'zzz' | 'hat' | 'crown' | 'hearts' | 'question' | 'bang' | 'steam' | 'sparkles' | 'brows-angry' | 'brows-sad' | 'headphones' | 'bow';

export type StickerArtSpec =
  | { t: 'pandi'; eyes: PandiEyes; mouth: PandiMouth; extras?: PandiExtra[]; bg: string; deco?: string; caption?: string }
  | { t: 'word'; text: string; shape: 'burst' | 'bubble' | 'ribbon' | 'badge' | 'cloud' | 'tag'; color: string; fg?: string; deco?: string; tilt?: number }
  | { t: 'emoji'; emoji: string; shape: 'blob' | 'circle' | 'star' | 'heart' | 'square'; color: string; caption?: string };

export interface StickerDef {
  id: string;
  label: string;
  tags: string[];
  art: StickerArtSpec;
  anim?: StickerAnim;
}

export interface StickerPackDef {
  id: string;
  name: string;
  emoji: string;
  color: string;
  stickers: StickerDef[];
}

const P = palette;

const pandi = (slug: string, label: string, eyes: PandiEyes, mouth: PandiMouth, bg: string, extras: PandiExtra[] = [], o: { deco?: string; caption?: string; anim?: StickerAnim; tags?: string[] } = {}): StickerDef => ({
  id: `pandi:${slug}`,
  label,
  tags: ['pandi', 'panda', ...(o.tags ?? [])],
  art: { t: 'pandi', eyes, mouth, extras, bg, deco: o.deco, caption: o.caption },
  anim: o.anim,
});

const word = (pack: string, slug: string, text: string, shape: Extract<StickerArtSpec, { t: 'word' }>['shape'], color: string, o: { deco?: string; fg?: string; anim?: StickerAnim; tags?: string[]; tilt?: number } = {}): StickerDef => ({
  id: `${pack}:${slug}`,
  label: text,
  tags: o.tags ?? [],
  art: { t: 'word', text, shape, color, fg: o.fg, deco: o.deco, tilt: o.tilt },
  anim: o.anim,
});

const emo = (pack: string, slug: string, emoji: string, label: string, shape: Extract<StickerArtSpec, { t: 'emoji' }>['shape'], color: string, o: { caption?: string; anim?: StickerAnim; tags?: string[] } = {}): StickerDef => ({
  id: `${pack}:${slug}`,
  label,
  tags: o.tags ?? [],
  art: { t: 'emoji', emoji, shape, color, caption: o.caption },
  anim: o.anim,
});

export const STICKER_PACKS: StickerPackDef[] = [
  {
    id: 'pandi',
    name: 'Pandi',
    emoji: '🐼',
    color: P.tangerine,
    stickers: [
      pandi('hola', 'Hola', 'happy', 'grin', P.sunshine, ['blush'], { deco: '👋', anim: 'wiggle', tags: ['saludo', 'hola'] }),
      pandi('feliz', 'Feliz', 'dot', 'smile', P.mint, ['blush'], { tags: ['contento', 'feliz'] }),
      pandi('risa', 'Me muero de risa', 'happy', 'open', P.sunshine, ['tears', 'blush'], { anim: 'shake', tags: ['jaja', 'risa', 'lol'] }),
      pandi('amor', 'Te quiero', 'heart', 'smile', P.bubblegum, ['blush', 'hearts'], { anim: 'pulse', tags: ['amor', 'corazon'] }),
      pandi('triste', 'Triste', 'sad', 'frown', P.sky, ['brows-sad'], { tags: ['pena', 'triste'] }),
      pandi('llorando', 'Llorando', 'closed', 'wavy', P.sky, ['tears', 'brows-sad'], { anim: 'shake', tags: ['llorar', 'buaa'] }),
      pandi('enojado', 'Enojado', 'dot', 'flat', P.danger, ['brows-angry', 'steam'], { anim: 'shake', tags: ['rabia', 'enojo'] }),
      pandi('sorpresa', '¡Qué!', 'wide', 'o', P.sunshine, ['bang'], { anim: 'pop', tags: ['wow', 'sorpresa'] }),
      pandi('guino', 'Guiño', 'wink', 'grin', P.mint, ['blush'], { tags: ['guino', 'ok'] }),
      pandi('dormido', 'A dormir', 'closed', 'cat', P.grape, ['zzz'], { anim: 'float', tags: ['sueño', 'noche', 'zzz'] }),
      pandi('cool', 'Cool', 'glasses', 'smile', P.sky, [], { tags: ['cool', 'genial'] }),
      pandi('fiesta', 'Fiesta', 'happy', 'open', P.bubblegum, ['hat', 'sparkles'], { anim: 'bounce', tags: ['fiesta', 'cumple'] }),
      pandi('pensando', 'Mmm…', 'side', 'flat', P.sand, ['question'], { tags: ['pensar', 'duda'] }),
      pandi('asustado', 'Susto', 'wide', 'wavy', P.grape, ['sweat'], { anim: 'shake', tags: ['miedo', 'susto'] }),
      pandi('beso', 'Besito', 'wink', 'kiss', P.bubblegum, ['hearts'], { tags: ['beso', 'muak'] }),
      pandi('rey', 'Soy el rey', 'happy', 'grin', P.sunshine, ['crown', 'sparkles'], { tags: ['rey', 'reina', 'ganador'] }),
      pandi('estrella', 'Estrellitas', 'star', 'open', P.tangerine, ['sparkles'], { anim: 'pulse', tags: ['wow', 'estrella'] }),
      pandi('nervioso', 'Nervios', 'dot', 'teeth', P.lime, ['sweat'], { tags: ['nervios', 'ups'] }),
      pandi('lengua', 'Bleh', 'wink', 'tongue', P.lime, [], { anim: 'wiggle', tags: ['broma', 'bleh'] }),
      pandi('ok', 'Ok', 'happy', 'smile', P.mint, ['blush'], { deco: '👍', tags: ['ok', 'listo'] }),
      pandi('gracias', 'Gracias', 'closed', 'smile', P.sunshine, ['blush', 'sparkles'], { deco: '🙏', tags: ['gracias'] }),
      pandi('mareado', 'Mareado', 'spiral', 'wavy', P.lime, [], { anim: 'spin', tags: ['mareo', 'loco'] }),
      pandi('gamer', 'Jugando', 'dot', 'grin', P.grape, ['headphones'], { deco: '🎮', tags: ['jugar', 'gamer'] }),
      pandi('ko', 'K.O.', 'x', 'o', P.sand, ['sweat'], { tags: ['perdi', 'ko'] }),
      pandi('linda', 'Con moño', 'happy', 'cat', P.bubblegum, ['bow', 'blush'], { tags: ['linda', 'moño'] }),
    ],
  },
  {
    id: 'gamer',
    name: 'Gamer',
    emoji: '🎮',
    color: P.grape,
    stickers: [
      word('gamer', 'gg', 'GG', 'burst', P.sunshine, { deco: '🏆', anim: 'pop', tags: ['ganar', 'buena partida'] }),
      word('gamer', 'otra', '¡Otra!', 'bubble', P.tangerine, { deco: '🔁', anim: 'bounce', tags: ['otra vez', 'revancha'] }),
      word('gamer', 'afk', 'AFK', 'tag', P.sky, { deco: '💤', tags: ['ausente', 'vuelvo'] }),
      word('gamer', 'gane', '¡Gané!', 'burst', P.mint, { deco: '🥇', anim: 'pop', tags: ['victoria'] }),
      word('gamer', 'pro', 'PRO', 'badge', P.grape, { fg: P.paper, deco: '😎', tags: ['crack'] }),
      word('gamer', 'revancha', '¡Revancha!', 'ribbon', P.danger, { fg: P.paper, deco: '⚔️', tags: ['otra'] }),
      word('gamer', 'lag', 'LAG', 'tag', P.lime, { deco: '🐌', anim: 'shake', tags: ['internet', 'lento'] }),
      word('gamer', 'ayuda', '¡Ayuda!', 'bubble', P.sunshine, { deco: '🆘', anim: 'wiggle', tags: ['help'] }),
      word('gamer', 'nivel', '¡Subí de nivel!', 'ribbon', P.mint, { deco: '⬆️', tags: ['level up'] }),
      word('gamer', 'victoria', 'Victoria', 'badge', P.sunshine, { deco: '👑', tags: ['ganar'] }),
      word('gamer', 'combo', '¡Combo x3!', 'burst', P.bubblegum, { deco: '💥', anim: 'shake', tags: ['combo'] }),
      word('gamer', 'espera', 'Espérame', 'cloud', P.sky, { deco: '⏳', tags: ['espera', 'ya voy'] }),
      word('gamer', 'cargando', 'Cargando…', 'tag', P.sand, { deco: '🔄', anim: 'pulse', tags: ['loading'] }),
      word('gamer', 'equipo', '¡Vamos equipo!', 'ribbon', P.tangerine, { deco: '🤝', tags: ['team'] }),
      word('gamer', 'jugamos', '¿Jugamos?', 'bubble', P.grape, { fg: P.paper, deco: '🎮', anim: 'bounce', tags: ['jugar', 'invitar'] }),
      word('gamer', 'perdi', 'Perdí 😅', 'cloud', P.sand, { tags: ['perder'] }),
      word('gamer', 'record', '¡Récord!', 'burst', P.sunshine, { deco: '🚀', anim: 'pop', tags: ['puntaje'] }),
    ],
  },
  {
    id: 'chile',
    name: 'Chilenismos',
    emoji: '🇨🇱',
    color: P.danger,
    stickers: [
      word('chile', 'bacan', '¡Bacán!', 'burst', P.sunshine, { deco: '🤩', anim: 'pop', tags: ['genial', 'bkn'] }),
      word('chile', 'cachai', '¿Cachai?', 'bubble', P.sky, { deco: '🤔', tags: ['entiendes'] }),
      word('chile', 'po', '¡Po!', 'badge', P.tangerine, { anim: 'bounce', tags: ['pues'] }),
      word('chile', 'altiro', '¡Al tiro!', 'ribbon', P.mint, { deco: '⚡', tags: ['ya', 'rapido'] }),
      word('chile', 'filete', '¡Filete!', 'burst', P.bubblegum, { deco: '👌', tags: ['genial'] }),
      word('chile', 'que-lata', '¡Qué lata!', 'cloud', P.sand, { deco: '😩', tags: ['aburrido', 'fome'] }),
      word('chile', 'pucha', '¡Pucha!', 'bubble', P.sky, { deco: '😕', tags: ['pena', 'ups'] }),
      word('chile', 'buena-onda', 'Buena onda', 'ribbon', P.lime, { deco: '🤙', tags: ['simpatico'] }),
      word('chile', 'ya-po', '¡Ya po!', 'bubble', P.tangerine, { anim: 'shake', tags: ['apurate'] }),
      word('chile', 'cuatico', '¡Cuático!', 'burst', P.grape, { fg: P.paper, deco: '😱', anim: 'shake', tags: ['increible'] }),
      word('chile', 'me-tinca', 'Me tinca', 'tag', P.mint, { deco: '👍', tags: ['me gusta'] }),
      word('chile', 'fome', 'Fome', 'cloud', P.sand, { deco: '🥱', tags: ['aburrido'] }),
      word('chile', 'wena', '¡Wena!', 'bubble', P.sunshine, { deco: '👋', anim: 'wiggle', tags: ['hola', 'saludo'] }),
      word('chile', 'chuta', '¡Chuta!', 'burst', P.danger, { fg: P.paper, deco: '😬', tags: ['ups'] }),
      word('chile', 'si-po', '¡Sí po!', 'badge', P.mint, { tags: ['si'] }),
      word('chile', 'seco', '¡Seco!', 'badge', P.sky, { deco: '💪', tags: ['crack', 'seca'] }),
      word('chile', 'que-rico', '¡Qué rico!', 'cloud', P.bubblegum, { deco: '😋', tags: ['comida'] }),
      word('chile', 'choro', '¡Choro!', 'burst', P.lime, { deco: '😎', tags: ['genial'] }),
    ],
  },
  {
    id: 'animales',
    name: 'Animales',
    emoji: '🐶',
    color: P.mint,
    stickers: [
      emo('animales', 'perro', '🐶', 'Perrito', 'blob', P.sunshine, { caption: '¡Guau!', anim: 'wiggle', tags: ['perro'] }),
      emo('animales', 'gato', '🐱', 'Gatito', 'blob', P.bubblegum, { caption: 'Miau', tags: ['gato'] }),
      emo('animales', 'conejo', '🐰', 'Conejito', 'circle', P.mint, { anim: 'bounce', tags: ['conejo'] }),
      emo('animales', 'zorro', '🦊', 'Zorrito', 'blob', P.tangerine, { tags: ['zorro'] }),
      emo('animales', 'oso', '🐻', 'Osito', 'circle', P.sand, { caption: 'Abrazo', tags: ['oso'] }),
      emo('animales', 'koala', '🐨', 'Koala', 'blob', P.sky, { tags: ['koala'] }),
      emo('animales', 'tigre', '🐯', 'Tigre', 'star', P.sunshine, { caption: 'Grrr', tags: ['tigre'] }),
      emo('animales', 'leon', '🦁', 'León', 'star', P.tangerine, { tags: ['leon'] }),
      emo('animales', 'rana', '🐸', 'Ranita', 'circle', P.lime, { caption: 'Croac', anim: 'bounce', tags: ['rana', 'sapo'] }),
      emo('animales', 'mono', '🙈', 'Monito', 'blob', P.sunshine, { caption: 'No vi nada', tags: ['mono'] }),
      emo('animales', 'pinguino', '🐧', 'Pingüino', 'circle', P.sky, { anim: 'wiggle', tags: ['pinguino'] }),
      emo('animales', 'unicornio', '🦄', 'Unicornio', 'star', P.bubblegum, { anim: 'float', tags: ['magia'] }),
      emo('animales', 'pulpo', '🐙', 'Pulpo', 'blob', P.grape, { tags: ['pulpo', 'mar'] }),
      emo('animales', 'dino', '🦖', 'Dino', 'blob', P.mint, { caption: '¡Rawr!', anim: 'shake', tags: ['dinosaurio'] }),
      emo('animales', 'tortuga', '🐢', 'Tortuga', 'circle', P.lime, { caption: 'Voy lento', tags: ['tortuga', 'lento'] }),
      emo('animales', 'abeja', '🐝', 'Abejita', 'heart', P.sunshine, { anim: 'float', tags: ['abeja'] }),
      emo('animales', 'llama', '🦙', 'Llamita', 'blob', P.sand, { caption: '¡Hola!', tags: ['llama', 'chile'] }),
    ],
  },
  {
    id: 'comida',
    name: 'Comida',
    emoji: '🍕',
    color: P.sunshine,
    stickers: [
      emo('comida', 'pizza', '🍕', 'Pizza', 'circle', P.tangerine, { caption: '¿Pizza?', tags: ['comida'] }),
      emo('comida', 'hamburguesa', '🍔', 'Hamburguesa', 'blob', P.sunshine, { tags: ['comida'] }),
      emo('comida', 'papas', '🍟', 'Papas fritas', 'square', P.danger, { tags: ['comida'] }),
      emo('comida', 'completo', '🌭', 'Completo', 'blob', P.sunshine, { caption: 'Completito', tags: ['chile', 'hot dog'] }),
      emo('comida', 'donut', '🍩', 'Donut', 'circle', P.bubblegum, { anim: 'spin', tags: ['dulce'] }),
      emo('comida', 'helado', '🍦', 'Helado', 'heart', P.sky, { tags: ['dulce', 'verano'] }),
      emo('comida', 'galleta', '🍪', 'Galleta', 'circle', P.sand, { tags: ['dulce', 'once'] }),
      emo('comida', 'frutilla', '🍓', 'Frutilla', 'heart', P.bubblegum, { tags: ['fruta'] }),
      emo('comida', 'sandia', '🍉', 'Sandía', 'blob', P.mint, { tags: ['fruta', 'verano'] }),
      emo('comida', 'palta', '🥑', 'Palta', 'blob', P.lime, { caption: 'Palta lover', tags: ['chile'] }),
      emo('comida', 'empanada', '🥟', 'Empanada', 'star', P.sunshine, { caption: 'Empanadita', tags: ['chile', 'dieciocho'] }),
      emo('comida', 'chocolate', '🍫', 'Chocolate', 'square', P.tangerine, { tags: ['dulce'] }),
      emo('comida', 'pan', '🥖', 'Pan calentito', 'blob', P.sand, { caption: 'A tomar once', tags: ['chile', 'marraqueta', 'once'] }),
      emo('comida', 'jugo', '🧃', 'Juguito', 'circle', P.lime, { tags: ['colacion'] }),
      emo('comida', 'cupcake', '🧁', 'Cupcake', 'heart', P.bubblegum, { anim: 'bounce', tags: ['dulce'] }),
    ],
  },
  {
    id: 'colegio',
    name: 'Colegio',
    emoji: '🎒',
    color: P.sky,
    stickers: [
      emo('colegio', 'tarea', '📚', 'Tarea lista', 'square', P.mint, { caption: '¡Tarea lista!', tags: ['tarea'] }),
      emo('colegio', 'lapiz', '✏️', 'Lápiz', 'blob', P.sunshine, { caption: 'A estudiar', tags: ['estudiar'] }),
      emo('colegio', 'mochila', '🎒', 'Mochila', 'blob', P.tangerine, { caption: '¡Al colegio!', tags: ['cole'] }),
      emo('colegio', 'recreo', '🔔', 'Recreo', 'star', P.sunshine, { caption: '¡Recreo!', anim: 'wiggle', tags: ['recreo'] }),
      emo('colegio', 'siete', '💯', 'Un 7', 'star', P.mint, { caption: '¡Me saqué un 7!', anim: 'pop', tags: ['nota', 'prueba'] }),
      emo('colegio', 'prueba', '📝', 'Prueba', 'square', P.sky, { caption: 'Prueba mañana', tags: ['prueba', 'examen'] }),
      emo('colegio', 'ciencia', '🔬', 'Ciencias', 'circle', P.grape, { tags: ['ciencias'] }),
      emo('colegio', 'arte', '🎨', 'Arte', 'blob', P.bubblegum, { caption: 'Artes', tags: ['dibujo'] }),
      emo('colegio', 'pelota', '⚽', 'Ed. física', 'circle', P.lime, { caption: '¡A la cancha!', anim: 'bounce', tags: ['futbol', 'deporte'] }),
      emo('colegio', 'mate', '🧮', 'Mate', 'square', P.sunshine, { caption: 'Mate', tags: ['matematicas'] }),
      emo('colegio', 'mundo', '🌎', 'Mundo', 'circle', P.sky, { anim: 'spin', tags: ['historia', 'geografia'] }),
      emo('colegio', 'musica', '🎵', 'Música', 'heart', P.grape, { anim: 'float', tags: ['musica'] }),
      emo('colegio', 'idea', '💡', 'Idea', 'star', P.sunshine, { caption: '¡Tengo una idea!', anim: 'pulse', tags: ['idea'] }),
      emo('colegio', 'cansado', '😴', 'Cansado', 'blob', P.sand, { caption: 'Mucho sueño', tags: ['sueño'] }),
    ],
  },
  {
    id: 'amistad',
    name: 'Amor y amistad',
    emoji: '💖',
    color: P.bubblegum,
    stickers: [
      word('amistad', 'bff', 'BFF', 'badge', P.bubblegum, { deco: '💖', anim: 'pulse', tags: ['mejor amiga', 'mejor amigo'] }),
      word('amistad', 'te-quiero', 'Te quiero', 'cloud', P.bubblegum, { deco: '💕', tags: ['amor'] }),
      word('amistad', 'siempre', 'Amigos x siempre', 'ribbon', P.sky, { deco: '🤝', tags: ['amigos'] }),
      word('amistad', 'gracias', '¡Gracias!', 'bubble', P.mint, { deco: '🌟', tags: ['gracias'] }),
      word('amistad', 'te-extrano', 'Te extraño', 'cloud', P.grape, { fg: P.paper, deco: '🥺', tags: ['extrañar'] }),
      word('amistad', 'abrazo', '¡Abrazo!', 'burst', P.sunshine, { deco: '🫂', anim: 'pulse', tags: ['abrazo'] }),
      word('amistad', 'maximo', 'Eres lo máximo', 'ribbon', P.tangerine, { deco: '⭐', tags: ['genial'] }),
      word('amistad', 'perdon', 'Perdón', 'cloud', P.sky, { deco: '🙏', tags: ['disculpa'] }),
      emo('amistad', 'corazon', '💖', 'Corazón', 'heart', P.bubblegum, { anim: 'pulse', tags: ['amor'] }),
      emo('amistad', 'arcoiris', '🌈', 'Arcoíris', 'blob', P.sky, { tags: ['feliz'] }),
      emo('amistad', 'manitos', '🫶', 'Corazón con manos', 'circle', P.bubblegum, { tags: ['amor'] }),
      emo('amistad', 'chocala', '🙌', 'Chócala', 'star', P.sunshine, { caption: '¡Chócala!', anim: 'pop', tags: ['bien'] }),
      emo('amistad', 'flor', '🌻', 'Flor', 'blob', P.lime, { caption: 'Para ti', tags: ['regalo'] }),
      emo('amistad', 'carta', '💌', 'Carta', 'square', P.bubblegum, { tags: ['amor', 'mensaje'] }),
    ],
  },
  {
    id: 'cumple',
    name: 'Cumpleaños',
    emoji: '🎂',
    color: P.sunshine,
    stickers: [
      word('cumple', 'feliz-cumple', '¡Feliz cumple!', 'ribbon', P.bubblegum, { deco: '🎂', anim: 'bounce', tags: ['cumpleaños'] }),
      word('cumple', 'deseo', 'Pide un deseo', 'cloud', P.grape, { fg: P.paper, deco: '🕯️', tags: ['cumpleaños'] }),
      word('cumple', 'un-ano-mas', '¡Un año más!', 'burst', P.sunshine, { deco: '🎉', anim: 'pop', tags: ['cumpleaños'] }),
      word('cumple', 'fiesta', '¡Fiesta!', 'burst', P.tangerine, { deco: '🥳', anim: 'shake', tags: ['fiesta'] }),
      emo('cumple', 'torta', '🎂', 'Torta', 'circle', P.bubblegum, { caption: '¡A soplar!', tags: ['cumpleaños'] }),
      emo('cumple', 'globo', '🎈', 'Globo', 'blob', P.sky, { anim: 'float', tags: ['cumpleaños'] }),
      emo('cumple', 'regalo', '🎁', 'Regalo', 'square', P.mint, { caption: 'Para ti', anim: 'wiggle', tags: ['regalo'] }),
      emo('cumple', 'cotillon', '🥳', 'Cotillón', 'star', P.sunshine, { tags: ['fiesta'] }),
      emo('cumple', 'confeti', '🎊', 'Confeti', 'star', P.grape, { anim: 'spin', tags: ['fiesta'] }),
      emo('cumple', 'corona', '👑', 'Cumpleañero', 'star', P.sunshine, { caption: 'Cumpleañero/a', tags: ['cumpleaños'] }),
      emo('cumple', 'pinata', '🪅', 'Piñata', 'blob', P.bubblegum, { caption: '¡Piñata!', anim: 'wiggle', tags: ['fiesta'] }),
      emo('cumple', 'pastel', '🍰', 'Pastel', 'heart', P.sand, { tags: ['torta'] }),
    ],
  },
  {
    id: 'reacciones',
    name: 'Reacciones',
    emoji: '😂',
    color: P.tangerine,
    stickers: [
      emo('reacciones', 'jaja', '😂', 'JAJAJA', 'blob', P.sunshine, { caption: 'JAJAJA', anim: 'shake', tags: ['risa', 'lol'] }),
      emo('reacciones', 'que', '😮', '¿Qué?', 'star', P.sky, { caption: '¡¿Qué?!', anim: 'pop', tags: ['sorpresa'] }),
      emo('reacciones', 'ok', '👍', 'Ok', 'circle', P.mint, { caption: 'Ok', tags: ['si', 'listo'] }),
      emo('reacciones', 'hola', '👋', 'Hola', 'blob', P.sunshine, { caption: '¡Hola!', anim: 'wiggle', tags: ['saludo'] }),
      emo('reacciones', 'porfa', '🙏', 'Porfa', 'heart', P.bubblegum, { caption: 'Porfa', tags: ['por favor'] }),
      emo('reacciones', 'chao', '😴', 'Chao', 'circle', P.grape, { caption: 'Chao, a dormir', tags: ['noche', 'adios'] }),
      emo('reacciones', 'mmm', '🤔', 'Mmm…', 'blob', P.sand, { caption: 'Mmm…', tags: ['duda'] }),
      emo('reacciones', 'si', '🙌', '¡Sí!', 'star', P.lime, { caption: '¡Sí!', anim: 'bounce', tags: ['bien'] }),
      emo('reacciones', 'mente', '🤯', 'Explotó mi mente', 'star', P.tangerine, { anim: 'shake', tags: ['wow'] }),
      emo('reacciones', 'ups', '😅', 'Ups', 'blob', P.sky, { caption: 'Ups', tags: ['perdon'] }),
      emo('reacciones', 'fuego', '🔥', 'Fuego', 'circle', P.tangerine, { caption: '¡Fuego!', anim: 'pulse', tags: ['genial'] }),
      emo('reacciones', 'genial', '🤩', 'Genial', 'star', P.sunshine, { caption: '¡Genial!', tags: ['wow'] }),
    ],
  },
  // ── Progress rewards: unlock with the level ("Camino de premios") ──
  {
    id: 'nivel',
    name: '¡Subí de nivel!',
    emoji: '⬆️',
    color: P.mint,
    stickers: [
      word('nivel', 'subi', '¡Subí de nivel!', 'burst', P.sunshine, { deco: '⬆️', anim: 'pop', tags: ['nivel', 'level up'] }),
      word('nivel', 'reto', '¡Te reto!', 'ribbon', P.tangerine, { deco: '⚔️', anim: 'shake', tags: ['retar', 'desafio'] }),
      word('nivel', 'cofre', '¡Cofre!', 'badge', P.grape, { fg: P.paper, deco: '🎁', anim: 'wiggle', tags: ['premio'] }),
      word('nivel', 'racha', '¡Racha!', 'burst', P.danger, { fg: P.paper, deco: '🔥', anim: 'pulse', tags: ['desafios'] }),
      word('nivel', 'podio', '¡Al podio!', 'ribbon', P.sky, { deco: '🥇', tags: ['ranking', 'liga'] }),
      word('nivel', 'xp', '+100 XP', 'tag', P.lime, { deco: '⚡', anim: 'bounce', tags: ['xp'] }),
      emo('nivel', 'trofeo', '🏆', 'Trofeo', 'star', P.sunshine, { caption: '¡Trofeo!', anim: 'pop', tags: ['ganar'] }),
      emo('nivel', 'estrellas', '⭐', '3 estrellas', 'star', P.sunshine, { caption: '⭐⭐⭐', anim: 'pulse', tags: ['aprender'] }),
    ],
  },
  {
    id: 'leyenda',
    name: 'Leyenda',
    emoji: '👑',
    color: P.sunshine,
    stickers: [
      { ...pandi('leyenda-corona', 'Leyenda', 'star', 'grin', P.sunshine, ['crown', 'sparkles'], { anim: 'pulse', tags: ['leyenda', 'rey', 'reina'] }), id: 'leyenda:pandi' },
      emo('leyenda', 'corona', '👑', 'Corona', 'star', P.sunshine, { caption: 'Leyenda', anim: 'pop', tags: ['leyenda'] }),
      emo('leyenda', 'diamante', '💎', 'Diamante', 'blob', P.sky, { caption: 'Brillo total', anim: 'pulse', tags: ['wow'] }),
      emo('leyenda', 'cohete', '🚀', 'Imparable', 'circle', P.grape, { caption: 'Imparable', anim: 'float', tags: ['rapido'] }),
      emo('leyenda', 'dragon', '🐉', 'Dragón', 'blob', P.mint, { caption: '¡Rawr!', anim: 'shake', tags: ['fuerte'] }),
      word('leyenda', 'gg', 'GG EZ… ¡mentira, fue difícil!', 'cloud', P.bubblegum, { deco: '😅', tags: ['ganar', 'humilde'] }),
    ],
  },
];

/** Stickers from before the library (still accepted by the API). */
const LEGACY: Record<string, StickerDef> = Object.fromEntries(
  (
    [
      ['wave', '👋', 'Hola', P.sunshine],
      ['heart', '❤️', 'Corazón', P.bubblegum],
      ['lol', '😂', 'Risa', P.sunshine],
      ['gg', '🏆', 'GG', P.sunshine],
      ['party', '🥳', 'Fiesta', P.bubblegum],
      ['cool', '😎', 'Cool', P.sky],
      ['thumbs', '👍', 'Ok', P.mint],
      ['star', '⭐', 'Estrella', P.sunshine],
      ['fire', '🔥', 'Fuego', P.tangerine],
      ['sleep', '😴', 'Sueño', P.grape],
      ['hug', '🫶', 'Abrazo', P.bubblegum],
      ['wow', '🤩', 'Wow', P.sunshine],
    ] as const
  ).map(([id, emoji, label, color]) => [id, { id, label, tags: [], art: { t: 'emoji', emoji, shape: 'blob', color } } satisfies StickerDef]),
);

const BY_ID = new Map<string, StickerDef>();
for (const p of STICKER_PACKS) for (const s of p.stickers) BY_ID.set(s.id, s);

export function getSticker(id: string | undefined | null): StickerDef | null {
  if (!id) return null;
  return BY_ID.get(id) ?? LEGACY[id] ?? null;
}

export const ALL_STICKERS: StickerDef[] = STICKER_PACKS.flatMap((p) => p.stickers);

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[¡!¿?.,…]/g, '');

export function searchStickers(q: string): StickerDef[] {
  const n = norm(q.trim());
  if (!n) return [];
  return STICKER_PACKS.flatMap((p) =>
    p.stickers.filter((s) => {
      const hay = norm([s.label, ...s.tags, p.name, s.art.t === 'word' ? s.art.text : '', s.art.t === 'emoji' ? (s.art.caption ?? '') : '', s.art.t === 'pandi' ? (s.art.caption ?? '') : ''].join(' '));
      return n.split(/\s+/).every((w) => hay.includes(w));
    }),
  );
}

/** Short text for chat lists / notifications. */
export function stickerPreview(m: { body: string; meta: { sticker?: string; stickerId?: string; stickerPackId?: string; soundId?: string; audioUrl?: string } | null }): string {
  const meta = m.meta ?? {};
  if (meta.stickerPackId) return '🎁 Pack de stickers';
  const sound = meta.soundId || meta.audioUrl ? ' 🔊' : '';
  if (meta.stickerId) return `✨ Sticker${sound}`;
  const def = getSticker(meta.sticker ?? m.body);
  const glyph = def?.art.t === 'emoji' ? def.art.emoji : def?.art.t === 'pandi' ? '🐼' : '✨';
  return `${glyph} ${def?.label ?? 'Sticker'}${sound}`;
}
