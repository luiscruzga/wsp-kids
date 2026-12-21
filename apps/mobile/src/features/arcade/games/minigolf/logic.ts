/**
 * Mini Golf Pandi: pure, deterministic top-down mini golf (no React, no clocks, no Math.random).
 *
 * World units: each hole has its own `w × h` box (the camera fits it to the screen). The ball is
 * a circle of radius `BALL_R`. Walls are segments (outline edges of the playable `areas`, edges of
 * interior `blocks`, moving `sliders` and spinning `spinners` blades). Zones (sand / water /
 * slope) are polygons. `step(state, dt)` advances a fixed step with `SUB` sub-steps so a fast
 * ball never tunnels through a wall, and pushes events for sound and effects.
 *
 * Flow per hole: 'aim' → `shoot()` → 'roll' → (stops → 'aim') | (cup → 'holed') |
 * (water → 'splash' → back to the last spot, +1 stroke). When a hole is 'holed' the host calls
 * `nextTurn()` (next kid on the same hole in 'turnos', or the next hole). After the 9th hole the
 * phase is 'done'.
 */

export interface V {
  x: number;
  y: number;
}

export type ZoneKind = 'sand' | 'water' | 'slope';

export interface Zone {
  kind: ZoneKind;
  pts: V[];
  /** Slopes: constant acceleration (units/s²) while the ball is inside. */
  push?: V;
}

export interface Bumper {
  x: number;
  y: number;
  r: number;
}

/** A block (polygon relative to its center) that slides back and forth: offset = amp · sin(2πt/period + phase). */
export interface Slider {
  x: number;
  y: number;
  pts: V[];
  amp: V;
  period: number;
  phase: number;
}

/** Windmill: `arms` blades of length `len` turning at `speed` rad/s around (x, y) with a hub of radius `hub`. */
export interface Spinner {
  x: number;
  y: number;
  len: number;
  arms: number;
  speed: number;
  phase: number;
  hub: number;
}

/** One-way magic tunnel: entering (x, y) pops the ball out at (ox, oy) heading `dir`. */
export interface Tunnel {
  x: number;
  y: number;
  r: number;
  ox: number;
  oy: number;
  dir: V;
}

export type Gimmick = 'recta' | 'curva' | 'rebote' | 'arena' | 'agua' | 'molino' | 'paredes' | 'tunel' | 'castillo';

export interface HoleDef {
  name: string;
  emoji: string;
  /** One kid-friendly tip shown when the hole starts. */
  tip: string;
  gimmick: Gimmick;
  par: number;
  w: number;
  h: number;
  /** Playable felt polygons (their edges are walls). */
  areas: V[][];
  /** Solid obstacles inside the course (their edges are walls). */
  blocks: V[][];
  zones: Zone[];
  bumpers: Bumper[];
  sliders: Slider[];
  spinners: Spinner[];
  tunnels: Tunnel[];
  tee: V;
  cup: V;
  /** Where the caddie (Pandi) cheers from, outside the felt. */
  caddie: V;
  /** Purely visual wooden bridges over water. */
  bridges?: { x0: number; y0: number; x1: number; y1: number }[];
}

export const BALL_R = 2.5;
export const CUP_R = 4.4;
/** Slower than this over the cup → it drops in. Faster → lips out. */
export const CAPTURE_SPEED = 72;
export const MIN_SHOT = 18;
export const MAX_SHOT = 250;
export const MAX_SPEED = 280;
export const SUB = 4;
/** Strokes allowed per hole: par + EXTRA. If the ball is not in by then the hole scores par + EXTRA + 1. */
export const EXTRA = 4;
export const SPLASH_TIME = 0.8;
export const HOLED_TIME = 2.1;
const MAX_ROLL_TIME = 16;

const GRASS_A = 38;
const GRASS_B = 0.85;
const SAND_A = 230;
const SAND_B = 3.4;
const WALL_E = 0.78;
const BUMPER_E = 1.15;
const BUMPER_MIN_OUT = 75;
const BLADE_T = 1.7;
const CUP_PULL = 160;

