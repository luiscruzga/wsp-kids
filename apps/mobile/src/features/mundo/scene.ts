/**
 * Mundo Pandi: the three.js scene. Platform-agnostic like the 3D avatar: the host gives a
 * WebGLRenderer (web canvas or expo-gl context) and calls `tick(dt)`; it only renders when
 * something changed or is animating, so an idle world costs no battery.
 *
 * Blocks are two InstancedMeshes (solid + see-through) tinted per instance. Each face carries a
 * small generated texture with a darker rim: the "sticker" outline of Pandi.
 */
import * as THREE from 'three';

import { resizeImg, type Img } from '@/features/avatar3d/pixels';
import { BLOCK_BY_INDEX, WORLD_COLORS } from './blocks';
import { areaOf, bounds, cellOf, keyOf, MAX_BLOCKS, newWorld, PORTAL, raycast, sameArea, SX, SY, SZ, type Area, type Cell, type Change, type Edit, type Hit, type World } from './logic';

const CAPACITY = MAX_BLOCKS;
/** How long the meadow takes to grow to its new size (s). */
const GROW_TIME = 0.7;
const MIN_DIST = 6;
const GHOST_CAPACITY = 2600;
const PARTICLES = 120;
const POP = 0.34;

function rimTexture() {
  const n = 32;
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const d = Math.min(x, y, n - 1 - x, n - 1 - y);
      const v = d < 2 ? 96 : d < 3 ? 214 : 255;
      data.set([v, v, v, 255], (y * n + x) * 4);
    }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

const easeOutBack = (t: number) => {
  const c1 = 1.9;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};

interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  max: number;
  size: number;
}

