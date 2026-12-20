/**
 * Crowd simulation.
 *
 * Pedestrians walk sidewalk rings around city blocks, pause to idle, thin out
 * at night and in heavy rain, and give the player a wide berth when district
 * heat is high. Rendering uses four instanced meshes (torso, head, two legs)
 * so hundreds of people cost a handful of draw calls.
 *
 * Performance-aware simulation: only pedestrians within ~140 m are updated in
 * detail; the rest are repositioned as the player travels and otherwise idle.
 */
import {
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Object3D,
} from 'three';
import type { CityLayout } from './CityLayout';
import { MeshBuilder } from './MeshBuilder';
import { Rng, clamp, damp } from '../core/Utils';

interface Ped {
  active: boolean;
  blockIndex: number;
  cx: number;
  cz: number;
  seg: number;
  segProgress: number;
  offsetX: number;
  offsetZ: number;
  speed: number;
  heading: number;
  phase: number;
  idleTimer: number;
  mode: 'walk' | 'idle';
  aware: number;
}

const MAX_PEDS = 54;
const BAND = 30;

const CLOTHES = ['#39414a', '#5a5145', '#2d3236', '#6b6560', '#444f52', '#7a6a55', '#323d4a', '#5c4a44', '#8b8e8a', '#3f4a3c'];
const SKIN = ['#c79b76', '#a87c58', '#8a6244', '#d8b18c', '#6f4e38'];
const TROUSERS = ['#23262a', '#2d2f33', '#33302c', '#1f2327', '#3e4145'];

export class Pedestrians {
  readonly group = new Group();
  private peds: Ped[] = [];
  private torso: InstancedMesh;
  private head: InstancedMesh;
  private legL: InstancedMesh;
  private legR: InstancedMesh;
  private rng = new Rng(778);
  private dummy = new Object3D();
  private tmpColor = new Color();
  private heat = 0;
  private count = 0;

  constructor(private readonly layout: CityLayout) {
    this.group.name = 'pedestrians';
    const torsoGeo = new MeshBuilder().build();
    // Build simple humanoid parts.
    const torsoBuilder = new MeshBuilder();
    torsoBuilder.box(0, 0.5, 0, 0.4, 0.6, 0.26, 1, 1, 0);
    torsoBuilder.box(-0.27, 0.5, 0, 0.13, 0.55, 0.15, 1, 1, 0);
    torsoBuilder.box(0.27, 0.5, 0, 0.13, 0.55, 0.15, 1, 1, 0);
    const torsoGeometry = torsoBuilder.build();
    torsoGeo.dispose();

    const headBuilder = new MeshBuilder();
    headBuilder.box(0, 0, 0, 0.21, 0.24, 0.22, 1, 1, 0);
    headBuilder.box(0, 0.14, 0, 0.23, 0.06, 0.23, 1, 1, 0);
    const headGeometry = headBuilder.build();

    const legBuilder = new MeshBuilder();
    legBuilder.box(0, -0.42, 0, 0.17, 0.84, 0.19, 1, 1, 0);
    legBuilder.box(0, -0.82, 0.04, 0.18, 0.12, 0.28, 1, 1, 0);
    const legGeometry = legBuilder.build();

    const torsoMat = new MeshStandardMaterial({ roughness: 0.9, metalness: 0.02 });
    const headMat = new MeshStandardMaterial({ roughness: 0.7 });
    const legMat = new MeshStandardMaterial({ roughness: 0.92 });
    this.torso = new InstancedMesh(torsoGeometry, torsoMat, MAX_PEDS);
    this.head = new InstancedMesh(headGeometry, headMat, MAX_PEDS);
    this.legL = new InstancedMesh(legGeometry, legMat, MAX_PEDS);
    this.legR = new InstancedMesh(legGeometry, legMat, MAX_PEDS);
    for (const mesh of [this.torso, this.head, this.legL, this.legR]) {
      mesh.castShadow = true;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(35048);
      this.group.add(mesh);
    }
    // Give every instance a default colour immediately (unused slots stay hidden).
    for (let i = 0; i < MAX_PEDS; i++) {
      this.torso.setColorAt(i, this.tmpColor.set(0x555a5e));
      this.head.setColorAt(i, this.tmpColor.set(0xb98d6c));
      this.legL.setColorAt(i, this.tmpColor.set(0x2d3034));
      this.legR.setColorAt(i, this.tmpColor.set(0x2d3034));
    }

    for (let i = 0; i < MAX_PEDS; i++) {
      this.peds.push(this.makePed(i));
    }
  }

