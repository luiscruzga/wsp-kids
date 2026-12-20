/**
 * Color filters (via composite blend modes — GPU friendly and supported by every modern browser,
 * no `ctx.filter` needed) and procedural animated backgrounds. All art is original.
 */
import type { BgFilterId, ColorFilterId } from './catalog';

type Ctx = CanvasRenderingContext2D;

/** Small scratch canvas reused for pixel/comic/blur effects. */
let scratch: HTMLCanvasElement | null = null;
function small(w: number, h: number) {
  scratch ??= document.createElement('canvas');
  if (scratch.width !== w || scratch.height !== h) {
    scratch.width = w;
    scratch.height = h;
  }
  return { c: scratch, g: scratch.getContext('2d', { willReadFrequently: true })! };
}

function blend(ctx: Ctx, op: GlobalCompositeOperation, fill: string | CanvasGradient, W: number, H: number, alpha = 1) {
  ctx.globalCompositeOperation = op;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

export function applyColor(ctx: Ctx, id: ColorFilterId, W: number, H: number, t: number) {
  switch (id) {
    case 'none':
      return;
    case 'bw':
      blend(ctx, 'saturation', '#808080', W, H);
      blend(ctx, 'soft-light', '#808080', W, H, 0.4);
      return;
    case 'sepia':
      blend(ctx, 'saturation', '#808080', W, H);
      blend(ctx, 'color', '#A2703C', W, H, 0.75);
      return;
    case 'vintage': {
      blend(ctx, 'overlay', 'rgba(255,190,110,1)', W, H, 0.35);
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(1, '#6B4A33');
      blend(ctx, 'multiply', g, W, H);
      return;
    }
    case 'frio':
      blend(ctx, 'soft-light', '#3D8BFF', W, H, 0.55);
      blend(ctx, 'screen', '#78B4FF', W, H, 0.08);
      return;
    case 'calido':
      blend(ctx, 'soft-light', '#FF9A3D', W, H, 0.6);
      blend(ctx, 'screen', '#FFD27A', W, H, 0.06);
      return;
    case 'neon': {
      const h = (t * 70) % 360;
      blend(ctx, 'hue', `hsl(${h},100%,50%)`, W, H, 0.85);
      blend(ctx, 'overlay', `hsl(${(h + 180) % 360},100%,55%)`, W, H, 0.3);
      return;
    }
    case 'locos': {
      const h = (t * 90) % 360;
      blend(ctx, 'difference', `hsl(${h},100%,60%)`, W, H);
      return;
    }
    case 'pixel': {
      const sw = Math.max(16, Math.round(W / 14));
      const sh = Math.max(12, Math.round(H / 14));
      const { c, g } = small(sw, sh);
      g.imageSmoothingEnabled = true;
      g.drawImage(ctx.canvas, 0, 0, sw, sh);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(c, 0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      return;
    }
    case 'comic': {
      const sw = Math.max(32, Math.round(W / 3));
      const sh = Math.max(24, Math.round(H / 3));
      const { c, g } = small(sw, sh);
      g.drawImage(ctx.canvas, 0, 0, sw, sh);
      const img = g.getImageData(0, 0, sw, sh);
      const d = img.data;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i];
        const gg = d[i + 1];
        const b = d[i + 2];
        const l = (r + gg + b) / 3;
        // posterize with a saturation boost; dark edges become ink
        const q = (v: number) => Math.min(255, Math.round(((v - l) * 1.6 + l) / 64) * 64);
        if (l < 50) d[i] = d[i + 1] = d[i + 2] = 30;
        else {
          d[i] = q(r);
          d[i + 1] = q(gg);
          d[i + 2] = q(b);
        }
      }
      g.putImageData(img, 0, 0);
      ctx.drawImage(c, 0, 0, W, H);
      // halftone-ish dots
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = '#1E1B2E';
      const step = Math.max(6, Math.round(W / 90));
      for (let y = 0; y < H; y += step) for (let x = (y / step) % 2 ? step / 2 : 0; x < W; x += step) ctx.fillRect(x, y, 1.5, 1.5);
      ctx.globalAlpha = 1;
      return;
    }
    case 'espejo':
      ctx.save();
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(ctx.canvas, 0, 0, W / 2, H, 0, 0, W / 2, H);
      ctx.restore();
      return;
  }
}

// ───────────────────────── backgrounds ─────────────────────────

