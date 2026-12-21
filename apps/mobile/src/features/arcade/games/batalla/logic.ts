/**
 * "Batalla de Bichos": turn-based artillery with destructible terrain (original Pandi game).
 *
 * Teams of critters take turns: walk, hop, pick a silly gadget (water balloon, watermelon, cream pie,
 * crazy ball, confetti rocket, sock rain, rubber hammer, magic door) and launch it. Explosions dig
 * craters, push critters around and make them say funny lines. A critter at 0 HP "goes for a nap",
 * one that falls in the water "goes for a swim". Last team standing wins.
 *
 * Pure and JSON-only (TurnBasedGame rules): a `fire` action simulates the whole shot at once and stores
 * an animation script (`show`) that every client plays; `autoStep` then dispatches `next` when the
 * animation ends. Randomness comes from `state.seed`. Works offline (bots) and over calls (mesa).
 */
import type { Outcome, TurnBasedGame, TurnOptions } from '../../engine/turn';
import { Rng } from '../../rng';
import type { Difficulty, PlayerProfile } from '../../types';

// ───────────────────────── world ─────────────────────────

export const W = 1000;
export const H = 560;
export const COLS = 200;
export const CW = W / COLS;
/** Critter body radius (world units). Positions are the critter's feet. */
export const BR = 11;
export const MAX_HP = 100;
const DT = 1 / 60;
/** Recorded animation frames per simulated second. */
export const FPS = 20;
const SAMPLE = 60 / FPS;
const MAX_STEPS = 60 * 14;
export const STAMINA = 60;
/** Steps left to run away after throwing (like a short retreat). */
export const RETREAT_STAMINA = 24;
export const RETREAT_MS = 4000;
const JUMP_COST = 8;
const STEP = 4;
const CLIMB = 9;
const WATER0 = 528;
/** Rounds before the tide starts rising (sudden death). */
const TIDE_ROUND = 9;
const TIDE_STEP = 22;
/** Each turn lasts 30 s (moving doesn't reset it). */
export const IDLE_MS = 30_000;

export type MapId = 'isla' | 'montanas' | 'dulces' | 'luna' | 'bosque' | 'volcan' | 'desierto' | 'archipielago';

export interface MapTheme {
  id: MapId;
  name: string;
  emoji: string;
  sky: [string, string];
  ground: string;
  grass: string;
  water: string;
  props: string[];
  gravity: number;
  wind: number;
  /** Which buildings and obstacles show up (repeat a kind to make it more common). */
  objs: ObjKind[];
  /** Colors for the obstacles. */
  deco: { wall: string; roof: string; leaf: string; trunk: string; rock: string };
}

export const MAPS: Record<MapId, MapTheme> = {
  isla: { id: 'isla', name: 'Isla Tropical', emoji: '🏝️', sky: ['#8FD3FF', '#FFF2C9'], ground: '#E0A96D', grass: '#2EC4A6', water: '#4DA8FF', props: ['🌴', '🌺', '🥥', '🦀'], gravity: 300, wind: 70, objs: ['casa', 'arbol', 'arbol', 'tambor', 'tambor', 'roca', 'muro', 'puente'], deco: { wall: '#FFE2B0', roof: '#C9773B', leaf: '#3FB26B', trunk: '#8A5A3B', rock: '#A69B8F' } },
  montanas: { id: 'montanas', name: 'Montañas Nevadas', emoji: '🏔️', sky: ['#B9D9FF', '#F4F8FF'], ground: '#9AA5B8', grass: '#FFFFFF', water: '#6FB7E8', props: ['🌲', '⛄', '❄️', '🐧'], gravity: 300, wind: 90, objs: ['casa', 'casa', 'arbol', 'arbol', 'tambor', 'roca', 'roca', 'muro', 'puente'], deco: { wall: '#F4F8FF', roof: '#4DA8FF', leaf: '#2E8B57', trunk: '#6E4E3A', rock: '#7D8799' } },
  dulces: { id: 'dulces', name: 'Mundo de Dulces', emoji: '🍭', sky: ['#FFC6E0', '#FFF0F6'], ground: '#C98B5B', grass: '#FF7AA8', water: '#B98BFF', props: ['🍭', '🍬', '🧁', '🍩'], gravity: 290, wind: 60, objs: ['casa', 'casa', 'arbol', 'tambor', 'tambor', 'roca', 'muro', 'puente'], deco: { wall: '#FFF0F6', roof: '#FF7AA8', leaf: '#FFC83D', trunk: '#C98B5B', rock: '#B98BFF' } },
  luna: { id: 'luna', name: 'La Luna', emoji: '🌙', sky: ['#1E1B2E', '#3A3360'], ground: '#B7B4C8', grass: '#DCDAE8', water: '#2A2545', props: ['🚀', '👽', '🛰️', '⭐'], gravity: 140, wind: 0, objs: ['casa', 'tambor', 'tambor', 'roca', 'roca', 'muro', 'puente'], deco: { wall: '#DCDAE8', roof: '#7C5CFF', leaf: '#A6E22E', trunk: '#8C88A3', rock: '#8C88A3' } },
  bosque: { id: 'bosque', name: 'Bosque Encantado', emoji: '🍄', sky: ['#9BE7C4', '#EFFFF6'], ground: '#8A6A4F', grass: '#3FB26B', water: '#3D9BD6', props: ['🍄', '🌳', '🦉', '🌼'], gravity: 300, wind: 50, objs: ['casa', 'arbol', 'arbol', 'arbol', 'tambor', 'roca', 'muro', 'puente'], deco: { wall: '#FFF7EC', roof: '#F2384B', leaf: '#2E9E55', trunk: '#6B4A33', rock: '#8E8A80' } },
  volcan: { id: 'volcan', name: 'Volcán Burbujeante', emoji: '🌋', sky: ['#FFB38A', '#FFE7C2'], ground: '#6E4E46', grass: '#4A3B3A', water: '#FF6B3D', props: ['🌋', '🪨', '🦎', '🔥'], gravity: 310, wind: 80, objs: ['casa', 'tambor', 'tambor', 'tambor', 'roca', 'roca', 'muro', 'puente'], deco: { wall: '#D8C3B6', roof: '#4A3B3A', leaf: '#6E8B3D', trunk: '#4A3B3A', rock: '#5B4A47' } },
  desierto: { id: 'desierto', name: 'Desierto Ventoso', emoji: '🌵', sky: ['#FFD98A', '#FFF5DC'], ground: '#E8B964', grass: '#D99A3B', water: '#4DA8FF', props: ['🌵', '🐫', '🦂', '☀️'], gravity: 300, wind: 130, objs: ['casa', 'casa', 'arbol', 'tambor', 'tambor', 'roca', 'muro', 'muro'], deco: { wall: '#F6DDA8', roof: '#D97B3B', leaf: '#5DAE5B', trunk: '#8A6A4F', rock: '#C9A36B' } },
  archipielago: { id: 'archipielago', name: 'Archipiélago', emoji: '🐚', sky: ['#7CC8FF', '#E6F6FF'], ground: '#D9B382', grass: '#7AD36B', water: '#2F8FE0', props: ['🐚', '🌴', '🐢', '⛵'], gravity: 300, wind: 80, objs: ['casa', 'arbol', 'arbol', 'tambor', 'roca', 'muro', 'puente', 'puente'], deco: { wall: '#FFFFFF', roof: '#2F8FE0', leaf: '#3FB26B', trunk: '#8A5A3B', rock: '#A69B8F' } },
};
export const MAP_IDS = Object.keys(MAPS) as MapId[];

// ───────────────────────── gadgets ─────────────────────────

