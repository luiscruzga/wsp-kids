/** Visuals and labels for progress: frames, game names, reactions, achievement texts and level locks. */
import { gameById } from '@/features/arcade/registry';
import { GAMES as LEARN_GAMES, isGameId } from '@/features/learn/games';
import type { Achievement, PlayKind, RewardDef, WallPost } from '@/lib/api-types';
import { formatNumber } from '@/lib/format';
import { candy, palette } from '@/theme/tokens';
import { useLevel } from './track';
import { useRoad } from './api';

/** Profile frame look: ring colors (palette blocks) and a little corner emoji. */
export const FRAME_STYLES: Record<string, { colors: string[]; emoji: string }> = {
  'frame:menta': { colors: [palette.mint], emoji: '🌱' },
  'frame:sol': { colors: [palette.sunshine], emoji: '🌞' },
  'frame:chicle': { colors: [palette.bubblegum], emoji: '🍬' },
  'frame:ola': { colors: [palette.sky], emoji: '🌊' },
  'frame:uva': { colors: [palette.grape], emoji: '🍇' },
  'frame:fuego': { colors: [palette.tangerine, palette.sunshine], emoji: '🔥' },
  'frame:bambu': { colors: [palette.lime, palette.mint], emoji: '🎋' },
  'frame:estrellas': { colors: [palette.sunshine, palette.grape], emoji: '✨' },
  'frame:arcoiris': { colors: [...candy], emoji: '🌈' },
  'frame:galaxia': { colors: [palette.grape, palette.night3, palette.sky], emoji: '🌌' },
  'frame:oro': { colors: [palette.sunshine, palette.tangerine], emoji: '🥇' },
  'frame:leyenda': { colors: [palette.sunshine, palette.bubblegum, palette.grape], emoji: '👑' },
  'frame:dulce': { colors: [palette.bubblegum, palette.lime], emoji: '🍭' },
  'frame:hielo': { colors: [palette.sky, palette.paper], emoji: '🧊' },
  'frame:selva': { colors: [palette.mint, palette.lime], emoji: '🌴' },
};

/** Level badge color by tier (every 10 levels). */
export function levelColor(level: number) {
  const tiers = [palette.mint, palette.sky, palette.sunshine, palette.tangerine, palette.bubblegum, palette.grape, palette.lime, palette.sky, palette.sunshine, palette.danger];
  return tiers[Math.min(tiers.length - 1, Math.floor((level - 1) / 10))]!;
}

const CALL_GAMES: Record<string, { title: string; emoji: string }> = {
  'quien-soy': { title: '¿Quién soy?', emoji: '🤔' },
  'no-lo-digas': { title: 'No lo digas', emoji: '🤐' },
  numero: { title: 'Adivina el número', emoji: '🔢' },
  mimica: { title: 'Mímica', emoji: '🎭' },
  emoji: { title: 'Adivina el emoji', emoji: '😜' },
  trivia: { title: 'Trivia', emoji: '❓' },
  ppt: { title: 'Cachipún', emoji: '✊' },
  ruleta: { title: 'Ruleta', emoji: '🎡' },
  basta: { title: '¡Basta!', emoji: '✋' },
  mesa: { title: 'Juegos de mesa', emoji: '🎲' },
  cole: { title: 'Trivia del colegio', emoji: '🏫' },
};

const titleCase = (id: string) => id.replace(/[-_:]+/g, ' ').replace(/^\w/, (m) => m.toUpperCase());

/** Name + emoji of a game reported to progress (arcade, learn, call/party). */
export function gameLabel(kind: PlayKind | string, gameId: string): { title: string; emoji: string } {
  if (kind === 'arcade' || kind === 'party') {
    const g = gameById(gameId);
    if (g) return { title: g.title, emoji: g.emoji };
  }
  if (kind === 'learn') {
    const base = gameId.split(':')[0]!;
    if (isGameId(base)) return { title: LEARN_GAMES[base].title, emoji: LEARN_GAMES[base].emoji };
  }
  if (kind === 'call' || kind === 'party') {
    const base = gameId.split(':')[0]!;
    if (CALL_GAMES[base]) return CALL_GAMES[base];
  }
  return { title: titleCase(gameId), emoji: kind === 'learn' ? '🧠' : kind === 'call' ? '📹' : '🎮' };
}

