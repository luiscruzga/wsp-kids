/**
 * Host side of a live arena round: runs the deterministic sim at a fixed step with the guests'
 * latest inputs (bots for CPU seats and for kids who left), and emits frames (~20 Hz) and the
 * HUD (~5 Hz) through `send`. Pure: no React, no LiveKit, no clocks (the caller passes `nowMs`).
 */
import type { ArenaEvent, ArenaHud, PlayerInput } from '@/features/arcade/engine/arena';
import type { Difficulty, PlayerProfile } from '@/features/arcade/types';
import { encodeFrame, encodeHud } from './codec';
import type { RtEntry } from './sims';

export const RT_STEP = 1 / 60;
/** Sim steps between frames (3 → 20 Hz) and between HUD packets (12 → 5 Hz). */
export const FRAME_EVERY = 3;
export const HUD_EVERY = 12;
/** A kid's input older than this is treated as "hands off" (lost packets, app in background). */
export const INPUT_STALE_MS = 700;
const NONE: PlayerInput = { x: 0, y: 0, action: false };

export interface HostSeat {
  /** Played by the computer right now. */
  cpu: boolean;
}

export interface HostOptions {
  entry: RtEntry;
  players: PlayerProfile[];
  seed: number;
  difficulty: Difficulty;
  teams?: number[] | null;
  /** Round run id (see codec.ts). */
  key: number;
  /** "Fácil" runs a bit slower, like the offline arena. */
  speed?: number;
  send: (bytes: Uint8Array<ArrayBuffer>) => void;
  onHud?: (hud: ArenaHud) => void;
  onEvents?: (events: ArenaEvent[]) => void;
  onOver?: (ranking: number[], scores: (number | string)[]) => void;
}

export class HostRunner {
  /** Render buffer for the host's own Scene. */
  readonly buf: number[];
  over = false;
  /** While false the sim is frozen (countdown) but frames keep flowing so everyone sees the start positions. */
  running = false;
  private state: unknown;
  private acc = 0;
  private last = 0;
  private steps = 0;
  private seq = 0;
  private idle = 0;
  private pending: ArenaEvent[] = [];
  private inputs: { input: PlayerInput; at: number; seq: number }[];
  private seats: HostSeat[];

  constructor(private readonly o: HostOptions) {
    this.state = o.entry.sim.init(o.players, o.seed, { difficulty: o.difficulty, teams: o.teams ?? undefined });
    this.buf = new Array(2 + o.entry.slots * 5).fill(0);
    this.inputs = o.players.map(() => ({ input: NONE, at: -1e9, seq: -1 }));
    this.seats = o.players.map((p) => ({ cpu: !!p.cpu }));
    o.entry.sim.pack(this.state, this.buf);
  }

  /** Who is a bot right now (kids leave and come back during a round). */
  setSeats(seats: HostSeat[]) {
    this.seats = seats;
  }

  /** Latest input of a seat. `seq` (0–255, wrapping) drops packets that arrive out of order. */
  setInput(seat: number, input: PlayerInput, nowMs: number, seq?: number) {
    const cur = this.inputs[seat];
    if (!cur) return;
    if (seq !== undefined && cur.seq >= 0 && nowMs - cur.at < 1000) {
      const d = (seq - cur.seq) & 255;
      if (d === 0 || d > 127) return;
    }
    this.inputs[seat] = { input, at: nowMs, seq: seq ?? cur.seq };
  }

  hud(): ArenaHud {
    return this.o.entry.sim.hud(this.state);
  }

  private frame() {
    this.o.send(encodeFrame(this.o.key, this.seq, this.buf, this.pending));
    this.seq = (this.seq + 1) & 0xffff;
    this.pending = [];
  }

  /** Call every animation frame (or timer tick) with a monotonic clock in ms. */
  advance(nowMs: number) {
    const { entry, difficulty } = this.o;
    const dt = this.last ? Math.min(0.25, (nowMs - this.last) / 1000) : 0;
    this.last = nowMs;
    if (this.over) return;
    if (!this.running) {
      // frozen: still broadcast the start positions a few times per second
      this.idle += dt;
      if (this.idle >= 0.2 || this.seq === 0) {
        this.idle = 0;
        this.frame();
        this.o.send(encodeHud(this.o.key, this.hud()));
      }
      return;
    }
    this.acc += dt * (this.o.speed ?? 1);
    let n = 0;
    while (this.acc >= RT_STEP && n < 12 && !this.over) {
      const s = this.state;
      const inputs = this.inputs.map((inp, i) => {
        if (this.seats[i]?.cpu) return entry.sim.bot(s, i, difficulty);
        return nowMs - inp.at > INPUT_STALE_MS ? NONE : inp.input;
      });
      this.state = entry.sim.step(s, inputs, RT_STEP);
      this.acc -= RT_STEP;
      this.steps++;
      n++;
      const events = entry.sim.drainEvents(this.state);
      if (events.length) {
        this.o.onEvents?.(events);
        for (const e of events) if (this.pending.length < 12) this.pending.push(e);
      }
      if (entry.sim.isOver(this.state)) this.over = true;
      if (this.steps % FRAME_EVERY === 0 || this.over) {
        entry.sim.pack(this.state, this.buf);
        this.frame();
      }
      if (this.steps % HUD_EVERY === 0 || this.over) {
        const h = this.hud();
        this.o.send(encodeHud(this.o.key, h));
        this.o.onHud?.(h);
      }
    }
    if (n === 12) this.acc = 0; // the tab was asleep: don't fast-forward
    entry.sim.pack(this.state, this.buf);
    if (this.over) this.o.onOver?.(entry.sim.ranking(this.state), this.hud().scores);
  }
}