export type GolfEvent =
  | { type: 'shoot'; power: number }
  | { type: 'wall'; x: number; y: number; speed: number }
  | { type: 'bumper'; x: number; y: number; i: number }
  | { type: 'blade'; x: number; y: number }
  | { type: 'slider'; x: number; y: number }
  | { type: 'sand'; x: number; y: number }
  | { type: 'splash'; x: number; y: number }
  | { type: 'lipout'; x: number; y: number }
  | { type: 'teleport'; fromX: number; fromY: number; x: number; y: number }
  | { type: 'oob'; x: number; y: number }
  | { type: 'stop'; x: number; y: number }
  | { type: 'sink'; player: number; hole: number; strokes: number; par: number }
  | { type: 'limit'; player: number; hole: number }
  | { type: 'turn'; player: number; hole: number }
  | { type: 'hole'; hole: number }
  | { type: 'done' };

export type Phase = 'aim' | 'roll' | 'splash' | 'holed' | 'done';

export interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface GolfState {
  course: HoleDef[];
  players: number;
  hole: number;
  player: number;
  /** cards[player][hole] = strokes recorded (-1 = not played yet). */
  cards: number[][];
  strokes: number;
  ball: Ball;
  /** Spot the last shot started from (water sends the ball back here). */
  lastX: number;
  lastY: number;
  phase: Phase;
  /** Simulation time (drives sliders and windmills, also while aiming). */
  t: number;
  /** Seconds in the current 'splash' / 'holed' phase. */
  timer: number;
  rollTime: number;
  slowTime: number;
  sunk: boolean;
  overCup: boolean;
  inSand: boolean;
  wallCd: number;
  tunnelCd: number;
  over: boolean;
  events: GolfEvent[];
}

/* ───────────────────────── course ───────────────────────── */

const v = (x: number, y: number): V => ({ x, y });
const rect = (x0: number, y0: number, x1: number, y1: number): V[] => [v(x0, y0), v(x1, y0), v(x1, y1), v(x0, y1)];
const norm = (x: number, y: number): V => {
  const d = Math.hypot(x, y) || 1;
  return { x: x / d, y: y / d };
};

