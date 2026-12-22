import { noLoDigas, numero, quienSoy } from './logic/forehead';
import { emojiGame, ppt, trivia } from './logic/quiz';
import { cole } from './logic/cole';
import { dibujo } from './logic/dibujo';
import { fiesta } from './logic/fiesta';
import { mesa } from './logic/mesa';
import { basta, mimica, ruleta } from './logic/turns';
import type { GameAction, GameCtx, GameDef, GameId, GameSession } from './types';
import { newSid } from './util';

export const GAMES: Record<GameId, GameDef<any>> = {
  'quien-soy': quienSoy,
  'no-lo-digas': noLoDigas,
  numero,
  mimica,
  emoji: emojiGame,
  trivia,
  ppt,
  ruleta,
  basta,
  mesa,
  cole,
  fiesta,
  dibujo,
};

/** Party games that live on the video tiles ("En la llamada"). Board games and the school trivia have their own picker sections. */
export const GAME_LIST: GameDef<any>[] = [quienSoy, noLoDigas, numero, mimica, emojiGame, trivia, ppt, ruleta, basta];

export function createSession(game: GameId, host: string, present: string[], ctx: GameCtx, opts?: unknown): GameSession {
  const def = GAMES[game];
  const { data, round, players: seated } = def.init(present, ctx, opts);
  const players = seated ?? present;
  return {
    sid: newSid(ctx.rand),
    game,
    host,
    v: 1,
    startedAt: ctx.now,
    players,
    scores: Object.fromEntries(players.map((p) => [p, 0])),
    round: round ?? 1,
    over: false,
    winners: [],
    data,
  };
}

/** Applies an action through the game's reducer; bumps the version when something changed. */
export function applyAction(s: GameSession, a: GameAction, ctx: GameCtx): GameSession {
  const next = GAMES[s.game].reduce(s, a, ctx);
  return next === s ? s : { ...next, v: s.v + 1 };
}

export function applyTick(s: GameSession, ctx: GameCtx): GameSession {
  const tick = GAMES[s.game].tick;
  const next = tick ? tick(s, ctx) : s;
  return next === s ? s : { ...next, v: s.v + 1 };
}
