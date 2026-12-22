/**
 * Mini-games inside a call. Pure data layer: every game is a reducer over a small, JSON-serializable
 * session that the host broadcasts in full after each change (see useCallGame.ts for transport).
 */

export type GameId = 'quien-soy' | 'no-lo-digas' | 'numero' | 'mimica' | 'emoji' | 'trivia' | 'ppt' | 'ruleta' | 'basta' | 'mesa' | 'cole' | 'fiesta' | 'dibujo';

/** Which copy of a session a peer holds: everyone's public view, its own private view, or the host's full state. */
export type ViewKind = 'pub' | 'priv' | 'full';

/** Common envelope shared by every game. `data` is game specific. */
export interface GameSession<D = unknown> {
  /** Session id (random). Two simultaneous starts are resolved by `startedAt`, then `sid`. */
  sid: string;
  game: GameId;
  /** Identity of the participant running the state machine. */
  host: string;
  /** Monotonic version, bumped on every committed change. */
  v: number;
  startedAt: number;
  /** Player identities (never hidden observers). */
  players: string[];
  scores: Record<string, number>;
  round: number;
  over: boolean;
  winners: string[];
  data: D;
}

/** Everything a reducer may need from the outside world, so reducers stay pure. */
export interface GameCtx {
  /** Host clock (ms). */
  now: number;
  /** Random source in [0, 1). Only the host runs reducers, so results are broadcast, not recomputed. */
  rand: () => number;
  /** Identities currently connected (non-hidden). */
  present: string[];
}

/** Actions always carry the sender identity, filled in by the host from the transport (never trusted from the payload). */
export type GameAction = { type: string; from: string } & Record<string, unknown>;

/** Built-in system actions every reducer receives. */
export type SysAction = { type: 'sys:join'; from: string } | { type: 'sys:left'; from: string };

export interface GameDef<D = unknown> {
  id: GameId;
  title: string;
  emoji: string;
  color: string;
  minPlayers: number;
  maxPlayers?: number;
  /** One-liner shown on the picker card. */
  blurb: string;
  /** Short rules (2–4 bullets). */
  rules: string[];
  /** Works in voice-only calls? */
  voiceOk: boolean;
  /**
   * `opts` comes from the picker (board game id, study pack…). Return `players` to seat only some
   * of the present kids (the rest watch and can join later).
   */
  init: (players: string[], ctx: GameCtx, opts?: unknown) => { data: D; round?: number; players?: string[] };
  reduce: (s: GameSession<D>, a: GameAction, ctx: GameCtx) => GameSession<D>;
  /** Called by the host every ~500 ms for timers. Return the same object when nothing changed. */
  tick?: (s: GameSession<D>, ctx: GameCtx) => GameSession<D>;
  /**
   * Hidden information (card hands, the right answer before the reveal…). When present, the host
   * never broadcasts the full session: each kid gets `viewFor(s, id)`, hidden observers get
   * `viewFor(s, null)` and only the next host candidate receives the full state.
   */
  viewFor?: (s: GameSession<D>, viewer: string | null) => GameSession<D>;
  /** Options to replay the same game when the host that picked them is gone (`null` = can't). */
  restartOpts?: (s: GameSession<D>) => unknown;
  /** Rendered in a big panel over the call (tiles shrink to a strip) instead of the compact HUD. */
  stage?: boolean;
}

/** Wire messages on the `pandi-game` topic. */
export type GameWire =
  | { t: 'state'; s: GameSession; hostNow: number; view?: ViewKind }
  | { t: 'action'; sid: string; a: Omit<GameAction, 'from'> }
  | { t: 'sync-request' }
  | { t: 'end'; sid: string };
