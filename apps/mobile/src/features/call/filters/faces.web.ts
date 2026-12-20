/**
 * Procedural face filters (Canvas 2D). Everything is original art: paths, gradients and emoji glyphs
 * positioned with MediaPipe face landmarks. Drawing happens in a "head frame": origin at an anchor
 * point, x along the eye line (rotated by head roll), unit `u` = face width in pixels.
 */
import type { FaceFilterId } from './catalog';
import type { Landmark } from './mediapipe.web';

export interface Pt {
  x: number;
  y: number;
}

export interface FacePose {
  roll: number;
  /** Face width (px). */
  w: number;
  top: Pt;
  chin: Pt;
  nose: Pt;
  eyeL: Pt;
  eyeR: Pt;
  eyeMid: Pt;
  eyeOuterL: Pt;
  eyeOuterR: Pt;
  mouth: Pt;
  lipTop: Pt;
  lipBottom: Pt;
  cheekL: Pt;
  cheekR: Pt;
  /** Mouth opening relative to face width (≈0 closed, ≈0.25 wide open). */
  open: number;
}

const INK = '#1E1B2E';
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

export function poseFromLandmarks(lm: Landmark[], W: number, H: number): FacePose {
  const P = (i: number): Pt => ({ x: lm[i].x * W, y: lm[i].y * H });
  const eyeL = mid(P(33), P(133));
  const eyeR = mid(P(362), P(263));
  const w = dist(P(234), P(454));
  return {
    roll: Math.atan2(eyeR.y - eyeL.y, eyeR.x - eyeL.x),
    w,
    top: P(10),
    chin: P(152),
    nose: P(1),
    eyeL,
    eyeR,
    eyeMid: mid(eyeL, eyeR),
    eyeOuterL: P(33),
    eyeOuterR: P(263),
    mouth: mid(P(13), P(14)),
    lipTop: P(13),
    lipBottom: P(14),
    cheekL: P(205),
    cheekR: P(425),
    open: dist(P(13), P(14)) / Math.max(1, w),
  };
}

/** Exponential smoothing between detections to avoid jitter. */
export function smoothPose(prev: FacePose | undefined, next: FacePose, k = 0.55): FacePose {
  if (!prev || Math.abs(prev.w - next.w) > next.w * 0.5 || dist(prev.nose, next.nose) > next.w) return next;
  const lp = (a: Pt, b: Pt): Pt => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const out = { ...next } as FacePose;
  for (const key of Object.keys(next) as (keyof FacePose)[]) {
    const a = prev[key];
    const b = next[key];
    if (typeof a === 'number' && typeof b === 'number') (out[key] as number) = a + (b - a) * k;
    else (out[key] as Pt) = lp(a as Pt, b as Pt);
  }
  return out;
}

// ───────────────────────── drawing helpers ─────────────────────────

type Ctx = CanvasRenderingContext2D;

const glyphCache = new Map<string, HTMLCanvasElement>();
/** Emoji rendered once to an offscreen canvas, then blitted (much faster than fillText every frame). */
function glyphCanvas(e: string): HTMLCanvasElement {
  let c = glyphCache.get(e);
  if (!c) {
    c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.font = '104px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(e, 64, 70);
    glyphCache.set(e, c);
  }
  return c;
}

export function glyph(ctx: Ctx, e: string, x: number, y: number, size: number, rot = 0, alpha = 1) {
  if (size <= 1) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.drawImage(glyphCanvas(e), -size / 2, -size / 2, size, size);
  ctx.restore();
}