/** Deterministic pseudo-random so backgrounds don't flicker. */
const rnd = (i: number) => {
  const x = Math.sin(i * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

export function blurInto(ctx: Ctx, src: CanvasImageSource, W: number, H: number) {
  const sw = Math.max(8, Math.round(W / 18));
  const sh = Math.max(6, Math.round(H / 18));
  const { c, g } = small(sw, sh);
  g.imageSmoothingEnabled = true;
  g.drawImage(src, 0, 0, sw, sh);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(c, 0, 0, W, H);
}

function vgrad(ctx: Ctx, H: number, stops: [number, string][]) {
  const g = ctx.createLinearGradient(0, 0, 0, H);
  stops.forEach(([o, c]) => g.addColorStop(o, c));
  return g;
}

export function drawBackground(ctx: Ctx, id: Exclude<BgFilterId, 'none' | 'blur'>, W: number, H: number, t: number) {
  const m = Math.min(W, H);
  switch (id) {
    case 'espacio': {
      ctx.fillStyle = vgrad(ctx, H, [[0, '#0B0820'], [0.6, '#1E1450'], [1, '#3A1C6E']]);
      ctx.fillRect(0, 0, W, H);
      for (let i = 0; i < 90; i++) {
        const a = 0.4 + 0.6 * Math.abs(Math.sin(t * (1 + rnd(i) * 2) + i));
        ctx.fillStyle = `rgba(255,255,255,${a})`;
        const r = 0.6 + rnd(i + 7) * 1.8;
        ctx.beginPath();
        ctx.arc(rnd(i + 1) * W, rnd(i + 2) * H, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // planet with ring
      const px = W * 0.82;
      const py = H * 0.22;
      const pr = m * 0.12;
      const pg = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
      pg.addColorStop(0, '#FFB3C7');
      pg.addColorStop(1, '#C2185B');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,200,61,0.9)';
      ctx.lineWidth = m * 0.015;
      ctx.beginPath();
      ctx.ellipse(px, py, pr * 1.7, pr * 0.4, -0.3, 0, Math.PI * 2);
      ctx.stroke();
      // shooting star
      const ph = (t * 0.25) % 1;
      if (ph < 0.3) {
        const sx = W * (0.1 + ph * 2);
        const sy = H * (0.1 + ph);
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx - m * 0.12, sy - m * 0.06);
        ctx.stroke();
      }
      return;
    }
    case 'playa': {
      ctx.fillStyle = vgrad(ctx, H, [[0, '#7FD3FF'], [0.55, '#C9F0FF'], [0.56, '#1FA2D6'], [0.72, '#46C6E8'], [0.73, '#F7D9A0'], [1, '#EFC27A']]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFE066';
      ctx.beginPath();
      ctx.arc(W * 0.8, H * 0.18, m * 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 3;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        const y = H * (0.6 + k * 0.04);
        for (let x = 0; x <= W; x += 8) ctx.lineTo(x, y + Math.sin(x / 30 + t * 2 + k) * 4);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const cx = ((rnd(i) * W + t * 12 * (i + 1)) % (W + 200)) - 100;
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (const [dx, r] of [[0, 1], [0.8, 0.8], [-0.8, 0.7]] as const) {
          ctx.beginPath();
          ctx.arc(cx + dx * m * 0.06, H * (0.1 + i * 0.08), r * m * 0.05, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // palm
      ctx.strokeStyle = '#8B5A2B';
      ctx.lineWidth = m * 0.03;
      ctx.beginPath();
      ctx.moveTo(W * 0.1, H);
      ctx.quadraticCurveTo(W * 0.14, H * 0.6, W * 0.08, H * 0.4);
      ctx.stroke();
      ctx.fillStyle = '#2EC4A6';
      for (let k = 0; k < 5; k++) {
        ctx.save();
        ctx.translate(W * 0.08, H * 0.4);
        ctx.rotate(-Math.PI * 0.9 + k * 0.45 + Math.sin(t * 1.5 + k) * 0.05);
        ctx.beginPath();
        ctx.ellipse(m * 0.12, 0, m * 0.13, m * 0.035, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      return;
    }
    case 'caramelos': {
      ctx.fillStyle = vgrad(ctx, H, [[0, '#FFD6E8'], [1, '#D9C8FF']]);
      ctx.fillRect(0, 0, W, H);
      const cols = ['#FF7AA8', '#FFC83D', '#4DA8FF', '#2EC4A6', '#7C5CFF', '#FF6B3D'];
      for (let i = 0; i < 14; i++) {
        const x = rnd(i + 3) * W;
        const y = ((rnd(i + 9) * H + t * 15 * (0.5 + rnd(i))) % (H + 80)) - 40;
        const r = m * (0.04 + rnd(i + 5) * 0.05);
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = r * 0.15;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + r * 2.2);
        ctx.stroke();
        ctx.fillStyle = cols[i % cols.length];
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.8)';
        ctx.lineWidth = r * 0.18;
        ctx.beginPath();
        ctx.arc(x, y, r * 0.55, t + i, t + i + Math.PI * 1.3);
        ctx.stroke();
      }
      return;
    }
    case 'mar': {
      ctx.fillStyle = vgrad(ctx, H, [[0, '#4FC3F7'], [0.5, '#0277BD'], [1, '#01335E']]);
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let k = 0; k < 4; k++) {
        const x = W * (0.15 + k * 0.25) + Math.sin(t * 0.5 + k) * 20;
        ctx.beginPath();
        ctx.moveTo(x - 20, 0);
        ctx.lineTo(x + 20, 0);
        ctx.lineTo(x + 90, H);
        ctx.lineTo(x + 30, H);
        ctx.fill();
      }
      ctx.strokeStyle = '#2EC4A6';
      ctx.lineWidth = m * 0.02;
      for (let k = 0; k < 6; k++) {
        const x = W * (0.05 + k * 0.18);
        ctx.beginPath();
        ctx.moveTo(x, H);
        for (let s = 1; s <= 6; s++) ctx.lineTo(x + Math.sin(t * 1.5 + s + k) * 10, H - s * H * 0.05);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.7)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 18; i++) {
        const ph = (t * 0.12 * (0.6 + rnd(i)) + rnd(i + 4)) % 1;
        ctx.beginPath();
        ctx.arc(rnd(i + 2) * W + Math.sin(t * 2 + i) * 6, H * (1 - ph), 2 + rnd(i) * 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (let i = 0; i < 3; i++) {
        const x = ((t * 30 * (i + 1) + rnd(i) * W) % (W + 120)) - 60;
        const y = H * (0.25 + i * 0.18);
        ctx.fillStyle = ['#FF9F1C', '#FFE066', '#FF7AA8'][i];
        ctx.beginPath();
        ctx.ellipse(x, y, m * 0.05, m * 0.03, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - m * 0.045, y);
        ctx.lineTo(x - m * 0.08, y - m * 0.025);
        ctx.lineTo(x - m * 0.08, y + m * 0.025);
        ctx.fill();
      }
      return;
    }
    case 'bloques': {
      const s = Math.max(16, Math.round(m / 12));
      ctx.fillStyle = '#8ED1FC';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#FFFFFF';
      for (let i = 0; i < 3; i++) {
        const cx = Math.floor(((rnd(i) * W + t * 10) % (W + s * 6)) / s) * s - s * 3;
        ctx.fillRect(cx, s * (1 + i), s * 4, s);
        ctx.fillRect(cx + s, s * i, s * 2, s);
      }
      ctx.fillStyle = '#FFE066';
      ctx.fillRect(W - s * 3, s, s * 2, s * 2);
      const ground = Math.round((H * 0.68) / s) * s;
      for (let x = 0; x < W; x += s) {
        const hgt = ground - (Math.floor(rnd(Math.floor(x / s) + 1) * 2.2)) * s;
        for (let y = hgt; y < H; y += s) {
          const top = y === hgt;
          ctx.fillStyle = top ? '#5CC85C' : y > hgt + s * 3 ? '#7D7D86' : '#9C6B3E';
          ctx.fillRect(x, y, s, s);
          ctx.fillStyle = 'rgba(0,0,0,0.12)';
          ctx.fillRect(x + s * 0.6, y + s * 0.2, s * 0.2, s * 0.2);
          ctx.strokeStyle = 'rgba(0,0,0,0.25)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, s - 1, s - 1);
        }
      }
      // a blocky tree
      const tx = Math.round((W * 0.15) / s) * s;
      ctx.fillStyle = '#8B5A2B';
      ctx.fillRect(tx, ground - s * 3, s, s * 3);
      ctx.fillStyle = '#2E8B57';
      ctx.fillRect(tx - s, ground - s * 5, s * 3, s * 2);
      return;
    }
    case 'confeti': {
      ctx.fillStyle = vgrad(ctx, H, [[0, '#FFF7EC'], [1, '#FFE9A8']]);
      ctx.fillRect(0, 0, W, H);
      const cols = ['#FF6B3D', '#FFC83D', '#2EC4A6', '#4DA8FF', '#FF7AA8', '#7C5CFF'];
      for (let i = 0; i < 70; i++) {
        const sp = 0.08 + rnd(i) * 0.12;
        const ph = (t * sp + rnd(i + 11)) % 1;
        const x = rnd(i + 3) * W + Math.sin(t * 2 + i) * 12;
        const y = ph * (H + 20) - 10;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(t * 3 + i);
        ctx.fillStyle = cols[i % cols.length];
        ctx.fillRect(-4, -2, 8 + rnd(i) * 6, 5);
        ctx.restore();
      }
      return;
    }
  }
}