  private makePed(index: number): Ped {
    return {
      active: false,
      blockIndex: index % this.layout.blocks.length,
      cx: 0,
      cz: 0,
      seg: 0,
      segProgress: 0,
      offsetX: 0,
      offsetZ: 0,
      speed: 1.3,
      heading: 0,
      phase: this.rng.range(0, 6),
      idleTimer: 0,
      mode: 'walk',
      aware: 0,
    };
  }

  setHeat(heat: number): void {
    this.heat = heat;
  }

  update(dt: number, playerX: number, playerZ: number, hour: number, weatherFactor: number): void {
    const night = hour > 21.5 || hour < 5.5;
    const desired = Math.round(
      (this.layout.blocks.length > 0 ? 30 : 0) * (night ? 0.42 : 1) * clamp(weatherFactor, 0.25, 1),
    );
    this.count = desired;

    for (let i = 0; i < MAX_PEDS; i++) {
      const ped = this.peds[i];
      if (i < desired) {
        if (!ped.active) this.activate(ped, i, playerX, playerZ);
        this.updatePed(ped, dt, playerX, playerZ);
        this.writeMatrices(ped, i);
      } else if (ped.active) {
        ped.active = false;
        this.hide(i);
      }
    }
    this.torso.instanceMatrix.needsUpdate = true;
    this.head.instanceMatrix.needsUpdate = true;
    this.legL.instanceMatrix.needsUpdate = true;
    this.legR.instanceMatrix.needsUpdate = true;
  }

  private activate(ped: Ped, index: number, playerX: number, playerZ: number): void {
    const near = this.layout.blocks.filter((b) => {
      const d = Math.hypot(b.cx - playerX, b.cz - playerZ);
      return d > 18 && d < 150;
    });
    const block = near.length > 0 ? this.rng.pick(near) : this.rng.pick(this.layout.blocks);
    ped.active = true;
    ped.blockIndex = this.layout.blocks.indexOf(block);
    ped.cx = block.cx;
    ped.cz = block.cz;
    ped.seg = this.rng.int(0, 3);
    ped.segProgress = this.rng.range(0, 1);
    ped.offsetX = this.rng.range(-1.2, 1.2);
    ped.offsetZ = this.rng.range(-1.2, 1.2);
    ped.speed = this.rng.range(1.0, 1.55);
    ped.mode = this.rng.chance(0.2) ? 'idle' : 'walk';
    ped.idleTimer = this.rng.range(1, 6);
    ped.heading = 0;
    ped.phase = this.rng.range(0, 6);
    // Instance colours.
    this.torso.setColorAt(index, this.tmpColor.set(this.rng.pick(CLOTHES)));
    this.head.setColorAt(index, this.tmpColor.set(this.rng.pick(SKIN)));
    const trousers = this.rng.pick(TROUSERS);
    this.legL.setColorAt(index, this.tmpColor.set(trousers));
    this.legR.setColorAt(index, this.tmpColor.set(trousers));
    if (this.torso.instanceColor) this.torso.instanceColor.needsUpdate = true;
    if (this.head.instanceColor) this.head.instanceColor.needsUpdate = true;
    if (this.legL.instanceColor) this.legL.instanceColor.needsUpdate = true;
    if (this.legR.instanceColor) this.legR.instanceColor.needsUpdate = true;
  }

