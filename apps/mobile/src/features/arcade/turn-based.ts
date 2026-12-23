/**
 * Turn-based games that can be played over a call (host-authoritative).
 *
 * How to sync one (sketch):
 * 1. Host: `state = entry.game.initialState(players, seed, { difficulty, variant })` and
 *    broadcasts `entry.game.viewFor?.(state, p) ?? state` to each participant `p`.
 * 2. Guest taps → sends `{ action }` over the data channel. Host runs
 *    `next = entry.game.reduce(state, action, guestIndex)`; if `next === state` the action
 *    was illegal (or not their turn) and is dropped; otherwise broadcast `next`.
 * 3. Host also schedules `entry.game.autoStep?.(state)` (by = -1) and CPU seats via
 *    `cpuMove`. `outcome(state)` ends the game.
 * 4. Every client renders `<entry.Board state dispatch players myPlayerIndex canAct … />`
 *    with `myPlayerIndex` = their seat and `canAct = currentPlayer(state) === myPlayerIndex`.
 * Locally `engine/turn.tsx` `TurnBasedHost` does exactly this on one device.
 */
import { Board as ahorcadoBoard, def as ahorcadoDef } from './games/ahorcado';
import { game as ahorcado } from './games/ahorcado/logic';
import { Board as batallaBoard, def as batallaDef } from './games/batalla';
import { game as batalla } from './games/batalla/logic';
import { Board as cuatroBoard, def as cuatroDef } from './games/cuatro';
import { game as cuatro } from './games/cuatro/logic';
import { Board as damasBoard, def as damasDef } from './games/damas';
import { game as damas } from './games/damas/logic';
import { Board as gatoBoard, def as gatoDef } from './games/gato';
import { game as gato } from './games/gato/logic';
import { Board as guerraBoard, def as guerraDef } from './games/guerra';
import { game as guerra } from './games/guerra/logic';
import { Board as memoriceBoard, def as memoriceDef } from './games/memorice';
import { game as memorice } from './games/memorice/logic';
import { Board as ochoBoard, def as ochoDef } from './games/ocholocos';
import { game as ocholocos } from './games/ocholocos/logic';
import { Board as timbiricheBoard, def as timbiricheDef } from './games/timbiriche';
import { game as timbiriche } from './games/timbiriche/logic';
import { Board as rompehielosBoard, def as rompehielosDef } from './games/rompehielos';
import { game as rompehielos } from './games/rompehielos/logic';
import { Board as laultimaBoard, def as laultimaDef } from './games/laultima';
import { game as laultima } from './games/laultima/logic';
import { Board as tuercasBoard, def as tuercasDef } from './games/tuercas';
import { game as tuercas } from './games/tuercas/logic';
import { Board as spiderBoard, def as spiderDef } from './games/spider';
import { game as spider } from './games/spider/logic';
import { Board as bloquesBoard, def as bloquesDef } from './games/bloques';
import { game as bloques } from './games/bloques/logic';
import { Board as navalBoard, def as navalDef } from './games/naval';
import { game as naval } from './games/naval/logic';
import type { TurnBasedGame, TurnBoard } from './engine/turn';
import type { GameDef } from './types';

export type { Outcome, TurnBasedGame, TurnBoard, TurnBoardProps, TurnOptions } from './engine/turn';

export interface TurnBasedEntry {
  def: GameDef;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  game: TurnBasedGame<any, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  Board: TurnBoard<any, any>;
}

const entry = <S, A>(def: GameDef, game: TurnBasedGame<S, A>, Board: TurnBoard<S, A>): TurnBasedEntry => ({ def, game: game as unknown as TurnBasedEntry['game'], Board: Board as unknown as TurnBasedEntry['Board'] });

export const TURN_BASED_GAMES: Record<string, TurnBasedEntry> = {
  rompehielos: entry(rompehielosDef, rompehielos, rompehielosBoard),
  laultima: entry(laultimaDef, laultima, laultimaBoard),
  tuercas: entry(tuercasDef, tuercas, tuercasBoard),
  bloques: entry(bloquesDef, bloques, bloquesBoard),
  spider: entry(spiderDef, spider, spiderBoard),
  naval: entry(navalDef, naval, navalBoard),
  batalla: entry(batallaDef, batalla, batallaBoard),
  gato: entry(gatoDef, gato, gatoBoard),
  cuatro: entry(cuatroDef, cuatro, cuatroBoard),
  timbiriche: entry(timbiricheDef, timbiriche, timbiricheBoard),
  damas: entry(damasDef, damas, damasBoard),
  memorice: entry(memoriceDef, memorice, memoriceBoard),
  ocholocos: entry(ochoDef, ocholocos, ochoBoard),
  guerra: entry(guerraDef, guerra, guerraBoard),
  ahorcado: entry(ahorcadoDef, ahorcado, ahorcadoBoard),
};