export const WALL_EMOJIS = ['👏', '🔥', '⭐', '😮', '💪', '🎉'] as const;
export const WALL_CHEERS: { id: string; text: string }[] = [
  { id: 'genial', text: '¡Genial!' },
  { id: 'crack', text: '¡Eres crack!' },
  { id: 'vamos', text: '¡Vamos que se puede!' },
  { id: 'wow', text: '¡Wow, qué bacán!' },
  { id: 'reto', text: '¡Te voy a alcanzar! 😜' },
  { id: 'felicitaciones', text: '¡Felicitaciones! 🎊' },
];
export const cheerText = (id: string) => WALL_CHEERS.find((c) => c.id === id)?.text ?? id;

/** Text + emoji for an achievement or wall post. `who` = "Subiste" (mine) / "Subió" (friend). */
export function achievementText(a: Pick<Achievement | WallPost, 'kind' | 'data'>, mine = true): { emoji: string; title: string; detail?: string; color: string } {
  const d = a.data as Record<string, any>;
  switch (a.kind) {
    case 'level_up':
      return { emoji: '⬆️', title: `${mine ? 'Subiste' : 'Subió'} al nivel ${d.level}`, detail: '¡Nuevos premios en el camino!', color: palette.sunshine };
    case 'trophy': {
      const g = gameLabel(d.kind, d.gameId);
      return { emoji: '🏆', title: `${'⭐'.repeat(Math.max(1, Math.min(3, Number(d.mastery) || 1)))} en ${g.title}`, detail: `Trofeo de maestría ${g.emoji}`, color: palette.mint };
    }
    case 'top_score': {
      const g = gameLabel(d.kind, d.gameId);
      return { emoji: '🚀', title: `¡Récord en ${g.title}!`, detail: `${formatNumber(Number(d.score) || 0)} puntos ${g.emoji}`, color: palette.sky };
    }
    case 'challenge_streak':
      return { emoji: '🔥', title: `Racha de ${d.streak} ${Number(d.streak) === 1 ? 'día' : 'días'} de desafíos`, detail: 'Completó todos los desafíos del día', color: palette.tangerine };
    case 'skin':
      return { emoji: '👕', title: `${mine ? 'Creaste' : 'Creó'} una skin nueva`, detail: String(d.name ?? ''), color: palette.bubblegum };
    case 'league':
      return { emoji: '🥇', title: `Puesto ${d.rank} en la ${d.leagueName ?? 'liga'}`, detail: 'Podio de la semana entre amigos', color: palette.grape };
    case 'chest':
      return { emoji: '🎁', title: `${mine ? 'Sacaste' : 'Sacó'} un premio de cofre`, detail: String(d.ref ?? ''), color: palette.lime };
    default:
      return { emoji: '✨', title: 'Logro', color: palette.sunshine };
  }
}

export const rewardKindLabel: Record<RewardDef['kind'], string> = {
  avatar: 'Avatar 3D',
  sticker_pack: 'Stickers',
  wallpaper: 'Fondo de chat',
  skin: 'Skin',
  frame: 'Marco',
  badge: 'Insignia',
  title: 'Título',
  chest: 'Cofre sorpresa',
};

/**
 * Level locks for cosmetics shown elsewhere (avatar editor, sticker picker, wallpapers, skin templates).
 * Adults never see locks. `ref` like 'avatar:hat:crown', 'sticker:nivel', 'wallpaper:bambu', 'skin:galaxia'.
 */
export function useLocks() {
  const lvl = useLevel();
  const road = useRoad();
  const unlockAt = new Map<string, number>();
  for (const item of road.data?.items ?? []) for (const r of item.rewards) if (r.ref !== 'chest' && !unlockAt.has(r.ref)) unlockAt.set(r.ref, item.level);
  const owned = new Set(lvl.summary?.unlocked ?? []);
  const ready = lvl.isKid ? !!lvl.summary && !!road.data : true;
  return {
    /** null when not locked (or adult), else the level that unlocks it. */
    lockLevel(ref: string): number | null {
      if (!lvl.isKid || !ready) return null;
      const at = unlockAt.get(ref);
      if (at === undefined || owned.has(ref)) return null;
      return at;
    },
    level: lvl.level,
  };
}