export type WeaponId =
  | 'globo' | 'sandia' | 'pastel' | 'pelota' | 'cohete' | 'mortero' | 'racimo' | 'santa' | 'banana'
  | 'vaca' | 'oveja' | 'superoveja' | 'abuelita' | 'burro' | 'avion' | 'calcetines' | 'terremoto'
  | 'martillo' | 'puno' | 'bate' | 'puerta' | 'tablon' | 'pico';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  emoji: string;
  hint: string;
  /** Starting ammo (-1 = unlimited). */
  ammo: number;
  /** How the shot is aimed: angle + power, a point on the map, or close range. */
  aim: 'throw' | 'target' | 'melee';
  /** Tools (plank, pick) don't hurt anyone and don't give retreat time. */
  tool?: boolean;
  wind: number;
  gravity: number;
  blast: number;
  damage: number;
  knock: number;
  /** Bounces until the fuse ends (seconds). */
  fuse?: number;
  speed?: number;
  /** On impact it splits into little pieces that also explode. */
  frags?: { n: number; e: string; blast: number; dmg: number; down?: boolean };
  /** Walks along the ground (cows, sheep, granny) instead of flying. */
  walker?: { speed: number; hop?: boolean; fuse: number; n?: number; e: string };
  /** Rare and extra destructive: only from supply planes and gift boxes. */
  rare?: boolean;
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  globo: { id: 'globo', name: 'Globo de agua', emoji: '🎈', hint: 'Infinito. El viento lo mueve harto.', ammo: -1, aim: 'throw', wind: 1, gravity: 1, blast: 30, damage: 26, knock: 1 },
  sandia: { id: 'sandia', name: 'Sandía partida', emoji: '🍉', hint: 'Al caer se parte en pedacitos que también saltan.', ammo: 1, aim: 'throw', wind: 0.6, gravity: 1, blast: 32, damage: 22, knock: 1, frags: { n: 4, e: '🍉', blast: 18, dmg: 12 } },
  pastel: { id: 'pastel', name: 'Pastelazo', emoji: '🥧', hint: 'Empuja muy lejos al que le llega.', ammo: 3, aim: 'throw', wind: 0.8, gravity: 1, blast: 26, damage: 24, knock: 1.8 },
  pelota: { id: 'pelota', name: 'Pelota loca', emoji: '🥎', hint: 'Rebota y explota a los 3 segundos.', ammo: 2, aim: 'throw', wind: 0.3, gravity: 1, blast: 36, damage: 36, knock: 1.1, fuse: 3 },
  cohete: { id: 'cohete', name: 'Cohete de confeti', emoji: '🚀', hint: 'Vuela casi derechito y rápido.', ammo: 2, aim: 'throw', wind: 0.2, gravity: 0.3, blast: 32, damage: 32, knock: 1.2, speed: 1.25 },
  mortero: { id: 'mortero', name: 'Mortero de confites', emoji: '🎉', hint: 'Sin viento. Al caer suelta 3 confites que explotan.', ammo: 2, aim: 'throw', wind: 0, gravity: 1.25, blast: 26, damage: 22, knock: 1, speed: 1.1, frags: { n: 3, e: '🍬', blast: 20, dmg: 13, down: true } },
  racimo: { id: 'racimo', name: 'Racimo de uvas', emoji: '🍇', hint: 'Al chocar se desarma en 6 uvas saltarinas.', ammo: 1, aim: 'throw', wind: 0.5, gravity: 1, blast: 24, damage: 16, knock: 0.9, frags: { n: 6, e: '🟣', blast: 17, dmg: 11 } },
  santa: { id: 'santa', name: 'Piña Aleluya', emoji: '🍍', hint: 'Rebota 3 segundos y… ¡aleluya! La explosión más grande.', ammo: 1, aim: 'throw', wind: 0.2, gravity: 1.15, blast: 64, damage: 55, knock: 1.6, fuse: 3 },
  banana: { id: 'banana', name: 'Banana bomba', emoji: '🍌', hint: '¡Súper! Rebota y se parte en 5 bananas explosivas.', ammo: 0, aim: 'throw', wind: 0.3, gravity: 1, blast: 40, damage: 34, knock: 1.3, fuse: 3, frags: { n: 5, e: '🍌', blast: 34, dmg: 26 }, rare: true },
  vaca: { id: 'vaca', name: 'Vacas locas', emoji: '🐄', hint: 'Salen 2 vacas caminando hacia donde miras y explotan al chocar.', ammo: 1, aim: 'melee', wind: 0, gravity: 1, blast: 34, damage: 30, knock: 1.1, walker: { speed: 70, fuse: 6, n: 2, e: '🐄' } },
  oveja: { id: 'oveja', name: 'Oveja explosiva', emoji: '🐑', hint: 'Camina dando saltitos (¡salta muros!) y explota al llegar a un bicho.', ammo: 1, aim: 'melee', wind: 0, gravity: 1, blast: 40, damage: 38, knock: 1.2, walker: { speed: 85, hop: true, fuse: 6, e: '🐑' } },
  superoveja: { id: 'superoveja', name: 'Súper oveja', emoji: '🦸', hint: '¡Súper! Toca el mapa: la oveja vuela derechito hasta allá.', ammo: 0, aim: 'target', wind: 0, gravity: 0, blast: 44, damage: 44, knock: 1.3, rare: true },
  abuelita: { id: 'abuelita', name: 'Abuelita bailarina', emoji: '👵', hint: 'Camina lentito, lentito… y explota con todo su cariño.', ammo: 1, aim: 'melee', wind: 0, gravity: 1, blast: 46, damage: 40, knock: 1.2, walker: { speed: 32, fuse: 8, e: '👵' } },
  burro: { id: 'burro', name: 'Burro de piedra', emoji: '🫏', hint: '¡Súper! Toca el mapa: cae del cielo y rompe todo hasta el agua.', ammo: 0, aim: 'target', wind: 0, gravity: 1, blast: 36, damage: 32, knock: 1.3, rare: true },
  avion: { id: 'avion', name: 'Ataque aéreo', emoji: '✈️', hint: 'Toca el mapa: pasa un avión y suelta 5 bombitas.', ammo: 1, aim: 'target', wind: 0.3, gravity: 1, blast: 26, damage: 22, knock: 1 },
  terremoto: { id: 'terremoto', name: 'Terremoto', emoji: '🫨', hint: '¡Súper! Todo tiembla y los bichos salen saltando (¡ojo con el agua!).', ammo: 0, aim: 'melee', wind: 0, gravity: 1, blast: 0, damage: 10, knock: 0, rare: true },
  calcetines: { id: 'calcetines', name: 'Lluvia de calcetines', emoji: '🧦', hint: 'Toca el mapa: caen 5 calcetines olorosos.', ammo: 1, aim: 'target', wind: 0.5, gravity: 1, blast: 20, damage: 16, knock: 0.8 },
  martillo: { id: 'martillo', name: 'Martillo de goma', emoji: '🔨', hint: 'De cerquita: ¡manda a volar al de al lado!', ammo: 2, aim: 'melee', wind: 0, gravity: 1, blast: 0, damage: 22, knock: 2.2 },
  puno: { id: 'puno', name: 'Súper puño', emoji: '🥊', hint: 'De cerquita: ¡lo manda volando hacia arriba!', ammo: 2, aim: 'melee', wind: 0, gravity: 1, blast: 0, damage: 30, knock: 0 },
  bate: { id: 'bate', name: 'Bate de béisbol', emoji: '🏏', hint: 'De cerquita: ¡jonrón! Lo manda lejísimos.', ammo: 1, aim: 'melee', wind: 0, gravity: 1, blast: 0, damage: 18, knock: 0 },
  puerta: { id: 'puerta', name: 'Puerta mágica', emoji: '🌀', hint: 'Toca el mapa para aparecer allá.', ammo: 1, aim: 'target', wind: 0, gravity: 1, blast: 0, damage: 0, knock: 0, tool: true },
  tablon: { id: 'tablon', name: 'Tablón', emoji: '🪵', hint: 'Toca el mapa: pone una tabla para subirte o taparte.', ammo: 2, aim: 'target', wind: 0, gravity: 1, blast: 0, damage: 0, knock: 0, tool: true },
  pico: { id: 'pico', name: 'Pico cavador', emoji: '⛏️', hint: 'Cava un hoyo al lado para esconderte.', ammo: 2, aim: 'melee', wind: 0, gravity: 1, blast: 22, damage: 0, knock: 0, tool: true },
};
export const WEAPON_IDS = Object.keys(WEAPONS) as WeaponId[];

// ───────────────────────── funny lines ─────────────────────────

export type LineKind = 'turn' | 'fire' | 'hit' | 'self' | 'miss' | 'fly' | 'swim' | 'nap' | 'win' | 'crate' | 'run' | 'hide' | 'boom' | 'moo' | 'star' | 'punch' | 'bat' | 'baa' | 'granny' | 'quake' | 'plane';

export const LINES: Record<LineKind, string[]> = {
  turn: [
    '¡Me toca, me toca!', '¡Prepárense, que voy!', '¡Uy, qué nervios!', '¡Esta vez sí le achunto!', '¡Hora del show!',
    '¡A la carga, bichitos!', '¡Mírenme, mírenme!', '¿Y si mejor me escondo?', '¡Tengo un plan… creo!', '¡Agárrense los calcetines!',
    '¡Soy el terror del barrio!', '¡Calentando motores!', '¡Abran cancha, que llegó el campeón!', '¿Alguien vio mis lentes?',
    '¡Hoy me levanté con puntería!', '¡Modo ninja activado!', '¡Respira hondo, bichito!', '¡A ver, a ver, a ver…!',
    '¡Esto va a quedar épico!', '¡Que empiece la función!', '¡Me tomé la leche, estoy fuertísimo!', '¡Uno, dos, tres… ¡ACCIÓN!',
    '¡Cuidado, que voy con todo!', '¿Quién quiere un regalito?',
  ],
  fire: [
    '¡Ahí va!', '¡Toma, toma!', '¡Con cariño!', '¡Atrapa esto!', '¡Entrega especial!', '¡Yiiija!', '¡Sorpresaaa!',
    '¡Pedido a domicilio!', '¡Para ti, con amor!', '¡Directo al blanco… espero!', '¡Vuela, vuela!', '¡Allá vaaa!',
    '¡Recibe mi superpoder!', '¡Ojo con la cabecita!',
  ],
  hit: [
    '¡Auch, mi peinado!', '¡Oye, eso dolió!', '¡Me las vas a pagar!', '¡Uy, cosquillas!', '¡Mi pancito!', '¡Mamáaaa!', '¡No era para tanto!',
    '¡Me mojaste entero!', '¡Ay, mi colita!', '¡Ni me dolió… bueno, un poquito!', '¡Esto no se queda así!', '¡Voy a llamar a mi abuelita!',
    '¡Mis pantalones nuevos!', '¡Qué fome!', '¡Veo estrellitas!', '¡Uy, uy, uy!', '¡Mi chichón!', '¡Me despeinaste las antenas!',
    '¡Oye, sin empujar!', '¡Eso fue trampa!', '¡Ayayay, mi pompis!', '¡Te acusaré con la profe!', '¡Revancha, revancha!',
  ],
  self: ['¡Ups… me achunté solito!', '¡Eso no estaba en el plan!', '¡Nadie vio eso, ¿cierto?!', '¡Me disparé al pie… digo, a la patita!', '¡Era un truco, lo juro!'],
  miss: [
    '¡Casi casi!', '¡Era un tiro de advertencia!', '¡El viento tuvo la culpa!', '¡Lo hice a propósito!', '¡Practicaba, nomás!',
    '¡Uf, por un pelito!', '¡Le di al aire y le dolió!', '¡Necesito lentes nuevos!', '¡A la próxima sí!',
  ],
  fly: ['¡Wiiiii!', '¡Me voooy!', '¡Estoy volandooo!', '¡Bájenmeee!', '¡Soy un pajarito!', '¡Hasta el infinito!', '¡Abran paso, que aterrizo!'],
  swim: ['¡Glu glu glu!', '¡Me fui a nadar!', '¡Traigan el flotador!', '¡Está heladaaa!', '¡Hola, pescaditos!', '¡No traje traje de baño!', '¡Me voy de vacaciones a la playa!'],
  nap: ['¡Me voy a dormir una siesta!', '¡Hasta la vista, bichito!', '¡Volveré… mañana!', '¡Zzzz… cinco minutitos más!', '¡Despiértenme cuando ganemos!', '¡Fue un honor, equipo!'],
  win: ['¡Ganamos, ganamos!', '¡Somos los mejores bichos!', '¡Bailecito de la victoria!', '¡Gracias, gracias, no aplaudan tanto!', '¡Campeones del mundo bicho!', '¡Esto se celebra con helado!'],
  crate: ['¡Regalito!', '¡Ñami, ñami!', '¡Qué suerte la mía!', '¡Es mi cumpleaños!', '¡Lo que siempre quise!'],
  run: ['¡Patitas, pa’ qué las quiero!', '¡Me voy, me voy!', '¡Corre, corre!', '¡Ni me vieron!', '¡Retirada estratégica!', '¡Nos vemos, chaíto!'],
  hide: ['¡Aquí no me encuentran!', '¡Shhh, estoy escondido!', '¡Mi casita, mi refugio!', '¡Modo topo!', '¡Cavando, cavando!'],
  boom: ['¡Ese tambor no era de juguete!', '¡Kabuuum!', '¡Uy, qué ruido!', '¡Se me taparon los oídos!'],
  moo: ['¡Muuuuu!', '¡Abran paso, vaca a bordo!', '¡Muu-cha suerte!'],
  star: ['¡Superestrellaaa! ✨', '¡Brilla, brilla, estrellita!', '¡Ooooh, qué bonito!'],
  punch: ['¡Puño de algodón!', '¡Uppercut de bicho!', '¡Hasta la luna!'],
  bat: ['¡Jonróoon!', '¡Fuera del estadio!', '¡Batazo!'],
  baa: ['¡Beeee!', '¡Oveja en camino!', '¡Beee-sitos explosivos!'],
  granny: ['¡Ahí va mi abuelita!', '¡Abuelita, con cuidado!', '¡Abuelita al rescate!'],
  quake: ['¡Está temblando!', '¡Agárrense!', '¡Todo se mueve!'],
  plane: ['¡Pidan refuerzos!', '¡Ahí viene el avión!', '¡Bombitas desde el cielo!'],
};

/** Phrases and emotes the kids pick themselves (by index). */
export const CHAT: { s: string; e: string }[] = [
  { e: '👋', s: '¡Holi!' },
  { e: '👏', s: '¡Buena esa!' },
  { e: '😅', s: '¡Uy, casi!' },
  { e: '😎', s: '¡Te voy a ganar!' },
  { e: '😂', s: '¡Jajaja!' },
  { e: '😱', s: '¡Ayudaaa!' },
  { e: '🤝', s: '¡Bien jugado!' },
  { e: '🙈', s: '¡Ups!' },
  { e: '🫶', s: '¡Te quiero, bichito!' },
  { e: '🤞', s: '¡Que no me llegue!' },
  { e: '💪', s: '¡Soy fuertísimo!' },
  { e: '🥳', s: '' },
  { e: '😍', s: '' },
  { e: '🤔', s: '' },
  { e: '😴', s: '' },
  { e: '🐼', s: '' },
];
/** Max chat lines per team per turn. */
export const CHAT_MAX = 3;