function head(ctx: Ctx, f: FacePose, at: Pt, draw: (u: number) => void) {
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.rotate(f.roll);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(2, f.w * 0.014);
  ctx.strokeStyle = INK;
  draw(f.w);
  ctx.restore();
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot: number, fill: string | CanvasGradient, stroke = true) {
  ctx.beginPath();
  ctx.ellipse(x, y, Math.max(0.5, rx), Math.max(0.5, ry), rot, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

function poly(ctx: Ctx, pts: [number, number][], fill: string | CanvasGradient, stroke = true) {
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) ctx.stroke();
}

/** Position of point `p` in the head frame anchored at `o`. */
function local(f: FacePose, o: Pt, p: Pt): Pt {
  const dx = p.x - o.x;
  const dy = p.y - o.y;
  const c = Math.cos(-f.roll);
  const s = Math.sin(-f.roll);
  return { x: dx * c - dy * s, y: dx * s + dy * c };
}

function blackNose(ctx: Ctx, f: FacePose, rx = 0.11, ry = 0.075) {
  head(ctx, f, f.nose, (u) => {
    ellipse(ctx, 0, -u * 0.01, u * rx, u * ry, 0, INK, false);
    ellipse(ctx, -u * rx * 0.35, -u * ry * 0.45, u * rx * 0.28, u * ry * 0.22, -0.3, 'rgba(255,255,255,0.7)', false);
  });
}

function triEar(ctx: Ctx, u: number, side: 1 | -1, x: number, size: number, outer: string, inner: string, tilt = 0.25, wiggle = 0) {
  ctx.save();
  ctx.translate(side * x * u, -0.02 * u);
  ctx.rotate(side * (tilt + wiggle));
  const s = size * u;
  poly(ctx, [[-s * 0.5, 0], [0, -s * 1.05], [s * 0.5, 0]], outer);
  poly(ctx, [[-s * 0.28, -s * 0.06], [0, -s * 0.75], [s * 0.28, -s * 0.06]], inner, false);
  ctx.restore();
}

function whiskers(ctx: Ctx, f: FacePose, color = INK) {
  head(ctx, f, f.nose, (u) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1.5, u * 0.008);
    for (const side of [-1, 1])
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(side * u * 0.13, u * (0.04 + k * 0.035));
        ctx.lineTo(side * u * 0.5, u * (-0.03 + k * 0.07));
        ctx.stroke();
      }
  });
}

function blush(ctx: Ctx, f: FacePose, alpha = 0.55) {
  for (const p of [f.cheekL, f.cheekR]) {
    const r = f.w * 0.14;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
    g.addColorStop(0, `rgba(255,105,150,${alpha})`);
    g.addColorStop(1, 'rgba(255,105,150,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function antenna(ctx: Ctx, f: FacePose, t: number, ball: string, stalk: string) {
  head(ctx, f, f.top, (u) => {
    for (const side of [-1, 1]) {
      const sway = Math.sin(t * 4 + side) * 0.06 * u;
      const tip = { x: side * 0.3 * u + sway, y: -0.5 * u };
      ctx.strokeStyle = stalk;
      ctx.lineWidth = u * 0.025;
      ctx.beginPath();
      ctx.moveTo(side * 0.14 * u, 0);
      ctx.quadraticCurveTo(side * 0.16 * u, -0.3 * u, tip.x, tip.y);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2, u * 0.012);
      ellipse(ctx, tip.x, tip.y, u * 0.07, u * 0.07, 0, ball);
    }
  });
}

function rainbowGradient(ctx: Ctx, x0: number, y0: number, x1: number, y1: number) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  ['#FF4D6D', '#FF9F1C', '#FFE066', '#2EC4A6', '#4DA8FF', '#7C5CFF'].forEach((c, i) => g.addColorStop(i / 5, c));
  return g;
}

function orbit(ctx: Ctx, f: FacePose, t: number, emojis: string[], r: number, size: number, speed = 1, flat = 0.45, centerY = -0.15) {
  head(ctx, f, f.eyeMid, (u) => {
    emojis.forEach((e, i) => {
      const a = t * speed + (i / emojis.length) * Math.PI * 2;
      const tw = 0.6 + 0.4 * Math.sin(t * 5 + i * 1.7);
      glyph(ctx, e, Math.cos(a) * r * u, centerY * u + Math.sin(a) * r * u * flat, size * u * tw, 0, tw);
    });
  });
}

// ───────────────────────── the filters ─────────────────────────

type Draw = (ctx: Ctx, f: FacePose, t: number) => void;