export class MundoScene {
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1400);
  reducedMotion = false;

  private world: World = newWorld();
  /** One finger: turn the camera ('orbit') or slide over the world ('pan'). */
  dragMode: 'orbit' | 'pan' = 'orbit';
  /** Called when the meadow grows or shrinks (not when a world is loaded). */
  onAreaChange?: (area: Area, grew: boolean) => void;
  private areaNow: Area = areaOf(this.world);
  /** Meadow drawn right now (animates toward `areaNow`). */
  private shown = { x0: 0, z0: 0, x1: 0, z1: 0 };
  private growFrom = { x0: 0, z0: 0, x1: 0, z1: 0 };
  private growT = 1;
  private meadow!: THREE.Mesh;
  private dirt!: THREE.Mesh;
  private rim!: THREE.Mesh;
  private grid!: THREE.LineSegments;
  private gridMat!: THREE.LineBasicMaterial;
  private meadowMat!: THREE.MeshLambertMaterial;
  private clouds = new THREE.Group();
  private portalGroup = new THREE.Group();
  private portalGeo = new THREE.TorusGeometry(0.95, 0.14, 10, 32);
  private swirlGeo = new THREE.CircleGeometry(0.82, 28);
  private portalMat = new THREE.MeshBasicMaterial({ color: WORLD_COLORS.portalRing });
  private portalIdleMat = new THREE.MeshBasicMaterial({ color: WORLD_COLORS.portalIdle });
  private swirlMat = new THREE.MeshBasicMaterial({ color: WORLD_COLORS.portalSwirl, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  private geo = new THREE.BoxGeometry(1, 1, 1);
  private tex = rimTexture();
  private solidMat = new THREE.MeshLambertMaterial({ map: this.tex });
  private glassMat = new THREE.MeshLambertMaterial({ map: this.tex, transparent: true, opacity: 0.62, depthWrite: false });
  private ghostMat = new THREE.MeshLambertMaterial({ map: this.tex, transparent: true, opacity: 0.6 });
  private partMat = new THREE.MeshBasicMaterial();
  private solid = new THREE.InstancedMesh(this.geo, this.solidMat, CAPACITY);
  private glass = new THREE.InstancedMesh(this.geo, this.glassMat, CAPACITY);
  private ghost = new THREE.InstancedMesh(this.geo, this.ghostMat, GHOST_CAPACITY);
  private parts = new THREE.InstancedMesh(this.geo, this.partMat, PARTICLES);
  private disposables: { dispose: () => void }[] = [];
  /** key → instance slot (to animate single blocks without rebuilding). */
  private slot = new Map<number, { mesh: THREE.InstancedMesh; i: number }>();
  /** key → clock time when its pop starts. */
  private pops = new Map<number, number>();
  private particles: Particle[] = [];
  private partColors: THREE.Color[] = [];
  private clock = 0;
  private dirty = true;
  private ghostOn = false;

  // orbit camera
  target = new THREE.Vector3(SX / 2, 1.5, SZ / 2);
  yaw = Math.PI / 4;
  pitch = 0.62;
  dist = 40;
  /** Smooth zoom (buttons): `dist` eases toward it. */
  private distGoal = 40;
  private targetGoal: THREE.Vector3 | null = null;

  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private s = new THREE.Vector3();
  private col = new THREE.Color();
  private ray = new THREE.Raycaster();

  constructor(
    public renderer: THREE.WebGLRenderer,
    private width: number,
    private height: number,
    dark = false,
  ) {
    const hemi = new THREE.HemisphereLight(0xffffff, 0x8a7fb0, 1.7);
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(0.6, 1, 0.35);
    this.scene.add(hemi, sun);
    this.setDark(dark);

    // the island: meadow on top, a dirt layer under it and an ink rim (sized in setGroundBox)
    const box = new THREE.BoxGeometry(1, 1, 1);
    this.meadowMat = new THREE.MeshLambertMaterial({ color: WORLD_COLORS.ground });
    const dirtMat = new THREE.MeshLambertMaterial({ color: WORLD_COLORS.dirt });
    const rimMat = new THREE.MeshBasicMaterial({ color: WORLD_COLORS.grid });
    this.meadow = new THREE.Mesh(box, this.meadowMat);
    this.dirt = new THREE.Mesh(box, dirtMat);
    this.rim = new THREE.Mesh(box, rimMat);
    this.gridMat = new THREE.LineBasicMaterial({ color: WORLD_COLORS.grid, transparent: true, opacity: 0.14 });
    this.grid = new THREE.LineSegments(new THREE.BufferGeometry(), this.gridMat);
    this.scene.add(this.rim, this.dirt, this.meadow, this.grid);

    // chunky clouds around the island (moved when it grows)
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 9; i++) {
      const w = 5 + (i % 4) * 1.6;
      const c = new THREE.Group();
      const a = new THREE.Mesh(this.geo, cloudMat);
      a.scale.set(w, 1.6, w * 0.55);
      const b = new THREE.Mesh(this.geo, cloudMat);
      b.scale.set(w * 0.55, 1.4, w * 0.4);
      b.position.set(w * 0.1, 1.4, 0);
      c.add(a, b);
      c.userData = { angle: (i / 9) * Math.PI * 2 + (i % 2) * 0.3, y: 5 + ((i * 7) % 9), out: 14 + ((i * 5) % 12) };
      this.clouds.add(c);
    }
    this.scene.add(this.clouds, this.portalGroup);
    this.disposables.push(box, this.meadowMat, dirtMat, rimMat, this.gridMat, cloudMat, this.portalGeo, this.swirlGeo, this.portalMat, this.portalIdleMat, this.swirlMat);
    this.setGroundBox(this.areaNow);

    for (const mesh of [this.solid, this.glass, this.ghost, this.parts]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    }
    this.glass.renderOrder = 1;
    this.ghost.renderOrder = 2;
    this.parts.renderOrder = 3;
    // allocate instance colors up front
    this.solid.setColorAt(0, this.col.set(0xffffff));
    this.glass.setColorAt(0, this.col);
    this.parts.setColorAt(0, this.col);
    this.ghost.setColorAt(0, this.col);
    this.scene.add(this.solid, this.glass, this.ghost, this.parts);
    this.resize(width, height);
  }

  setDark(dark: boolean) {
    this.renderer.setClearColor(new THREE.Color(dark ? WORLD_COLORS.skyNight : WORLD_COLORS.sky), 1);
    this.dirty = true;
  }

  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ───────────── camera ─────────────

  private placeCamera(cam: THREE.PerspectiveCamera, target: THREE.Vector3, yaw: number, pitch: number, dist: number) {
    const cp = Math.cos(pitch);
    cam.position.set(target.x + dist * cp * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * cp * Math.cos(yaw));
    cam.lookAt(target);
    cam.updateMatrixWorld();
  }

  /** Farthest the camera may go: enough to see the whole island. */
  private get maxDist() {
    const a = this.areaNow;
    return Math.max(60, Math.max(a.x1 - a.x0, a.z1 - a.z0) * 1.9);
  }

  /** Drag: pixels. */
  rotate(dx: number, dy: number) {
    this.yaw -= dx * 0.008;
    this.pitch = Math.max(0.1, Math.min(1.5, this.pitch + dy * 0.006));
    this.dirty = true;
  }

  /** factor > 1 zooms out (pinch / wheel: immediate). */
  zoom(factor: number) {
    this.dist = Math.max(MIN_DIST, Math.min(this.maxDist, this.dist * factor));
    this.distGoal = this.dist;
    this.dirty = true;
  }

  /** Buttons: a smooth step in or out. */
  zoomStep(dir: 1 | -1) {
    this.distGoal = Math.max(MIN_DIST, Math.min(this.maxDist, this.distGoal * (dir > 0 ? 0.62 : 1.6)));
    this.dirty = true;
  }

  get zoomLimits() {
    return { atMin: this.distGoal <= MIN_DIST + 0.01, atMax: this.distGoal >= this.maxDist - 0.01 };
  }

  /** Slide the look-at point over the ground (pixels). */
  pan(dx: number, dy: number) {
    const k = (this.dist / Math.max(200, this.height)) * 0.9;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // right = (cos, 0, -sin) · forward on ground = (-sin, 0, -cos)
    this.target.x += (-dx * cos - dy * sin) * k;
    this.target.z += (dx * sin - dy * cos) * k;
    this.clampTarget(this.target);
    this.targetGoal = null;
    this.dirty = true;
  }

  /** Keyboard / arrows: slide by blocks relative to the view (x right, y forward). */
  nudge(right: number, forward: number) {
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    const step = Math.max(1, this.dist * 0.04);
    this.target.x += (right * cos - forward * sin) * step;
    this.target.z += (-right * sin - forward * cos) * step;
    this.clampTarget(this.target);
    this.targetGoal = null;
    this.dirty = true;
  }

  private clampTarget(t: THREE.Vector3) {
    const a = this.areaNow;
    t.x = Math.max(a.x0 - 2, Math.min(a.x1 + 2, t.x));
    t.z = Math.max(a.z0 - 2, Math.min(a.z1 + 2, t.z));
  }

  /** Back to a cozy view of what is built (or the middle of the island). */
  resetCamera() {
    const b = bounds(this.world);
    const a = this.areaNow;
    const c = b ? new THREE.Vector3((b.min.x + b.max.x + 1) / 2, 1.5, (b.min.z + b.max.z + 1) / 2) : new THREE.Vector3((a.x0 + a.x1) / 2, 1.5, (a.z0 + a.z1) / 2);
    const size = b ? Math.max(b.max.x - b.min.x, b.max.z - b.min.z, b.max.y - b.min.y) + 1 : 16;
    this.targetGoal = c;
    this.yaw = Math.PI / 4;
    this.pitch = 0.62;
    this.distGoal = Math.max(18, Math.min(this.maxDist, size * 1.7 + 10));
    this.dirty = true;
  }

  /** Bird's-eye view of the whole island. */
  showAll() {
    const a = this.areaNow;
    this.targetGoal = new THREE.Vector3((a.x0 + a.x1) / 2, 0, (a.z0 + a.z1) / 2);
    this.pitch = Math.max(this.pitch, 0.9);
    this.distGoal = this.maxDist * 0.92;
    this.dirty = true;
  }

  get area(): Area {
    return this.areaNow;
  }

  /** What is under a point of the view (pixels from its top-left corner). */
  pick(x: number, y: number, viewW: number, viewH: number): Hit | null {
    this.placeCamera(this.camera, this.target, this.yaw, this.pitch, this.dist);
    this.ray.setFromCamera(new THREE.Vector2((x / Math.max(1, viewW)) * 2 - 1, -((y / Math.max(1, viewH)) * 2 - 1)), this.camera);
    const o = this.ray.ray.origin;
    const d = this.ray.ray.direction;
    return raycast(this.world, [o.x, o.y, o.z], [d.x, d.y, d.z], this.areaNow);
  }

  // ───────────── world ─────────────

  /** Replaces the whole world (no animation). */
  setWorld(world: World) {
    this.world = world;
    this.pops.clear();
    this.areaNow = areaOf(world);
    this.growT = 1;
    this.setGroundBox(this.areaNow);
    this.rebuild();
  }

  /** The world map changed outside `applyChanges` (undo, redo, clear…): redraw it. */
  refresh() {
    this.pops.clear();
    this.rebuild();
  }

  /**
   * Call after the world map was edited. `animate`: 'pop' for a single block, 'rise' for a
   * blueprint (floors appear from the ground up), 'none' for undo/redo.
   */
  applyChanges(changes: Change[], animate: 'pop' | 'rise' | 'none' = 'pop') {
    if (!changes.length) return;
    const anim = this.reducedMotion ? 'none' : animate;
    let minY = SY;
    if (anim === 'rise') for (const c of changes) if (c.to) minY = Math.min(minY, cellOf(c.k).y);
    let puffs = 0;
    for (const c of changes) {
      const cell = cellOf(c.k);
      if (c.to && anim !== 'none') {
        const delay = anim === 'rise' ? (cell.y - minY) * 0.05 + ((cell.x * 7 + cell.z * 13) % 5) * 0.008 : 0;
        this.pops.set(c.k, this.clock + delay);
      } else this.pops.delete(c.k);
      if (!c.to && c.from && anim !== 'none' && puffs < 6) {
        puffs++;
        this.puff(cell, BLOCK_BY_INDEX[c.from]?.color ?? WORLD_COLORS.ghost, changes.length > 6 ? 3 : 9);
      } else if (c.to && anim === 'pop') this.puff(cell, BLOCK_BY_INDEX[c.to]?.color ?? WORLD_COLORS.ghost, 5, true);
    }
    this.rebuild();
  }

  private popScale(k: number): number {
    const start = this.pops.get(k);
    if (start === undefined) return 1;
    const t = (this.clock - start) / POP;
    if (t <= 0) return 0.0001;
    if (t >= 1) {
      this.pops.delete(k);
      return 1;
    }
    return Math.max(0.0001, easeOutBack(t));
  }

  private setInstance(mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, scale: number) {
    this.v.set(x + 0.5, y + 0.5, z + 0.5);
    this.s.set(scale, scale, scale);
    this.m.compose(this.v, this.q, this.s);
    mesh.setMatrixAt(i, this.m);
  }

  private rebuild() {
    const w = this.world;
    this.slot.clear();
    let ns = 0;
    let ng = 0;
    this.updateArea();
    const solidAt = (x: number, y: number, z: number) => {
      if (x < 0 || z < 0 || x >= SX || z >= SZ || y >= SY) return false;
      if (y < 0) return true; // the ground hides the bottom face
      const b = w.get(keyOf(x, y, z));
      return !!b && !BLOCK_BY_INDEX[b]?.opacity && !this.pops.has(keyOf(x, y, z));
    };
    for (const [k, b] of w) {
      const def = BLOCK_BY_INDEX[b];
      if (!def) continue;
      const { x, y, z } = cellOf(k);
      // fully buried blocks are never seen
      if (solidAt(x + 1, y, z) && solidAt(x - 1, y, z) && solidAt(x, y + 1, z) && solidAt(x, y - 1, z) && solidAt(x, y, z + 1) && solidAt(x, y, z - 1)) continue;
      const mesh = def.opacity ? this.glass : this.solid;
      const i = def.opacity ? ng++ : ns++;
      this.setInstance(mesh, i, x, y, z, this.popScale(k));
      mesh.setColorAt(i, this.col.set(def.color));
      this.slot.set(k, { mesh, i });
    }
    this.solid.count = ns;
    this.glass.count = ng;
    this.buildPortals();
    for (const mesh of [this.solid, this.glass]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    this.dirty = true;
  }

  // ───────────── island ─────────────

  private updateArea() {
    const next = areaOf(this.world);
    if (sameArea(next, this.areaNow)) return;
    const grew = next.x1 - next.x0 + next.z1 - next.z0 > this.areaNow.x1 - this.areaNow.x0 + this.areaNow.z1 - this.areaNow.z0;
    this.areaNow = next;
    this.growFrom = { ...this.shown };
    this.growT = this.reducedMotion ? 1 : 0;
    if (this.reducedMotion) this.setGroundBox(next);
    this.onAreaChange?.(next, grew);
  }

  /** Sizes the meadow, dirt, rim, grid and clouds to a box (also mid-animation). */
  private setGroundBox(a: { x0: number; z0: number; x1: number; z1: number }) {
    this.shown = { ...a };
    const w = a.x1 - a.x0;
    const d = a.z1 - a.z0;
    const cx = (a.x0 + a.x1) / 2;
    const cz = (a.z0 + a.z1) / 2;
    this.meadow.scale.set(w, 0.8, d);
    this.meadow.position.set(cx, -0.4, cz);
    this.dirt.scale.set(w - 0.4, 2.2, d - 0.4);
    this.dirt.position.set(cx, -1.9, cz);
    this.rim.scale.set(w + 0.5, 3.1, d + 0.5);
    this.rim.position.set(cx, -1.62, cz);
    // grid lines on whole cells only
    const gx0 = Math.ceil(a.x0);
    const gz0 = Math.ceil(a.z0);
    const pts: number[] = [];
    for (let i = gx0; i <= a.x1; i++) pts.push(i, 0.012, a.z0, i, 0.012, a.z1);
    for (let i = gz0; i <= a.z1; i++) pts.push(a.x0, 0.012, i, a.x1, 0.012, i);
    this.grid.geometry.dispose();
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.grid.geometry = g;
    const r = Math.max(w, d) / 2;
    for (const c of this.clouds.children) {
      const u = c.userData as { angle: number; y: number; out: number };
      c.position.set(cx + Math.cos(u.angle) * (r + u.out), u.y, cz + Math.sin(u.angle) * (r + u.out));
    }
    this.dirty = true;
  }

  /** A spinning ring + swirl on every portal column (gold when it leads somewhere). */
  private buildPortals() {
    for (const c of [...this.portalGroup.children]) this.portalGroup.remove(c);
    for (const [k, b] of this.world) {
      if (b !== PORTAL) continue;
      const { x, y, z } = cellOf(k);
      if (y > 0 && this.world.get(keyOf(x, y - 1, z)) === PORTAL) continue;
      let top = y;
      while (top + 1 < SY && this.world.get(keyOf(x, top + 1, z)) === PORTAL) top++;
      const linked = !!this.world.portals.get(k);
      const g = new THREE.Group();
      g.position.set(x + 0.5, (y + top + 1) / 2, z + 0.5);
      const h = (top - y + 1) / 2;
      const ring = new THREE.Mesh(this.portalGeo, linked ? this.portalMat : this.portalIdleMat);
      ring.scale.set(1, h, 1);
      const swirl = new THREE.Mesh(this.swirlGeo, this.swirlMat);
      swirl.scale.set(1, h, 1);
      ring.renderOrder = 4;
      swirl.renderOrder = 4;
      g.add(ring, swirl);
      g.userData = { linked };
      this.portalGroup.add(g);
    }
  }

  // ───────────── ghost preview ─────────────

  /** Translucent preview of blocks that are about to be built (their real colors). */
  setGhost(cells: Edit[] | null) {
    const n = Math.min(cells?.length ?? 0, GHOST_CAPACITY);
    for (let i = 0; i < n; i++) {
      const c = cells![i]!;
      this.setInstance(this.ghost, i, c.x, c.y, c.z, 1.02);
      this.ghost.setColorAt(i, this.col.set(BLOCK_BY_INDEX[c.b]?.color ?? WORLD_COLORS.ghost));
    }
    this.ghost.count = n;
    this.ghost.instanceMatrix.needsUpdate = true;
    if (this.ghost.instanceColor) this.ghost.instanceColor.needsUpdate = true;
    this.ghostOn = n > 0;
    this.dirty = true;
  }

  // ───────────── particles ─────────────

  private puff(cell: Cell, color: string, count: number, small = false) {
    for (let i = 0; i < count; i++) {
      if (this.particles.length >= PARTICLES) {
        this.particles.shift();
        this.partColors.shift();
      }
      const a = Math.random() * Math.PI * 2;
      const sp = (small ? 1.6 : 2.6) + Math.random() * 2;
      this.particles.push({
        x: cell.x + 0.5,
        y: cell.y + 0.5,
        z: cell.z + 0.5,
        vx: Math.cos(a) * sp,
        vy: 2 + Math.random() * 3.5,
        vz: Math.sin(a) * sp,
        life: 0,
        max: 0.45 + Math.random() * 0.3,
        size: small ? 0.14 : 0.2 + Math.random() * 0.12,
      });
      this.partColors.push(new THREE.Color(color));
    }
  }

  // ───────────── loop ─────────────

  /** Advances animations. Returns true when a frame must be drawn. */
  tick(dt: number): boolean {
    this.clock += dt;
    let animating = false;
    if (this.growT < 1) {
      animating = true;
      this.growT = Math.min(1, this.growT + dt / GROW_TIME);
      const e = easeOutBack(this.growT);
      const f = this.growFrom;
      const t = this.areaNow;
      this.setGroundBox({ x0: f.x0 + (t.x0 - f.x0) * e, z0: f.z0 + (t.z0 - f.z0) * e, x1: f.x1 + (t.x1 - f.x1) * e, z1: f.z1 + (t.z1 - f.z1) * e });
      this.meadowMat.color.set(WORLD_COLORS.groundNew).lerp(this.col.set(WORLD_COLORS.ground), this.growT);
    }
    if (Math.abs(this.distGoal - this.dist) > 0.01) {
      animating = true;
      this.dist += (this.distGoal - this.dist) * Math.min(1, dt * (this.reducedMotion ? 30 : 7));
    }
    if (this.targetGoal) {
      animating = true;
      this.target.lerp(this.targetGoal, Math.min(1, dt * (this.reducedMotion ? 30 : 6)));
      if (this.target.distanceTo(this.targetGoal) < 0.02) {
        this.target.copy(this.targetGoal);
        this.targetGoal = null;
      }
    }
    if (this.portalGroup.children.length && !this.reducedMotion) {
      animating = true;
      this.portalGroup.children.forEach((g, i) => {
        const [ring, swirl] = g.children as THREE.Mesh[];
        ring!.rotation.y = this.clock * (g.userData.linked ? 1.6 : 0.5) + i;
        swirl!.rotation.y = ring!.rotation.y + Math.PI / 2;
        swirl!.rotation.z = this.clock * 3;
        (swirl!.material as THREE.MeshBasicMaterial).opacity = 0.45 + Math.sin(this.clock * 4) * 0.12;
      });
    }
    if (this.pops.size) {
      animating = true;
      for (const k of [...this.pops.keys()]) {
        const sl = this.slot.get(k);
        const scale = this.popScale(k);
        if (!sl) continue;
        const c = cellOf(k);
        this.setInstance(sl.mesh, sl.i, c.x, c.y, c.z, scale);
        sl.mesh.instanceMatrix.needsUpdate = true;
      }
      // blocks that were hidden while their neighbours popped
      if (!this.pops.size) this.rebuild();
    }
    if (this.particles.length) {
      animating = true;
      let n = 0;
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i]!;
        p.life += dt;
        if (p.life >= p.max) {
          this.particles.splice(i, 1);
          this.partColors.splice(i, 1);
          continue;
        }
        p.vy -= 14 * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.05, p.y + p.vy * dt);
        p.z += p.vz * dt;
      }
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i]!;
        const sc = p.size * (1 - p.life / p.max);
        this.v.set(p.x, p.y, p.z);
        this.s.set(sc, sc, sc);
        this.m.compose(this.v, this.q, this.s);
        this.parts.setMatrixAt(n, this.m);
        this.parts.setColorAt(n, this.partColors[i]!);
        n++;
      }
      this.parts.count = n;
      this.parts.instanceMatrix.needsUpdate = true;
      if (this.parts.instanceColor) this.parts.instanceColor.needsUpdate = true;
    } else if (this.parts.count) {
      this.parts.count = 0;
      animating = true;
    }
    if (this.ghostOn && !this.reducedMotion) {
      this.ghostMat.opacity = 0.6 + Math.sin(this.clock * 5) * 0.16;
      animating = true;
    }
    const draw = animating || this.dirty;
    return draw;
  }

  render() {
    this.dirty = false;
    this.placeCamera(this.camera, this.target, this.yaw, this.pitch, this.dist);
    this.renderer.render(this.scene, this.camera);
  }

  /** Square picture of the build from a nice angle (RGBA, top-down rows). */
  snapshot(size = 192): Img {
    const ss = 2;
    const px = size * ss;
    const rt = new THREE.WebGLRenderTarget(px, px, { depthBuffer: true });
    rt.texture.colorSpace = THREE.SRGBColorSpace;
    const cam = new THREE.PerspectiveCamera(36, 1, 0.1, 1400);
    const b = bounds(this.world);
    const target = b ? new THREE.Vector3((b.min.x + b.max.x + 1) / 2, (b.min.y + b.max.y + 1) / 2, (b.min.z + b.max.z + 1) / 2) : new THREE.Vector3((this.areaNow.x0 + this.areaNow.x1) / 2, 1, (this.areaNow.z0 + this.areaNow.z1) / 2);
    const radius = b ? Math.max(4, Math.hypot(b.max.x - b.min.x + 1, b.max.y - b.min.y + 1, b.max.z - b.min.z + 1) / 2) : 10;
    this.placeCamera(cam, target, Math.PI / 4, 0.5, (radius / Math.tan((cam.fov * Math.PI) / 360)) * 1.15);
    const ghostCount = this.ghost.count;
    const partCount = this.parts.count;
    this.ghost.count = 0;
    this.parts.count = 0;
    this.renderer.setRenderTarget(rt);
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    const buf = new Uint8Array(px * px * 4);
    this.renderer.readRenderTargetPixels(rt, 0, 0, px, px, buf);
    this.renderer.setRenderTarget(null);
    rt.dispose();
    this.ghost.count = ghostCount;
    this.parts.count = partCount;
    this.dirty = true;
    // GL rows are bottom-up
    const big: Img = { w: px, h: px, data: new Uint8ClampedArray(px * px * 4) };
    for (let y = 0; y < px; y++) big.data.set(buf.subarray((px - 1 - y) * px * 4, (px - y) * px * 4), y * px * 4);
    for (let i = 3; i < big.data.length; i += 4) big.data[i] = 255;
    return resizeImg(big, size, size);
  }

  dispose() {
    for (const d of this.disposables) d.dispose();
    this.grid.geometry.dispose();
    for (const mesh of [this.solid, this.glass, this.ghost, this.parts]) mesh.dispose();
    this.geo.dispose();
    this.tex.dispose();
    this.solidMat.dispose();
    this.glassMat.dispose();
    this.ghostMat.dispose();
    this.partMat.dispose();
    this.renderer.dispose();
  }
}
