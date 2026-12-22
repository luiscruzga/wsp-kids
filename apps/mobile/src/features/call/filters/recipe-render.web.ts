/**
 * Web renderer for filter recipes (see recipe.ts): face deformation with a small WebGL pass, then
 * emoji stickers and particles on the 2D canvas. The Android module draws the same RenderPlan.
 */
import { glyph, type FacePose, type Pt } from './faces.web';
import type { Anchor, RenderPlan, Sticker, WarpPrim } from './recipe';

const MAX_PRIMS = 8;

export function anchorPt(f: FacePose, a: Anchor): Pt {
  const mid = (p: Pt, q: Pt): Pt => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  switch (a) {
    case 'cabeza':
    case 'frente':
      return a === 'cabeza' ? f.top : mid(f.top, f.eyeMid);
    case 'ojo-izq':
      return f.eyeL.x <= f.eyeR.x ? f.eyeL : f.eyeR;
    case 'ojo-der':
      return f.eyeL.x <= f.eyeR.x ? f.eyeR : f.eyeL;
    case 'ojos':
      return f.eyeMid;
    case 'nariz':
      return f.nose;
    case 'boca':
      return f.mouth;
    case 'mejilla-izq':
      return f.cheekL.x <= f.cheekR.x ? f.cheekL : f.cheekR;
    case 'mejilla-der':
      return f.cheekL.x <= f.cheekR.x ? f.cheekR : f.cheekL;
    case 'barbilla':
      return f.chin;
    case 'cara':
      return mid(f.top, f.chin);
  }
}

/** Anchor + (dx, dy) face units, rotated with the head. */
export function placeAt(f: FacePose, a: Anchor, dx: number, dy: number): Pt {
  const o = anchorPt(f, a);
  const c = Math.cos(f.roll);
  const s = Math.sin(f.roll);
  return { x: o.x + (dx * c - dy * s) * f.w, y: o.y + (dx * s + dy * c) * f.w };
}

// ───────────────────────── WebGL deformation ─────────────────────────

const VS = `attribute vec2 a;varying vec2 v;void main(){v=a*0.5+0.5;gl_Position=vec4(a,0.0,1.0);}`;
const FS = `precision highp float;
varying vec2 v;
uniform sampler2D u_tex;
uniform vec2 u_res;
uniform int u_n;
uniform vec4 u_p[${MAX_PRIMS}];
uniform vec4 u_q[${MAX_PRIMS}];
uniform float u_t;
void main(){
  vec2 p=vec2(v.x,1.0-v.y)*u_res;
  for(int i=0;i<${MAX_PRIMS};i++){
    if(i>=u_n) break;
    vec2 c=u_p[i].xy; float R=u_p[i].z; float s=u_p[i].w;
    float k=u_q[i].x; float roll=u_q[i].w;
    float cr=cos(roll); float sr=sin(roll);
    vec2 d=p-c;
    vec2 f=vec2(cr*d.x+sr*d.y,-sr*d.x+cr*d.y);
    float rho=length(f)/R;
    if(rho<1.0){
      float w=(1.0-rho*rho); w*=w;
      if(k<0.5){ f.x*=1.0-s*u_q[i].y*w; f.y*=1.0-s*u_q[i].z*w; }
      else if(k<1.5){ float an=s*w; f=vec2(cos(an)*f.x-sin(an)*f.y,sin(an)*f.x+cos(an)*f.y); }
      else { f.x+=sin(u_t*u_q[i].y+f.y/R*6.0)*s*w; }
      d=vec2(cr*f.x-sr*f.y,sr*f.x+cr*f.y);
      p=c+d;
    }
  }
  vec2 uv=clamp(p/u_res,0.0,1.0);
  gl_FragColor=texture2D(u_tex,vec2(uv.x,uv.y));
}`;

export class Warper {
  readonly canvas = document.createElement('canvas');
  private gl: WebGLRenderingContext | null;
  private prog: WebGLProgram | null = null;
  private tex: WebGLTexture | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private p = new Float32Array(MAX_PRIMS * 4);
  private q = new Float32Array(MAX_PRIMS * 4);