/** Nine original holes, each with its own gimmick. */
export const COURSE: HoleDef[] = [
  {
    name: 'La Recta',
    emoji: '🌱',
    tip: 'Tira hacia atrás y suelta. ¡Derechito al hoyo!',
    gimmick: 'recta',
    par: 2,
    w: 104,
    h: 172,
    areas: [[v(38, 14), v(64, 14), v(74, 24), v(74, 150), v(64, 160), v(38, 160), v(28, 150), v(28, 24)]],
    blocks: [],
    zones: [],
    bumpers: [],
    sliders: [],
    spinners: [],
    tunnels: [],
    tee: v(51, 142),
    cup: v(51, 36),
    caddie: v(90, 128),
  },
  {
    name: 'La Curva',
    emoji: '↪️',
    tip: 'Rebota en la pared de la esquina para doblar.',
    gimmick: 'curva',
    par: 3,
    w: 150,
    h: 174,
    areas: [[v(16, 38), v(38, 14), v(134, 14), v(134, 56), v(58, 56), v(58, 160), v(16, 160)]],
    blocks: [],
    zones: [],
    bumpers: [],
    sliders: [],
    spinners: [],
    tunnels: [],
    tee: v(37, 142),
    cup: v(114, 35),
    caddie: v(102, 118),
  },
  {
    name: 'Rebotines',
    emoji: '🔴',
    tip: 'Los postes son de resorte: ¡la pelota sale volando!',
    gimmick: 'rebote',
    par: 3,
    w: 142,
    h: 184,
    areas: [[v(20, 34), v(42, 12), v(88, 12), v(110, 34), v(110, 170), v(20, 170)]],
    blocks: [],
    zones: [],
    bumpers: [
      { x: 44, y: 94, r: 6 },
      { x: 86, y: 94, r: 6 },
      { x: 65, y: 68, r: 6 },
      { x: 65, y: 122, r: 5 },
    ],
    sliders: [],
    spinners: [],
    tunnels: [],
    tee: v(65, 154),
    cup: v(65, 33),
    caddie: v(127, 142),
  },
  {
    name: 'La Playa',
    emoji: '🏖️',
    tip: 'En la arena la pelota se frena muchísimo.',
    gimmick: 'arena',
    par: 3,
    w: 142,
    h: 180,
    areas: [rect(18, 14, 112, 166)],
    blocks: [],
    zones: [
      { kind: 'sand', pts: [v(18, 84), v(42, 76), v(70, 80), v(86, 90), v(80, 104), v(56, 110), v(30, 108), v(18, 102)] },
      { kind: 'sand', pts: [v(26, 34), v(40, 24), v(56, 30), v(58, 44), v(44, 52), v(28, 48)] },
      { kind: 'sand', pts: [v(90, 132), v(104, 126), v(112, 130), v(112, 150), v(98, 152)] },
    ],
    bumpers: [],
    sliders: [],
    spinners: [],
    tunnels: [],
    tee: v(40, 150),
    cup: v(82, 36),
    caddie: v(128, 120),
  },
  {
    name: 'La Laguna',
    emoji: '🦆',
    tip: 'Cruza por el puente. ¡Si cae al agua vuelve atrás y suma un golpe!',
    gimmick: 'agua',
    par: 3,
    w: 142,
    h: 180,
    areas: [rect(18, 14, 112, 166)],
    blocks: [],
    zones: [
      { kind: 'water', pts: [v(18, 80), v(36, 74), v(55, 78), v(55, 104), v(36, 109), v(18, 103)] },
      { kind: 'water', pts: [v(75, 78), v(93, 72), v(112, 78), v(112, 102), v(94, 108), v(75, 104)] },
    ],
    bumpers: [],
    sliders: [],
    spinners: [],
    tunnels: [],
    tee: v(40, 150),
    cup: v(90, 36),
    caddie: v(128, 46),
    bridges: [{ x0: 55, y0: 71, x1: 75, y1: 111 }],
  },
  {
    name: 'El Molino',
    emoji: '🌬️',
    tip: 'Espera el momento justo para pasar entre las aspas.',
    gimmick: 'molino',
    par: 3,
    w: 132,
    h: 190,
    areas: [rect(22, 14, 98, 176)],
    blocks: [
      [v(22, 84), v(44, 92), v(44, 100), v(22, 108)],
      [v(98, 84), v(98, 108), v(76, 100), v(76, 92)],
    ],
    zones: [],
    bumpers: [],
    sliders: [],
    spinners: [{ x: 60, y: 96, len: 17, arms: 4, speed: 1.3, phase: 0.4, hub: 3.4 }],
    tunnels: [],
    tee: v(60, 160),
    cup: v(60, 34),
    caddie: v(115, 150),
  },
  {
    name: 'Paredes Locas',
    emoji: '🧱',
    tip: 'Las paredes se mueven de lado a lado. ¡Mira y tira!',
    gimmick: 'paredes',
    par: 3,
    w: 142,
    h: 190,
    areas: [rect(18, 14, 112, 176)],
    blocks: [],
    zones: [],
    bumpers: [],
    sliders: [
      { x: 65, y: 74, pts: rect(-14, -4, 14, 4), amp: v(26, 0), period: 3.4, phase: 0 },
      { x: 65, y: 124, pts: rect(-12, -4, 12, 4), amp: v(-28, 0), period: 2.6, phase: 1.3 },
    ],
    spinners: [],
    tunnels: [],
    tee: v(65, 162),
    cup: v(65, 34),
    caddie: v(128, 150),
  },
  {
    name: 'Lomas y Túnel',
    emoji: '🌀',
    tip: 'Las flechas son lomas que empujan la pelota. ¡Entra al túnel mágico!',
    gimmick: 'tunel',
    par: 3,
    w: 150,
    h: 186,
    areas: [rect(16, 114, 134, 172), rect(16, 14, 134, 82)],
    blocks: [],
    zones: [
      { kind: 'slope', pts: rect(54, 114, 92, 172), push: v(0, -58) },
      { kind: 'slope', pts: rect(58, 14, 94, 82), push: v(0, 52) },
    ],
    bumpers: [],
    sliders: [],
    spinners: [],
    tunnels: [{ x: 121, y: 143, r: 6, ox: 28, oy: 64, dir: norm(1, -0.35) }],
    tee: v(32, 143),
    cup: v(115, 34),
    caddie: v(74, 98),
  },
  {
    name: 'El Castillo',
    emoji: '🏰',
    tip: 'Cruza el puente del foso y pasa la reja del castillo.',
    gimmick: 'castillo',
    par: 4,
    w: 164,
    h: 206,
    areas: [[v(16, 32), v(34, 12), v(116, 12), v(134, 32), v(134, 192), v(16, 192)]],
    blocks: [rect(16, 56, 56, 68), rect(94, 56, 134, 68)],
    zones: [
      { kind: 'water', pts: [v(16, 96), v(40, 92), v(64, 95), v(64, 113), v(40, 116), v(16, 114)] },
      { kind: 'water', pts: [v(86, 95), v(110, 92), v(134, 96), v(134, 114), v(110, 116), v(86, 113)] },
    ],
    bumpers: [
      { x: 42, y: 150, r: 6 },
      { x: 108, y: 150, r: 6 },
      { x: 75, y: 138, r: 5 },
    ],
    sliders: [{ x: 75, y: 62, pts: rect(-7, -3.5, 7, 3.5), amp: v(12, 0), period: 2.4, phase: 0 }],
    spinners: [],
    tunnels: [],
    tee: v(75, 178),
    cup: v(75, 32),
    caddie: v(150, 172),
    bridges: [{ x0: 64, y0: 89, x1: 86, y1: 119 }],
  },
];