const BICHO_NAMES = ['Pepa', 'Lolo', 'Chispa', 'Tito', 'Muni', 'Coco', 'Fifí', 'Bombón', 'Rulo', 'Tuti', 'Pipo', 'Nacho', 'Kiwi', 'Mota', 'Luli', 'Tobi', 'Cuchi', 'Pancho', 'Nena', 'Pulga'];

export type BoomKind = WeaponId | 'tambor';

// ───────────────────────── state ─────────────────────────

export interface Bicho {
  id: number;
  team: number;
  name: string;
  x: number;
  y: number;
  hp: number;
  /** 'ok' | napping (0 HP) | swimming (fell in the water). */
  st: 'ok' | 'nap' | 'swim';
  face: 1 | -1;
}

export interface Crate {
  id: number;
  x: number;
  y: number;
  kind: 'arma' | 'vida';
  w?: WeaponId;
  /** Dropped by the supply plane with this key (falls with a parachute). */
  air?: number;
}

/** Buildings and obstacles: solid boxes that block shots and critters (x = center, y = top). */
export type ObjKind = 'casa' | 'arbol' | 'tambor' | 'roca' | 'muro' | 'puente' | 'tablon';
export interface Obj {
  id: number;
  k: ObjKind;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
}
export const OBJ_DEF: Record<ObjKind, { w: number; h: number; hp: number; name: string; floats?: boolean; explodes?: { r: number; dmg: number } }> = {
  casa: { w: 48, h: 40, hp: 80, name: 'casita' },
  arbol: { w: 30, h: 60, hp: 50, name: 'árbol' },
  tambor: { w: 18, h: 24, hp: 8, name: 'tambor', explodes: { r: 46, dmg: 30 } },
  roca: { w: 36, h: 26, hp: 140, name: 'roca' },
  muro: { w: 14, h: 46, hp: 90, name: 'muro' },
  puente: { w: 96, h: 9, hp: 70, name: 'puente', floats: true },
  tablon: { w: 72, h: 9, hp: 50, name: 'tablón', floats: true },
};

/** Animation script of one shot (world units, rounded). */
export interface Show {
  key: number;
  /** Critter paths: frames of [x, y] at FPS from `t0` (frame index). */
  paths: { id: number; t0: number; pts: number[] }[];
  shots: { e: string; t0: number; pts: number[] }[];
  booms: { t: number; x: number; y: number; r: number; k: BoomKind }[];
  /** Obstacles destroyed (frame, id). */
  gone: { t: number; id: number }[];
  dmg: { t: number; id: number; v: number }[];
  says: { t: number; id: number; s: string }[];
  splash: { t: number; x: number }[];
  /** Total length in frames. */
  len: number;
}

export interface BatallaState {
  map: MapId;
  seed: number;
  top: number[];
  water: number;
  props: { x: number; e: string }[];
  objs: Obj[];
  bichos: Bicho[];
  crates: Crate[];
  ammo: Record<WeaponId, number>[];
  /** Index (in `bichos`) of the critter each team moves next. */
  next: number[];
  turnTeam: number;
  active: number;
  stamina: number;
  wind: number;
  round: number;
  turns: number;
  /** 'retreat': a few steps to run away after throwing. */
  phase: 'aim' | 'show' | 'retreat' | 'over';
  /** 0 = nothing thrown yet this turn, 1 = thrown (retreat pending), 2 = retreat used. */
  fired: 0 | 1 | 2;
  show: Show | null;
  /** Line said at the start of the turn, or picked by a kid (`emo`: little hop + big emoji). */
  say: { id: number; s: string; key: number; emo?: string } | null;
  /** Supply plane flying over this turn (direction, key). */
  plane?: { key: number; dir: 1 | -1 } | null;
  /** Chat lines used per team this turn: [turn, count]. */
  said?: [number, number][];
  winner: number | null;
  /** Bumps on every change the board should react to. */
  key: number;
  teams: number;
  difficulty: Difficulty;
  log: string | null;
}

export type BatallaAction =
  | { t: 'walk'; dir: 1 | -1; n?: number }
  | { t: 'jump'; back?: boolean }
  | { t: 'face'; dir: 1 | -1 }
  | { t: 'fire'; w: WeaponId; a: number; p: number; tx?: number; ty?: number }
  | { t: 'pass' }
  | { t: 'say'; i: number }
  | { t: 'next' };

// ───────────────────────── terrain ─────────────────────────

const clampTop = (v: number) => Math.max(70, Math.min(H, Math.round(v)));

function genTerrain(map: MapId, r: Rng): number[] {
  const top: number[] = [];
  const ph = [r.range(0, 6.28), r.range(0, 6.28), r.range(0, 6.28)];
  const edge = (i: number, w = 18) => {
    // islands: sink both ends into the water
    const d = Math.min(i, COLS - 1 - i);
    return d < w ? (w - d) * 14 : 0;
  };
  for (let i = 0; i < COLS; i++) {
    const u = i / COLS;
    let y: number;
    switch (map) {
      case 'montanas':
        y = 400 - 170 * Math.max(0, Math.sin(u * Math.PI * 2.4 + ph[0])) ** 1.6 - 40 * Math.sin(u * 13 + ph[1]) + edge(i, 10);
        break;
      case 'dulces':
        y = 380 + 60 * Math.round(2 * Math.sin(u * 9 + ph[0]) + Math.sin(u * 4 + ph[1])) / 1.5 + edge(i, 12);
        break;
      case 'luna':
        y = 360 + 30 * Math.sin(u * 6 + ph[0]) + 18 * Math.sin(u * 17 + ph[1]) + edge(i, 12);
        break;
      case 'bosque':
        y = 370 + 55 * Math.sin(u * 11 + ph[0]) + 35 * Math.sin(u * 23 + ph[1]) + edge(i, 14);
        break;
      case 'volcan': {
        const d = Math.abs(u - 0.5);
        y = 410 - Math.max(0, 260 - d * 900) + (d < 0.05 ? 70 * (1 - d / 0.05) : 0) + 25 * Math.sin(u * 15 + ph[0]) + edge(i, 12);
        break;
      }
      case 'desierto':
        y = 400 + 45 * Math.sin(u * 5 + ph[0]) + 25 * Math.sin(u * 12 + ph[1]) + edge(i, 12);
        break;
      case 'archipielago': {
        const k = Math.sin(u * Math.PI * 4 + ph[0] * 0.2);
        y = k > -0.25 ? 380 - 80 * k - 20 * Math.sin(u * 19 + ph[1]) : 545;
        y += edge(i, 8);
        break;
      }
      default:
        y = 350 + 70 * Math.sin(u * 7 + ph[0]) + 30 * Math.sin(u * 15 + ph[1]) + 14 * Math.sin(u * 31 + ph[2]) + edge(i);
    }
    top.push(clampTop(y));
  }
  // a lagoon (or crater lake) somewhere in the middle: room to push rivals into the water
  if (map !== 'archipielago') {
    const c = Math.round(COLS * r.range(0.3, 0.7));
    const half = map === 'luna' ? 9 : 11;
    for (let i = c - half - 6; i <= c + half + 6; i++) {
      if (i < 0 || i >= COLS) continue;
      const d = Math.abs(i - c);
      const deep = d <= half ? 1 : 1 - (d - half) / 6;
      top[i] = clampTop(top[i] + (WATER0 + 22 - top[i]) * Math.max(0, deep) ** 0.8);
    }
  }
  if (map === 'luna') {
    for (let c = 0; c < 4; c++) carve(top, r.range(80, W - 80), top[0] + r.range(-20, 20), r.range(30, 55));
    for (let i = 0; i < COLS; i++) if (top[i] < WATER0 - 20) top[i] = Math.min(top[i], 470);
  }
  return top;
}

/** Digs a crater (heightmap: everything from the surface down to the circle's bottom is removed). */
export function carve(top: number[], cx: number, cy: number, r: number) {
  const a = Math.max(0, Math.floor((cx - r) / CW));
  const b = Math.min(COLS - 1, Math.floor((cx + r) / CW));
  for (let i = a; i <= b; i++) {
    const x = (i + 0.5) * CW;
    const dx = x - cx;
    if (Math.abs(dx) >= r) continue;
    const bottom = cy + Math.sqrt(r * r - dx * dx);
    if (top[i] < bottom) top[i] = Math.min(H, Math.round(bottom));
  }
}

export const colOf = (x: number) => Math.max(0, Math.min(COLS - 1, Math.floor(x / CW)));
export const groundAt = (top: number[], x: number) => (x < 0 || x >= W ? H + 100 : top[colOf(x)]);

/** Obstacle containing the point (with a little padding), if any. */
export function objAt(objs: Obj[], x: number, y: number, pad = 0): Obj | undefined {
  for (const o of objs) if (Math.abs(x - o.x) <= o.w / 2 + pad && y >= o.y - pad && y <= o.y + o.h + pad) return o;
  return undefined;
}

/** First solid surface (terrain or the top of an obstacle) at or below `fromY`. */
export function floorAt(top: number[], objs: Obj[], x: number, fromY: number): number {
  let f = groundAt(top, x);
  for (const o of objs) if (Math.abs(x - o.x) <= o.w / 2 && o.y >= fromY - 1 && o.y < f) f = o.y;
  return f;
}

/** Puts an obstacle on the ground (its base is buried a little so it never floats). */
function seat(top: number[], o: Obj): Obj {
  if (OBJ_DEF[o.k].floats) return o;
  let low = 0;
  for (let x = o.x - o.w / 2; x <= o.x + o.w / 2; x += CW) low = Math.max(low, groundAt(top, x));
  return { ...o, y: Math.round(low + 4 - o.h) };
}

function placeObjects(map: MapId, top: number[], r: Rng): Obj[] {
  const kinds = MAPS[map].objs;
  const objs: Obj[] = [];
  const n = 8 + r.int(4);
  const free = (x: number, w: number) => objs.every((o) => Math.abs(o.x - x) > (o.w + w) / 2 + 22);
  for (let tries = 0; objs.length < n && tries < 160; tries++) {
    const k = tries < 6 && !objs.some((o) => o.k === 'tambor') ? 'tambor' : r.pick(kinds);
    const d = OBJ_DEF[k];
    const c = 10 + r.int(COLS - 20);
    const x = Math.round((c + 0.5) * CW);
    if (!free(x, d.w)) continue;
    if (d.floats) {
      // bridges go over a dip, at the height of its rims
      const l = groundAt(top, x - d.w / 2);
      const rr = groundAt(top, x + d.w / 2);
      const y = Math.min(l, rr) - 3;
      if (groundAt(top, x) - y < 34 || Math.abs(l - rr) > 26 || y > WATER0 - 40) continue;
      objs.push({ id: objs.length, k, x, y, w: d.w, h: d.h, hp: d.hp });
      continue;
    }
    const l = groundAt(top, x - d.w / 2);
    const rr = groundAt(top, x + d.w / 2);
    if (Math.abs(l - rr) > 22 || Math.max(l, rr) > WATER0 - 34) continue;
    objs.push(seat(top, { id: objs.length, k, x, y: 0, w: d.w, h: d.h, hp: d.hp }));
    // barrels like company
    if (k === 'tambor' && r.next() < 0.6) {
      const x2 = x + (r.next() < 0.5 ? -1 : 1) * (d.w + 2);
      if (free(x2, d.w) && Math.abs(groundAt(top, x2) - l) < 12) objs.push(seat(top, { id: objs.length, k, x: x2, y: 0, w: d.w, h: d.h, hp: d.hp }));
    }
  }
  return objs;
}