  constructor() {
    this.gl = this.canvas.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true }) as WebGLRenderingContext | null;
    if (this.gl) this.setup(this.gl);
  }

  get ok() {
    return !!this.gl && !!this.prog;
  }

  private setup(gl: WebGLRenderingContext) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VS);
    const fs = sh(gl.FRAGMENT_SHADER, FS);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, 'a');
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const n of ['u_tex', 'u_res', 'u_n', 'u_p', 'u_q', 'u_t']) this.loc[n] = gl.getUniformLocation(prog, n);
    this.prog = prog;
  }

  /** Deforms `src` (W×H) for every face; returns false if nothing was drawn. */
  apply(src: TexImageSource, W: number, H: number, prims: WarpPrim[], poses: FacePose[], t: number): boolean {
    const gl = this.gl;
    if (!gl || !this.prog || !prims.length || !poses.length) return false;
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    let n = 0;
    for (const f of poses)
      for (const pr of prims) {
        if (n >= MAX_PRIMS) break;
        const c = placeAt(f, pr.at, pr.dx, pr.dy);
        const R = Math.max(4, pr.r * f.w);
        const kind = pr.k === 'bulge' ? 0 : pr.k === 'swirl' ? 1 : 2;
        // wave: amplitude in px, speed in the 'ax' slot
        this.p.set([c.x, c.y, R, pr.k === 'wave' ? pr.s * f.w : pr.s], n * 4);
        this.q.set([kind, pr.k === 'wave' ? pr.hz : pr.ax, pr.ay, f.roll], n * 4);
        n++;
      }
    gl.viewport(0, 0, W, H);
    gl.bindTexture(gl.TEXTURE_2D, this.tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.uniform1i(this.loc.u_tex!, 0);
    gl.uniform2f(this.loc.u_res!, W, H);
    gl.uniform1i(this.loc.u_n!, n);
    gl.uniform4fv(this.loc.u_p!, this.p);
    gl.uniform4fv(this.loc.u_q!, this.q);
    gl.uniform1f(this.loc.u_t!, t);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return true;
  }
}

// ───────────────────────── stickers & particles ─────────────────────────

export function stickerMotion(s: Sticker, t: number, i: number): { dy: number; rot: number; scale: number } {
  const ph = i * 0.9;
  switch (s.anim) {
    case 'salta':
      return { dy: -Math.abs(Math.sin(t * 4 + ph)) * 0.08, rot: 0, scale: 1 };
    case 'gira':
      return { dy: 0, rot: t * 2.2 + ph, scale: 1 };
    case 'late':
      return { dy: 0, rot: 0, scale: 1 + 0.16 * Math.sin(t * 6 + ph) };
    case 'baila':
      return { dy: 0, rot: Math.sin(t * 5 + ph) * 0.32, scale: 1 };
    default:
      return { dy: 0, rot: 0, scale: 1 };
  }
}

export function drawStickers(ctx: CanvasRenderingContext2D, f: FacePose, stickers: Sticker[], t: number) {
  stickers.forEach((s, i) => {
    const m = stickerMotion(s, t, i);
    const p = placeAt(f, s.at, s.dx, s.dy + m.dy);
    glyph(ctx, s.e, p.x, p.y, s.s * f.w * m.scale, f.roll + (s.r * Math.PI) / 180 + m.rot);
  });
}

const frac = (x: number) => x - Math.floor(x);
const N_PARTICLES = 14;

/** Particle i at time t (pixel space). Same formulas as the Android module. */
export function particleAt(kind: NonNullable<RenderPlan['particles']>['kind'], i: number, t: number, W: number, H: number, f: FacePose | undefined) {
  const size = Math.min(W, H) * 0.075;
  switch (kind) {
    case 'lluvia': {
      const y = (frac(t * 0.22 + i * 0.37) * 1.25 - 0.12) * H;
      return { x: frac(i * 0.618 + 0.1) * W, y, size, rot: Math.sin(t + i) * 0.5, alpha: 1 };
    }
    case 'burbujas': {
      const y = (1.12 - frac(t * 0.16 + i * 0.29) * 1.25) * H;
      return { x: frac(i * 0.618 + 0.3) * W + Math.sin(t * 2 + i) * W * 0.025, y, size: size * (0.7 + 0.5 * frac(i * 0.37)), rot: 0, alpha: 0.95 };
    }
    case 'orbita': {
      const n = 6;
      if (i >= n) return null;
      const cx = f ? placeAt(f, 'cabeza', 0, -0.05).x : W / 2;
      const cy = f ? placeAt(f, 'cabeza', 0, -0.05).y : H * 0.25;
      const rx = (f ? f.w : W * 0.3) * 0.75;
      const a = t * 1.6 + (i * Math.PI * 2) / n;
      const depth = (Math.sin(a) + 1) / 2;
      return { x: cx + Math.cos(a) * rx, y: cy + Math.sin(a) * rx * 0.28, size: size * (0.6 + 0.5 * depth), rot: 0, alpha: 0.55 + 0.45 * depth };
    }
    case 'confeti': {
      const ph = frac(t * 0.45 + i / N_PARTICLES);
      const cx = f ? f.nose.x : W / 2;
      const cy = f ? f.nose.y : H / 2;
      const a = i * 2.4;
      const r = ph * Math.max(W, H) * 0.6;
      return { x: cx + Math.cos(a) * r, y: cy + Math.sin(a) * r, size: size * (0.6 + ph * 0.6), rot: ph * 6, alpha: 1 - ph };
    }
  }
}

export function drawParticles(ctx: CanvasRenderingContext2D, plan: RenderPlan, W: number, H: number, t: number, f: FacePose | undefined) {
  const pa = plan.particles;
  if (!pa?.e.length) return;
  for (let i = 0; i < N_PARTICLES; i++) {
    const p = particleAt(pa.kind, i, t, W, H, f);
    if (!p) continue;
    glyph(ctx, pa.e[i % pa.e.length], p.x, p.y, p.size, p.rot, p.alpha);
  }
}
