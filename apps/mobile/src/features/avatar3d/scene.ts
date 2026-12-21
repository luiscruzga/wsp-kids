/**
 * The "Pandi toy" 3D character: rounded blocks with an ink outline (inverted hull), built with plain three.js.
 * Platform-agnostic: the host gives a WebGLRenderer (web canvas or expo-gl context). Only DataTextures are used (no DOM).
 */
import * as THREE from 'three';

import type { AvatarConfig } from '@/lib/api-types';

import { BODY_PRESETS } from './catalog';
import { ATLAS_H, ATLAS_W, BOX_GROUP_FACES, faceRect, type PartId } from './layout';
import { resizeImg, type Img } from './pixels';

export type Emote = 'saludar' | 'bailar' | 'saltar';
const EMOTE_DURATION: Record<Emote, number> = { saludar: 2.2, bailar: 3.2, saltar: 1.4 };

const INK = 0x1e1b2e;
const S = 0.1; // world size of one layout unit

/** Rounded box whose 6 faces map to the part's rects in the atlas. */
export function partGeometry(part: PartId, w: number, h: number, d: number, roundness = 0.22) {
  const seg = 8;
  const g = new THREE.BoxGeometry(w, h, d, seg, seg, seg);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  const perFace = (seg + 1) * (seg + 1);
  for (let f = 0; f < 6; f++) {
    const rect = faceRect(part, BOX_GROUP_FACES[f]!);
    for (let i = f * perFace; i < (f + 1) * perFace; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      // half-pixel inset avoids bleeding into neighbour rects
      uv.setXY(i, (rect.x + 0.5 + u * (rect.w - 1)) / ATLAS_W, (rect.y + 0.5 + (1 - v) * (rect.h - 1)) / ATLAS_H);
    }
  }
  const r = Math.min(w, h, d) * roundness;
  const hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
  const p = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i);
    c.set(Math.max(-hx, Math.min(hx, p.x)), Math.max(-hy, Math.min(hy, p.y)), Math.max(-hz, Math.min(hz, p.z)));
    const n = p.clone().sub(c);
    const len = n.length();
    if (len > 1e-6) {
      n.divideScalar(len);
      pos.setXYZ(i, c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
      nor.setXYZ(i, n.x, n.y, n.z);
    }
  }
  g.clearGroups();
  g.computeBoundingBox();
  return g;
}

function roundedBox(w: number, h: number, d: number, roundness = 0.3) {
  // same rounding, plain UVs (accessories)
  const g = partGeometry('torso', w, h, d, roundness);
  return g;
}