/* ───────────────────────── geometry ───────────────────────── */

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
}

const segCache = new WeakMap<HoleDef, Seg[]>();

function polySegs(pts: V[], out: Seg[]) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push({ ax: a.x, ay: a.y, bx: b.x, by: b.y });
  }
}

export function staticSegs(h: HoleDef): Seg[] {
  let s = segCache.get(h);
  if (!s) {
    s = [];
    for (const a of h.areas) polySegs(a, s);
    for (const b of h.blocks) polySegs(b, s);
    segCache.set(h, s);
  }
  return s;
}

export function pointInPoly(x: number, y: number, pts: V[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i];
    const b = pts[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Inside the felt and not inside a solid block. */
export function onCourse(h: HoleDef, x: number, y: number): boolean {
  if (!h.areas.some((a) => pointInPoly(x, y, a))) return false;
  return !h.blocks.some((b) => pointInPoly(x, y, b));
}

/** Slider offset and velocity at time t. */
export function sliderAt(sl: Slider, t: number): { dx: number; dy: number; vx: number; vy: number } {
  const w = (Math.PI * 2) / sl.period;
  const s = Math.sin(w * t + sl.phase);
  const c = Math.cos(w * t + sl.phase) * w;
  return { dx: sl.amp.x * s, dy: sl.amp.y * s, vx: sl.amp.x * c, vy: sl.amp.y * c };
}

export const spinnerAngle = (sp: Spinner, t: number) => sp.phase + sp.speed * t;

/** Closest point on segment ab to p. */
function closest(px: number, py: number, ax: number, ay: number, bx: number, by: number): V {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  let u = l2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0;
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  return { x: ax + dx * u, y: ay + dy * u };
}

/**
 * Pushes the ball out of segment ab (thickness `th`) and reflects its velocity relative to the
 * wall's velocity (wvx, wvy). Returns the normal impact speed (0 when there is no contact).
 */
function collideSeg(b: Ball, ax: number, ay: number, bx: number, by: number, th: number, e: number, wvx = 0, wvy = 0): number {
  const c = closest(b.x, b.y, ax, ay, bx, by);
  let nx = b.x - c.x;
  let ny = b.y - c.y;
  const min = BALL_R + th;
  const d2 = nx * nx + ny * ny;
  if (d2 >= min * min) return 0;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    // dead center on the line: push along the segment's normal, against the motion
    const n = norm(-(by - ay), bx - ax);
    const s = n.x * b.vx + n.y * b.vy > 0 ? -1 : 1;
    nx = n.x * s;
    ny = n.y * s;
    d = 1;
  } else {
    nx /= d;
    ny /= d;
  }
  b.x = c.x + nx * min;
  b.y = c.y + ny * min;
  const rx = b.vx - wvx;
  const ry = b.vy - wvy;
  const vn = rx * nx + ry * ny;
  if (vn >= 0) return 0;
  const tx = rx - vn * nx;
  const ty = ry - vn * ny;
  b.vx = tx * 0.97 - vn * e * nx + wvx;
  b.vy = ty * 0.97 - vn * e * ny + wvy;
  return -vn;
}

/* ───────────────────────── state ───────────────────────── */

export function initGolf(players: number, course: HoleDef[] = COURSE): GolfState {
  const n = Math.max(1, Math.min(4, players | 0));
  const tee = course[0].tee;
  return {
    course,
    players: n,
    hole: 0,
    player: 0,
    cards: Array.from({ length: n }, () => course.map(() => -1)),
    strokes: 0,
    ball: { x: tee.x, y: tee.y, vx: 0, vy: 0 },
    lastX: tee.x,
    lastY: tee.y,
    phase: 'aim',
    t: 0,
    timer: 0,
    rollTime: 0,
    slowTime: 0,
    sunk: false,
    overCup: false,
    inSand: false,
    wallCd: 0,
    tunnelCd: 0,
    over: false,
    events: [],
  };
}

/** Copy for look-ahead (tests / solvers). The course is shared. */
export function cloneGolf(s: GolfState): GolfState {
  return { ...s, ball: { ...s.ball }, cards: s.cards.map((c) => c.slice()), events: [] };
}

export const currentHole = (s: GolfState) => s.course[Math.min(s.hole, s.course.length - 1)];
export const strokeLimit = (h: HoleDef) => h.par + EXTRA;
export const coursePar = (course: HoleDef[] = COURSE) => course.reduce((a, h) => a + h.par, 0);

/** Shot speed for a power in [0, 1]. */
export const shotSpeed = (power: number) => MIN_SHOT + Math.max(0, Math.min(1, power)) * (MAX_SHOT - MIN_SHOT);

/** Hits the ball. `angle` in radians (0 = right, π/2 = down), `power` 0–1. Returns false if not allowed now. */
export function shoot(s: GolfState, angle: number, power: number): boolean {
  if (s.phase !== 'aim' || s.over || !Number.isFinite(angle) || !Number.isFinite(power)) return false;
  const sp = shotSpeed(power);
  s.ball.vx = Math.cos(angle) * sp;
  s.ball.vy = Math.sin(angle) * sp;
  s.lastX = s.ball.x;
  s.lastY = s.ball.y;
  s.strokes++;
  s.phase = 'roll';
  s.rollTime = 0;
  s.slowTime = 0;
  s.overCup = false;
  s.events.push({ type: 'shoot', power });
  return true;
}

function endHole(s: GolfState, sunk: boolean) {
  const h = currentHole(s);
  const rec = sunk ? s.strokes : strokeLimit(h) + 1;
  s.cards[s.player][s.hole] = rec;
  s.phase = 'holed';
  s.sunk = sunk;
  s.timer = 0;
  s.ball.vx = 0;
  s.ball.vy = 0;
  s.events.push(sunk ? { type: 'sink', player: s.player, hole: s.hole, strokes: s.strokes, par: h.par } : { type: 'limit', player: s.player, hole: s.hole });
}

function settle(s: GolfState) {
  const b = s.ball;
  b.vx = 0;
  b.vy = 0;
  s.phase = 'aim';
  s.events.push({ type: 'stop', x: b.x, y: b.y });
  if (s.strokes >= strokeLimit(currentHole(s))) endHole(s, false);
}

/** After 'holed': next kid on the same hole (turnos) or the next hole. */
export function nextTurn(s: GolfState) {
  if (s.phase !== 'holed') return;
  if (s.player < s.players - 1) s.player++;
  else {
    s.player = 0;
    s.hole++;
  }
  if (s.hole >= s.course.length) {
    s.hole = s.course.length - 1;
    s.phase = 'done';
    s.over = true;
    s.events.push({ type: 'done' });
    return;
  }
  const tee = currentHole(s).tee;
  s.ball = { x: tee.x, y: tee.y, vx: 0, vy: 0 };
  s.lastX = tee.x;
  s.lastY = tee.y;
  s.strokes = 0;
  s.phase = 'aim';
  s.sunk = false;
  s.overCup = false;
  s.inSand = false;
  s.timer = 0;
  if (s.player === 0) s.events.push({ type: 'hole', hole: s.hole });
  s.events.push({ type: 'turn', player: s.player, hole: s.hole });
}

/* ───────────────────────── simulation ───────────────────────── */

function collideMovers(s: GolfState, h: HoleDef): boolean {
  const b = s.ball;
  let hit = false;
  for (const sl of h.sliders) {
    const m = sliderAt(sl, s.t);
    const ox = sl.x + m.dx;
    const oy = sl.y + m.dy;
    for (let i = 0; i < sl.pts.length; i++) {
      const p = sl.pts[i];
      const q = sl.pts[(i + 1) % sl.pts.length];
      const imp = collideSeg(b, ox + p.x, oy + p.y, ox + q.x, oy + q.y, 0, WALL_E, m.vx, m.vy);
      if (imp > 0) hit = true;
      if (imp > 18 && s.wallCd <= 0) {
        s.wallCd = 0.08;
        s.events.push({ type: 'slider', x: b.x, y: b.y });
      }
    }
  }
  for (const sp of h.spinners) {
    const a0 = spinnerAngle(sp, s.t);
    for (let k = 0; k < sp.arms; k++) {
      const a = a0 + (k * Math.PI * 2) / sp.arms;
      const ex = sp.x + Math.cos(a) * sp.len;
      const ey = sp.y + Math.sin(a) * sp.len;
      // wall velocity at the contact point: ω × r
      const c = closest(b.x, b.y, sp.x, sp.y, ex, ey);
      const wvx = -sp.speed * (c.y - sp.y);
      const wvy = sp.speed * (c.x - sp.x);
      const imp = collideSeg(b, sp.x, sp.y, ex, ey, BLADE_T, 0.7, wvx, wvy);
      if (imp > 0) hit = true;
      if (imp > 15 && s.wallCd <= 0) {
        s.wallCd = 0.08;
        s.events.push({ type: 'blade', x: b.x, y: b.y });
      }
    }
    // hub
    const dx = b.x - sp.x;
    const dy = b.y - sp.y;
    const d = Math.hypot(dx, dy);
    const min = BALL_R + sp.hub;
    if (d < min && d > 1e-6) {
      const nx = dx / d;
      const ny = dy / d;
      b.x = sp.x + nx * min;
      b.y = sp.y + ny * min;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) {
        b.vx -= 1.6 * vn * nx;
        b.vy -= 1.6 * vn * ny;
      }
      hit = true;
    }
  }
  return hit;
}

