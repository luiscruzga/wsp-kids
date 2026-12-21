/**
 * Compact binary wire format for live arena games (topic `pandi-rt`, sent unreliable).
 *
 *  frame (host → all, ~20 Hz)  [1, key, seq hi, seq lo, shakeX i8, shakeY i8, nSprites, nEvents, sprites…, events…]
 *     sprite = slot u8 · x i16 (×100) · y i16 (×100) · scale u8 (×40) · rot i16 (rad ×10000, wrapped) · tint i8   → 9 bytes
 *     event  = type u8 · player u8 (255 = nobody)
 *     Hidden sprites are simply not sent; every frame is a full snapshot, so a lost one never matters.
 *  input (guest → host, ≤ 30 Hz) [2, key, x i8 (×127), y i8, action, seq]
 *  hud   (host → all, ~5 Hz)     [3, key, …utf8 JSON { s: scores, t: timeLeft, x: extra }]
 *
 * `key` identifies the round run (session restarts counter & 255): packets of an older run are dropped.
 */
import type { ArenaEvent, ArenaHud, PlayerInput } from '@/features/arcade/engine/arena';
import { utf8Decode, utf8Encode } from '../util';

export const RT_FRAME = 1;
export const RT_INPUT = 2;
export const RT_HUD = 3;
const HEADER = 2;
const STRIDE = 5;
const SPRITE_BYTES = 9;
const EVENT_TYPES: ArenaEvent['type'][] = ['bump', 'good', 'bad', 'shake', 'out'];

const i16 = (v: number) => Math.max(-32768, Math.min(32767, Math.round(v)));
const i8 = (v: number) => Math.max(-128, Math.min(127, Math.round(v)));
const put16 = (out: Uint8Array, at: number, v: number) => {
  const u = i16(v) & 0xffff;
  out[at] = u >> 8;
  out[at + 1] = u & 255;
};
const get16 = (b: Uint8Array, at: number) => {
  const u = (b[at] << 8) | b[at + 1];
  return u > 32767 ? u - 65536 : u;
};
const get8 = (v: number) => (v > 127 ? v - 256 : v);
const wrap = (rad: number) => {
  let r = rad % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  else if (r < -Math.PI) r += Math.PI * 2;
  return r;
};

export function encodeFrame(key: number, seq: number, buf: readonly number[], events: readonly ArenaEvent[] = []): Uint8Array<ArrayBuffer> {
  const slots = Math.min(255, Math.floor((buf.length - HEADER) / STRIDE));
  let n = 0;
  for (let i = 0; i < slots; i++) if ((buf[HEADER + i * STRIDE + 2] ?? 0) > 0) n++;
  const ne = Math.min(12, events.length);
  const out = new Uint8Array(8 + n * SPRITE_BYTES + ne * 2);
  out[0] = RT_FRAME;
  out[1] = key & 255;
  out[2] = (seq >> 8) & 255;
  out[3] = seq & 255;
  out[4] = i8((buf[0] ?? 0) * 20) & 255;
  out[5] = i8((buf[1] ?? 0) * 20) & 255;
  out[6] = n;
  out[7] = ne;
  let at = 8;
  for (let i = 0; i < slots; i++) {
    const k = HEADER + i * STRIDE;
    const s = buf[k + 2] ?? 0;
    if (!(s > 0)) continue;
    out[at] = i;
    put16(out, at + 1, (buf[k] ?? 0) * 100);
    put16(out, at + 3, (buf[k + 1] ?? 0) * 100);
    out[at + 5] = Math.max(1, Math.min(255, Math.round(s * 40)));
    put16(out, at + 6, wrap(buf[k + 3] ?? 0) * 10000);
    out[at + 8] = i8(buf[k + 4] ?? -1) & 255;
    at += SPRITE_BYTES;
  }
  for (let e = 0; e < ne; e++) {
    out[at++] = Math.max(0, EVENT_TYPES.indexOf(events[e].type));
    out[at++] = events[e].player === undefined ? 255 : events[e].player! & 255;
  }
  return out;
}

