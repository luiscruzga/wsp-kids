/**
 * Guest side of a live arena round: keeps the last frames from the host and renders a little in
 * the past, interpolating between two snapshots so 20 Hz looks smooth at 60 fps. Pure.
 */
import type { ArenaEvent, ArenaHud, PlayerInput } from '@/features/arcade/engine/arena';
import { decodeFrame, decodeHud, encodeInput, RT_FRAME, RT_HUD, seqNewer } from './codec';

/** Render delay: a bit more than one frame interval (50 ms) so there is usually a next frame to blend to. */
export const RENDER_DELAY_MS = 80;
const HEADER = 2;
const STRIDE = 5;
/** Jumps bigger than this (world units) are teleports (respawns): snap instead of sliding. */
const SNAP = 22;

interface Snap {
  at: number;
  buf: number[];
}

export class GuestView {
  hud: ArenaHud | null = null;
  /** Frames accepted / dropped as stale (for checks and debugging). */
  accepted = 0;
  dropped = 0;
  private snaps: Snap[] = [];
  private lastSeq = -1;
  private events: ArenaEvent[] = [];

  constructor(
    private readonly length: number,
    private readonly key: number,
  ) {}

  /** Feed any packet of the rt topic that came from the host. Returns what it was. */
  receive(bytes: Uint8Array, nowMs: number): 'frame' | 'hud' | null {
    if (bytes[0] === RT_FRAME) {
      const f = decodeFrame(bytes, this.length);
      if (!f || f.key !== (this.key & 255)) return null;
      if (this.lastSeq >= 0 && !seqNewer(f.seq, this.lastSeq)) {
        this.dropped++;
        return null;
      }
      this.lastSeq = f.seq;
      this.accepted++;
      this.snaps.push({ at: nowMs, buf: f.buf });
      if (this.snaps.length > 4) this.snaps.shift();
      for (const e of f.events) if (this.events.length < 24) this.events.push(e);
      return 'frame';
    }
    if (bytes[0] === RT_HUD) {
      const h = decodeHud(bytes);
      if (!h || h.key !== (this.key & 255)) return null;
      this.hud = h.hud;
      return 'hud';
    }
    return null;
  }

  drainEvents(): ArenaEvent[] {
    if (!this.events.length) return this.events;
    const e = this.events;
    this.events = [];
    return e;
  }

  /** Milliseconds since the last frame arrived (∞ before the first one). */
  silence(nowMs: number) {
    const last = this.snaps[this.snaps.length - 1];
    return last ? nowMs - last.at : Infinity;
  }

  /** Writes the interpolated buffer for `nowMs` into `out`. False until the first frame arrives. */
  sample(nowMs: number, out: number[]): boolean {
    const n = this.snaps.length;
    if (!n) return false;
    const t = nowMs - RENDER_DELAY_MS;
    let b = this.snaps[n - 1];
    let a = b;
    for (let i = n - 1; i > 0; i--) {
      if (this.snaps[i - 1].at <= t) {
        a = this.snaps[i - 1];
        b = this.snaps[i];
        break;
      }
      b = this.snaps[i - 1];
      a = b;
    }
    const span = b.at - a.at;
    const k = span > 0 ? Math.max(0, Math.min(1, (t - a.at) / span)) : 1;
    const A = a.buf;
    const B = b.buf;
    out[0] = B[0];
    out[1] = B[1];
    for (let i = HEADER; i + 4 < this.length; i += STRIDE) {
      const sa = A[i + 2];
      const sb = B[i + 2];
      if (sa > 0 && sb > 0 && k < 1 && Math.abs(B[i] - A[i]) + Math.abs(B[i + 1] - A[i + 1]) < SNAP) {
        out[i] = A[i] + (B[i] - A[i]) * k;
        out[i + 1] = A[i + 1] + (B[i + 1] - A[i + 1]) * k;
        out[i + 2] = sa + (sb - sa) * k;
        let dr = B[i + 3] - A[i + 3];
        if (dr > Math.PI) dr -= Math.PI * 2;
        else if (dr < -Math.PI) dr += Math.PI * 2;
        out[i + 3] = A[i + 3] + dr * k;
      } else {
        out[i] = B[i];
        out[i + 1] = B[i + 1];
        out[i + 2] = sb;
        out[i + 3] = B[i + 3];
      }
      out[i + 4] = B[i + 4];
    }
    return true;
  }
}

/** Decides when a guest's input is worth a packet: on change (≤ 30 Hz) and as a 10 Hz keep-alive. */
export class InputSender {
  private lastAt = -1e9;
  private lastKey = '';
  private seq = 0;

  constructor(private readonly key: number) {}

  /** Returns the packet to send now, or null. */
  poll(input: PlayerInput, nowMs: number): Uint8Array<ArrayBuffer> | null {
    const k = `${Math.round(input.x * 16)},${Math.round(input.y * 16)},${input.action ? 1 : 0}`;
    const since = nowMs - this.lastAt;
    if (since < 33) return null;
    if (k === this.lastKey && since < 100) return null;
    this.lastKey = k;
    this.lastAt = nowMs;
    this.seq = (this.seq + 1) & 255;
    return encodeInput(this.key, this.seq, input);
  }
}