function substep(s: GolfState, h: HoleDef, dt: number) {
  s.t += dt;
  if (s.wallCd > 0) s.wallCd -= dt;
  if (s.tunnelCd > 0) s.tunnelCd -= dt;
  const b = s.ball;

  if (s.phase === 'aim') {
    // a slider or a windmill blade can nudge a ball at rest
    if (!h.sliders.length && !h.spinners.length) return;
    collideMovers(s, h);
    if (Math.hypot(b.vx, b.vy) > 1) {
      s.phase = 'roll';
      s.rollTime = 0;
      s.slowTime = 0;
      s.overCup = false;
    } else {
      b.vx = 0;
      b.vy = 0;
      return;
    }
  }

  s.rollTime += dt;

  // zones under the ball
  let sand = false;
  let onSlope = false;
  for (const z of h.zones) {
    if (!pointInPoly(b.x, b.y, z.pts)) continue;
    if (z.kind === 'water') {
      s.phase = 'splash';
      s.timer = 0;
      s.events.push({ type: 'splash', x: b.x, y: b.y });
      b.vx = 0;
      b.vy = 0;
      return;
    }
    if (z.kind === 'sand') sand = true;
    if (z.kind === 'slope' && z.push) {
      onSlope = true;
      b.vx += z.push.x * dt;
      b.vy += z.push.y * dt;
    }
  }
  if (sand && !s.inSand) s.events.push({ type: 'sand', x: b.x, y: b.y });
  s.inSand = sand;

  // rolling friction: dv/dt = −(A + B·v)
  let sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const A = sand ? SAND_A : GRASS_A;
    const B = sand ? SAND_B : GRASS_B;
    const ns = Math.max(0, sp - (A + B * sp) * dt);
    const k = Math.min(ns, MAX_SPEED) / sp;
    b.vx *= k;
    b.vy *= k;
  }

  b.x += b.vx * dt;
  b.y += b.vy * dt;

  // static walls
  for (const sg of staticSegs(h)) {
    const imp = collideSeg(b, sg.ax, sg.ay, sg.bx, sg.by, 0, WALL_E);
    if (imp > 20 && s.wallCd <= 0) {
      s.wallCd = 0.06;
      s.events.push({ type: 'wall', x: b.x, y: b.y, speed: imp });
    }
  }
  // bumpers (springy)
  for (let i = 0; i < h.bumpers.length; i++) {
    const bp = h.bumpers[i];
    const dx = b.x - bp.x;
    const dy = b.y - bp.y;
    const d = Math.hypot(dx, dy);
    const min = BALL_R + bp.r;
    if (d >= min || d < 1e-6) continue;
    const nx = dx / d;
    const ny = dy / d;
    b.x = bp.x + nx * min;
    b.y = bp.y + ny * min;
    const vn = b.vx * nx + b.vy * ny;
    if (vn < 0) {
      const out = Math.max(-vn * BUMPER_E, BUMPER_MIN_OUT);
      b.vx += nx * (out - vn);
      b.vy += ny * (out - vn);
      s.events.push({ type: 'bumper', x: bp.x, y: bp.y, i });
    }
  }
  collideMovers(s, h);

  sp = Math.hypot(b.vx, b.vy);
  if (sp > MAX_SPEED) {
    b.vx *= MAX_SPEED / sp;
    b.vy *= MAX_SPEED / sp;
    sp = MAX_SPEED;
  }

  // the cup: slow balls drop in, fast ones lip out
  const cdx = h.cup.x - b.x;
  const cdy = h.cup.y - b.y;
  const cd = Math.hypot(cdx, cdy);
  if (cd < CUP_R) {
    if (sp < CAPTURE_SPEED) {
      b.x = h.cup.x;
      b.y = h.cup.y;
      endHole(s, true);
      return;
    }
    if (!s.overCup) {
      s.overCup = true;
      // deflect away from the center and lose some speed
      const side = b.vx * cdy - b.vy * cdx >= 0 ? -1 : 1;
      const a = 0.45 * side;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const nvx = (b.vx * ca - b.vy * sa) * 0.72;
      const nvy = (b.vx * sa + b.vy * ca) * 0.72;
      b.vx = nvx;
      b.vy = nvy;
      s.events.push({ type: 'lipout', x: b.x, y: b.y });
    }
    if (cd > 1e-6) {
      b.vx += (cdx / cd) * CUP_PULL * dt;
      b.vy += (cdy / cd) * CUP_PULL * dt;
    }
  } else if (cd > CUP_R + 1.5) s.overCup = false;

  // magic tunnels
  if (s.tunnelCd <= 0) {
    for (const tn of h.tunnels) {
      if (Math.hypot(b.x - tn.x, b.y - tn.y) < tn.r - 1) {
        const speed = Math.max(45, Math.hypot(b.vx, b.vy));
        s.events.push({ type: 'teleport', fromX: tn.x, fromY: tn.y, x: tn.ox, y: tn.oy });
        b.x = tn.ox;
        b.y = tn.oy;
        b.vx = tn.dir.x * speed;
        b.vy = tn.dir.y * speed;
        s.tunnelCd = 0.4;
        break;
      }
    }
  }

  // safety: squeezed through a wall → back to the last spot, no penalty
  if (!onCourse(h, b.x, b.y) || !Number.isFinite(b.x) || !Number.isFinite(b.y)) {
    s.events.push({ type: 'oob', x: b.x, y: b.y });
    b.x = s.lastX;
    b.y = s.lastY;
    b.vx = 0;
    b.vy = 0;
    settle(s);
    return;
  }

  // stop
  sp = Math.hypot(b.vx, b.vy);
  if (sp < 2.2) {
    if (!onSlope) {
      settle(s);
      return;
    }
    s.slowTime += dt;
    if (s.slowTime > 0.45) {
      settle(s);
      return;
    }
  } else if (sp > 6) s.slowTime = 0;
  if (s.rollTime > MAX_ROLL_TIME) settle(s);
}