// ───────────────────────── setup ─────────────────────────

const TEAM_HAT: ('hat' | 'bow' | 'crown' | 'glasses')[] = ['hat', 'bow', 'crown', 'glasses'];
export const teamHat = (team: number) => TEAM_HAT[team % TEAM_HAT.length];

function startAmmo(): Record<WeaponId, number> {
  return Object.fromEntries(WEAPON_IDS.map((w) => [w, WEAPONS[w].ammo])) as Record<WeaponId, number>;
}

function rollWind(map: MapId, r: Rng) {
  const max = MAPS[map].wind;
  return Math.round(r.range(-1, 1) * max);
}

export function initialState(players: PlayerProfile[], seed: number, opts: TurnOptions): BatallaState {
  const r = new Rng(seed || 1);
  const map: MapId = opts.variant && opts.variant in MAPS ? (opts.variant as MapId) : r.pick(MAP_IDS);
  const top = genTerrain(map, r);
  const objs = placeObjects(map, top, r);
  const teams = Math.max(2, Math.min(4, players.length));
  const per = teams === 2 ? 3 : 2;
  const names = r.shuffle(BICHO_NAMES);
  // Spawn spots on dry land, spread out, teams interleaved.
  const dry = Array.from({ length: COLS }, (_, i) => i).filter((i) => top[i] < WATER0 - 30 && i > 6 && i < COLS - 7);
  const clear = dry.filter((i) => !objs.some((o) => !OBJ_DEF[o.k].floats && Math.abs((i + 0.5) * CW - o.x) < o.w / 2 + 12));
  const total = teams * per;
  const slots: number[] = [];
  const order = r.shuffle(clear.length >= 8 ? clear : dry);
  for (const c of order) {
    if (slots.length >= total) break;
    if (slots.every((s) => Math.abs(s - c) > 9)) slots.push(c);
  }
  while (slots.length < total) slots.push(dry[r.int(dry.length)] ?? COLS / 2);
  slots.sort((a, b) => a - b);
  // interleave teams across the map: slot k → team k % teams, shuffled per round so it isn't predictable
  const bichos: Bicho[] = slots.map((c, k) => {
    const x = (c + 0.5) * CW;
    return { id: k, team: k % teams, name: names[k % names.length], x, y: top[c], hp: MAX_HP, st: 'ok', face: x < W / 2 ? 1 : -1 };
  });
  const propsList = MAPS[map].props;
  const props: { x: number; e: string }[] = [];
  for (let k = 0; k < 6; k++) {
    const c = dry[r.int(Math.max(1, dry.length))] ?? 10;
    props.push({ x: Math.round((c + 0.5) * CW), e: propsList[k % propsList.length] });
  }
  const first = r.int(teams);
  const next = Array.from({ length: teams }, (_, t) => bichos.findIndex((b) => b.team === t));
  const active = next[first];
  next[first] = bichos.findIndex((b, i) => b.team === first && i > active);
  const s: BatallaState = {
    map,
    seed: r.seed,
    top,
    water: WATER0,
    props,
    objs,
    bichos,
    crates: [],
    ammo: Array.from({ length: teams }, startAmmo),
    next,
    turnTeam: first,
    active,
    stamina: STAMINA,
    wind: rollWind(map, r),
    round: 1,
    turns: 0,
    phase: 'aim',
    fired: 0,
    show: null,
    say: null,
    winner: null,
    key: 1,
    teams,
    difficulty: opts.difficulty,
    log: `¡Bienvenidos a ${MAPS[map].name}!`,
  };
  return withTurnLine(s);
}

function withTurnLine(s: BatallaState): BatallaState {
  const r = new Rng(s.seed);
  const line = r.pick(LINES.turn);
  return { ...s, seed: r.seed, say: { id: s.active, s: line, key: s.key } };
}

// ───────────────────────── simulation ─────────────────────────

interface Body {
  kind: 'shot' | 'bicho';
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  w?: WeaponId;
  emoji?: string;
  born: number;
  fuse?: number;
  /** Fragment / sock: smaller blast. */
  small?: boolean;
  /** Walker (cow, sheep, granny): direction. */
  walk?: 1 | -1;
  /** Plane: crosses without touching anything and drops bombs at these x. */
  ghost?: number[];
  /** Concrete donkey: ground hits left. */
  hits?: number;
  /** Owner critter (shots don't hit their owner during the first moments). */
  owner?: number;
  rec: number[];
  t0: number;
  done?: boolean;
}

export interface SimOut {
  state: BatallaState;
  /** Damage dealt per critter id during the shot (for CPU scoring). */
  dealt: Record<number, number>;
}

/** Launch velocity for an aim (angle in degrees, 0 = right, 90 = up; power 0–100). */
export function launch(a: number, p: number, w: WeaponDef) {
  const speed = (110 + (Math.max(0, Math.min(100, p)) / 100) * 500) * (w.speed ?? 1);
  const rad = (a * Math.PI) / 180;
  return { vx: Math.cos(rad) * speed, vy: -Math.sin(rad) * speed };
}

const rnd = (v: number) => Math.round(v);

/** Where a thrown gadget starts: from the critter's raised hands, above its head. */
export function muzzle(me: { x: number; y: number }, a: number) {
  const rad = (a * Math.PI) / 180;
  return { x: me.x + Math.cos(rad) * (BR + 6), y: me.y - BR * 2.2 - Math.sin(rad) * (BR + 6) };
}

/** Planes fly just above the highest hill (so the camera sees them). */
export const planeAltitude = (top: number[]) => Math.max(30, Math.min(...top) - 70);

