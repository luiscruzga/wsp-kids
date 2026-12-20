/**
 * Transport-agnostic game node: the host-authoritative protocol of call mini-games, without
 * React or LiveKit (useCallGame.ts plugs a LiveKit room in; __checks__.ts plugs an in-memory bus).
 *
 * - The kid who starts a game is the host: it runs the reducers and sends snapshots.
 * - Everyone else sends intents (`action`) to the host only; the host fills `from` with the real
 *   sender identity given by the transport (never trusted from the payload).
 * - Games with hidden information (`def.viewFor`): the host broadcasts only the public view (what
 *   hidden observers/parents see), sends each kid its own private view, and sends the full state
 *   only to the next host candidate, so a takeover can continue the same game.
 * - Late joiners send `sync-request`; the host answers. The host re-sends every few seconds so
 *   hidden observers (who can't publish) catch up.
 * - If the host leaves, the first remaining player (sorted by identity) takes over from its copy.
 */
import { applyAction, applyTick, createSession, GAMES } from './registry';
import type { GameAction, GameCtx, GameId, GameSession, GameWire, ViewKind } from './types';
import { electHost, isObserverId, preferSession } from './util';

export const HEARTBEAT_MS = 4000;

export interface GameTransport {
  /** Local identity, or null for hidden observers (they can't publish). */
  readonly me: string | null;
  /** Non-hidden, non-observer identities currently in the call (including me). */
  present(): string[];
  /** Reliable send; `to` = only these identities (default: everyone, hidden observers included). */
  send(wire: GameWire, to?: string[]): void;
}

export interface GameClock {
  now(): number;
  rand(): number;
}

const RANK: Record<ViewKind, number> = { pub: 0, priv: 1, full: 2 };

export class GameNet {
  /** What this peer renders (its own view for hidden-info games). */
  session: GameSession | null = null;
  /** Authoritative copy: present on the host and on the next host candidate. */
  private full: GameSession | null = null;
  private kind: ViewKind = 'full';
  private offset = 0;
  private lastBeat = 0;
  private opts: { sid: string; opts: unknown } | null = null;

  constructor(
    private readonly t: GameTransport,
    private readonly onChange: (s: GameSession | null) => void,
    private readonly clock: GameClock = { now: () => Date.now(), rand: Math.random },
  ) {}

  get me(): string | null {
    return this.t.me;
  }
  get isHost(): boolean {
    return !!this.t.me && !!this.full && this.full.host === this.t.me;
  }
  /** True when this peer holds the full state (host or next host candidate). */
  get hasFull(): boolean {
    return !!this.full;
  }
  hostNow(): number {
    return this.clock.now() - this.offset;
  }

  private ctx(present?: string[]): GameCtx {
    return { now: this.clock.now(), rand: this.clock.rand, present: present ?? this.t.present() };
  }

  private setLocal(s: GameSession | null, kind: ViewKind) {
    this.kind = kind;
    this.full = s && kind === 'full' ? s : null;
    const def = s ? GAMES[s.game] : null;
    this.session = s && kind === 'full' && def?.viewFor && this.t.me ? def.viewFor(s, this.t.me) : s;
    this.onChange(this.session);
  }

  /** Host: sends `s` to everyone (or only to `only`), redacted per recipient when needed. */
  private broadcast(s: GameSession, only?: string) {
    const def = GAMES[s.game];
    const hostNow = this.clock.now();
    this.lastBeat = hostNow;
    if (!def.viewFor) {
      this.t.send({ t: 'state', s, hostNow }, only ? [only] : undefined);
      return;
    }
    const others = this.t.present().filter((p) => p !== this.t.me);
    const candidate = electHost(s.players, others);
    if (!only) this.t.send({ t: 'state', s: def.viewFor(s, null), hostNow, view: 'pub' });
    for (const p of only ? [only] : others) {
      if (isObserverId(p)) continue;
      if (p === candidate) this.t.send({ t: 'state', s, hostNow, view: 'full' }, [p]);
      else this.t.send({ t: 'state', s: def.viewFor(s, p), hostNow, view: 'priv' }, [p]);
    }
  }

  private commit(s: GameSession) {
    this.offset = 0;
    this.setLocal(s, 'full');
    this.broadcast(s);
  }

  private hostApply(a: GameAction) {
    const s = this.full;
    if (!s) return;
    const next = applyAction(s, a, this.ctx());
    if (next !== s) this.commit(next);
  }

  private accept(incoming: GameSession, kind: ViewKind): boolean {
    const local = this.full ?? this.session;
    if (!local) return true;
    if (local.sid !== incoming.sid) return preferSession(local, incoming) === incoming;
    if (incoming.v !== local.v) return incoming.v > local.v;
    return incoming.host !== local.host || RANK[kind] > RANK[this.kind];
  }