/** Advances the simulation by `dt` seconds (call with a fixed 1/60). */
export function step(s: GolfState, dt: number) {
  if (s.phase === 'done') return;
  if (s.phase === 'holed') {
    s.t += dt;
    s.timer += dt;
    return;
  }
  if (s.phase === 'splash') {
    s.t += dt;
    s.timer += dt;
    if (s.timer >= SPLASH_TIME) {
      s.ball = { x: s.lastX, y: s.lastY, vx: 0, vy: 0 };
      s.strokes++;
      s.phase = 'aim';
      s.timer = 0;
      s.inSand = false;
      if (s.strokes >= strokeLimit(currentHole(s))) endHole(s, false);
    }
    return;
  }
  const h = currentHole(s);
  const sub = dt / SUB;
  for (let i = 0; i < SUB; i++) {
    substep(s, h, sub);
    if (s.phase !== 'roll' && s.phase !== 'aim') {
      // finish the frame's clock so movers stay in sync
      s.t += sub * (SUB - 1 - i);
      break;
    }
  }
}

/* ───────────────────────── scoring ───────────────────────── */

export function totals(s: GolfState): number[] {
  return s.cards.map((c) => c.reduce((a, x) => a + (x > 0 ? x : 0), 0));
}

/** Par of the holes a player has finished (for "+3 vs par" mid-game). */
export function playedPar(s: GolfState, player: number): number {
  return s.cards[player].reduce((a, x, i) => a + (x > 0 ? s.course[i].par : 0), 0);
}

