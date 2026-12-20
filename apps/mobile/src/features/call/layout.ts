import type { Participant } from 'livekit-client';

/** Biggest tile size that fits `n` tiles of a given aspect (w/h) in a W×H box. */
export function fitGrid(n: number, W: number, H: number, aspect: number, gap = 10, maxW = 560) {
  let best = { cols: 1, w: 0, h: 0 };
  if (n <= 0 || W <= 0 || H <= 0) return best;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const w = Math.min((W - (cols - 1) * gap) / cols, ((H - (rows - 1) * gap) / rows) * aspect, maxW);
    if (w > best.w) best = { cols, w, h: w / aspect };
  }
  return best;
}

export function participantMeta(p: Participant): { displayName?: string; avatarUrl?: string; role?: string } {
  try {
    return p.metadata ? JSON.parse(p.metadata) : {};
  } catch {
    return {};
  }
}
