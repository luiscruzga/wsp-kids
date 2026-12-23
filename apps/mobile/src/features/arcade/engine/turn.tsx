/**
 * Turn-based engine. A game is pure logic (`TurnBasedGame`) + a board UI (`TurnBoard`).
 *
 * Logic rules (so it can run host-authoritative over a call):
 * - State is plain JSON (no classes, no functions, no Maps/Sets, no Dates).
 * - `reduce(state, action, by)` is pure: same input → same output. Randomness comes from
 *   `state.seed` + `rng.ts`. Illegal actions (or actions from the wrong player) return
 *   the SAME state object, so the host can detect and drop them.
 * - `by` is the acting player index, or -1 for system/auto steps (`autoStep`).
 *
 * The board only receives `{ state, dispatch, myPlayerIndex, canAct, players }`. Locally,
 * `TurnBasedHost` drives CPU players, timers, pass-the-device screens and the result;
 * in a call, the call layer can host the same reducer and render the same board.
 */
import { useEffect, useRef, useState, type ComponentType } from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

import { Button, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { palette, radius } from '@/theme/tokens';
import type { Difficulty, Fx, GameProps, GameResult, GameSetup, PlayerProfile } from '../types';
import { pickBotWinner, QuickFinish } from '../ui/QuickFinish';

export interface TurnOptions {
  difficulty: Difficulty;
  variant?: string;
}

export interface Outcome {
  /** Indices of the winner(s). Empty + draw=true for a draw. */
  winners: number[];
  /** Full order from 1st place (optional; defaults to winners first). */
  ranking?: number[];
  draw?: boolean;
  /** Final scores per player, if the game has points. */
  scores?: number[];
  /** 0–3 stars (solo games). */
  stars?: number;
  summary?: string;
}

export interface TurnBasedGame<S, A> {
  id: string;
  minPlayers: number;
  maxPlayers: number;
  initialState(players: PlayerProfile[], seed: number, opts: TurnOptions): S;
  reduce(state: S, action: A, by: number): S;
  /** Whose turn it is; -1 while no one can act (game over or an auto step is pending). */
  currentPlayer(state: S): number;
  legalMoves(state: S): A[];
  outcome(state: S): Outcome | null;
  /** CPU opponent. `seed` gives variety without breaking determinism. */
  cpuMove(state: S, difficulty: Difficulty, seed: number): A | null;
  /** Timed system transitions (hide a non-matching memory pair, reveal a war battle…). Dispatched with by = -1. */
  /**
   * Timed system transitions (hide a non-matching memory pair, reveal a war battle…). Dispatched with by = -1.
   * With `key`, the deadline is kept while the key stays the same (a turn timer that moves don't reset).
   */
  autoStep?(state: S): { action: A; delayMs: number; key?: string } | null;
  /** Hands / secret words: show a "pass the device" screen between different human players. */
  hiddenInfo?: boolean;
  /** Redact secrets before sending the state to `player` (for calls). Defaults to identity. */
  viewFor?(state: S, player: number): S;
  /** Everyone plays at once on their own board (see `race.ts`): any seat may act at any time. */
  simultaneous?: boolean;
  /** Calls: a seat changed hands (a bot replaces a kid who left, or a kid takes a bot's place). Only races need it. */
  setCpu?(state: S, seat: number, cpu: boolean): S;
  /** CPU "thinking" delay in ms (default 650). */
  cpuDelayMs?: number;
  /** True when `player` was knocked out but the others keep playing (offers "Terminar ya" vs bots). */
  isOut?(state: S, player: number): boolean;
}

export interface TurnBoardProps<S, A> {
  state: S;
  dispatch: (action: A) => void;
  players: PlayerProfile[];
  /** Whose private info (hand) to show. Undefined in open-information games. */
  myPlayerIndex?: number;
  /** True when the local user may act now. */
  canAct: boolean;
  /** Free actions any time, also out of turn (phrases and emotes). The game's reducer validates them. */
  chat?: (action: A) => void;
  fx: Fx;
  difficulty: Difficulty;
  reducedMotion: boolean;
  paused: boolean;
}

export type TurnBoard<S, A> = ComponentType<TurnBoardProps<S, A>>;

function resultFrom(o: Outcome, setup: GameSetup): GameResult {
  const n = setup.players.length;
  const ranking = o.ranking ?? [...o.winners, ...Array.from({ length: n }, (_, i) => i).filter((i) => !o.winners.includes(i))];
  const humans = setup.players.map((p, i) => (p.cpu ? -1 : i)).filter((i) => i >= 0);
  const soloish = setup.mode === 'solo' || setup.mode === 'vs-cpu';
  return {
    ranking: o.draw ? undefined : ranking,
    draw: o.draw,
    won: soloish ? o.winners.some((w) => humans.includes(w)) : o.winners.length > 0,
    score: o.scores && humans.length === 1 ? o.scores[humans[0]] : undefined,
    stars: humans.length === 1 && setup.players.length === 1 ? o.stars : undefined,
    summary: o.summary,
  };
}

/** Local host: hot-seat humans + CPU players on one device. */
export function TurnBasedHost<S, A>({ game, Board, props }: { game: TurnBasedGame<S, A>; Board: TurnBoard<S, A>; props: GameProps & { savable?: boolean } }) {
  const { setup, resume, onSave, onFinish, paused, fx, reducedMotion, savable } = props;
  const [state, setState] = useState<S>(() => (resume as S | undefined) ?? game.initialState(setup.players, setup.seed, { difficulty: setup.difficulty, variant: setup.variant }));
  const moves = useRef(0);
  const finished = useRef(false);
  const current = game.currentPlayer(state);
  const outcome = game.outcome(state);
  const humans = setup.players.filter((p) => !p.cpu).length;
  /** In a race the kid with the phone can always act. */
  const racer = game.simultaneous ? setup.players.findIndex((p) => !p.cpu) : -1;
  const actor = racer >= 0 ? racer : current;
  const curIsHuman = actor >= 0 && !setup.players[actor]?.cpu;

  // Pass-the-device: which human currently "holds" the device.
  const [holder, setHolder] = useState<number>(() => (curIsHuman ? actor : setup.players.findIndex((p) => !p.cpu)));
  const needsPass = !!game.hiddenInfo && humans > 1 && curIsHuman && holder !== current && !outcome;

  const apply = (action: A, by: number) => {
    setState((s) => {
      const next = game.reduce(s, action, by);
      if (next !== s) moves.current += 1;
      return next;
    });
  };

  const chat = (action: A) => {
    if (paused || outcome) return;
    const by = curIsHuman ? actor : setup.players.findIndex((p) => !p.cpu);
    if (by < 0) return;
    const next = game.reduce(state, action, by);
    if (next === state) {
      fx.bad();
      return;
    }
    setState(next);
  };

  const dispatch = (action: A) => {
    if (paused || !curIsHuman || needsPass || outcome) return;
    const next = game.reduce(state, action, actor);
    if (next === state) {
      fx.bad();
      return;
    }
    fx.tap();
    moves.current += 1;
    setState(next);
  };

  // CPU turns
  useEffect(() => {
    if (paused || outcome || current < 0 || !setup.players[current]?.cpu) return;
    const t = setTimeout(() => {
      const move = game.cpuMove(state, setup.difficulty, setup.seed + moves.current * 7919);
      if (move !== null) apply(move, current);
    }, game.cpuDelayMs ?? 650);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, paused]);

  // Auto steps (a keyed step keeps its deadline across moves; a pause restarts it)
  const deadline = useRef<{ key: string; at: number } | null>(null);
  useEffect(() => {
    if (paused) deadline.current = null;
    if (paused || outcome || !game.autoStep) return;
    const step = game.autoStep(state);
    if (!step) return;
    let delay = step.delayMs;
    if (step.key) {
      if (deadline.current?.key === step.key) delay = Math.max(0, deadline.current.at - Date.now());
      else deadline.current = { key: step.key, at: Date.now() + step.delayMs };
    }
    const t = setTimeout(() => apply(step.action, -1), delay);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, paused]);

  // Save / finish
  useEffect(() => {
    if (outcome) {
      if (finished.current) return;
      finished.current = true;
      if (savable) onSave(null);
      const t = setTimeout(() => onFinish(resultFrom(outcome, setup)), 900);
      return () => clearTimeout(t);
    }
    if (savable && moves.current > 0) onSave(state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // Every human is out but bots keep playing: offer to end now with a random bot winner.
  const humanIdx = setup.players.map((p, i) => (p.cpu ? -1 : i)).filter((i) => i >= 0);
  const isOut = game.isOut;
  const humansOut = !!isOut && !outcome && humanIdx.length > 0 && setup.players.some((p) => p.cpu) && humanIdx.every((i) => isOut(state, i));
  const finishNow = () => {
    if (finished.current || !isOut) return;
    finished.current = true;
    const n = setup.players.length;
    const stillIn = Array.from({ length: n }, (_, i) => i).filter((i) => setup.players[i].cpu && !isOut(state, i));
    const order = [...stillIn, ...Array.from({ length: n }, (_, i) => i).filter((i) => !stillIn.includes(i))];
    const { winner, ranking } = pickBotWinner(order, stillIn);
    if (savable) onSave(null);
    onFinish(resultFrom({ winners: [winner], ranking, summary: `${setup.players[winner].emoji} ${setup.players[winner].name} ganó por sorteo 🎲` }, setup));
  };

  if (needsPass) {
    return <PassDevice player={setup.players[current]} onReady={() => setHolder(current)} />;
  }

  const viewer = racer >= 0 ? racer : game.hiddenInfo ? (curIsHuman ? current : holder) : undefined;
  const board = (
    <Board
      state={state}
      dispatch={dispatch}
      chat={chat}
      players={setup.players}
      myPlayerIndex={viewer}
      canAct={curIsHuman && !paused && !outcome}
      fx={fx}
      difficulty={setup.difficulty}
      reducedMotion={reducedMotion}
      paused={paused}
    />
  );
  if (!humansOut) return board;
  return (
    <View style={{ flex: 1 }}>
      {board}
      <QuickFinish onFinish={finishNow} reducedMotion={reducedMotion} />
    </View>
  );
}

/** Wraps logic + board as a `GameDef.component`. */
export function turnBasedComponent<S, A>(game: TurnBasedGame<S, A>, Board: TurnBoard<S, A>, opts: { savable?: boolean } = {}): ComponentType<GameProps> {
  function TurnBasedGameScreen(props: GameProps) {
    return <TurnBasedHost game={game} Board={Board} props={{ ...props, savable: opts.savable }} />;
  }
  return TurnBasedGameScreen;
}

/** "Pásale el teléfono a Sofi 👀": hides private info between human turns. */
export function PassDevice({ player, onReady }: { player: PlayerProfile; onReady: () => void }) {
  const { theme } = useTheme();
  return (
    <Animated.View entering={FadeIn.duration(200)} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Animated.View
        entering={ZoomIn.springify().damping(14).stiffness(220).mass(1)}
        style={{
          alignItems: 'center',
          gap: 14,
          padding: 28,
          maxWidth: 380,
          width: '100%',
          borderRadius: radius.xl,
          borderWidth: 2,
          borderColor: theme.colors.border,
          backgroundColor: player.color,
          boxShadow: `6px 6px 0px ${theme.colors.shadow}`,
        }}
      >
        <View style={{ width: 96, height: 96, borderRadius: 48, borderWidth: 2, borderColor: palette.ink, backgroundColor: palette.cream, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 54, lineHeight: 64 }}>{player.emoji}</Text>
        </View>
        <Text variant="h2" center color={palette.ink}>
          Pásale el teléfono a {player.name} 👀
        </Text>
        <Text center color={palette.ink}>
          ¡Que nadie más mire las cartas!
        </Text>
        <Button label={`¡Listo, soy ${player.name}!`} variant="secondary" size="lg" onPress={onReady} full />
      </Animated.View>
    </Animated.View>
  );
}