/** Runs a full shot. Pure: returns a new state with the animation script in `show`. */
export function simulate(s0: BatallaState, act: Extract<BatallaAction, { t: 'fire' }>): SimOut {
  const theme = MAPS[s0.map];
  const w = WEAPONS[act.w];
  const r = new Rng(s0.seed);
  const top = s0.top.slice();
  const bichos = s0.bichos.map((b) => ({ ...b }));
  let crates = s0.crates.map((c) => ({ ...c }));
  let objs = s0.objs.map((o) => ({ ...o }));
  const pending: { at: number; x: number; y: number; r: number; dmg: number }[] = [];
  const me = bichos[s0.active];
  const show: Show = { key: s0.key + 1, paths: [], shots: [], booms: [], dmg: [], says: [], splash: [], gone: [], len: 0 };
  const dealt: Record<number, number> = {};
  const say = (t: number, id: number, kind: LineKind) => {
    if (show.says.some((x) => x.id === id && Math.abs(x.t - t) < FPS * 1.2)) return;
    show.says.push({ t, id, s: r.pick(LINES[kind]) });
  };
  const bodies: Body[] = [];
  const flying = new Map<number, Body>();
  let shotId = 0;
  let step = 0;
  const frame = () => Math.floor(step / SAMPLE);

  const record = (b: Body) => {
    if (step % SAMPLE === 0) b.rec.push(rnd(b.x), rnd(b.y));
  };

  const finishBody = (b: Body) => {
    if (b.done) return;
    b.done = true;
    b.rec.push(rnd(b.x), rnd(b.y));
    if (b.kind === 'shot') show.shots.push({ e: b.emoji ?? w.emoji, t0: b.t0, pts: b.rec });
    else show.paths.push({ id: b.id, t0: b.t0, pts: b.rec });
  };

  const pushBicho = (b: Bicho, vx: number, vy: number) => {
    if (b.st !== 'ok') return;
    let body = flying.get(b.id);
    if (!body || body.done) {
      body = { kind: 'bicho', id: b.id, x: b.x, y: b.y, vx: 0, vy: 0, born: step, rec: [], t0: frame() };
      flying.set(b.id, body);
      bodies.push(body);
    }
    body.vx += vx;
    body.vy += vy;
    if (Math.hypot(vx, vy) > 260) say(frame(), b.id, 'fly');
  };

  const hurt = (b: Bicho, v: number) => {
    if (b.st !== 'ok' || v <= 0) return;
    b.hp = Math.max(0, b.hp - v);
    dealt[b.id] = (dealt[b.id] ?? 0) + v;
    show.dmg.push({ t: frame(), id: b.id, v });
    say(frame() + 2, b.id, b.id === me.id ? 'self' : 'hit');
  };

  const boom = (x: number, y: number, rad: number, dmg: number, knock: number, k: BoomKind) => {
    show.booms.push({ t: frame(), x: rnd(x), y: rnd(y), r: rad, k });
    carve(top, x, y, rad);
    crates = crates.filter((c) => Math.hypot(c.x - x, c.y - 8 - y) > rad + 8);
    // buildings and barrels take damage too; barrels go KABOOM a moment later
    if (dmg > 0) {
      for (const o of objs) {
        const cx = Math.max(o.x - o.w / 2, Math.min(o.x + o.w / 2, x));
        const cy = Math.max(o.y, Math.min(o.y + o.h, y));
        const d = Math.hypot(cx - x, cy - y);
        if (d >= rad + 2) continue;
        o.hp -= Math.max(1, Math.round(dmg * (0.5 + 0.5 * (1 - d / (rad + 2)))));
        if (o.hp <= 0) {
          show.gone.push({ t: frame(), id: o.id });
          const ex = OBJ_DEF[o.k].explodes;
          if (ex) pending.push({ at: step + 8, x: o.x, y: o.y + o.h / 2, r: ex.r, dmg: ex.dmg });
        }
      }
      objs = objs.filter((o) => o.hp > 0);
    }
    for (const b of bichos) {
      if (b.st !== 'ok') continue;
      const fb = flying.get(b.id);
      const bx = fb && !fb.done ? fb.x : b.x;
      const by = (fb && !fb.done ? fb.y : b.y) - BR;
      const d = Math.hypot(bx - x, by - y);
      const reach = rad + BR + 6;
      if (d >= reach) continue;
      const f = 1 - d / reach;
      hurt(b, Math.round(dmg * (0.45 + 0.55 * f)));
      const nx = d > 0.01 ? (bx - x) / d : b.face * -1;
      const power = knock * (90 + 230 * f);
      pushBicho(b, nx * power, -(80 + 200 * f) * knock);
    }
  };

  const spawnShot = (x: number, y: number, vx: number, vy: number, extra: Partial<Body> = {}) => {
    const b: Body = { kind: 'shot', id: shotId++, x, y, vx, vy, w: act.w, emoji: w.emoji, born: step, owner: me.id, rec: [], t0: frame(), ...extra };
    bodies.push(b);
    return b;
  };

  // ── fire ──
  me.face = act.t === 'fire' && w.aim === 'throw' ? (Math.cos((act.a * Math.PI) / 180) >= 0 ? 1 : -1) : act.tx !== undefined ? (act.tx >= me.x ? 1 : -1) : me.face;
  if (act.w === 'santa') show.says.push({ t: 0, id: me.id, s: r.pick(LINES.star) });
  else if (!w.tool && w.aim === 'throw') show.says.push({ t: 0, id: me.id, s: r.pick(LINES.fire) });
  else if (act.w === 'pico') show.says.push({ t: 0, id: me.id, s: r.pick(LINES.hide) });
  if (w.aim === 'throw') {
    const v = launch(act.a, act.p, w);
    const o = muzzle(me, act.a);
    const ox = o.x;
    const oy = o.y;
    spawnShot(ox, oy, v.vx, v.vy, w.fuse ? { fuse: w.fuse * 60 } : {});
  } else if (act.w === 'calcetines') {
    const tx = Math.max(20, Math.min(W - 20, act.tx ?? me.x));
    for (let k = 0; k < 5; k++) spawnShot(tx - 64 + k * 32 + r.range(-6, 6), -40 - k * 18, r.range(-15, 15), 60, { small: true });
  } else if (act.w === 'martillo') {
    show.booms.push({ t: 2, x: rnd(me.x + me.face * 16), y: rnd(me.y - BR), r: 12, k: 'martillo' });
    step = 2 * SAMPLE;
    for (const b of bichos) {
      if (b.id === me.id || b.st !== 'ok') continue;
      const dx = b.x - me.x;
      if (Math.sign(dx) === me.face && Math.abs(dx) < 34 && Math.abs(b.y - me.y) < 26) {
        hurt(b, w.damage);
        pushBicho(b, me.face * 330 * (w.knock / 2.2), -300);
      }
    }
  } else if (act.w === 'puno' || act.w === 'bate') {
    const puno = act.w === 'puno';
    show.booms.push({ t: 2, x: rnd(me.x + me.face * 16), y: rnd(me.y - BR - (puno ? 6 : 0)), r: 12, k: act.w });
    step = 2 * SAMPLE;
    let any = false;
    for (const b of bichos) {
      if (b.id === me.id || b.st !== 'ok') continue;
      const dx = b.x - me.x;
      if (Math.sign(dx) === me.face && Math.abs(dx) < 36 && Math.abs(b.y - me.y) < 28) {
        any = true;
        hurt(b, w.damage);
        if (puno) pushBicho(b, me.face * 70, -560);
        else pushBicho(b, me.face * 600, -240);
      }
    }
    show.says.push({ t: 2, id: me.id, s: r.pick(LINES[puno ? 'punch' : 'bat']) });
    // the uppercut lifts the puncher too
    if (puno) pushBicho(me, me.face * 40, -260);
    void any;
  } else if (w.walker) {
    const wk = w.walker;
    for (let k = 0; k < (wk.n ?? 1); k++) spawnShot(me.x + me.face * (16 + k * 24), me.y - 10, 0, 0, { walk: me.face, fuse: 60 * (wk.fuse - k * 0.5), owner: me.id, emoji: wk.e });
    show.says.push({ t: 1, id: me.id, s: r.pick(LINES[act.w === 'vaca' ? 'moo' : act.w === 'oveja' ? 'baa' : 'granny']) });
  } else if (act.w === 'superoveja') {
    const tx = Math.max(0, Math.min(W, act.tx ?? me.x));
    const ty = Math.max(-40, Math.min(H, act.ty ?? me.y));
    const o = { x: me.x + me.face * 6, y: me.y - BR * 2.6 };
    const d = Math.max(1, Math.hypot(tx - o.x, ty - o.y));
    spawnShot(o.x, o.y, ((tx - o.x) / d) * 300, ((ty - o.y) / d) * 300, { emoji: '🐑' });
    show.says.push({ t: 0, id: me.id, s: '¡Vuela, Súper oveja! 🦸' });
  } else if (act.w === 'burro') {
    const tx = Math.max(10, Math.min(W - 10, act.tx ?? me.x));
    spawnShot(tx, -60, 0, 160, { hits: 4, emoji: '🫏', owner: -1 });
    show.says.push({ t: 0, id: me.id, s: '¡Cuidado abajo, burrito! 🫏' });
  } else if (act.w === 'avion') {
    const tx = Math.max(40, Math.min(W - 40, act.tx ?? me.x));
    const dir: 1 | -1 = tx >= me.x ? 1 : -1;
    // the bombs keep the plane's speed, so they're released a bit before the target
    const alt = planeAltitude(top);
    const fall = Math.sqrt((2 * Math.max(40, groundAt(top, tx) - alt - 14)) / theme.gravity);
    const lead = 420 * 0.35 * fall;
    const drops = Array.from({ length: 5 }, (_, k) => tx - dir * lead + (k - 2) * 26 * dir);
    spawnShot(dir > 0 ? -80 : W + 80, alt, dir * 420, 0, { ghost: drops, emoji: '✈️', owner: -1 });
    show.says.push({ t: 0, id: me.id, s: r.pick(LINES.plane) });
  } else if (act.w === 'terremoto') {
    show.booms.push({ t: 1, x: rnd(W / 2), y: rnd(H - 60), r: 0, k: 'terremoto' });
    step = 3 * SAMPLE;
    for (const b of bichos) {
      if (b.st !== 'ok') continue;
      hurt(b, w.damage);
      pushBicho(b, r.range(-170, 170), -r.range(150, 260));
    }
    // the ground loosens a bit
    for (let k = 0; k < 6; k++) carve(top, r.range(30, W - 30), r.range(200, 460), r.range(10, 18));
    show.says.push({ t: 2, id: me.id, s: r.pick(LINES.quake) });
  } else if (act.w === 'pico') {
    step = 2 * SAMPLE;
    boom(me.x + me.face * 12, me.y + 6, w.blast, 0, 0, 'pico');
  } else if (act.w === 'tablon') {
    const d = OBJ_DEF.tablon;
    const tx = Math.max(d.w / 2, Math.min(W - d.w / 2, act.tx ?? me.x));
    let ty = Math.max(60, Math.min(act.ty ?? 0, groundAt(top, tx) - 12));
    // never on top of a critter's head
    for (const b of bichos) if (b.st === 'ok' && Math.abs(b.x - tx) < d.w / 2 + BR && ty > b.y - BR * 2 - d.h - 2 && ty < b.y + 4) ty = b.y - BR * 2 - d.h - 2;
    const id = objs.reduce((m, o) => Math.max(m, o.id), -1) + 1;
    objs.push({ id, k: 'tablon', x: Math.round(tx), y: Math.round(ty), w: d.w, h: d.h, hp: d.hp });
    show.booms.push({ t: 1, x: rnd(tx), y: rnd(ty), r: 10, k: 'tablon' });
    step = 4 * SAMPLE;
  } else if (act.w === 'puerta') {
    const tx = Math.max(12, Math.min(W - 12, act.tx ?? me.x));
    const ty = Math.min(act.ty ?? 0, groundAt(top, tx));
    show.booms.push({ t: 0, x: rnd(me.x), y: rnd(me.y - BR), r: 10, k: 'puerta' });
    me.x = tx;
    me.y = ty;
    show.booms.push({ t: 4, x: rnd(tx), y: rnd(ty - BR), r: 10, k: 'puerta' });
    step = 4 * SAMPLE;
    show.paths.push({ id: me.id, t0: 4, pts: [rnd(tx), rnd(ty)] });
    if (ty < groundAt(top, tx) - 1) pushBicho(me, 0, 0);
  }

  // ── run ──
  const g = theme.gravity;
  let saidBoom = false;
  while (step < MAX_STEPS) {
    for (let i = pending.length - 1; i >= 0; i--) {
      const pe = pending[i];
      if (pe.at > step) continue;
      pending.splice(i, 1);
      boom(pe.x, pe.y, pe.r, pe.dmg, 1.3, 'tambor');
      if (!saidBoom) {
        saidBoom = true;
        say(frame() + 1, me.id, 'boom');
      }
    }
    const live = bodies.filter((b) => !b.done);
    // critters standing where the ground was dug (or a building was) start falling
    for (const b of bichos) {
      if (b.st !== 'ok' || (flying.get(b.id) && !flying.get(b.id)!.done)) continue;
      if (floorAt(top, objs, b.x, b.y - 1) > b.y + 1) pushBicho(b, 0, 0);
    }
    if (!live.length && !pending.length) break;
    for (const b of bodies) {
      if (b.done) continue;
      if (b.kind === 'shot' && b.walk) {
        const wd = WEAPONS[b.w ?? act.w];
        b.fuse = (b.fuse ?? 0) - 1;
        const gy = groundAt(top, b.x);
        if (b.y < gy - 1 || b.vy < 0) {
          b.vy += g * DT;
          if (b.vy < 0 || b.vx) b.x += (b.vx ?? 0) * DT;
          b.y = Math.min(gy, b.y + b.vy * DT);
          if (b.y >= gy - 1 && b.vy > 0) {
            b.vx = 0;
            b.vy = 0;
          }
        } else {
          b.vy = 0;
          const wk = WEAPONS[b.w ?? act.w].walker!;
          const nx = b.x + b.walk * wk.speed * DT;
          const ny = groundAt(top, nx);
          const wall = objAt(objs, nx + b.walk * 6, b.y - 8, 0);
          // the sheep hops over walls and steps; the granny turns around; cows explode (below)
          if (wk.hop && (ny < b.y - 6 || (wall && wall.k !== 'arbol' && !OBJ_DEF[wall.k].floats))) {
            b.vy = -230;
            b.y -= 2;
            b.vx = b.walk * wk.speed;
          } else if (!wk.hop && b.w === 'abuelita' && (ny < b.y - 14 || (wall && wall.k !== 'arbol' && !OBJ_DEF[wall.k].floats))) {
            b.walk = (-b.walk) as 1 | -1;
          } else if (ny < b.y - 14) b.fuse = 0; // the cow bumps into a cliff
          else {
            b.x = nx;
            b.y = Math.min(ny, b.y + 3);
          }
        }
        record(b);
        if (b.y > s0.water || b.x < -10 || b.x > W + 10) {
          show.splash.push({ t: frame(), x: rnd(b.x) });
          finishBody(b);
          continue;
        }
        const ahead = objAt(objs, b.x + b.walk * 8, b.y - 8, 0);
        // trees, bridges and planks don't stop a cow (it walks past or over them)
        let bump = b.w === 'vaca' && !!ahead && ahead.k !== 'arbol' && !OBJ_DEF[ahead.k].floats;
        for (const c of bichos) {
          if (c.st !== 'ok' || (c.id === b.owner && step - b.born < 50)) continue;
          if (Math.abs(c.x - b.x) < BR + 6 && Math.abs(c.y - b.y) < BR * 2) bump = true;
        }
        if (bump || b.fuse <= 0) {
          finishBody(b);
          boom(b.x, b.y - 6, wd.blast, wd.damage, wd.knock, b.w ?? act.w);
        }
        continue;
      }
      if (b.kind === 'shot' && b.ghost) {
        const px = b.x;
        b.x += b.vx * DT;
        record(b);
        for (const dx of b.ghost) {
          if (px < dx !== b.x < dx) spawnShot(dx, b.y + 14, b.vx * 0.35, 40, { emoji: '💣', owner: -1 });
        }
        if (b.x < -100 || b.x > W + 100) finishBody(b);
        continue;
      }
      if (b.kind === 'shot' && b.hits !== undefined) {
        const wd = WEAPONS.burro;
        b.vy = Math.min(b.vy + g * DT, 420);
        b.y += b.vy * DT;
        record(b);
        if (b.y > s0.water) {
          show.splash.push({ t: frame(), x: rnd(b.x) });
          finishBody(b);
          continue;
        }
        const crit = bichos.some((c) => c.st === 'ok' && Math.abs(c.x - b.x) < BR + 8 && Math.abs(c.y - BR - b.y) < BR + 8);
        if (b.y >= groundAt(top, b.x) || objAt(objs, b.x, b.y, 2) || crit) {
          boom(b.x, b.y, wd.blast, wd.damage, wd.knock, 'burro');
          b.hits -= 1;
          b.vy = 140;
          if (b.hits <= 0) finishBody(b);
        }
        continue;
      }
      if (b.kind === 'shot') {
        const wd = WEAPONS[b.w ?? act.w];
        const px = b.x;
        const py = b.y;
        b.vy += g * wd.gravity * DT;
        b.vx += s0.wind * wd.wind * DT;
        b.x += b.vx * DT;
        b.y += b.vy * DT;
        record(b);
        if (b.y > s0.water || b.x < -120 || b.x > W + 120) {
          if (b.y > s0.water) show.splash.push({ t: frame(), x: rnd(b.x) });
          finishBody(b);
          continue;
        }
        if (b.fuse !== undefined) {
          b.fuse -= 1;
          const gy = groundAt(top, b.x);
          if (b.y >= gy) {
            b.y = gy - 1;
            b.vy = -Math.abs(b.vy) * 0.55;
            b.vx *= 0.75;
            if (Math.abs(b.vy) < 25) b.vy = 0;
          }
          const ob = objAt(objs, b.x, b.y, 2);
          if (ob) {
            if (py < ob.y - 1) {
              b.y = ob.y - 3;
              b.vy = -Math.abs(b.vy) * 0.55;
              if (Math.abs(b.vy) < 25) b.vy = 0;
            } else {
              b.x = px;
              b.vx = -b.vx * 0.6;
            }
          }
          if (b.fuse <= 0) {
            finishBody(b);
            if (b.w === 'santa') show.says.push({ t: Math.max(0, frame() - 8), id: me.id, s: '¡Aleluyaaa! 🎶' });
            boom(b.x, b.y, wd.blast, wd.damage, wd.knock, b.w ?? act.w);
            if (wd.frags) for (let k = 0; k < wd.frags.n; k++) spawnShot(b.x, b.y - 10, r.range(-170, 170), r.range(-360, -220), { small: true, emoji: wd.frags.e, owner: -1 });
          }
          continue;
        }
        // contact: ground, a building or a critter (thin planks: also check halfway)
        let hit = (b.y >= groundAt(top, b.x) && b.y > 0) || !!objAt(objs, b.x, b.y, 2) || !!objAt(objs, (b.x + px) / 2, (b.y + py) / 2, 2);
        if (!hit) {
          for (const c of bichos) {
            if (c.st !== 'ok') continue;
            if (c.id === b.owner && step - b.born < 12) continue;
            const fb = flying.get(c.id);
            const cx = fb && !fb.done ? fb.x : c.x;
            const cy = (fb && !fb.done ? fb.y : c.y) - BR;
            if (Math.hypot(cx - b.x, cy - b.y) < BR + 4) {
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          finishBody(b);
          const fr = wd.frags;
          const blast = b.small && fr ? fr.blast : wd.blast;
          const dmg = b.small && fr ? fr.dmg : wd.damage;
          boom(b.x, b.y, blast, dmg, wd.knock, b.w ?? act.w);
          if (fr && !b.small) {
            for (let k = 0; k < fr.n; k++) {
              const vx = fr.down ? r.range(-70, 70) : r.range(-150, 150);
              spawnShot(b.x, b.y - 10, vx, fr.down ? r.range(-200, -140) : r.range(-320, -180), { small: true, emoji: fr.e, owner: -1 });
            }
          }
        }
      } else {
        const crit = bichos.find((c) => c.id === b.id)!;
        const px = b.x;
        const py = b.y;
        b.vy += g * DT;
        b.vx *= 0.995;
        b.x += b.vx * DT;
        b.y += b.vy * DT;
        const wall = objAt(objs, b.x, b.y - BR, 0);
        if (wall && py > wall.y + 2) {
          b.x = px;
          b.vx = -b.vx * 0.3;
        }
        record(b);
        // pushed off the map or into the water
        if (b.y > s0.water || b.x < -30 || b.x > W + 30) {
          b.x = Math.max(4, Math.min(W - 4, b.x));
          crit.x = b.x;
          crit.y = s0.water;
          crit.st = 'swim';
          show.splash.push({ t: frame(), x: rnd(b.x) });
          say(frame(), crit.id, 'swim');
          finishBody(b);
          continue;
        }
        const gy = floorAt(top, objs, b.x, py);
        if (b.y >= gy && b.vy >= 0) {
          // land (slide down small steps)
          const fall = b.vy;
          b.y = gy;
          crit.x = b.x;
          crit.y = gy;
          if (fall > 520) hurt(crit, Math.min(25, Math.round((fall - 520) / 14)));
          finishBody(b);
        }
      }
    }
    step++;
  }
  // anything still moving after the cap stops where it is
  for (const b of bodies) {
    if (b.done) continue;
    if (b.kind === 'bicho') {
      const crit = bichos.find((c) => c.id === b.id)!;
      crit.x = Math.max(4, Math.min(W - 4, b.x));
      crit.y = Math.min(groundAt(top, crit.x), Math.max(0, b.y));
    }
    finishBody(b);
  }
  // buildings whose ground was blown away drop down (or sink)
  objs = objs
    .map((o) => {
      if (OBJ_DEF[o.k].floats) return o;
      const seated = seat(top, o);
      return seated.y > o.y + 4 ? seated : o;
    })
    .filter((o) => {
      const sunk = o.y + o.h - 6 > s0.water;
      if (sunk) show.gone.push({ t: frame(), id: o.id });
      return !sunk;
    });
  for (const b of bichos) {
    if (b.st !== 'ok') continue;
    const f = floorAt(top, objs, b.x, b.y - 1);
    if (f > b.y + 1) {
      b.y = Math.min(f, s0.water);
      if (f >= s0.water) {
        b.st = 'swim';
        say(frame(), b.id, 'swim');
      }
    }
  }
  // crates settle on the new ground (or sink)
  crates = crates.map((c) => ({ ...c, y: floorAt(top, objs, c.x, c.y - 4) })).filter((c) => c.y < s0.water);
  // crates picked up by whoever ends next to them
  const ammo = s0.ammo.map((a) => ({ ...a }));
  for (const b of bichos) {
    if (b.st !== 'ok') continue;
    const got = crates.filter((c) => Math.abs(c.x - b.x) < 16 && Math.abs(c.y - b.y) < 20);
    for (const c of got) {
      if (c.kind === 'vida') b.hp = Math.min(MAX_HP + 50, b.hp + 25);
      else if (c.w) ammo[b.team][c.w] = ammo[b.team][c.w] < 0 ? -1 : ammo[b.team][c.w] + 1;
      say(frame(), b.id, 'crate');
    }
    if (got.length) crates = crates.filter((c) => !got.includes(c));
  }
  // naps
  for (const b of bichos) {
    if (b.st === 'ok' && b.hp <= 0) {
      b.st = 'nap';
      say(frame() + 6, b.id, 'nap');
    }
  }
  const hitSomeone = Object.keys(dealt).some((id) => Number(id) !== me.id);
  if (!hitSomeone && !dealt[me.id] && !w.tool && !show.gone.length) say(frame() + 2, me.id, 'miss');
  // round positions
  for (const b of bichos) {
    b.x = Math.round(b.x * 10) / 10;
    b.y = Math.round(b.y * 10) / 10;
  }
  if (w.ammo >= 0) ammo[me.team][act.w] = Math.max(0, ammo[me.team][act.w] - 1);
  const lastSay = show.says.reduce((m, x) => Math.max(m, x.t), 0);
  show.len = Math.max(frame(), lastSay + FPS) + Math.round(FPS * 0.9);
  show.says.sort((a, b) => a.t - b.t);
  return {
    state: { ...s0, seed: r.seed, top, objs, bichos, crates, ammo, phase: 'show', fired: w.tool ? 2 : 1, show, say: null, key: s0.key + 1, log: null },
    dealt,
  };
}

// ───────────────────────── turns ─────────────────────────

const alive = (b: Bicho) => b.st === 'ok';
export const teamsAlive = (s: BatallaState) => Array.from({ length: s.teams }, (_, t) => t).filter((t) => s.bichos.some((b) => b.team === t && alive(b)));
export const teamHp = (s: BatallaState, t: number) => s.bichos.filter((b) => b.team === t && alive(b)).reduce((a, b) => a + b.hp, 0);

/** After the show: tide, crates, next team and critter. */
function advance(s: BatallaState): BatallaState {
  const r = new Rng(s.seed);
  let bichos = s.bichos;
  let water = s.water;
  let log: string | null = null;
  const turns = s.turns + 1;
  const round = Math.floor(turns / s.teams) + 1;
  if (round > TIDE_ROUND && turns % s.teams === 0) {
    water = Math.max(260, water - TIDE_STEP);
    log = '¡Sube la marea! 🌊';
    bichos = bichos.map((b) => (alive(b) && b.y > water ? { ...b, st: 'swim' as const } : b));
  }
  const left = Array.from({ length: s.teams }, (_, t) => t).filter((t) => bichos.some((b) => b.team === t && alive(b)));
  if (left.length <= 1) {
    const winner = left.length === 1 ? left[0] : null;
    const champ = winner === null ? null : bichos.find((b) => b.team === winner && alive(b)) ?? null;
    return {
      ...s,
      seed: r.seed,
      bichos,
      water,
      phase: 'over',
      show: null,
      winner,
      turns,
      round,
      key: s.key + 1,
      say: champ ? { id: champ.id, s: r.pick(LINES.win), key: s.key + 1 } : null,
      log: winner === null ? '¡Empate! Todos se fueron a dormir 😴' : null,
    };
  }
  // next team with critters
  let team = s.turnTeam;
  for (let k = 0; k < s.teams; k++) {
    team = (team + 1) % s.teams;
    if (left.includes(team)) break;
  }
  // that team's next critter (round-robin)
  const mine = bichos.map((b, i) => ({ b, i })).filter((x) => x.b.team === team && alive(x.b));
  const after = mine.find((x) => x.i >= s.next[team]) ?? mine[0];
  const nextIdx = s.next.slice();
  const later = mine.find((x) => x.i > after.i) ?? mine[0];
  nextIdx[team] = later.i;
  // a gift sometimes falls from the sky
  let crates = s.crates;
  let plane: BatallaState['plane'] = null;
  if (round >= 2 && crates.length < 4 && r.next() < 0.3) {
    // a supply plane drops 1–2 boxes with the big stuff
    const dir: 1 | -1 = r.next() < 0.5 ? 1 : -1;
    const rare: WeaponId[] = ['banana', 'burro', 'superoveja', 'terremoto', 'santa', 'avion', 'abuelita', 'oveja'];
    const n = 1 + (r.next() < 0.5 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const c = 12 + r.int(COLS - 24);
      const gy = floorAt(s.top, s.objs, (c + 0.5) * CW, -50);
      if (gy >= water - 10) continue;
      crates = [...crates, { id: s.key * 4 + k, x: (c + 0.5) * CW, y: gy, kind: r.next() < 0.2 ? 'vida' : 'arma', w: r.pick(rare), air: s.key + 1 }];
    }
    if (crates.length > s.crates.length) {
      plane = { key: s.key + 1, dir };
      log = log ?? '¡Pasa un avión con suministros! ✈️📦';
    }
  } else if (crates.length < 3 && r.next() < 0.4) {
    const c = 8 + r.int(COLS - 16);
    const gy = floorAt(s.top, s.objs, (c + 0.5) * CW, -50);
    if (gy < water - 10) {
      const kind = r.next() < 0.4 ? 'vida' : 'arma';
      const pool: WeaponId[] = ['sandia', 'pastel', 'pelota', 'cohete', 'calcetines', 'martillo', 'puerta', 'mortero', 'racimo', 'santa', 'vaca', 'puno', 'bate', 'oveja', 'abuelita', 'avion'];
      crates = [...crates, { id: s.key * 4 + 3, x: (c + 0.5) * CW, y: gy, kind, w: kind === 'arma' ? r.pick(pool) : undefined }];
      log = log ?? (kind === 'vida' ? '¡Cayó una caja de vida! 💖' : '¡Cayó una caja sorpresa! 🎁');
    }
  }
  const next: BatallaState = {
    ...s,
    seed: r.seed,
    bichos,
    water,
    crates,
    plane,
    said: [],
    next: nextIdx,
    turnTeam: team,
    active: after.i,
    stamina: STAMINA,
    wind: rollWind(s.map, r),
    turns,
    round,
    phase: 'aim',
    fired: 0,
    show: null,
    key: s.key + 1,
    log,
  };
  return withTurnLine(next);
}

function walk(s: BatallaState, dir: 1 | -1, n: number): BatallaState {
  const b = s.bichos[s.active];
  let { x, y } = b;
  let stamina = s.stamina;
  let moved = false;
  for (let k = 0; k < n && stamina > 0; k++) {
    const nx = x + dir * STEP;
    if (nx < 6 || nx > W - 6) break;
    if (groundAt(s.top, nx) < y - CLIMB) break;
    // a building in the way (too tall to step on): jump over it!
    if (s.objs.some((o) => Math.abs(nx - o.x) <= o.w / 2 + 2 && o.y < y - CLIMB && o.y + o.h > y - BR * 2)) break;
    const gy = floorAt(s.top, s.objs, nx, y - CLIMB);
    x = nx;
    y = gy;
    stamina -= 1;
    moved = true;
  }
  if (!moved && b.face === dir) return s;
  let bichos = s.bichos.map((c, i) => (i === s.active ? { ...c, x, y, face: dir } : c));
  let st: Bicho['st'] = 'ok';
  if (y >= s.water) st = 'swim';
  const ammo = s.ammo.map((a) => ({ ...a }));
  let crates = s.crates;
  const got = crates.filter((c) => Math.abs(c.x - x) < 16 && Math.abs(c.y - y) < 20);
  let say = s.say;
  let seed = s.seed;
  if (got.length) {
    const r = new Rng(seed);
    for (const c of got) {
      if (c.kind === 'vida') bichos = bichos.map((d, i) => (i === s.active ? { ...d, hp: Math.min(MAX_HP + 50, d.hp + 25) } : d));
      else if (c.w) ammo[b.team][c.w] = ammo[b.team][c.w] < 0 ? -1 : ammo[b.team][c.w] + 1;
    }
    say = { id: b.id, s: r.pick(LINES.crate), key: s.key + 1 };
    seed = r.seed;
    crates = crates.filter((c) => !got.includes(c));
  }
  if (st === 'swim') {
    bichos = bichos.map((d, i) => (i === s.active ? { ...d, st: 'swim' as const } : d));
    const r = new Rng(seed);
    return { ...s, seed: r.seed, bichos, crates, ammo, stamina, phase: 'show', fired: 2, key: s.key + 1, say: null, show: swimShow(s, b, x, r) };
  }
  return { ...s, bichos, crates, ammo, stamina, seed, say, key: s.key + 1 };
}

function swimShow(s: BatallaState, b: Bicho, x: number, r: Rng): Show {
  return {
    key: s.key + 1,
    paths: [{ id: b.id, t0: 0, pts: [Math.round(x), Math.round(s.water)] }],
    shots: [],
    booms: [],
    dmg: [],
    says: [{ t: 1, id: b.id, s: r.pick(LINES.swim) }],
    splash: [{ t: 1, x: Math.round(x) }],
    gone: [],
    len: FPS * 2,
  };
}

function jump(s: BatallaState, back: boolean): BatallaState {
  const cost = back ? JUMP_COST + 4 : JUMP_COST;
  if (s.stamina < cost) return s;
  const b = s.bichos[s.active];
  const g = MAPS[s.map].gravity;
  let x = b.x;
  let y = b.y - 1;
  // forward hop, or a high backflip (to climb onto roofs and walls)
  let vx = back ? -b.face * 30 : b.face * 110;
  let vy = back ? -265 : -190;
  const pts: number[] = [];
  let step = 0;
  for (; step < 240; step++) {
    const px = x;
    const py = y;
    vy += g * DT;
    x += vx * DT;
    y += vy * DT;
    const wall = objAt(s.objs, x, y - BR, 0);
    if ((wall && py > wall.y + 2) || groundAt(s.top, x) < y - BR * 2) {
      x = px;
      vx = 0;
    }
    if (step % SAMPLE === 0) pts.push(Math.round(x), Math.round(y));
    if (y > s.water || x < -20 || x > W + 20) {
      x = Math.max(4, Math.min(W - 4, x));
      y = s.water + 1;
      break;
    }
    const gy = floorAt(s.top, s.objs, x, py);
    if (vy > 0 && y >= gy) {
      y = gy;
      break;
    }
  }
  pts.push(Math.round(x), Math.round(y));
  const swim = y > s.water;
  const bichos = s.bichos.map((c, i) => (i === s.active ? { ...c, x: Math.round(x * 10) / 10, y: swim ? s.water : y, st: swim ? ('swim' as const) : c.st } : c));
  const r = new Rng(s.seed);
  const len = Math.ceil(step / SAMPLE) + 2;
  const show: Show = {
    key: s.key + 1,
    paths: [{ id: b.id, t0: 0, pts }],
    shots: [],
    booms: [],
    dmg: [],
    says: swim ? [{ t: len - 2, id: b.id, s: r.pick(LINES.swim) }] : [],
    splash: swim ? [{ t: len - 2, x: Math.round(x) }] : [],
    gone: [],
    len: swim ? len + FPS * 2 : len,
  };
  // A hop keeps the turn (short animation the board plays while staying in 'aim'/'retreat'), unless it ends in the water.
  return { ...s, seed: r.seed, bichos, stamina: s.stamina - cost, key: s.key + 1, show, phase: swim ? 'show' : s.phase, fired: swim ? 2 : s.fired, say: swim ? null : s.say };
}

/** After a throw: a few seconds to run away (like the real thing), unless the game is decided. */
function afterShow(s: BatallaState): BatallaState {
  const me = s.bichos[s.active];
  if (s.fired !== 1 || !me || !alive(me) || teamsAlive(s).length < 2) return advance(s);
  const r = new Rng(s.seed);
  const say = r.next() < 0.5 ? { id: me.id, s: r.pick(LINES.run), key: s.key + 1 } : s.say;
  return { ...s, seed: r.seed, phase: 'retreat', fired: 2, stamina: RETREAT_STAMINA, show: null, key: s.key + 1, say, log: null };
}

/** A kid picks a phrase or emote: any team, any moment (a few per turn). */
function chat(s: BatallaState, i: number, by: number): BatallaState {
  const line = CHAT[i];
  if (!line || !Number.isInteger(by) || by < 0 || by >= s.teams) return s;
  const mine = s.bichos.filter((b) => b.team === by && alive(b));
  if (!mine.length) return s;
  const said = (s.said ?? []).slice();
  const [turn, n] = said[by] ?? [-1, 0];
  const used = turn === s.turns ? n : 0;
  if (used >= CHAT_MAX) return s;
  said[by] = [s.turns, used + 1];
  const who = s.turnTeam === by && alive(s.bichos[s.active]) ? s.bichos[s.active] : (s.bichos[s.next[by]] && alive(s.bichos[s.next[by]]) ? s.bichos[s.next[by]] : mine[0]);
  return { ...s, said, say: { id: who.id, s: line.s ? `${line.s} ${line.e}` : line.e, key: s.key + 1, emo: line.e }, key: s.key + 1 };
}

export function reduce(s: BatallaState, a: BatallaAction, by: number): BatallaState {
  if (s.phase === 'over') return s;
  if (a.t === 'next') {
    if (by !== -1) return s;
    if (s.phase === 'show') return afterShow(s);
    if (s.phase === 'retreat') return advance(s);
    // idle timeout: the turn passes to the next team
    if (s.phase === 'aim') return { ...advance(s), log: '¡Se acabó el tiempo! ⏰' };
    return s;
  }
  if (a.t === 'say') return chat(s, a.i, by);
  if ((s.phase !== 'aim' && s.phase !== 'retreat') || by !== s.turnTeam) return s;
  const me = s.bichos[s.active];
  if (!me || !alive(me)) return s;
  if (s.phase === 'retreat') {
    if (a.t === 'pass') return advance(s);
    if (a.t === 'fire') return s;
  }
  switch (a.t) {
    case 'walk':
      if (a.dir !== 1 && a.dir !== -1) return s;
      return walk({ ...s, show: null }, a.dir, Math.max(1, Math.min(6, Math.floor(a.n ?? 1))));
    case 'face':
      if ((a.dir !== 1 && a.dir !== -1) || me.face === a.dir) return s;
      return { ...s, bichos: s.bichos.map((b, i) => (i === s.active ? { ...b, face: a.dir } : b)), key: s.key + 1 };
    case 'jump':
      return jump(s, !!a.back);
    case 'pass':
      return { ...s, phase: 'show', fired: 2, show: { key: s.key + 1, paths: [], shots: [], booms: [], dmg: [], says: [], splash: [], gone: [], len: 4 }, key: s.key + 1, say: null };
    case 'fire': {
      const w = WEAPONS[a.w];
      if (!w) return s;
      const left = s.ammo[s.turnTeam]?.[a.w] ?? 0;
      if (left === 0) return s;
      if (!Number.isFinite(a.a) || !Number.isFinite(a.p)) return s;
      if (w.aim === 'target' && (typeof a.tx !== 'number' || !Number.isFinite(a.tx))) return s;
      const act = { ...a, a: Math.round(a.a), p: Math.max(0, Math.min(100, Math.round(a.p))), tx: a.tx === undefined ? undefined : Math.round(a.tx), ty: a.ty === undefined ? undefined : Math.round(a.ty) };
      return simulate(s, act).state;
    }
    default:
      return s;
  }
}

// ───────────────────────── CPU ─────────────────────────

const NOISE: Record<Difficulty, { a: number; p: number; smart: number }> = {
  facil: { a: 14, p: 18, smart: 0.35 },
  normal: { a: 5, p: 7, smart: 0.7 },
  dificil: { a: 1.5, p: 2, smart: 1 },
};

/** Where a thrown gadget first lands (cheap flight-only sim, same physics as `simulate`). Null if it falls in the water. */
export function predictImpact(s: BatallaState, w: WeaponId, a: number, p: number): { x: number; y: number } | null {
  const wd = WEAPONS[w];
  const me = s.bichos[s.active];
  const g = MAPS[s.map].gravity * wd.gravity;
  const v = launch(a, p, wd);
  let { x, y } = muzzle(me, a);
  let { vx, vy } = v;
  let fuse = wd.fuse ? wd.fuse * 60 : -1;
  for (let step = 0; step < MAX_STEPS; step++) {
    vy += g * DT;
    vx += s.wind * wd.wind * DT;
    x += vx * DT;
    y += vy * DT;
    if (y > s.water || x < -120 || x > W + 120) return null;
    const gy = groundAt(s.top, x);
    if (fuse >= 0) {
      fuse -= 1;
      if (y >= gy) {
        y = gy - 1;
        vy = -Math.abs(vy) * 0.55;
        vx *= 0.75;
        if (Math.abs(vy) < 25) vy = 0;
      }
      if (fuse <= 0) return { x, y };
      continue;
    }
    if ((y >= gy && y > 0) || objAt(s.objs, x, y, 2)) return { x, y };
    if (step > 12) {
      for (const b of s.bichos) {
        if (b.st === 'ok' && Math.hypot(b.x - x, b.y - BR - y) < BR + 4) return { x, y };
      }
    }
  }
  return null;
}

/** Scores a shot by simulating it for real: damage to rivals minus damage to the own team. */
function scoreShot(s: BatallaState, act: Extract<BatallaAction, { t: 'fire' }>): number {
  const { state, dealt } = simulate(s, act);
  let score = 0;
  const team = s.bichos[s.active].team;
  for (const b of state.bichos) {
    const d = dealt[b.id] ?? 0;
    const before = s.bichos.find((x) => x.id === b.id)!;
    const out = before.st === 'ok' && b.st !== 'ok';
    if (b.team === team) score -= d * 1.6 + (out ? 120 : 0);
    else score += d + (out ? 80 : 0);
  }
  return score;
}

function cpuRetreat(s: BatallaState): BatallaAction {
  const me = s.bichos[s.active];
  const rivals = s.bichos.filter((b) => alive(b) && b.team !== me.team);
  if (s.stamina < RETREAT_STAMINA || !rivals.length) return { t: 'pass' };
  const near = rivals.reduce((a, b) => (Math.abs(b.x - me.x) < Math.abs(a.x - me.x) ? b : a));
  if (Math.abs(near.x - me.x) > 170) return { t: 'pass' };
  const dir: 1 | -1 = near.x > me.x ? -1 : 1;
  const moved = walk(s, dir, 6);
  const after = moved.bichos[s.active];
  if (moved === s || after.st !== 'ok' || groundAt(s.top, after.x + dir * 20) > s.water - 20) return { t: 'pass' };
  return { t: 'walk', dir, n: 6 };
}

export function cpuMove(s: BatallaState, difficulty: Difficulty, seed: number): BatallaAction | null {
  if (s.phase === 'retreat') return cpuRetreat(s);
  if (s.phase !== 'aim') return null;
  const r = new Rng(seed);
  const me = s.bichos[s.active];
  const ammo = s.ammo[s.turnTeam];
  const noise = NOISE[difficulty];
  const rivals = s.bichos.filter((b) => alive(b) && b.team !== me.team);
  if (!rivals.length) return { t: 'pass' };
  let best: { act: Extract<BatallaAction, { t: 'fire' }>; score: number } | null = null;
  const consider = (act: Extract<BatallaAction, { t: 'fire' }>) => {
    const score = scoreShot(s, act) + r.range(0, 2);
    if (!best || score > best.score) best = { act, score };
  };
  // Hammer, punch or bat when a rival is right next to us (the smart ones pick the one that sends it to the water).
  const near = rivals.find((b) => Math.abs(b.x - me.x) < 32 && Math.abs(b.y - me.y) < 26);
  const melee = (['martillo', 'puno', 'bate'] as WeaponId[]).filter((w) => ammo[w] !== 0);
  if (near && melee.length) {
    if (Math.sign(near.x - me.x) !== me.face) return { t: 'face', dir: near.x > me.x ? 1 : -1 };
    for (const w of melee) consider({ t: 'fire', w, a: 0, p: 0 });
    if (best && (best as { score: number }).score > 10) return (best as { act: Extract<BatallaAction, { t: 'fire' }> }).act;
  }
  // Walkers (cows, sheep, granny) when a rival is ahead.
  for (const w of ['vaca', 'oveja', 'abuelita'] as WeaponId[]) {
    if (ammo[w] !== 0 && r.next() < 0.6 * noise.smart + 0.1 && rivals.some((b) => Math.sign(b.x - me.x) === me.face && Math.abs(b.x - me.x) < 300)) consider({ t: 'fire', w, a: 0, p: 0 });
  }
  // Big targeted stuff on the rival with the least life.
  const weakest = rivals.reduce((a, b) => (b.hp < a.hp ? b : a));
  for (const w of ['superoveja', 'burro', 'avion'] as WeaponId[]) {
    if (ammo[w] !== 0 && r.next() < 0.7 * noise.smart + 0.1) consider({ t: 'fire', w, a: 0, p: 0, tx: Math.round(weakest.x), ty: Math.round(weakest.y - BR) });
  }
  if (ammo.terremoto !== 0 && r.next() < 0.5 * noise.smart) consider({ t: 'fire', w: 'terremoto', a: 0, p: 0 });
  // Sock rain over the weakest rival cluster.
  if (ammo.calcetines !== 0 && r.next() < 0.5 * noise.smart) {
    const t = rivals.reduce((a, b) => (b.hp < a.hp ? b : a));
    consider({ t: 'fire', w: 'calcetines', a: 0, p: 0, tx: Math.round(t.x) });
  }
  const pool: WeaponId[] = ['globo'];
  for (const w of ['pastel', 'cohete', 'sandia', 'pelota', 'mortero', 'racimo', 'santa', 'banana'] as WeaponId[]) if (ammo[w] !== 0 && r.next() < 0.6 * noise.smart + 0.2) pool.push(w);
  // 1) cheap pass: predict where each aim lands and keep the ones closest to a rival
  const step = difficulty === 'facil' ? 10 : 5;
  const cands: { act: Extract<BatallaAction, { t: 'fire' }>; d: number }[] = [];
  for (const w of pool) {
    const reach = WEAPONS[w].blast + BR;
    for (let a = -20; a <= 200; a += step) {
      for (let p = 25; p <= 100; p += difficulty === 'dificil' ? 5 : 10) {
        const hit = predictImpact(s, w, a, p);
        if (!hit) continue;
        if (Math.hypot(hit.x - me.x, hit.y - me.y) < reach + 8) continue;
        const d = rivals.reduce((m, b) => Math.min(m, Math.hypot(b.x - hit.x, b.y - BR - hit.y)), Infinity);
        cands.push({ act: { t: 'fire', w, a, p }, d: d - reach * 0.3 });
      }
    }
  }
  cands.sort((x, y) => x.d - y.d);
  // 2) full simulation of the best few (knockback, water, friendly fire)
  for (const c of cands.slice(0, difficulty === 'dificil' ? 10 : 6)) consider(c.act);
  const pick = best as { act: Extract<BatallaAction, { t: 'fire' }>; score: number } | null;
  // Nothing good from here (a wall in the way, too far…): walk or hop closer first.
  if ((!pick || pick.score < 6) && s.stamina >= 20) {
    const near = rivals.reduce((a, b) => (Math.abs(b.x - me.x) < Math.abs(a.x - me.x) ? b : a));
    const dir: 1 | -1 = near.x > me.x ? 1 : -1;
    if (Math.abs(near.x - me.x) > 60) {
      const moved = walk(s, dir, 6);
      const after = moved.bichos[s.active];
      const safe = (x: number) => groundAt(s.top, x + dir * 16) < s.water - 20;
      if (moved !== s && after.st === 'ok' && Math.abs(after.x - me.x) > 2 && safe(after.x)) return { t: 'walk', dir, n: 6 };
      if (me.face !== dir) return { t: 'face', dir };
      const hop = jump(s, false);
      const landed = hop.bichos[s.active];
      if (hop !== s && landed.st === 'ok' && Math.abs(landed.x - me.x) > 4) return { t: 'jump' };
    }
  }
  if (!pick) return { t: 'fire', w: 'globo', a: me.face > 0 ? 45 : 135, p: 60 };
  const act = { ...pick.act };
  if (WEAPONS[act.w].aim === 'throw') {
    act.a = Math.round(act.a + r.range(-noise.a, noise.a));
    act.p = Math.max(5, Math.min(100, Math.round(act.p + r.range(-noise.p, noise.p))));
  } else if (act.tx !== undefined) {
    act.tx = Math.round(act.tx + r.range(-noise.a * 4, noise.a * 4));
  }
  return act;
}

// ───────────────────────── game ─────────────────────────

export const game: TurnBasedGame<BatallaState, BatallaAction> = {
  id: 'batalla',
  minPlayers: 2,
  maxPlayers: 4,
  initialState,
  reduce,
  currentPlayer: (s) => (s.phase === 'aim' || s.phase === 'retreat' ? s.turnTeam : -1),
  isOut: (s, p) => !s.bichos.some((b) => b.team === p && alive(b)),
  legalMoves: (s) =>
    s.phase !== 'aim'
      ? []
      : [
          { t: 'walk', dir: 1 },
          { t: 'walk', dir: -1 },
          { t: 'jump' },
          { t: 'jump', back: true },
          { t: 'pass' },
          ...WEAPON_IDS.filter((w) => s.ammo[s.turnTeam][w] !== 0 && WEAPONS[w].aim === 'throw').map((w) => ({ t: 'fire' as const, w, a: 45, p: 60 })),
        ],
  outcome(s): Outcome | null {
    if (s.phase !== 'over') return null;
    const scores = Array.from({ length: s.teams }, (_, t) => teamHp(s, t));
    const ranking = Array.from({ length: s.teams }, (_, t) => t).sort((a, b) => scores[b] - scores[a]);
    if (s.winner === null) return { winners: [], draw: true, scores, summary: 'Todos los bichos se fueron a dormir 😴' };
    return { winners: [s.winner], ranking, scores, summary: `¡Ganó el equipo con ${scores[s.winner]} de vida!` };
  },
  cpuMove,
  autoStep(s) {
    if (s.phase === 'show' && s.show) return { action: { t: 'next' }, delayMs: Math.round((s.show.len / FPS) * 1000) + 350, key: `show-${s.show.key}` };
    if (s.phase === 'aim') return { action: { t: 'next' }, delayMs: IDLE_MS, key: `turno-${s.turns}` };
    if (s.phase === 'retreat') return { action: { t: 'next' }, delayMs: s.stamina <= 0 ? 500 : RETREAT_MS, key: `escape-${s.turns}-${s.stamina <= 0}` };
    return null;
  },
  cpuDelayMs: 1100,
};
