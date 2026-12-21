/**
 * Particle spawn math shared by the global juice layer and local particle layers that a game
 * embeds inside its own play field (`useEmitter` + `<ParticleLayer emitter>`).
 */
export type ParticleKind = 'dot' | 'confetti' | 'star' | 'ring';

export interface BurstOpts {
  count?: number;
  /** Palette colors (hex). Defaults to candy colors. */
  colors?: string[];
  kind?: ParticleKind;
  /** px/s */
  speed?: number;
  /** px/s² (positive = falls) */
  gravity?: number;
  /** Particle size in px. */
  size?: number;
  /** Seconds. */
  life?: number;
  /** Emit in a cone: angle (rad) and spread (rad). Default: all directions. */
  angle?: number;
  spread?: number;
}

export interface Spawn {
  kind: ParticleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  size: number;
  color: number;
  gravity: number;
  spin: number;
}

/** Particle colors (the index travels to the UI thread). */
export const FX_COLORS = ['#FF6B3D', '#FFC83D', '#2EC4A6', '#4DA8FF', '#FF7AA8', '#7C5CFF', '#A6E22E', '#FFF7EC', '#1E1B2E', '#F2384B'] as const;
export const colorIndex = (hex: string) => {
  const i = (FX_COLORS as readonly string[]).indexOf(hex.toUpperCase());
  return i >= 0 ? i : 1;
};
const CANDY = [0, 1, 2, 3, 4, 5, 6];

let salt = 1;
function rnd() {
  salt = (Math.imul(salt, 1103515245) + 12345) | 0;
  return ((salt >>> 8) & 0xffff) / 65536;
}

export function makeBurst(x: number, y: number, o: BurstOpts = {}): Spawn[] {
  const kind = o.kind ?? 'dot';
  const count = Math.min(o.count ?? 12, 40);
  const colors = o.colors?.length ? o.colors.map(colorIndex) : CANDY;
  const speed = o.speed ?? 260;
  const items: Spawn[] = [];
  for (let i = 0; i < count; i++) {
    const a = o.angle !== undefined ? o.angle + (rnd() - 0.5) * (o.spread ?? Math.PI * 2) : rnd() * Math.PI * 2;
    const v = speed * (0.45 + rnd() * 0.75);
    items.push({
      kind,
      x,
      y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      life: (o.life ?? (kind === 'ring' ? 0.5 : 0.75)) * (0.8 + rnd() * 0.4),
      size: (o.size ?? (kind === 'star' ? 18 : kind === 'confetti' ? 10 : kind === 'ring' ? 80 : 9)) * (kind === 'ring' ? 1 : 0.75 + rnd() * 0.5),
      color: colors[(i + Math.floor(rnd() * colors.length)) % colors.length],
      gravity: o.gravity ?? (kind === 'confetti' ? 520 : kind === 'ring' ? 0 : 380),
      spin: (rnd() - 0.5) * 14,
    });
  }
  return items;
}

export interface Emitter {
  subscribe(fn: (items: Spawn[]) => void): () => void;
  emit(items: Spawn[]): void;
  burst(x: number, y: number, o?: BurstOpts): void;
  sparkle(x: number, y: number, colors?: string[]): void;
  ring(x: number, y: number, color?: string, size?: number): void;
  smoke(x: number, y: number): void;
  trail(x: number, y: number, color?: string, size?: number): void;
}

export function createEmitter(): Emitter {
  const subs = new Set<(items: Spawn[]) => void>();
  const e: Emitter = {
    subscribe(fn) {
      subs.add(fn);
      return () => {
        subs.delete(fn);
      };
    },
    emit(items) {
      if (items.length) subs.forEach((s) => s(items));
    },
    burst(x, y, o) {
      e.emit(makeBurst(x, y, o));
    },
    sparkle(x, y, colors) {
      e.emit([...makeBurst(x, y, { count: 10, colors, speed: 230 }), ...makeBurst(x, y, { count: 3, kind: 'star', speed: 160, colors: ['#FFC83D'] }), ...makeBurst(x, y, { count: 1, kind: 'ring', speed: 0, size: 90, colors: [colors?.[0] ?? '#FFC83D'], gravity: 0, life: 0.45 })]);
    },
    ring(x, y, color = '#FFC83D', size = 90) {
      e.emit(makeBurst(x, y, { count: 1, kind: 'ring', speed: 0, size, colors: [color], gravity: 0, life: 0.45 }));
    },
    smoke(x, y) {
      e.emit(makeBurst(x, y, { count: 8, colors: ['#FFF7EC'], speed: 120, gravity: -60, size: 14, life: 0.5 }));
    },
    trail(x, y, color = '#FFC83D', size = 8) {
      e.emit([{ kind: 'dot', x, y, vx: 0, vy: 0, life: 0.35, size, color: colorIndex(color), gravity: 0, spin: 0 }]);
    },
  };
  return e;
}
