/**
 * Walk mode on top of a `MundoScene`: the kid's blocky avatar (same skin atlas as the 3D avatar),
 * the conquest stars and a follow camera. The canvas host keeps drawing; `update()` is called by
 * the walk screen every frame.
 */
import * as THREE from 'three';

import { BODY_PRESETS } from '@/features/avatar3d/catalog';
import type { Img } from '@/features/avatar3d/pixels';
import { makeTexture, partGeometry } from '@/features/avatar3d/scene';
import type { AvatarConfig } from '@/lib/api-types';
import { palette } from '@/theme/tokens';

import { areaOf, type Area, type World } from '../logic';
import type { MundoScene } from '../scene';
import { arrivalSpot, makeWalker, placeStars, portalUnder, stepWalker, touchedStar, type Spot, type WalkInput, type Walker } from './physics';

const U = 0.1;
const AVATAR_SCALE = 0.4;
const STEP = 1 / 60;

export interface WalkEvents {
  onStar?: (taken: number, total: number) => void;
  onJump?: () => void;
  onLand?: () => void;
  /** Walked into a portal: where it leads ('' = a portal that leads nowhere yet). */
  onPortal?: (target: string) => void;
}

export class WalkLayer {
  readonly walker: Walker;
  readonly stars: Spot[];
  readonly taken: boolean[];
  private root = new THREE.Group();
  private legL = new THREE.Group();
  private legR = new THREE.Group();
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private body = new THREE.Group();
  private starMeshes: THREE.Mesh[] = [];
  private disposables: { dispose: () => void }[] = [];
  private acc = 0;
  private clock = 0;
  private stride = 0;
  private wasGround = true;
  private squash = 0;
  private area: Area;
  /** Portal the walker is inside (it must step out before the same one fires again). */
  private inPortal: number | null = null;

  constructor(
    private scene: MundoScene,
    private world: World,
    config: AvatarConfig,
    texture: Img,
    private events: WalkEvents = {},
    starCount = 5,
    /** Arrived through a portal of this world that leads back to `arrivalFrom`: appear next to it. */
    arrivalFrom?: string,
  ) {
    this.area = areaOf(world);
    const plan = placeStars(world, starCount);
    const arrival = arrivalFrom ? arrivalSpot(world, arrivalFrom, this.area) : null;
    this.walker = makeWalker(arrival ?? plan.spawn);
    this.stars = plan.stars;
    this.taken = plan.stars.map(() => false);
    this.buildAvatar(config, texture);
    this.buildStars();
    scene.scene.add(this.root);
    scene.zoom(12 / scene.dist);
    scene.pitch = 0.6;
    scene.yaw = 0;
    this.follow(1);
  }

  private keep<T extends { dispose: () => void }>(x: T): T {
    this.disposables.push(x);
    return x;
  }

