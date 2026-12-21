/**
 * "Aventura" (RPG): a world map with 5–8 stages; each stage is a cute monster, the last one a boss.
 * Right answers attack (combo of 3+ = golpe crítico), wrong answers cost hearts and let the monster
 * heal a little. Monsters get tougher zone by zone and questions go from easy to hard. Pure reducer.
 */
import { Rng } from '../rng';
import { shuffleOptions, type QuizItem } from './pool';

export interface Monster {
  name: string;
  color: string;
  /** accessory emoji drawn on the monster */
  badge: string;
  hp: number;
  boss: boolean;
}

const MONSTERS: Omit<Monster, 'hp' | 'boss'>[] = [
  { name: 'Gomilón', color: '#2EC4A6', badge: '🍬' },
  { name: 'Nubarrón', color: '#4DA8FF', badge: '☁️' },
  { name: 'Borrón', color: '#FF7AA8', badge: '🖍️' },
  { name: 'Calcetín Travieso', color: '#FFC83D', badge: '🧦' },
  { name: 'Pelusa', color: '#A6E22E', badge: '🌼' },
  { name: 'Burbujín', color: '#7C5CFF', badge: '🫧' },
  { name: 'Tinta Loca', color: '#FF6B3D', badge: '✒️' },
  { name: 'Moco Verde', color: '#A6E22E', badge: '🍃' },
];
const BOSSES: Omit<Monster, 'hp' | 'boss'>[] = [
  { name: 'Rey Olvido', color: '#7C5CFF', badge: '👑' },
  { name: 'Dragón Despistado', color: '#FF6B3D', badge: '🔥' },
  { name: 'Gran Bostezo', color: '#4DA8FF', badge: '💤' },
];

export interface AdventureState {
  seed: number;
  pool: QuizItem[];
  cursor: number;
  stages: Monster[];
  stage: number;
  monsterHp: number;
  hearts: number;
  maxHearts: number;
  combo: number;
  coins: number;
  correct: number;
  answered: number;
  missed: string[];
  current: QuizItem | null;
  phase: 'map' | 'battle' | 'hit' | 'hurt' | 'stageClear' | 'won' | 'lost';
  chosen: number | null;
  lastDamage: number;
  /** The monster healed on the last wrong answer. */
  healed: boolean;
  /** Ids of the questions asked so far (to know what the kid already saw). */
  asked: string[];
}

export type AdventureAction = { type: 'enter' } | { type: 'answer'; choice: number } | { type: 'continue' };

export function adventureStageCount(poolSize: number): number {
  return Math.max(5, Math.min(8, Math.floor(poolSize / 4)));
}

export function adventureInit(pool: QuizItem[], seed: number, hearts = 5): AdventureState {
  const rng = new Rng(seed);
  const n = adventureStageCount(pool.length);
  const normal = rng.shuffle(MONSTERS);
  const stages: Monster[] = Array.from({ length: n - 1 }, (_, i) => ({ ...normal[i % normal.length]!, hp: monsterHp(i), boss: false }));
  stages.push({ ...rng.pick(BOSSES), hp: BOSS_HP, boss: true });
  // easy questions first, the hardest ones for the last zones and the boss
  const ordered = rng.shuffle(pool).sort((a, b) => a.difficulty - b.difficulty);
  return {
    seed,
    pool: ordered,
    cursor: 0,
    stages,
    stage: 0,
    monsterHp: stages[0]!.hp,
    hearts,
    maxHearts: hearts,
    combo: 0,
    coins: 0,
    correct: 0,
    answered: 0,
    missed: [],
    current: null,
    phase: 'map',
    chosen: null,
    lastDamage: 0,
    healed: false,
    asked: [],
  };
}

/** Life of the monster in zone `i` (0-based): 3, 3, 4, 5, 6, 6, 7… */
export const monsterHp = (i: number) => 3 + Math.floor(i * 0.75);
export const BOSS_HP = 10;

function draw(s: AdventureState): Pick<AdventureState, 'current' | 'cursor' | 'asked'> {
  if (!s.pool.length) return { current: null, cursor: s.cursor, asked: s.asked };
  const raw = s.pool[s.cursor % s.pool.length]!;
  const rng = new Rng(s.seed + s.cursor * 7919);
  return { current: shuffleOptions(raw, rng), cursor: s.cursor + 1, asked: s.asked.includes(raw.id) ? s.asked : [...s.asked, raw.id] };
}

export function adventureReducer(s: AdventureState, a: AdventureAction): AdventureState {
  switch (a.type) {
    case 'enter':
      if (s.phase !== 'map') return s;
      return { ...s, ...draw(s), phase: 'battle', chosen: null, monsterHp: s.stages[s.stage]!.hp };
    case 'answer': {
      if (s.phase !== 'battle' || !s.current) return s;
      const ok = a.choice === s.current.answer;
      if (ok) {
        const combo = s.combo + 1;
        const dmg = combo >= 3 ? 2 : 1;
        return { ...s, phase: 'hit', chosen: a.choice, combo, lastDamage: dmg, healed: false, monsterHp: Math.max(0, s.monsterHp - dmg), coins: s.coins + 5, correct: s.correct + 1, answered: s.answered + 1 };
      }
      const full = s.stages[s.stage]!.hp;
      const healed = s.monsterHp < full;
      return {
        ...s,
        phase: 'hurt',
        chosen: a.choice,
        combo: 0,
        lastDamage: 0,
        healed,
        monsterHp: healed ? s.monsterHp + 1 : s.monsterHp,
        hearts: s.hearts - 1,
        answered: s.answered + 1,
        missed: s.missed.includes(s.current.id) ? s.missed : [...s.missed, s.current.id],
      };
    }
    case 'continue': {
      if (s.phase === 'hurt') {
        if (s.hearts <= 0) return { ...s, phase: 'lost' };
        return { ...s, ...draw(s), phase: 'battle', chosen: null };
      }
      if (s.phase === 'hit') {
        if (s.monsterHp > 0) return { ...s, ...draw(s), phase: 'battle', chosen: null };
        const boss = s.stages[s.stage]!.boss;
        const coins = s.coins + (boss ? 50 : 20);
        if (boss) return { ...s, coins, phase: 'won' };
        return { ...s, coins, phase: 'stageClear' };
      }
      if (s.phase === 'stageClear') {
        const stage = s.stage + 1;
        return { ...s, stage, monsterHp: s.stages[stage]!.hp, phase: 'map', chosen: null, current: null };
      }
      return s;
    }
  }
}