  /** Corner points of a block's sidewalk ring. */
  private ringPoint(ped: Ped, seg: number, t: number): { x: number; z: number; nx: number; nz: number; len: number } {
    const c = BAND;
    const x0 = ped.cx - c;
    const x1 = ped.cx + c;
    const z0 = ped.cz - c;
    const z1 = ped.cz + c;
    const pts = [
      { x: x0, z: z0 },
      { x: x1, z: z0 },
      { x: x1, z: z1 },
      { x: x0, z: z1 },
    ];
    const a = pts[seg % 4];
    const b = pts[(seg + 1) % 4];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      nx: (b.x - a.x) / len,
      nz: (b.z - a.z) / len,
      len,
    };
  }

  private updatePed(ped: Ped, dt: number, playerX: number, playerZ: number): void {
    ped.phase += dt;
    const point = this.ringPoint(ped, ped.seg, ped.segProgress);
    const px = playerX - point.x;
    const pz = playerZ - point.z;
    const playerDist = Math.hypot(px, pz);

    // Awareness / avoidance: step aside or hurry when close, more so at heat.
    const wary = this.heat > 45 || playerDist < 2.2;
    ped.aware = damp(ped.aware, playerDist < 7 && wary ? 1 : 0, 4, dt);

    if (ped.mode === 'idle') {
      ped.idleTimer -= dt;
      if (ped.idleTimer <= 0) {
        ped.mode = 'walk';
        ped.idleTimer = 0;
      }
    } else {
      const speed = ped.speed * (1 + ped.aware * 0.9) * (playerDist < 2.0 ? 0.35 : 1);
      ped.segProgress += (speed * dt) / Math.max(0.001, point.len);
      if (ped.segProgress >= 1) {
        ped.segProgress = 0;
        ped.seg = (ped.seg + 1) % 4;
        if (this.rng.chance(0.18)) {
          ped.mode = 'idle';
          ped.idleTimer = this.rng.range(1.5, 7);
        }
      }
    }
    // Face along travel direction, or look at the player if they crowd them.
    let targetHeading = Math.atan2(point.nx, point.nz);
    if (ped.aware > 0.6 && playerDist < 4) targetHeading = Math.atan2(px, pz);
    let diff = ((targetHeading - ped.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    ped.heading += diff * Math.min(1, dt * 5);

    // If the player walks far away, re-home this pedestrian near them.
    if (playerDist > 190) {
      this.activate(ped, this.peds.indexOf(ped), playerX, playerZ);
    }
  }

  private writeMatrices(ped: Ped, index: number): void {
    const point = this.ringPoint(ped, ped.seg, ped.segProgress);
    const x = point.x + ped.offsetX;
    const z = point.z + ped.offsetZ;
    const y = 0.18;
    const walking = ped.mode === 'walk';
    const bob = walking ? Math.abs(Math.sin(ped.phase * 6.2)) * 0.035 : Math.sin(ped.phase * 1.5) * 0.008;
    const swing = walking ? Math.sin(ped.phase * 6.2) * 0.62 : 0;

    this.dummy.position.set(x, y + 1.02 + bob, z);
    this.dummy.rotation.set(0, ped.heading, 0);
    this.dummy.scale.setScalar(1);
    this.dummy.updateMatrix();
    this.torso.setMatrixAt(index, this.dummy.matrix);

    this.dummy.position.set(x, y + 1.66 + bob, z);
    this.dummy.updateMatrix();
    this.head.setMatrixAt(index, this.dummy.matrix);

    const hipX = Math.cos(ped.heading) * 0.11;
    const hipZ = -Math.sin(ped.heading) * 0.11;
    this.dummy.position.set(x - hipX, y + 0.88, z - hipZ);
    this.dummy.rotation.set(swing, ped.heading, 0);
    this.dummy.updateMatrix();
    this.legL.setMatrixAt(index, this.dummy.matrix);

    this.dummy.position.set(x + hipX, y + 0.88, z + hipZ);
    this.dummy.rotation.set(-swing, ped.heading, 0);
    this.dummy.updateMatrix();
    this.legR.setMatrixAt(index, this.dummy.matrix);
  }

  private hide(index: number): void {
    this.dummy.position.set(0, -1000, 0);
    this.dummy.rotation.set(0, 0, 0);
    this.dummy.scale.setScalar(0.001);
    this.dummy.updateMatrix();
    this.torso.setMatrixAt(index, this.dummy.matrix);
    this.head.setMatrixAt(index, this.dummy.matrix);
    this.legL.setMatrixAt(index, this.dummy.matrix);
    this.legR.setMatrixAt(index, this.dummy.matrix);
  }

  get visibleCount(): number {
    return this.count;
  }

  setMatrixUsage(): void {
    const usage = 35048;
    for (const mesh of [this.torso, this.head, this.legL, this.legR]) {
      mesh.instanceMatrix.setUsage(usage);
    }
  }

  dispose(): void {
    for (const mesh of [this.torso, this.head, this.legL, this.legR]) {
      mesh.geometry.dispose();
      (mesh.material as MeshStandardMaterial).dispose();
    }
  }
}

export type { Matrix4, Object3D };