/** Player indices from 1st place (fewest strokes; ties → more holes-in-one, then seat order). */
export function ranking(s: GolfState): number[] {
  const t = totals(s);
  const aces = s.cards.map((c) => c.filter((x) => x === 1).length);
  return t.map((_, i) => i).sort((a, b) => t[a] - t[b] || aces[b] - aces[a] || a - b);
}

/**
 * Arcade score (higher is better): 10 points per stroke under "par + 20" for the whole course.
 * Total par is 27, so playing the course at par scores 200 and every saved stroke adds 10.
 */
export function golfScore(strokes: number, par = coursePar()): number {
  return Math.max(0, (par + 20 - strokes) * 10);
}

/** 3★ at par or better, 2★ up to +6, 1★ up to +14. */
export function golfStars(strokes: number, par = coursePar()): number {
  const d = strokes - par;
  return d <= 0 ? 3 : d <= 6 ? 2 : d <= 14 ? 1 : 0;
}

/** Kid words for a hole result. */
export function holeWord(strokes: number, par: number): { text: string; emoji: string; good: boolean } {
  if (strokes > par + EXTRA) return { text: 'Se acabaron los golpes', emoji: '🙈', good: false };
  if (strokes === 1) return { text: '¡Hoyo en uno!', emoji: '🏆', good: true };
  const d = strokes - par;
  if (d <= -2) return { text: '¡Águila!', emoji: '🦅', good: true };
  if (d === -1) return { text: '¡Pajarito! (1 menos)', emoji: '🐦', good: true };
  if (d === 0) return { text: '¡Justo el par!', emoji: '👌', good: true };
  if (d === 1) return { text: 'Uno más que el par', emoji: '🙂', good: false };
  if (d === 2) return { text: 'Dos más que el par', emoji: '💪', good: false };
  return { text: `${d} más que el par`, emoji: '🌱', good: false };
}