export const FACE_DRAW: Record<Exclude<FaceFilterId, 'none'>, Draw> = {
  perrito(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) {
        const wig = Math.sin(t * 5 + side) * 0.07;
        ellipse(ctx, side * 0.5 * u, 0.2 * u, 0.17 * u, 0.38 * u, side * (0.35 + wig), '#8B5A2B');
        ellipse(ctx, side * 0.5 * u, 0.24 * u, 0.09 * u, 0.26 * u, side * (0.35 + wig), '#5E3A1A', false);
      }
    });
    blackNose(ctx, f, 0.12, 0.08);
    if (f.open > 0.06)
      head(ctx, f, f.lipBottom, (u) => {
        const len = Math.min(0.32, (f.open - 0.05) * 1.6) * u + Math.sin(t * 10) * 0.01 * u;
        ctx.beginPath();
        ctx.moveTo(-0.08 * u, -0.02 * u);
        ctx.lineTo(-0.08 * u, len);
        ctx.arc(0, len, 0.08 * u, Math.PI, 0, true);
        ctx.lineTo(0.08 * u, -0.02 * u);
        ctx.closePath();
        ctx.fillStyle = '#FF6F91';
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(0, len * 0.8);
        ctx.strokeStyle = '#D94B70';
        ctx.stroke();
      });
  },
  gatito(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      triEar(ctx, u, -1, 0.32, 0.32, '#F4A261', '#FFB3C7', 0.3, Math.sin(t * 3) * 0.03);
      triEar(ctx, u, 1, 0.32, 0.32, '#F4A261', '#FFB3C7', 0.3, Math.sin(t * 3 + 1) * 0.03);
    });
    whiskers(ctx, f);
    head(ctx, f, f.nose, (u) => poly(ctx, [[-0.05 * u, -0.03 * u], [0.05 * u, -0.03 * u], [0, 0.03 * u]], '#FF8FAB'));
  },
  conejito(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) {
        const wig = Math.sin(t * 2.5 + side * 0.8) * 0.08;
        ctx.save();
        ctx.translate(side * 0.2 * u, 0);
        ctx.rotate(side * (0.12 + wig));
        ellipse(ctx, 0, -0.42 * u, 0.11 * u, 0.42 * u, 0, '#FFFFFF');
        ellipse(ctx, 0, -0.42 * u, 0.055 * u, 0.32 * u, 0, '#FFB3C7', false);
        ctx.restore();
      }
    });
    head(ctx, f, f.nose, (u) => ellipse(ctx, 0, 0, 0.055 * u, 0.04 * u, 0, '#FF8FAB'));
    if (f.open > 0.04)
      head(ctx, f, f.lipTop, (u) => {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(-0.05 * u, 0, 0.048 * u, 0.07 * u);
        ctx.strokeRect(-0.05 * u, 0, 0.048 * u, 0.07 * u);
        ctx.fillRect(0.002 * u, 0, 0.048 * u, 0.07 * u);
        ctx.strokeRect(0.002 * u, 0, 0.048 * u, 0.07 * u);
      });
  },
  osito(ctx, f) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) {
        ellipse(ctx, side * 0.42 * u, -0.02 * u, 0.17 * u, 0.17 * u, 0, '#9C6B3E');
        ellipse(ctx, side * 0.42 * u, -0.02 * u, 0.09 * u, 0.09 * u, 0, '#E8C39E', false);
      }
    });
    head(ctx, f, f.nose, (u) => ellipse(ctx, 0, 0.04 * u, 0.19 * u, 0.13 * u, 0, 'rgba(232,195,158,0.85)'));
    blackNose(ctx, f, 0.08, 0.055);
  },
  panda(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) ellipse(ctx, side * 0.42 * u, -0.02 * u + Math.sin(t * 3 + side) * 0.01 * u, 0.16 * u, 0.16 * u, 0, INK);
    });
    for (const [p, side] of [[f.eyeL, -1], [f.eyeR, 1]] as const)
      head(ctx, f, p, (u) => ellipse(ctx, side * 0.01 * u, 0.01 * u, 0.15 * u, 0.11 * u, side * -0.5, 'rgba(30,27,46,0.78)', false));
    blackNose(ctx, f, 0.1, 0.07);
  },
  zorrito(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1] as const) {
        ctx.save();
        ctx.translate(side * 0.34 * u, -0.02 * u);
        ctx.rotate(side * (0.3 + Math.sin(t * 4 + side) * 0.04));
        const s = 0.4 * u;
        poly(ctx, [[-s * 0.45, 0], [0, -s * 1.1], [s * 0.45, 0]], '#FF7A2F');
        poly(ctx, [[-s * 0.22, -s * 0.05], [0, -s * 0.75], [s * 0.22, -s * 0.05]], '#FFF4E6', false);
        poly(ctx, [[-s * 0.12, -s * 0.8], [0, -s * 1.1], [s * 0.12, -s * 0.8]], INK, false);
        ctx.restore();
      }
    });
    whiskers(ctx, f, '#5E3A1A');
    blackNose(ctx, f, 0.09, 0.06);
  },
  ranita(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) {
        const x = side * 0.25 * u;
        ellipse(ctx, x, -0.05 * u, 0.19 * u, 0.17 * u, 0, '#5CC85C');
        ellipse(ctx, x, -0.07 * u, 0.12 * u, 0.11 * u, 0, '#FFFFFF');
        const blink = Math.sin(t * 1.3) > 0.97 ? 0.15 : 1;
        ellipse(ctx, x + Math.sin(t) * 0.02 * u, -0.06 * u, 0.06 * u, 0.065 * u * blink, 0, INK, false);
      }
    });
    blush(ctx, f, 0.45);
  },
  unicornio(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1] as const) triEar(ctx, u, side, 0.3, 0.22, '#FFFFFF', '#FFB3C7', 0.35);
      ctx.save();
      ctx.translate(0, -0.02 * u);
      poly(ctx, [[-0.09 * u, 0], [0, -0.62 * u], [0.09 * u, 0]], rainbowGradient(ctx, 0, 0, 0, -0.62 * u));
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      for (let k = 1; k < 5; k++) {
        const y = -k * 0.12 * u;
        const hw = 0.09 * u * (1 - k / 5.2);
        ctx.beginPath();
        ctx.moveTo(-hw, y + 0.03 * u);
        ctx.lineTo(hw, y - 0.02 * u);
        ctx.stroke();
      }
      ctx.restore();
    });
    orbit(ctx, f, t, ['✨', '💖', '✨', '⭐'], 0.7, 0.18, 1.2, 0.35, -0.75);
  },
  corona(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      const w = 0.45 * u;
      const h = 0.34 * u;
      const y0 = -0.02 * u;
      const g = ctx.createLinearGradient(0, y0 - h, 0, y0);
      g.addColorStop(0, '#FFE680');
      g.addColorStop(1, '#F2A900');
      poly(ctx, [[-w, y0], [-w, y0 - h * 0.6], [-w * 0.5, y0 - h * 0.25], [0, y0 - h], [w * 0.5, y0 - h * 0.25], [w, y0 - h * 0.6], [w, y0]], g);
      ['#F2384B', '#4DA8FF', '#2EC4A6'].forEach((c, i) => ellipse(ctx, (i - 1) * w * 0.55, y0 - h * 0.14, 0.04 * u, 0.04 * u, 0, c));
      const tw = 0.5 + 0.5 * Math.sin(t * 6);
      glyph(ctx, '✨', w * 0.8, y0 - h * 0.9, 0.12 * u * tw);
    });
  },
  flores(ctx, f, t) {
    const fl = ['🌸', '🌼', '🌺', '🌷', '🌸', '🌼', '🌺', '🌸', '🌼'];
    head(ctx, f, f.top, (u) => {
      fl.forEach((e, i) => {
        const a = Math.PI * (1.08 + (i / (fl.length - 1)) * 0.84);
        glyph(ctx, e, Math.cos(a) * 0.55 * u, 0.22 * u + Math.sin(a) * 0.42 * u, 0.2 * u, Math.sin(t * 2 + i) * 0.15);
      });
    });
  },
  'gafas-sol'(ctx, f) {
    head(ctx, f, f.eyeMid, (u) => {
      ctx.lineWidth = Math.max(2, u * 0.02);
      ctx.beginPath();
      ctx.moveTo(-0.08 * u, -0.03 * u);
      ctx.quadraticCurveTo(0, -0.07 * u, 0.08 * u, -0.03 * u);
      ctx.stroke();
      for (const side of [-1, 1]) {
        const g = ctx.createLinearGradient(side * 0.2 * u, -0.1 * u, side * 0.2 * u, 0.1 * u);
        g.addColorStop(0, '#3B3752');
        g.addColorStop(1, '#0D0B16');
        ctx.beginPath();
        ctx.roundRect(side * 0.21 * u - 0.15 * u, -0.1 * u, 0.3 * u, 0.2 * u, 0.07 * u);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.beginPath();
        ctx.moveTo(side * 0.21 * u - 0.09 * u, -0.05 * u);
        ctx.lineTo(side * 0.21 * u - 0.03 * u, -0.07 * u);
        ctx.stroke();
        ctx.strokeStyle = INK;
        ctx.beginPath();
        ctx.moveTo(side * 0.36 * u, -0.05 * u);
        ctx.lineTo(side * 0.5 * u, -0.06 * u);
        ctx.stroke();
      }
    });
  },
  'gafas-nerd'(ctx, f) {
    head(ctx, f, f.eyeMid, (u) => {
      ctx.lineWidth = Math.max(3, u * 0.035);
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(side * 0.2 * u, 0, 0.14 * u, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(200,230,255,0.18)';
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(-0.06 * u, -0.02 * u);
      ctx.lineTo(0.06 * u, -0.02 * u);
      ctx.stroke();
      ctx.lineWidth = Math.max(1.5, u * 0.01);
      ctx.fillStyle = '#FFF7EC';
      ctx.fillRect(-0.045 * u, -0.05 * u, 0.09 * u, 0.06 * u);
      ctx.strokeRect(-0.045 * u, -0.05 * u, 0.09 * u, 0.06 * u);
    });
  },
  'lentes-3d'(ctx, f) {
    head(ctx, f, f.eyeMid, (u) => {
      ctx.beginPath();
      ctx.roundRect(-0.48 * u, -0.12 * u, 0.96 * u, 0.24 * u, 0.04 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,40,60,0.6)';
      ctx.fillRect(-0.4 * u, -0.08 * u, 0.32 * u, 0.16 * u);
      ctx.fillStyle = 'rgba(0,200,255,0.6)';
      ctx.fillRect(0.08 * u, -0.08 * u, 0.32 * u, 0.16 * u);
    });
  },
  'ojos-corazon'(ctx, f, t) {
    const s = 1 + 0.12 * Math.sin(t * 8);
    for (const p of [f.eyeL, f.eyeR]) glyph(ctx, '❤️', p.x, p.y, f.w * 0.3 * s, f.roll);
  },
  'ojos-estrella'(ctx, f, t) {
    for (const [p, k] of [[f.eyeL, 1], [f.eyeR, -1]] as const) glyph(ctx, '⭐', p.x, p.y, f.w * 0.3, t * 2 * k);
  },
  'ojos-fuego'(ctx, f, t) {
    for (const [p, k] of [[f.eyeL, 0], [f.eyeR, 2]] as const) {
      const s = 1 + 0.15 * Math.sin(t * 14 + k);
      glyph(ctx, '🔥', p.x, p.y - f.w * 0.05, f.w * 0.3 * s, f.roll + Math.sin(t * 9 + k) * 0.08);
    }
  },
  bigote(ctx, f, t) {
    head(ctx, f, mid(f.nose, f.lipTop), (u) => {
      const wig = Math.sin(t * 3) * 0.01 * u;
      ctx.fillStyle = '#3A2414';
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(0, -0.01 * u);
        ctx.bezierCurveTo(side * 0.1 * u, -0.07 * u, side * 0.2 * u, -0.04 * u, side * 0.25 * u, -0.06 * u + wig);
        ctx.bezierCurveTo(side * 0.3 * u, -0.08 * u, side * 0.31 * u, -0.02 * u, side * 0.26 * u, 0.0 * u);
        ctx.bezierCurveTo(side * 0.18 * u, 0.04 * u, side * 0.08 * u, 0.03 * u, 0, 0.02 * u);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    });
  },
  payaso(ctx, f, t) {
    blush(ctx, f, 0.6);
    head(ctx, f, f.nose, (u) => {
      const r = 0.1 * u * (1 + 0.05 * Math.sin(t * 6));
      const g = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      g.addColorStop(0, '#FF8A8A');
      g.addColorStop(1, '#D90429');
      ellipse(ctx, 0, 0, r, r, 0, g);
    });
    head(ctx, f, f.top, (u) => {
      ['#FF4D6D', '#FFE066', '#2EC4A6', '#4DA8FF', '#7C5CFF', '#FF9F1C'].forEach((c, i) => {
        const a = Math.PI * (1.05 + i * 0.18);
        ellipse(ctx, Math.cos(a) * 0.5 * u, 0.15 * u + Math.sin(a) * 0.3 * u, 0.13 * u, 0.13 * u, 0, c);
      });
    });
  },
  pirata(ctx, f) {
    head(ctx, f, f.eyeL, (u) => {
      ctx.lineWidth = Math.max(2, u * 0.018);
      ctx.beginPath();
      ctx.moveTo(-0.45 * u, -0.05 * u);
      ctx.lineTo(0.6 * u, -0.38 * u);
      ctx.stroke();
      ellipse(ctx, 0, 0, 0.13 * u, 0.11 * u, 0, INK);
    });
    head(ctx, f, f.top, (u) => {
      ctx.beginPath();
      ctx.moveTo(-0.65 * u, 0.02 * u);
      ctx.quadraticCurveTo(-0.5 * u, -0.45 * u, 0, -0.42 * u);
      ctx.quadraticCurveTo(0.5 * u, -0.45 * u, 0.65 * u, 0.02 * u);
      ctx.quadraticCurveTo(0, -0.12 * u, -0.65 * u, 0.02 * u);
      ctx.fillStyle = '#26213A';
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = '#FFC83D';
      ctx.beginPath();
      ctx.moveTo(-0.6 * u, -0.01 * u);
      ctx.quadraticCurveTo(0, -0.15 * u, 0.6 * u, -0.01 * u);
      ctx.stroke();
      glyph(ctx, '☠️', 0, -0.26 * u, 0.18 * u);
    });
  },
  cuernitos(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (const side of [-1, 1]) {
        const g = ctx.createLinearGradient(0, 0, 0, -0.3 * u);
        g.addColorStop(0, '#B5172B');
        g.addColorStop(1, '#FF4D6D');
        ctx.beginPath();
        ctx.moveTo(side * 0.17 * u, 0.02 * u);
        ctx.quadraticCurveTo(side * 0.2 * u, -0.22 * u, side * (0.36 + Math.sin(t * 3) * 0.01) * u, -0.3 * u);
        ctx.quadraticCurveTo(side * 0.3 * u, -0.12 * u, side * 0.33 * u, 0.04 * u);
        ctx.closePath();
        ctx.fillStyle = g;
        ctx.fill();
        ctx.stroke();
      }
    });
  },
  aureola(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      const y = -0.32 * u + Math.sin(t * 2.5) * 0.03 * u;
      ctx.save();
      ctx.shadowColor = '#FFE680';
      ctx.shadowBlur = 0.12 * u;
      ctx.lineWidth = 0.05 * u;
      ctx.strokeStyle = '#FFD23F';
      ctx.beginPath();
      ctx.ellipse(0, y, 0.33 * u, 0.08 * u, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      glyph(ctx, '✨', 0.36 * u, y - 0.06 * u, 0.12 * u * (0.6 + 0.4 * Math.sin(t * 5)));
    });
  },
  alien(ctx, f, t) {
    antenna(ctx, f, t, '#7CFF6B', '#5CC85C');
    head(ctx, f, f.eyeMid, (u) => {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.35;
      ellipse(ctx, 0, 0.12 * u, 0.5 * u, 0.62 * u, 0, '#7CFF6B', false);
      ctx.restore();
    });
  },
  vaquero(ctx, f) {
    head(ctx, f, f.top, (u) => {
      const y = 0.0;
      ctx.beginPath();
      ctx.moveTo(-0.3 * u, y - 0.05 * u);
      ctx.bezierCurveTo(-0.32 * u, -0.45 * u, -0.1 * u, -0.5 * u, 0, -0.38 * u);
      ctx.bezierCurveTo(0.1 * u, -0.5 * u, 0.32 * u, -0.45 * u, 0.3 * u, y - 0.05 * u);
      ctx.closePath();
      ctx.fillStyle = '#A0652D';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#5E3A1A';
      ctx.fillRect(-0.3 * u, -0.14 * u, 0.6 * u, 0.06 * u);
      ctx.beginPath();
      ctx.moveTo(-0.72 * u, -0.12 * u);
      ctx.quadraticCurveTo(-0.6 * u, 0.06 * u, 0, 0.0);
      ctx.quadraticCurveTo(0.6 * u, 0.06 * u, 0.72 * u, -0.12 * u);
      ctx.quadraticCurveTo(0.5 * u, -0.02 * u, 0, -0.08 * u);
      ctx.quadraticCurveTo(-0.5 * u, -0.02 * u, -0.72 * u, -0.12 * u);
      ctx.fillStyle = '#B87333';
      ctx.fill();
      ctx.stroke();
    });
  },
  fiesta(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      ctx.save();
      ctx.translate(0.12 * u, 0);
      ctx.rotate(0.25);
      ctx.beginPath();
      ctx.moveTo(-0.22 * u, 0.02 * u);
      ctx.lineTo(0, -0.65 * u);
      ctx.lineTo(0.22 * u, 0.02 * u);
      ctx.closePath();
      ctx.save();
      ctx.clip();
      ['#FF6B3D', '#FFC83D', '#4DA8FF', '#FF7AA8', '#2EC4A6'].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.fillRect(-0.3 * u, -0.7 * u + i * 0.15 * u, 0.6 * u, 0.15 * u);
      });
      ctx.restore();
      ctx.stroke();
      ellipse(ctx, 0, -0.66 * u, 0.07 * u, 0.07 * u, 0, '#FFFFFF');
      ctx.restore();
      glyph(ctx, '🎉', -0.45 * u, -0.15 * u, 0.18 * u, Math.sin(t * 4) * 0.2);
    });
  },
  navidad(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      const sway = Math.sin(t * 2) * 0.04 * u;
      ctx.beginPath();
      ctx.moveTo(-0.42 * u, -0.02 * u);
      ctx.quadraticCurveTo(-0.2 * u, -0.6 * u, 0.25 * u, -0.55 * u);
      ctx.quadraticCurveTo(0.5 * u + sway, -0.5 * u, 0.55 * u + sway, -0.25 * u);
      ctx.quadraticCurveTo(0.4 * u, -0.35 * u, 0.42 * u, -0.02 * u);
      ctx.closePath();
      ctx.fillStyle = '#E63946';
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.roundRect(-0.48 * u, -0.1 * u, 0.96 * u, 0.15 * u, 0.07 * u);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
      ctx.stroke();
      ellipse(ctx, 0.55 * u + sway, -0.22 * u, 0.08 * u, 0.08 * u, 0, '#FFFFFF');
    });
  },
  gamer(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      ctx.lineWidth = 0.06 * u;
      ctx.strokeStyle = '#2A2640';
      ctx.beginPath();
      ctx.arc(0, 0.42 * u, 0.55 * u, Math.PI * 1.08, Math.PI * 1.92);
      ctx.stroke();
    });
    for (const [p, side] of [[f.eyeL, -1], [f.eyeR, 1]] as const)
      head(ctx, f, p, (u) => {
        ellipse(ctx, side * 0.36 * u, 0.06 * u, 0.1 * u, 0.16 * u, 0, '#2A2640');
        ellipse(ctx, side * 0.36 * u, 0.06 * u, 0.05 * u, 0.1 * u, 0, `hsl(${(t * 120) % 360},100%,60%)`, false);
      });
    head(ctx, f, f.eyeMid, (u) => {
      ctx.save();
      ctx.shadowColor = '#00F5D4';
      ctx.shadowBlur = 0.08 * u;
      ctx.beginPath();
      ctx.roundRect(-0.48 * u, -0.13 * u, 0.96 * u, 0.26 * u, 0.1 * u);
      ctx.fillStyle = 'rgba(0,245,212,0.28)';
      ctx.fill();
      ctx.strokeStyle = '#00F5D4';
      ctx.lineWidth = 0.025 * u;
      ctx.stroke();
      ctx.restore();
      const y = -0.12 * u + (((t * 0.8) % 1) * 0.24 * u);
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = Math.max(1, 0.008 * u);
      ctx.beginPath();
      ctx.moveTo(-0.44 * u, y);
      ctx.lineTo(0.44 * u, y);
      ctx.stroke();
    });
  },
  ninja(ctx, f, t) {
    head(ctx, f, f.nose, (u) => {
      const top = local(f, f.nose, f.eyeMid).y + 0.12 * u;
      const bottom = local(f, f.nose, f.chin).y + 0.04 * u;
      ctx.beginPath();
      ctx.moveTo(-0.5 * u, top);
      ctx.lineTo(0.5 * u, top);
      ctx.quadraticCurveTo(0.52 * u, bottom, 0, bottom);
      ctx.quadraticCurveTo(-0.52 * u, bottom, -0.5 * u, top);
      ctx.fillStyle = '#26213A';
      ctx.fill();
      ctx.stroke();
    });
    head(ctx, f, mid(f.top, f.eyeMid), (u) => {
      ctx.fillStyle = '#E63946';
      ctx.beginPath();
      ctx.roundRect(-0.52 * u, -0.07 * u, 1.04 * u, 0.13 * u, 0.03 * u);
      ctx.fill();
      ctx.stroke();
      for (let k = 0; k < 2; k++) {
        const w = Math.sin(t * 6 + k) * 0.05 * u;
        ctx.beginPath();
        ctx.moveTo(0.5 * u, 0);
        ctx.quadraticCurveTo(0.7 * u, 0.05 * u + w, 0.85 * u, (0.12 + k * 0.1) * u + w);
        ctx.lineWidth = 0.05 * u;
        ctx.strokeStyle = '#E63946';
        ctx.stroke();
      }
    });
  },
  antifaz(ctx, f) {
    head(ctx, f, f.eyeMid, (u) => {
      ctx.beginPath();
      ctx.moveTo(-0.5 * u, -0.06 * u);
      ctx.quadraticCurveTo(-0.3 * u, -0.2 * u, 0, -0.08 * u);
      ctx.quadraticCurveTo(0.3 * u, -0.2 * u, 0.5 * u, -0.06 * u);
      ctx.quadraticCurveTo(0.45 * u, 0.16 * u, 0.2 * u, 0.14 * u);
      ctx.quadraticCurveTo(0.05 * u, 0.12 * u, 0, 0.05 * u);
      ctx.quadraticCurveTo(-0.05 * u, 0.12 * u, -0.2 * u, 0.14 * u);
      ctx.quadraticCurveTo(-0.45 * u, 0.16 * u, -0.5 * u, -0.06 * u);
      ctx.closePath();
      ctx.ellipse(-0.2 * u, 0.01 * u, 0.09 * u, 0.055 * u, 0, 0, Math.PI * 2);
      ctx.ellipse(0.2 * u, 0.01 * u, 0.09 * u, 0.055 * u, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#7C5CFF';
      ctx.fill('evenodd');
      ctx.stroke();
    });
  },
  risa(ctx, f, t) {
    for (const [p, side] of [[f.eyeOuterL, -1], [f.eyeOuterR, 1]] as const)
      head(ctx, f, p, (u) => {
        for (let k = 0; k < 4; k++) {
          const ph = (t * 1.2 + k / 4) % 1;
          const x = side * (0.03 + ph * 0.12) * u;
          const y = (0.02 + ph * ph * 0.5) * u;
          const r = 0.035 * u * (1 - ph * 0.3);
          ctx.globalAlpha = 1 - ph * 0.6;
          ctx.beginPath();
          ctx.moveTo(x, y - r * 1.8);
          ctx.quadraticCurveTo(x + r * 1.2, y, x, y + r);
          ctx.quadraticCurveTo(x - r * 1.2, y, x, y - r * 1.8);
          ctx.fillStyle = '#6FC3FF';
          ctx.fill();
          ctx.globalAlpha = 1;
        }
      });
  },
  arcoiris(ctx, f, t) {
    if (f.open < 0.07) return;
    head(ctx, f, f.mouth, (u) => {
      const len = Math.min(1, (f.open - 0.06) * 6) * 1.6 * u;
      const cols = ['#FF4D6D', '#FF9F1C', '#FFE066', '#2EC4A6', '#4DA8FF', '#7C5CFF'];
      ctx.lineWidth = 0.05 * u;
      cols.forEach((c, i) => {
        const off = (i - 2.5) * 0.045 * u;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.moveTo(off * 0.6, 0);
        for (let s = 0; s <= 12; s++) {
          const y = (s / 12) * len;
          ctx.lineTo(off * (1 + s / 6) + Math.sin(t * 6 + s * 0.6) * 0.03 * u * (s / 12), y);
        }
        ctx.stroke();
      });
    });
  },
  brillitos(ctx, f, t) {
    orbit(ctx, f, t, ['✨', '⭐', '✨', '💫', '✨', '⭐', '✨', '💫'], 0.75, 0.2, 0.8, 0.85, 0);
  },
  mariposas(ctx, f, t) {
    head(ctx, f, f.eyeMid, (u) => {
      for (let i = 0; i < 4; i++) {
        const a = t * (0.7 + i * 0.15) + i * 1.6;
        const x = Math.sin(a) * 0.7 * u;
        const y = -0.45 * u + Math.sin(a * 2) * 0.3 * u;
        const flap = 0.7 + 0.3 * Math.abs(Math.sin(t * 12 + i));
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(flap, 1);
        glyph(ctx, '🦋', 0, 0, 0.26 * u, Math.cos(a) * 0.4);
        ctx.restore();
      }
    });
  },
  abejita(ctx, f, t) {
    antenna(ctx, f, t, '#FFC83D', INK);
    head(ctx, f, f.eyeMid, (u) => {
      for (let i = 0; i < 2; i++) {
        const a = t * 1.6 + i * Math.PI;
        glyph(ctx, '🐝', Math.cos(a) * 0.65 * u, -0.2 * u + Math.sin(a * 2) * 0.2 * u, 0.22 * u, Math.cos(a) > 0 ? 0.2 : -0.2);
      }
    });
    blush(ctx, f, 0.4);
  },
  mejillas(ctx, f, t) {
    blush(ctx, f, 0.75);
    for (const [p, k] of [[f.cheekL, 0], [f.cheekR, 1]] as const) glyph(ctx, '✨', p.x + f.w * 0.08, p.y - f.w * 0.08, f.w * 0.09 * (0.6 + 0.4 * Math.sin(t * 5 + k * 2)));
  },
  burbujas(ctx, f, t) {
    head(ctx, f, f.mouth, (u) => {
      for (let i = 0; i < 7; i++) {
        const ph = (t * 0.35 + i / 7) % 1;
        const x = Math.sin(ph * 9 + i) * 0.25 * u + (i - 3) * 0.05 * u;
        const y = -ph * 1.4 * u;
        const r = (0.03 + 0.05 * ((i * 37) % 10) / 10) * u * (0.6 + ph);
        ctx.globalAlpha = 1 - ph * 0.7;
        ctx.lineWidth = Math.max(1.5, 0.01 * u);
        ctx.strokeStyle = 'rgba(255,255,255,0.95)';
        ctx.fillStyle = 'rgba(173,232,255,0.25)';
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.2, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    });
  },
  nieve(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      for (let i = 0; i < 12; i++) {
        const ph = (t * 0.25 + (i * 0.37) % 1) % 1;
        const x = ((i * 0.618) % 1 - 0.5) * 1.5 * u + Math.sin(t * 2 + i) * 0.05 * u;
        const y = -0.7 * u + ph * 1.4 * u;
        glyph(ctx, '❄️', x, y, 0.14 * u, t + i, 1 - Math.max(0, ph - 0.7) * 3);
      }
    });
  },
  mareado(ctx, f, t) {
    head(ctx, f, f.top, (u) => {
      ['💫', '⭐', '🐥', '💫', '⭐'].forEach((e, i) => {
        const a = t * 2.2 + (i / 5) * Math.PI * 2;
        glyph(ctx, e, Math.cos(a) * 0.45 * u, -0.12 * u + Math.sin(a) * 0.1 * u, 0.21 * u);
      });
    });
  },
};
