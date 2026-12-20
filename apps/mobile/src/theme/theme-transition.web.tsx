/**
 * Web theme switch with the View Transitions API: the new theme is revealed through an
 * expanding circle with a wobbly "paint" edge, plus a confetti burst drawn on a canvas.
 * Falls back to an instant switch when the API is missing or reduced motion is requested.
 */
import { flushSync } from 'react-dom';

import { candy, type Theme } from './tokens';

export interface Origin {
  x: number;
  y: number;
}

function confetti(origin: Origin) {
  const canvas = document.createElement('canvas');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = window.innerWidth * dpr;
  canvas.height = window.innerHeight * dpr;
  Object.assign(canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', pointerEvents: 'none', zIndex: '99999' });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const parts = Array.from({ length: 42 }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 7;
    return { x: origin.x, y: origin.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 3, r: Math.random() * 360, vr: (Math.random() - 0.5) * 18, c: candy[i % candy.length], w: 6 + Math.random() * 6, h: 8 + Math.random() * 10 };
  });
  const start = performance.now();
  const frame = (t: number) => {
    const k = (t - start) / 1100;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of parts) {
      p.vy += 0.28;
      p.vx *= 0.985;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.translate(p.x, p.y);
      ctx.rotate((p.r * Math.PI) / 180);
      ctx.fillStyle = p.c;
      ctx.strokeStyle = '#1E1B2E';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-p.w / 2, -p.h / 2, p.w, p.h, 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (k < 1) requestAnimationFrame(frame);
    else canvas.remove();
  };
  requestAnimationFrame(frame);
}

export function runThemeTransition(opts: { from: Theme; to: Theme; origin?: Origin; apply: () => void }) {
  const origin = opts.origin ?? { x: window.innerWidth - 40, y: 40 };
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const doc = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } };
  if (!doc.startViewTransition || reduce) {
    opts.apply();
    return;
  }
  const root = document.documentElement;
  root.style.setProperty('--vt-x', `${origin.x}px`);
  root.style.setProperty('--vt-y', `${origin.y}px`);
  const r = Math.hypot(Math.max(origin.x, window.innerWidth - origin.x), Math.max(origin.y, window.innerHeight - origin.y));
  root.style.setProperty('--vt-r', `${r * 1.08}px`);
  const transition = doc.startViewTransition(() => {
    flushSync(() => opts.apply());
  });
  transition.ready.then(() => confetti(origin)).catch(() => {});
}

export function ThemeTransitionLayer() {
  return null;
}