export interface DecodedFrame {
  key: number;
  seq: number;
  /** Full render buffer (hidden sprites have scale 0). */
  buf: number[];
  events: ArenaEvent[];
}

/** `length` = render buffer length (2 + slots × 5). Null for malformed packets. */
export function decodeFrame(bytes: Uint8Array, length: number): DecodedFrame | null {
  if (bytes.length < 8 || bytes[0] !== RT_FRAME) return null;
  const n = bytes[6];
  const ne = bytes[7];
  if (bytes.length < 8 + n * SPRITE_BYTES + ne * 2) return null;
  const buf = new Array<number>(length).fill(0);
  buf[0] = get8(bytes[4]) / 20;
  buf[1] = get8(bytes[5]) / 20;
  for (let k = HEADER + 4; k < length; k += STRIDE) buf[k] = -1;
  let at = 8;
  for (let i = 0; i < n; i++, at += SPRITE_BYTES) {
    const k = HEADER + bytes[at] * STRIDE;
    if (k + 4 >= length) continue;
    buf[k] = get16(bytes, at + 1) / 100;
    buf[k + 1] = get16(bytes, at + 3) / 100;
    buf[k + 2] = bytes[at + 5] / 40;
    buf[k + 3] = get16(bytes, at + 6) / 10000;
    buf[k + 4] = get8(bytes[at + 8]);
  }
  const events: ArenaEvent[] = [];
  for (let e = 0; e < ne; e++, at += 2) {
    const type = EVENT_TYPES[bytes[at]];
    if (type) events.push(bytes[at + 1] === 255 ? { type } : { type, player: bytes[at + 1] });
  }
  return { key: bytes[1], seq: (bytes[2] << 8) | bytes[3], buf, events };
}

export function encodeInput(key: number, seq: number, inp: PlayerInput): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(6);
  out[0] = RT_INPUT;
  out[1] = key & 255;
  out[2] = i8(Math.max(-1, Math.min(1, inp.x)) * 127) & 255;
  out[3] = i8(Math.max(-1, Math.min(1, inp.y)) * 127) & 255;
  out[4] = inp.action ? 1 : 0;
  out[5] = seq & 255;
  return out;
}

export function decodeInput(bytes: Uint8Array): { key: number; seq: number; input: PlayerInput } | null {
  if (bytes.length < 6 || bytes[0] !== RT_INPUT) return null;
  return { key: bytes[1], seq: bytes[5], input: { x: get8(bytes[2]) / 127, y: get8(bytes[3]) / 127, action: bytes[4] === 1 } };
}

export function encodeHud(key: number, hud: ArenaHud): Uint8Array<ArrayBuffer> {
  const body = utf8Encode(JSON.stringify({ s: hud.scores, t: Math.round(hud.timeLeft * 10) / 10, x: hud.extra }));
  const out = new Uint8Array(2 + body.length);
  out[0] = RT_HUD;
  out[1] = key & 255;
  out.set(body, 2);
  return out;
}

export function decodeHud(bytes: Uint8Array): { key: number; hud: ArenaHud } | null {
  if (bytes.length < 3 || bytes[0] !== RT_HUD) return null;
  try {
    const o = JSON.parse(utf8Decode(bytes.subarray(2))) as { s?: unknown; t?: unknown; x?: unknown };
    if (!Array.isArray(o.s)) return null;
    return { key: bytes[1], hud: { scores: o.s.map((v) => (typeof v === 'number' ? v : String(v))), timeLeft: Number(o.t) || 0, extra: o.x } };
  } catch {
    return null;
  }
}

/** a is newer than b on a wrapping 16-bit counter. */
export const seqNewer = (a: number, b: number) => ((a - b) & 0xffff) > 0 && ((a - b) & 0xffff) < 0x8000;