  /** A data message on the game topic from `from` (identity given by the transport). */
  receive(from: string, wire: GameWire) {
    const me = this.t.me;
    const cur = this.full ?? this.session;
    switch (wire.t) {
      case 'state': {
        if (!wire.s || !GAMES[wire.s.game] || wire.s.host !== from) return;
        const kind: ViewKind = wire.view ?? 'full';
        // Kids get their own copy from the host: the public one is for hidden observers.
        if (kind === 'pub' && me && GAMES[wire.s.game].viewFor && cur && cur.sid === wire.s.sid) return;
        if (!this.accept(wire.s, kind)) {
          // a competing session lost: make sure its host learns about ours
          if (this.full && this.full.host === me && this.full.sid !== wire.s.sid) this.broadcast(this.full, from);
          return;
        }
        this.offset = this.clock.now() - wire.hostNow;
        this.setLocal(wire.s, kind);
        return;
      }
      case 'action': {
        const s = this.full;
        if (!s || !me || s.host !== me || wire.sid !== s.sid || !wire.a || typeof wire.a.type !== 'string') return;
        if (wire.a.type === 'sys:left' || isObserverId(from)) return;
        this.hostApply({ ...wire.a, from } as GameAction);
        return;
      }
      case 'sync-request': {
        if (this.isHost && this.full) this.broadcast(this.full, from);
        return;
      }
      case 'end': {
        if (cur && wire.sid === cur.sid && from === cur.host) this.setLocal(null, 'full');
        return;
      }
    }
  }

  participantLeft(id: string) {
    const me = this.t.me;
    const cur = this.full ?? this.session;
    if (!cur || !me) return;
    const present = this.t.present().filter((p) => p !== id);
    const ctx = this.ctx(present);
    if (id === cur.host) {
      if (electHost(cur.players, present) !== me) return;
      let taken: GameSession = { ...cur, host: me, v: cur.v + 1 };
      // Without the full state a hidden-info game can't go on (the secrets left with the host).
      if (GAMES[cur.game].viewFor && !this.full) taken = { ...taken, over: true, winners: [] };
      this.full = taken;
      this.commit(taken.over ? taken : applyAction(taken, { type: 'sys:left', from: id }, ctx));
      return;
    }
    if (this.isHost && cur.players.includes(id)) {
      const after = applyAction(cur, { type: 'sys:left', from: id }, ctx);
      if (after !== cur) this.commit(after);
    }
  }

  participantJoined(id: string) {
    if (this.isHost && this.full) this.broadcast(this.full, id);
  }

  /** (Re)connected: ask for the running game, if any. */
  connected() {
    if (this.t.me && !this.session) this.t.send({ t: 'sync-request' });
  }

  /** Host loop (call every ~250 ms): game timers + heartbeat. */
  tick() {
    const s = this.full;
    if (!s || !this.isHost) return;
    const next = applyTick(s, this.ctx());
    if (next !== s) this.commit(next);
    else if (this.clock.now() - this.lastBeat > HEARTBEAT_MS) this.broadcast(s);
  }

  /** Starts a game as host. False when it couldn't start (bad options, e.g. an empty pack). */
  start(game: GameId, opts?: unknown): boolean {
    const me = this.t.me;
    if (!me) return false;
    const c = this.ctx();
    let s: GameSession;
    try {
      s = createSession(game, me, [...c.present].sort(), c, opts);
    } catch {
      return false;
    }
    this.opts = { sid: s.sid, opts };
    this.commit(s);
    return true;
  }

  act(a: { type: string } & Record<string, unknown>) {
    const s = this.session;
    const me = this.t.me;
    if (!s || !me) return;
    if (s.host === me) this.hostApply({ ...a, from: me });
    else this.t.send({ t: 'action', sid: s.sid, a }, [s.host]);
  }

  end() {
    const s = this.session;
    if (!s || !this.isHost) return;
    this.t.send({ t: 'end', sid: s.sid });
    this.setLocal(null, 'full');
  }

  private restartOptions(): { ok: boolean; opts?: unknown } {
    const s = this.full;
    if (!s) return { ok: false };
    if (this.opts?.sid === s.sid) return { ok: true, opts: this.opts.opts };
    const def = GAMES[s.game];
    if (!def.restartOpts) return { ok: true };
    const opts = def.restartOpts(s);
    return opts == null ? { ok: false } : { ok: true, opts };
  }

  /** `_s` is the rendered session: passing it keeps memoized callers (React Compiler) in sync. */
  canRestart(_s?: GameSession | null): boolean {
    return this.isHost && this.restartOptions().ok;
  }

  restart() {
    const s = this.full;
    if (!s || !this.isHost) return;
    const r = this.restartOptions();
    if (!r.ok) return;
    this.t.send({ t: 'end', sid: s.sid });
    this.start(s.game, r.opts);
  }
}