export function makeTexture(img: Img) {
  const tex = new THREE.DataTexture(new Uint8Array(img.data.buffer.slice(0)), img.w, img.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  flappers: THREE.Object3D[];
  swayers: THREE.Object3D[];
  height: number;
  headCenterY: number;
}

export class AvatarScene {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
  private rig: Rig | null = null;
  private texture: THREE.DataTexture | null = null;
  private bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private outlineMat = new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide });
  private disposables: { dispose: () => void }[] = [];
  private emote: { name: Emote; start: number } | null = null;
  private clock = 0;
  yaw = -0.35;
  /** 'full' body or 'bust' (head + shoulders) framing */
  framing: 'full' | 'bust' = 'full';

  constructor(
    public renderer: THREE.WebGLRenderer,
    private width: number,
    private height: number,
  ) {
    const hemi = new THREE.HemisphereLight(0xfff7ec, 0x6b5b95, 1.6);
    const sun = new THREE.DirectionalLight(0xffffff, 1.5);
    sun.position.set(2.5, 5, 4);
    const rim = new THREE.DirectionalLight(0xffd9c2, 0.6);
    rim.position.set(-3, 2, -3);
    this.scene.add(hemi, sun, rim);
    renderer.setClearColor(0x000000, 0);
    this.resize(width, height);
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.frame(this.camera, this.framing);
  }

  private frame(cam: THREE.PerspectiveCamera, framing: 'full' | 'bust') {
    const h = this.rig?.height ?? 3.6;
    const headY = this.rig?.headCenterY ?? 2.9;
    const fov = (cam.fov * Math.PI) / 180;
    if (framing === 'bust') {
      const span = 2.3;
      const dist = span / 2 / Math.tan(fov / 2);
      cam.position.set(0, headY - 0.1, dist);
      cam.lookAt(0, headY - 0.35, 0);
    } else {
      const span = h * 1.35;
      const fit = Math.max(span, (span * 0.62) / Math.max(0.2, cam.aspect));
      const dist = fit / 2 / Math.tan(fov / 2);
      cam.position.set(0, h * 0.56, dist);
      cam.lookAt(0, h * 0.52, 0);
    }
    cam.updateProjectionMatrix();
  }

  setFraming(f: 'full' | 'bust') {
    this.framing = f;
    this.frame(this.camera, f);
  }

  /** Rebuilds the character (shape/accessories) and sets the texture. */
  setAvatar(cfg: AvatarConfig, texture: Img) {
    this.clearRig();
    this.setTextureImg(texture);
    this.rig = this.buildRig(cfg);
    this.scene.add(this.rig.root);
    this.frame(this.camera, this.framing);
  }

  setTextureImg(img: Img) {
    if (this.texture && this.texture.image.width === img.w && this.texture.image.height === img.h) {
      (this.texture.image.data as Uint8Array).set(img.data);
      this.texture.needsUpdate = true;
      return;
    }
    this.texture?.dispose();
    this.texture = makeTexture(img);
    this.bodyMat.map = this.texture;
    this.bodyMat.needsUpdate = true;
  }

  play(name: Emote) {
    this.emote = { name, start: this.clock };
  }

  private track<T extends { dispose: () => void }>(o: T) {
    this.disposables.push(o);
    return o;
  }

  private mat(color: string | number, opts: { side?: THREE.Side; emissive?: number } = {}) {
    return this.track(new THREE.MeshLambertMaterial({ color, side: opts.side ?? THREE.FrontSide, emissive: opts.emissive ?? 0x000000 }));
  }

  /** Mesh + inverted-hull outline. */
  private mesh(geo: THREE.BufferGeometry, material: THREE.Material, outline = 0.035) {
    this.track(geo);
    const m = new THREE.Mesh(geo, material);
    if (outline > 0) {
      geo.computeBoundingBox();
      const size = new THREE.Vector3();
      geo.boundingBox!.getSize(size);
      const o = new THREE.Mesh(geo, this.outlineMat);
      o.scale.set(1 + (2 * outline) / Math.max(0.05, size.x), 1 + (2 * outline) / Math.max(0.05, size.y), 1 + (2 * outline) / Math.max(0.05, size.z));
      const center = new THREE.Vector3();
      geo.boundingBox!.getCenter(center);
      o.position.set(-center.x * (o.scale.x - 1), -center.y * (o.scale.y - 1), -center.z * (o.scale.z - 1)); // keep centred for off-centre geometry
      m.add(o);
    }
    return m;
  }

  private buildRig(cfg: AvatarConfig): Rig {
    const preset = BODY_PRESETS.find((p) => p.id === cfg.body) ?? BODY_PRESETS[0]!;
    const head = { w: 16 * S * preset.head, h: 14 * S * preset.head, d: 14 * S * preset.head };
    const torso = { w: 14 * S * preset.torso[0], h: 12 * S * preset.torso[1], d: 8 * S * preset.torso[2] };
    const arm = { w: 5 * S * preset.arm[0], h: 12 * S * preset.arm[1], d: 6 * S * preset.arm[0] };
    const leg = { w: 6 * S * preset.leg[0], h: 10 * S * preset.leg[1], d: 7 * S * preset.leg[0] };

    const root = new THREE.Group();
    const body = new THREE.Group();
    root.add(body);
    const flappers: THREE.Object3D[] = [];
    const swayers: THREE.Object3D[] = [];

    // legs
    const mkLeg = (id: PartId, side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (leg.w / 2 + 0.03), leg.h, 0);
      const m = this.mesh(partGeometry(id, leg.w, leg.h, leg.d), this.bodyMat);
      m.position.y = -leg.h / 2;
      pivot.add(m);
      root.add(pivot);
      return pivot;
    };
    const legL = mkLeg('legL', -1);
    const legR = mkLeg('legR', 1);

    // torso
    const torsoMesh = this.mesh(partGeometry('torso', torso.w, torso.h, torso.d, 0.25), this.bodyMat);
    torsoMesh.position.y = leg.h + torso.h / 2;
    body.add(torsoMesh);

    // arms
    const shoulderY = leg.h + torso.h - 0.06;
    const mkArm = (id: PartId, side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(side * (torso.w / 2 + arm.w / 2 + 0.03), shoulderY, 0);
      const m = this.mesh(partGeometry(id, arm.w, arm.h, arm.d, 0.3), this.bodyMat);
      m.position.y = -arm.h / 2 + 0.06;
      pivot.add(m);
      pivot.rotation.z = side * 0.08;
      body.add(pivot);
      return pivot;
    };
    const armL = mkArm('armL', -1);
    const armR = mkArm('armR', 1);

    // head
    const headPivot = new THREE.Group();
    headPivot.position.y = leg.h + torso.h + 0.03;
    const headMesh = this.mesh(partGeometry('head', head.w, head.h, head.d, 0.24), this.bodyMat, 0.04);
    headMesh.position.y = head.h / 2;
    headPivot.add(headMesh);
    body.add(headPivot);

    // skirt / dress
    if (cfg.bottom.style === 'skirt' || cfg.top.style === 'dress') {
      const color = cfg.top.style === 'dress' ? cfg.top.color : cfg.bottom.color;
      const g = new THREE.CylinderGeometry(torso.w * 0.56, torso.w * 0.78, leg.h * 0.45, 20, 1, true);
      const skirt = this.mesh(g, this.mat(color, { side: THREE.DoubleSide }), 0);
      skirt.position.y = leg.h - leg.h * 0.12;
      skirt.scale.z = torso.d / torso.w + 0.15;
      body.add(skirt);
    }

    this.addHair(cfg, headPivot, head);
    this.addHat(cfg, headPivot, head);
    this.addGlasses(cfg, headPivot, head);
    this.addBack(cfg, body, { torso, leg, flappers, swayers });

    return { root, body, head: headPivot, armL, armR, legL, legR, flappers, swayers, height: leg.h + torso.h + head.h, headCenterY: leg.h + torso.h + head.h / 2 };
  }

  private addHair(cfg: AvatarConfig, headPivot: THREE.Group, head: { w: number; h: number; d: number }) {
    const s = cfg.hair.style;
    if (s === 'none') return;
    const m = this.mat(cfg.hair.color);
    const add = (geo: THREE.BufferGeometry, x: number, y: number, z: number, outline = 0.03) => {
      const o = this.mesh(geo, m, outline);
      o.position.set(x, y, z);
      headPivot.add(o);
      return o;
    };
    if (s !== 'mohawk') add(roundedBox(head.w + 0.1, 0.42, head.d + 0.08, 0.45), 0, head.h - 0.13, -0.08, 0.03);
    if (s === 'spiky')
      for (let i = 0; i < 6; i++) {
        const c = add(new THREE.ConeGeometry(0.2, 0.5, 6), (i % 3) * 0.45 - 0.45, head.h + 0.12, i < 3 ? 0.25 : -0.3, 0.025);
        c.rotation.z = ((i % 3) - 1) * 0.45;
        c.rotation.x = i < 3 ? 0.3 : -0.3;
      }
    if (s === 'curly')
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        add(new THREE.SphereGeometry(0.24, 12, 8), Math.cos(a) * head.w * 0.4, head.h + 0.02, Math.sin(a) * head.d * 0.38 - 0.05, 0.025);
      }
    if (s === 'bun') add(new THREE.SphereGeometry(0.3, 16, 12), 0, head.h + 0.22, -0.2);
    if (s === 'pigtails')
      for (const side of [-1, 1]) {
        const b = add(new THREE.SphereGeometry(0.27, 16, 12), side * (head.w / 2 + 0.16), head.h * 0.62, -0.15);
        b.scale.set(0.9, 1.15, 0.9);
      }
    if (s === 'mohawk') add(roundedBox(0.36, 0.42, head.d * 0.95, 0.4), 0, head.h + 0.12, -0.02);
    if (s === 'ponytail') {
      const p = add(roundedBox(0.34, 0.9, 0.34, 0.45), 0, head.h * 0.45, -head.d / 2 - 0.2);
      p.rotation.x = 0.35;
    }
    if (s === 'long') add(roundedBox(head.w * 0.98, head.h * 0.95, 0.24, 0.35), 0, head.h * 0.38, -head.d / 2 - 0.05);
    if (s === 'bob') add(roundedBox(head.w + 0.14, head.h * 0.72, head.d * 0.75, 0.35), 0, head.h * 0.62, -head.d * 0.16);
  }

  private addHat(cfg: AvatarConfig, headPivot: THREE.Group, head: { w: number; h: number; d: number }) {
    const s = cfg.hat.style;
    if (s === 'none') return;
    const c1 = this.mat(cfg.hat.color);
    const c2 = this.mat(cfg.hat.color2 ?? '#FFFFFF');
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, outline = 0.03) => {
      const o = this.mesh(geo, mat, outline);
      o.position.set(x, y, z);
      headPivot.add(o);
      return o;
    };
    const top = head.h;
    switch (s) {
      case 'cap':
        add(roundedBox(head.w * 1.04, 0.42, head.d * 1.04, 0.45), c1, 0, top + 0.05, 0);
        add(roundedBox(head.w * 0.75, 0.07, 0.6, 0.3), c1, 0, top - 0.08, head.d / 2 + 0.22);
        add(new THREE.SphereGeometry(0.08, 8, 6), c2, 0, top + 0.28, 0);
        break;
      case 'beanie':
        add(roundedBox(head.w * 1.06, 0.62, head.d * 1.06, 0.5), c1, 0, top + 0.02, -0.02);
        add(roundedBox(head.w * 1.1, 0.2, head.d * 1.1, 0.4), c2, 0, top - 0.24, -0.02);
        add(new THREE.SphereGeometry(0.17, 12, 10), c2, 0, top + 0.42, 0);
        break;
      case 'crown': {
        const gold = this.mat('#FFC83D', { emissive: 0x332200 });
        add(new THREE.CylinderGeometry(head.w * 0.42, head.w * 0.42, 0.26, 8, 1, true), this.mat('#FFC83D', { side: THREE.DoubleSide, emissive: 0x332200 }), 0, top + 0.12, 0, 0);
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          add(new THREE.ConeGeometry(0.1, 0.24, 4), gold, Math.cos(a) * head.w * 0.42, top + 0.36, Math.sin(a) * head.w * 0.42, 0.02);
        }
        add(new THREE.SphereGeometry(0.08, 8, 6), c1, 0, top + 0.14, head.w * 0.42 + 0.02, 0);
        break;
      }
      case 'party': {
        const cone = add(new THREE.ConeGeometry(0.38, 0.9, 16), c1, 0.15, top + 0.4, 0);
        cone.rotation.z = -0.2;
        add(new THREE.SphereGeometry(0.12, 10, 8), c2, 0.25, top + 0.86, 0);
        break;
      }
      case 'bunny':
        for (const side of [-1, 1]) {
          const ear = add(roundedBox(0.26, 0.9, 0.1, 0.45), c1, side * 0.32, top + 0.4, -0.1);
          ear.rotation.z = -side * 0.15;
          const inner = add(roundedBox(0.12, 0.6, 0.04, 0.45), this.mat('#FF7AA8'), side * 0.32, top + 0.4, -0.04, 0);
          inner.rotation.z = -side * 0.15;
        }
        break;
      case 'cat':
        for (const side of [-1, 1]) {
          const ear = add(new THREE.ConeGeometry(0.26, 0.42, 4), c1, side * 0.5, top + 0.15, 0);
          ear.rotation.y = Math.PI / 4;
        }
        break;
      case 'panda':
        for (const side of [-1, 1]) add(new THREE.SphereGeometry(0.24, 14, 10), this.mat('#1E1B2E'), side * (head.w / 2 - 0.15), top + 0.05, -0.1, 0.02);
        break;
      case 'tophat':
        add(new THREE.CylinderGeometry(0.75, 0.75, 0.06, 24), c1, 0, top + 0.02, 0);
        add(new THREE.CylinderGeometry(0.46, 0.46, 0.65, 24), c1, 0, top + 0.36, 0);
        add(new THREE.CylinderGeometry(0.47, 0.47, 0.12, 24), c2, 0, top + 0.12, 0, 0);
        break;
      case 'flower': {
        const cx = head.w * 0.32, cy = top - 0.02, cz = head.d * 0.22;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          add(new THREE.SphereGeometry(0.12, 10, 8), c1, cx + Math.cos(a) * 0.15, cy + Math.sin(a) * 0.15, cz, 0.015);
        }
        add(new THREE.SphereGeometry(0.1, 10, 8), this.mat('#FFC83D'), cx, cy, cz + 0.05, 0.015);
        break;
      }
      case 'horn': {
        const h = add(new THREE.ConeGeometry(0.13, 0.6, 12), c1, 0, top + 0.25, head.d * 0.25);
        h.rotation.x = 0.35;
        break;
      }
    }
  }

  private addGlasses(cfg: AvatarConfig, headPivot: THREE.Group, head: { w: number; h: number; d: number }) {
    const s = cfg.glasses.style;
    if (s === 'none') return;
    const col = this.mat(cfg.glasses.color);
    const eyeY = head.h * (1 - 15 / 28);
    const z = head.d / 2 + 0.04;
    const ex = head.w * 0.1875;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, zz = z, outline = 0) => {
      const o = this.mesh(geo, mat, outline);
      o.position.set(x, y, zz);
      headPivot.add(o);
      return o;
    };
    const bridge = () => add(new THREE.BoxGeometry(0.16, 0.04, 0.04), col, 0, eyeY + 0.04);
    const shape = (kind: 'star' | 'heart', r: number) => {
      const sh = new THREE.Shape();
      if (kind === 'star') {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 + Math.PI / 2;
          const rr = i % 2 ? r * 0.45 : r;
          i ? sh.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : sh.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
        }
      } else {
        sh.moveTo(0, -r * 0.9);
        sh.bezierCurveTo(r * 1.4, -r * 0.1, r * 0.6, r * 1.1, 0, r * 0.45);
        sh.bezierCurveTo(-r * 0.6, r * 1.1, -r * 1.4, -r * 0.1, 0, -r * 0.9);
      }
      const hole = new THREE.Path();
      hole.absarc(0, 0, r * 0.38, 0, Math.PI * 2, true);
      sh.holes.push(hole);
      return new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false });
    };
    switch (s) {
      case 'round':
        for (const side of [-1, 1]) add(new THREE.TorusGeometry(0.2, 0.035, 8, 24), col, side * ex, eyeY);
        bridge();
        break;
      case 'square':
        for (const side of [-1, 1]) {
          add(new THREE.BoxGeometry(0.44, 0.05, 0.05), col, side * ex, eyeY + 0.17);
          add(new THREE.BoxGeometry(0.44, 0.05, 0.05), col, side * ex, eyeY - 0.17);
          add(new THREE.BoxGeometry(0.05, 0.36, 0.05), col, side * ex - 0.2, eyeY);
          add(new THREE.BoxGeometry(0.05, 0.36, 0.05), col, side * ex + 0.2, eyeY);
        }
        bridge();
        break;
      case 'sun':
        for (const side of [-1, 1]) add(roundedBox(0.46, 0.3, 0.05, 0.3), this.mat('#1E1B2E'), side * ex, eyeY, z, 0.015);
        add(new THREE.BoxGeometry(head.w * 0.9, 0.05, 0.04), col, 0, eyeY + 0.12);
        break;
      case 'star':
      case 'heart':
        for (const side of [-1, 1]) add(shape(s, 0.26), col, side * ex, eyeY, z - 0.02);
        bridge();
        break;
      case 'mask': {
        const sh = new THREE.Shape();
        const w = head.w * 0.46, h = 0.2;
        sh.moveTo(-w, -h);
        sh.lineTo(w, -h);
        sh.lineTo(w, h);
        sh.lineTo(-w, h);
        sh.lineTo(-w, -h);
        for (const side of [-1, 1]) {
          const hole = new THREE.Path();
          hole.absellipse(side * ex, 0, 0.13, 0.11, 0, Math.PI * 2, true, 0);
          sh.holes.push(hole);
        }
        add(new THREE.ExtrudeGeometry(sh, { depth: 0.04, bevelEnabled: false }), col, 0, eyeY, z - 0.02);
        break;
      }
    }
  }

  private addBack(
    cfg: AvatarConfig,
    body: THREE.Group,
    o: { torso: { w: number; h: number; d: number }; leg: { h: number }; flappers: THREE.Object3D[]; swayers: THREE.Object3D[] },
  ) {
    const s = cfg.back.style;
    if (s === 'none') return;
    const { torso, leg } = o;
    const c1 = this.mat(cfg.back.color);
    const c2 = this.mat(cfg.back.color2 ?? '#FFFFFF');
    const cy = leg.h + torso.h / 2;
    const bz = -torso.d / 2;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, outline = 0.03, parent: THREE.Object3D = body) => {
      const m = this.mesh(geo, mat, outline);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const wingShape = (kind: 'wing' | 'butterfly') => {
      const sh = new THREE.Shape();
      if (kind === 'wing') {
        sh.moveTo(0, 0);
        sh.bezierCurveTo(0.4, 0.5, 1.0, 0.7, 1.2, 0.5);
        sh.bezierCurveTo(1.0, 0.3, 1.0, 0.1, 0.9, 0.0);
        sh.bezierCurveTo(0.8, -0.15, 0.7, -0.25, 0.55, -0.3);
        sh.bezierCurveTo(0.35, -0.3, 0.15, -0.2, 0, 0);
      } else {
        sh.moveTo(0, 0);
        sh.bezierCurveTo(0.3, 0.7, 0.9, 0.8, 0.85, 0.3);
        sh.bezierCurveTo(0.8, 0.05, 0.4, 0.0, 0.2, 0.0);
        sh.bezierCurveTo(0.6, -0.1, 0.75, -0.5, 0.45, -0.6);
        sh.bezierCurveTo(0.2, -0.65, 0.05, -0.3, 0, 0);
      }
      return new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false });
    };
    switch (s) {
      case 'backpack': {
        add(roundedBox(torso.w * 0.74, torso.h * 0.82, 0.36, 0.35), c1, 0, cy, bz - 0.17);
        add(roundedBox(torso.w * 0.5, torso.h * 0.32, 0.12, 0.35), c2, 0, cy - torso.h * 0.18, bz - 0.38);
        for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.12, torso.h * 0.85, 0.04), c1, side * torso.w * 0.27, cy + 0.02, torso.d / 2 + 0.03, 0);
        break;
      }
      case 'wings':
      case 'butterfly':
        for (const side of [-1, 1]) {
          const pivot = new THREE.Group();
          pivot.position.set(side * 0.12, cy + torso.h * 0.15, bz - 0.06);
          const geo = wingShape(s === 'wings' ? 'wing' : 'butterfly');
          const w = add(geo, side === 1 ? c1 : s === 'butterfly' ? c2 : c1, 0, 0, 0, 0.025, pivot);
          if (side === -1) w.rotation.y = Math.PI; // mirror without negative scale (keeps the outline correct)
          pivot.rotation.y = side * 0.5;
          pivot.userData.side = side;
          body.add(pivot);
          o.flappers.push(pivot);
        }
        break;
      case 'cape': {
        const pivot = new THREE.Group();
        pivot.position.set(0, leg.h + torso.h - 0.05, bz - 0.05);
        const capeMat = this.mat(cfg.back.color, { side: THREE.DoubleSide });
        add(roundedBox(torso.w * 1.05, torso.h * 1.55, 0.05, 0.2), capeMat, 0, -torso.h * 0.75, 0, 0.02, pivot);
        pivot.rotation.x = 0.12;
        body.add(pivot);
        o.swayers.push(pivot);
        break;
      }
      case 'jetpack':
        for (const side of [-1, 1]) {
          add(new THREE.CylinderGeometry(0.17, 0.17, torso.h * 0.8, 16), c1, side * 0.22, cy, bz - 0.2);
          const flame = add(new THREE.ConeGeometry(0.13, 0.35, 12), this.mat('#FF6B3D', { emissive: 0x662200 }), side * 0.22, cy - torso.h * 0.55, bz - 0.2, 0);
          flame.rotation.x = Math.PI;
          o.swayers.push(flame);
        }
        break;
      case 'shell': {
        const sh = add(new THREE.SphereGeometry(0.6, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), c1, 0, cy, bz - 0.02);
        sh.rotation.x = -Math.PI / 2;
        sh.scale.set(torso.w / 1.1, torso.h / 1.1, 0.7);
        break;
      }
      case 'tail': {
        const t = add(roundedBox(0.22, 0.22, 0.7, 0.45), c1, 0, leg.h + 0.15, bz - 0.3);
        t.rotation.x = -0.6;
        add(new THREE.SphereGeometry(0.14, 10, 8), c2, 0, leg.h + 0.4, bz - 0.62, 0.02);
        o.swayers.push(t);
        break;
      }
    }
  }

  private clearRig() {
    if (this.rig) this.scene.remove(this.rig.root);
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.rig = null;
  }

  /** Advance animations (seconds since last frame). */
  update(dt: number) {
    this.clock += dt;
    const r = this.rig;
    if (!r) return;
    const t = this.clock;
    // idle
    r.root.position.y = 0;
    r.root.rotation.set(0, this.yaw, 0);
    r.root.scale.set(1, 1, 1);
    r.body.position.y = Math.sin(t * 2.2) * 0.02;
    r.head.rotation.set(Math.sin(t * 0.6) * 0.04, Math.sin(t * 0.7) * 0.18, Math.sin(t * 0.9) * 0.04);
    r.armL.rotation.set(Math.sin(t * 2.2) * 0.06, 0, -0.08);
    r.armR.rotation.set(-Math.sin(t * 2.2) * 0.06, 0, 0.08);
    r.legL.rotation.set(0, 0, 0);
    r.legR.rotation.set(0, 0, 0);
    let flap = 6;
    const e = this.emote;
    if (e) {
      const k = t - e.start;
      const dur = EMOTE_DURATION[e.name];
      if (k > dur) this.emote = null;
      else {
        const ease = Math.min(1, k * 4, (dur - k) * 4);
        if (e.name === 'saludar') {
          r.armR.rotation.z = 0.08 + ease * (2.5 + Math.sin(k * 14) * 0.35);
          r.head.rotation.z = ease * 0.12;
          r.body.rotation.z = ease * 0.05;
        } else if (e.name === 'bailar') {
          const b = k * 7;
          r.root.rotation.y = this.yaw + Math.sin(b * 0.5) * 0.6 * ease;
          r.body.position.y = Math.abs(Math.sin(b)) * 0.12 * ease;
          r.armL.rotation.z = -(0.3 + (1 + Math.sin(b)) * 0.9) * ease;
          r.armR.rotation.z = (0.3 + (1 + Math.cos(b)) * 0.9) * ease;
          r.legL.rotation.x = Math.sin(b) * 0.35 * ease;
          r.legR.rotation.x = -Math.sin(b) * 0.35 * ease;
          r.head.rotation.z = Math.sin(b) * 0.2 * ease;
        } else if (e.name === 'saltar') {
          const cycle = (k / dur) * 2; // two hops
          const ph = cycle % 1;
          const up = Math.sin(ph * Math.PI);
          r.root.position.y = up * 0.9;
          const squash = ph < 0.08 || ph > 0.92 ? 0.9 : 1.04;
          r.root.scale.set(2 - squash, squash, 2 - squash);
          r.armL.rotation.z = -(0.2 + up * 2.2);
          r.armR.rotation.z = 0.2 + up * 2.2;
          r.legL.rotation.x = up * 0.3;
          r.legR.rotation.x = up * 0.3;
          flap = 14;
        }
      }
    }
    for (const f of r.flappers) f.rotation.y = (f.userData.side as number) * (0.5 + Math.sin(t * flap) * 0.28);
    for (const s of r.swayers) s.rotation.x = (s.userData.baseX ??= s.rotation.x) + Math.sin(t * 3) * 0.06;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Renders a square portrait (bust) and returns RGBA pixels (top-down), supersampled for smooth edges. */
  snapshot(size = 320, background = 0xffc83d): Img {
    const ss = 2;
    const px = size * ss;
    const rt = new THREE.WebGLRenderTarget(px, px, { depthBuffer: true });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 100);
    this.frame(cam, 'bust');
    const prevEmote = this.emote;
    const prevYaw = this.yaw;
    this.emote = null;
    this.yaw = -0.3;
    const prevClock = this.clock;
    this.clock = 0;
    this.update(0);
    const prevColor = new THREE.Color();
    this.renderer.getClearColor(prevColor);
    const prevAlpha = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(rt);
    this.renderer.setClearColor(background, 1);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    const buf = new Uint8Array(px * px * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(prevColor, prevAlpha);
    rt.dispose();
    this.emote = prevEmote;
    this.yaw = prevYaw;
    this.clock = prevClock;
    // GL rows are bottom-up
    const big: Img = { w: px, h: px, data: new Uint8ClampedArray(px * px * 4) };
    for (let y = 0; y < px; y++) big.data.set(buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    for (let i = 3; i < big.data.length; i += 4) big.data[i] = 255;
    return resizeImg(big, size, size);
  }

  dispose() {
    this.clearRig();
    this.texture?.dispose();
    this.bodyMat.dispose();
    this.outlineMat.dispose();
    this.renderer.dispose();
  }
}