  private buildAvatar(cfg: AvatarConfig, texture: Img) {
    const preset = BODY_PRESETS.find((p) => p.id === cfg.body) ?? BODY_PRESETS[0]!;
    const head = { w: 16 * U * preset.head, h: 14 * U * preset.head, d: 14 * U * preset.head };
    const torso = { w: 14 * U * preset.torso[0], h: 12 * U * preset.torso[1], d: 8 * U * preset.torso[2] };
    const arm = { w: 5 * U * preset.arm[0], h: 12 * U * preset.arm[1], d: 6 * U * preset.arm[0] };
    const leg = { w: 6 * U * preset.leg[0], h: 10 * U * preset.leg[1], d: 7 * U * preset.leg[0] };
    const tex = this.keep(makeTexture(texture));
    const mat = this.keep(new THREE.MeshLambertMaterial({ map: tex }));
    const ink = this.keep(new THREE.MeshBasicMaterial({ color: palette.ink, side: THREE.BackSide }));
    const part = (geo: THREE.BufferGeometry) => {
      this.keep(geo);
      const g = new THREE.Group();
      const m = new THREE.Mesh(geo, mat);
      const o = new THREE.Mesh(geo, ink);
      o.scale.setScalar(1.07);
      g.add(o, m);
      return g;
    };
    const limb = (pivot: THREE.Group, geo: THREE.BufferGeometry, x: number, y: number, h: number) => {
      pivot.position.set(x, y, 0);
      const m = part(geo);
      m.position.y = -h / 2;
      pivot.add(m);
    };
    limb(this.legL, partGeometry('legL', leg.w, leg.h, leg.d), -(leg.w / 2 + 0.03), leg.h, leg.h);
    limb(this.legR, partGeometry('legR', leg.w, leg.h, leg.d), leg.w / 2 + 0.03, leg.h, leg.h);
    const t = part(partGeometry('torso', torso.w, torso.h, torso.d, 0.25));
    t.position.y = leg.h + torso.h / 2;
    const shoulder = leg.h + torso.h - 0.06;
    limb(this.armL, partGeometry('armL', arm.w, arm.h, arm.d, 0.3), -(torso.w / 2 + arm.w / 2 + 0.03), shoulder, arm.h - 0.12);
    limb(this.armR, partGeometry('armR', arm.w, arm.h, arm.d, 0.3), torso.w / 2 + arm.w / 2 + 0.03, shoulder, arm.h - 0.12);
    const h = part(partGeometry('head', head.w, head.h, head.d, 0.24));
    h.position.y = leg.h + torso.h + 0.03 + head.h / 2;
    this.body.add(t, this.armL, this.armR, h);
    const model = new THREE.Group();
    model.add(this.legL, this.legR, this.body);
    model.scale.setScalar(AVATAR_SCALE);
    // soft round shadow so jumps read well
    const shGeo = this.keep(new THREE.CircleGeometry(0.42, 20));
    const shMat = this.keep(new THREE.MeshBasicMaterial({ color: palette.ink, transparent: true, opacity: 0.22, depthWrite: false }));
    const shadow = new THREE.Mesh(shGeo, shMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    shadow.name = 'shadow';
    this.root.add(model, shadow);
    this.root.userData.model = model;
  }

  private buildStars() {
    const geo = this.keep(new THREE.OctahedronGeometry(0.34));
    const mat = this.keep(new THREE.MeshLambertMaterial({ color: palette.sunshine, emissive: palette.tangerine, emissiveIntensity: 0.35 }));
    const ink = this.keep(new THREE.MeshBasicMaterial({ color: palette.ink, side: THREE.BackSide }));
    for (const s of this.stars) {
      const m = new THREE.Mesh(geo, mat);
      const o = new THREE.Mesh(geo, ink);
      o.scale.setScalar(1.16);
      m.add(o);
      m.position.set(s.x + 0.5, s.y + 0.9, s.z + 0.5);
      this.scene.scene.add(m);
      this.starMeshes.push(m);
    }
  }

  get left() {
    return this.taken.filter((t) => !t).length;
  }

  /** Stick (screen axes: x right, y down) → world axes relative to the camera. */
  toWorld(sx: number, sy: number, jump: boolean): WalkInput {
    const yaw = this.scene.yaw;
    const fwd = -sy;
    return { x: sx * Math.cos(yaw) - fwd * Math.sin(yaw), z: -sx * Math.sin(yaw) - fwd * Math.cos(yaw), jump };
  }

  private follow(k: number) {
    const p = this.walker;
    const t = this.scene.target;
    t.x += (p.x - t.x) * k;
    t.y += (p.y + 1.1 - t.y) * k;
    t.z += (p.z - t.z) * k;
  }

  /** Advances physics + animation. `input` already in world axes (see toWorld). */
  update(dt: number, input: WalkInput, paused = false) {
    this.clock += dt;
    const p = this.walker;
    if (!paused) {
      this.acc = Math.min(0.1, this.acc + dt);
      while (this.acc >= STEP) {
        const vyBefore = p.vy;
        const groundBefore = p.onGround;
        stepWalker(this.world, p, input, STEP, this.area);
        const portal = portalUnder(this.world, p);
        if (!portal) this.inPortal = null;
        else if (this.inPortal !== portal.key) {
          this.inPortal = portal.key;
          this.events.onPortal?.(portal.target);
        }
        if (groundBefore && !p.onGround && p.vy > 2) this.events.onJump?.();
        if (!groundBefore && p.onGround && vyBefore < -6) {
          this.squash = 1;
          this.events.onLand?.();
        }
        const i = touchedStar(p, this.stars, this.taken);
        if (i >= 0) {
          this.taken[i] = true;
          this.starMeshes[i]!.userData.pop = 0.0001;
          this.events.onStar?.(this.taken.filter(Boolean).length, this.stars.length);
        }
        this.acc -= STEP;
      }
    }
    // avatar pose
    const speed = Math.hypot(p.vx, p.vz);
    this.stride += dt * speed * 3.2;
    const swing = p.onGround ? Math.sin(this.stride) * Math.min(1, speed / 3) * 0.9 : 0.5;
    this.legL.rotation.x = swing;
    this.legR.rotation.x = p.onGround ? -swing : -0.3;
    this.armL.rotation.x = p.onGround ? -swing * 0.8 : -2.4;
    this.armR.rotation.x = p.onGround ? swing * 0.8 : -2.4;
    this.squash = Math.max(0, this.squash - dt * 5);
    const model = this.root.userData.model as THREE.Group;
    const sq = this.squash * 0.22;
    model.scale.set(AVATAR_SCALE * (1 + sq), AVATAR_SCALE * (1 - sq), AVATAR_SCALE * (1 + sq));
    this.body.position.y = p.onGround ? Math.abs(Math.sin(this.stride)) * 0.08 * Math.min(1, speed / 3) : 0;
    this.root.position.set(p.x, p.y, p.z);
    // turn smoothly toward the facing angle
    let d = p.yaw - model.rotation.y;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    model.rotation.y += d * Math.min(1, dt * 12);
    const shadow = this.root.getObjectByName('shadow');
    if (shadow) shadow.visible = p.onGround;

    // stars: spin, bob, pop away when taken
    this.starMeshes.forEach((m, i) => {
      const s = this.stars[i]!;
      const pop = m.userData.pop as number | undefined;
      if (pop) {
        m.userData.pop = pop + dt * 3;
        const k = Math.min(1, pop);
        m.scale.setScalar(Math.max(0.001, (1 - k) * (1 + k * 2.2)));
        m.position.y = s.y + 0.9 + k * 1.6;
        m.rotation.y += dt * 18;
        if (k >= 1) m.visible = false;
      } else {
        m.rotation.y = this.clock * 2 + i;
        m.position.y = s.y + 0.9 + (this.scene.reducedMotion ? 0 : Math.sin(this.clock * 3 + i) * 0.12);
      }
    });
    this.follow(Math.min(1, dt * 7));
    this.scene.rotate(0, 0); // marks the scene dirty so the host draws this frame
  }

  dispose() {
    this.scene.scene.remove(this.root);
    for (const m of this.starMeshes) this.scene.scene.remove(m);
    for (const d of this.disposables) d.dispose();
  }
}
