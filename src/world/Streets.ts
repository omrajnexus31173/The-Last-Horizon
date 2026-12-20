/**
 * Harborline street network: roads, sidewalks, markings, crossings, street
 * lighting, traffic signals, boundary railings, harbour water and the distant
 * skyline that gives the district a believable sense of scale.
 */
import {
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  Vector2,
  type WebGLRenderer,
} from 'three';
import type { CityLayout } from './CityLayout';
import { ROAD_WIDTH } from './CityLayout';
import { CollisionWorld } from '../physics/Collision';
import { MeshBuilder } from './MeshBuilder';
import type { WorldMaterials } from './Materials';
import { waterNormalTexture } from './Textures';
import { Rng } from '../core/Utils';

export type LightState = 'ns-green' | 'ns-amber' | 'ew-green' | 'ew-amber' | 'all-red';

const CYCLE = 26;

export class TrafficLightSystem {
  readonly mesh: InstancedMesh;
  private readonly intersections: { x: number; z: number }[];
  private readonly masts: { x: number; z: number }[] = [];
  private readonly offsets: number[];
  private lastKey = '';
  private readonly green = new Color(0x2ee36b);
  private readonly amber = new Color(0xffb03a);
  private readonly red = new Color(0xff3b30);
  private readonly off = new Color(0x14181a);

  constructor(layout: CityLayout, sceneRoot: Group) {
    this.intersections = layout.intersections;
    const rng = new Rng(layout.seed + 7);
    this.offsets = this.intersections.map(() => rng.range(0, CYCLE));

    const pole = new MeshBuilder();
    const head = new MeshBuilder();
    const cornerOffset = ROAD_WIDTH / 2 + 2.4;

    for (const inter of this.intersections) {
      for (const [sx, sz] of [
        [-1, -1],
        [1, 1],
      ] as const) {
        const px = inter.x + sx * cornerOffset;
        const pz = inter.z + sz * cornerOffset;
        pole.cylinder(px, 0.18, pz, 0.13, 5.2, 6, 1, 1);
        pole.box(px, 5.22, pz, 0.5, 0.22, 0.5, 1, 1, 0);
        head.box(px, 4.52, pz, 0.36, 1.16, 0.36, 1, 1, 0);
        this.masts.push({ x: px, z: pz });
      }
    }

    const lampGeo = new SphereGeometry(0.115, 8, 6);
    const lampMat = new MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.5,
      roughness: 0.35,
    });
    this.mesh = new InstancedMesh(lampGeo, lampMat, Math.max(1, this.masts.length * 3));
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.name = 'trafficLights';
    sceneRoot.add(this.mesh);

    const poleMesh = new Mesh(
      pole.build(),
      new MeshStandardMaterial({ color: 0x30363a, roughness: 0.5, metalness: 0.7 }),
    );
    poleMesh.castShadow = true;
    poleMesh.name = 'signalPoles';
    sceneRoot.add(poleMesh);
    const headMesh = new Mesh(
      head.build(),
      new MeshStandardMaterial({ color: 0x14181a, roughness: 0.6, metalness: 0.4 }),
    );
    headMesh.castShadow = true;
    sceneRoot.add(headMesh);

    const dummy = new Object3D();
    let idx = 0;
    for (const mast of this.masts) {
      for (let lamp = 0; lamp < 3; lamp++) {
        dummy.position.set(mast.x + 0.19, 4.86 - lamp * 0.32, mast.z);
        dummy.updateMatrix();
        this.mesh.setMatrixAt(idx++, dummy.matrix);
      }
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    this.update(0);
  }

  stateAt(x: number, z: number): { state: LightState; index: number } {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < this.intersections.length; i++) {
      const d = Math.hypot(this.intersections[i].x - x, this.intersections[i].z - z);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { state: this.phase(best), index: best };
  }

  phase(index: number): LightState {
    const t = (((performance.now() / 1000 + this.offsets[index]) % CYCLE) + CYCLE) % CYCLE;
    if (t < 11) return 'ns-green';
    if (t < 13.5) return 'ns-amber';
    if (t < 14.5) return 'all-red';
    if (t < 24) return 'ew-green';
    return 'ew-amber';
  }

  update(_nightFactor: number): void {
    const key = `${Math.floor(performance.now() / 250)}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    let idx = 0;
    for (let i = 0; i < this.intersections.length; i++) {
      const state = this.phase(i);
      const nsGreen = state === 'ns-green';
      const nsAmber = state === 'ns-amber';
      const ewGreen = state === 'ew-green';
      const ewAmber = state === 'ew-amber';
      for (let mast = 0; mast < 2; mast++) {
        const nsMast = mast === 0;
        const greenOn = nsMast ? nsGreen : ewGreen;
        const amberOn = nsMast ? nsAmber : ewAmber;
        for (let lamp = 0; lamp < 3; lamp++) {
          const color =
            lamp === 0
              ? greenOn || amberOn ? this.off : this.red
              : lamp === 1
                ? amberOn ? this.amber : this.off
                : greenOn ? this.green : this.off;
          this.mesh.setColorAt(idx++, color);
        }
      }
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

export interface StreetsResult {
  group: Group;
  trafficLights: TrafficLightSystem;
  water: Mesh;
  update(dt: number, nightFactor: number, camX: number, camZ: number): void;
}

export function buildStreets(
  layout: CityLayout,
  collision: CollisionWorld,
  materials: WorldMaterials,
  renderer: WebGLRenderer | null,
): StreetsResult {
  const group = new Group();
  group.name = 'streets';
  const rng = new Rng(layout.seed + 31);
  const ext = layout.extent;

  // ---- Ground base -------------------------------------------------------
  const base = new MeshBuilder();
  base.plane(0, -0.06, 0, 2200, 2200, 400);
  const baseMesh = new Mesh(base.build(), materials.concreteDark);
  baseMesh.receiveShadow = true;
  baseMesh.name = 'ground';
  group.add(baseMesh);

  // ---- Roads -------------------------------------------------------------
  const roadBuilder = new MeshBuilder();
  for (const c of layout.roadCenters) {
    roadBuilder.plane(c, 0, 0, ROAD_WIDTH, ext * 2, 12);
    roadBuilder.plane(0, 0, c, ext * 2, ROAD_WIDTH, 12);
  }
  const roadMesh = new Mesh(roadBuilder.build(), materials.asphalt);
  roadMesh.receiveShadow = true;
  roadMesh.name = 'roads';
  group.add(roadMesh);

  // ---- Sidewalks ---------------------------------------------------------
  const walkBuilder = new MeshBuilder();
  const curbBuilder = new MeshBuilder();
  const slipBuilder = new MeshBuilder();
  for (const block of layout.blocks) {
    const zoneHalf = 40 - ROAD_WIDTH / 2;
    const inner = block.half;
    const bandW = zoneHalf - inner;
    const bandCenter = inner + bandW / 2;
    const len = zoneHalf * 2;
    walkBuilder.box(block.cx, -0.09, block.cz - bandCenter, len, 0.36, bandW, 6, 6, 0);
    walkBuilder.box(block.cx, -0.09, block.cz + bandCenter, len, 0.36, bandW, 6, 6, 0);
    const sideLen = zoneHalf * 2 - bandW * 2;
    walkBuilder.box(block.cx - bandCenter, -0.09, block.cz, bandW, 0.36, sideLen, 6, 6, 0);
    walkBuilder.box(block.cx + bandCenter, -0.09, block.cz, bandW, 0.36, sideLen, 6, 6, 0);
    walkBuilder.plane(block.cx, 0.155, block.cz, inner * 2, inner * 2, 6);
    collision.addPlatform(block.cx, 0.0, block.cz, len, 0.36, len, 'sidewalk');
    curbBuilder.box(block.cx, 0.16, block.cz - zoneHalf + 0.1, len, 0.06, 0.2, 1, 1, 0);
    curbBuilder.box(block.cx, 0.16, block.cz + zoneHalf - 0.1, len, 0.06, 0.2, 1, 1, 0);
  }

  // Waterfront promenade.
  const promenadeX = ext + 6;
  walkBuilder.box(promenadeX, 0.09, 0, 26, 0.54, ext * 2 + 40, 6, 6, 0);
  collision.addPlatform(promenadeX, 0.0, 0, 26, 0.54, ext * 2 + 40, 'promenade');
  walkBuilder.box(promenadeX - 4, 0.2, 0, 6, 0.4, 24, 4, 4, 0);

  const walkMesh = new Mesh(walkBuilder.build(), materials.sidewalk);
  walkMesh.receiveShadow = true;
  walkMesh.name = 'sidewalks';
  group.add(walkMesh);
  const curbMesh = new Mesh(curbBuilder.build(), materials.curb);
  curbMesh.receiveShadow = true;
  group.add(curbMesh);

  // ---- Road markings -----------------------------------------------------
  const paintW = new MeshBuilder();
  const paintY = new MeshBuilder();
  const nearIntersection = (v: number): boolean =>
    layout.roadCenters.some((c) => Math.abs(v - c) < ROAD_WIDTH / 2 + 5);
  for (const c of layout.roadCenters) {
    for (let t = -ext + 4; t < ext - 4; t += 9) {
      if (nearIntersection(t)) continue;
      paintW.plane(c - 3.5, 0.012, t, 0.13, 4.2, 1);
      paintW.plane(c + 3.5, 0.012, t, 0.13, 4.2, 1);
      paintW.plane(t, 0.012, c - 3.5, 4.2, 0.13, 1);
      paintW.plane(t, 0.012, c + 3.5, 4.2, 0.13, 1);
      paintY.plane(c - 0.14, 0.011, t, 0.12, 4.2, 1);
      paintY.plane(c + 0.14, 0.011, t, 0.12, 4.2, 1);
      paintY.plane(t, 0.011, c - 0.14, 4.2, 0.12, 1);
      paintY.plane(t, 0.011, c + 0.14, 4.2, 0.12, 1);
    }
  }
  for (const inter of layout.intersections) {
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 7; i++) {
        const off = -6 + i * 2;
        paintW.plane(inter.x + off, 0.013, inter.z + sign * (ROAD_WIDTH / 2 + 2.4), 1.1, 2.6, 1);
        paintW.plane(inter.x + sign * (ROAD_WIDTH / 2 + 2.4), 0.013, inter.z + off, 2.6, 1.1, 1);
      }
    }
  }
  materials.paintWhite.polygonOffset = true;
  materials.paintWhite.polygonOffsetFactor = -2;
  materials.paintWhite.polygonOffsetUnits = -2;
  materials.paintYellow.polygonOffset = true;
  materials.paintYellow.polygonOffsetFactor = -2;
  materials.paintYellow.polygonOffsetUnits = -2;
  const paintWMesh = new Mesh(paintW.build(), materials.paintWhite);
  paintWMesh.receiveShadow = true;
  group.add(paintWMesh);
  const paintYMesh = new Mesh(paintY.build(), materials.paintYellow);
  paintYMesh.receiveShadow = true;
  group.add(paintYMesh);

  // ---- Street lamps ------------------------------------------------------
  const lampPoles = new MeshBuilder();
  const lampHeads = new MeshBuilder();
  const pools: { x: number; z: number }[] = [];
  for (const f of layout.furniture) {
    if (f.kind !== 'lamp') continue;
    const px = f.x;
    const pz = f.z;
    const towardX = Math.sin(f.rotation);
    const towardZ = Math.cos(f.rotation);
    lampPoles.cylinder(px, 0.18, pz, 0.12, 6.4, 6, 1, 1);
    lampPoles.box(px + towardX * 0.9, 6.6, pz + towardZ * 0.9, 2.0 * Math.abs(towardX) + 0.16, 0.14, 2.0 * Math.abs(towardZ) + 0.16, 1, 1, 0);
    lampHeads.box(px + towardX * 1.8, 6.48, pz + towardZ * 1.8, 0.55, 0.18, 0.55, 1, 1, 0);
    pools.push({ x: px + towardX * 1.8, z: pz + towardZ * 1.8 });
    collision.addSolid(px, 3.3, pz, 0.3, 6.4, 0.3, 'pole');
  }
  const lampPoleMesh = new Mesh(lampPoles.build(), materials.metalDark);
  lampPoleMesh.castShadow = true;
  group.add(lampPoleMesh);
  group.add(new Mesh(lampHeads.build(), materials.lampGlow));

  const poolGeo = new PlaneGeometry(11, 11);
  poolGeo.rotateX(-Math.PI / 2);
  const poolMesh = new InstancedMesh(poolGeo, materials.lightPool, Math.max(1, pools.length));
  const m4 = new Matrix4();
  pools.forEach((p, i) => {
    m4.makeTranslation(p.x, 0.2, p.z);
    poolMesh.setMatrixAt(i, m4);
  });
  poolMesh.instanceMatrix.needsUpdate = true;
  poolMesh.frustumCulled = false;
  poolMesh.renderOrder = 2;
  group.add(poolMesh);

  // ---- Traffic signals ---------------------------------------------------
  const signalRoot = new Group();
  group.add(signalRoot);
  const trafficLights = new TrafficLightSystem(layout, signalRoot);

  // ---- Boundary security fencing ----------------------------------------
  const fence = new MeshBuilder();
  const b = layout.bounds;
  const fenceH = 2.6;
  const addFenceRun = (x0: number, z0: number, x1: number, z1: number): void => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    const nx = dx / len;
    const nz = dz / len;
    for (let t = 0; t < len; t += 3) {
      fence.box(x0 + nx * t, fenceH / 2, z0 + nz * t, 0.09, fenceH, 0.09, 1, 1, 0);
    }
    const midX = (x0 + x1) / 2;
    const midZ = (z0 + z1) / 2;
    fence.box(midX, fenceH - 0.1, midZ, Math.abs(dx) + 0.07, 0.07, Math.abs(dz) + 0.07, 1, 1, 0);
    fence.box(midX, 0.5, midZ, Math.abs(dx) + 0.07, 0.07, Math.abs(dz) + 0.07, 1, 1, 0);
    collision.addSolid(midX, 1.6, midZ, Math.abs(dx) + 0.4, 3.2, Math.abs(dz) + 0.4, 'boundary');
  };
  addFenceRun(b.minX, b.minZ, b.maxX, b.minZ);
  addFenceRun(b.minX, b.maxZ, b.maxX, b.maxZ);
  addFenceRun(b.minX, b.minZ, b.minX, b.maxZ);
  addFenceRun(b.maxX, b.minZ, b.maxX, -120);
  addFenceRun(b.maxX, -96, b.maxX, 96);
  addFenceRun(b.maxX, 120, b.maxX, b.maxZ);
  const fenceMesh = new Mesh(fence.build(), materials.metalDark);
  fenceMesh.castShadow = true;
  fenceMesh.name = 'boundaryFence';
  group.add(fenceMesh);

  // Waterfront railing (with a slipway gap).
  const rail = new MeshBuilder();
  for (let z = -ext; z <= ext; z += 3.2) {
    if (z > -8 && z < 22) continue;
    rail.box(promenadeX + 12.4, 1.02, z, 0.1, 1.7, 0.1, 1, 1, 0);
    rail.box(promenadeX + 12.4, 1.7, z, 0.08, 0.08, 3.2, 1, 1, 0);
    rail.box(promenadeX + 12.4, 0.85, z, 0.06, 0.06, 3.2, 1, 1, 0);
  }
  const railMesh = new Mesh(rail.build(), materials.metalLight);
  railMesh.castShadow = true;
  group.add(railMesh);
  collision.addSolid(promenadeX + 12.4, 1.2, -ext / 2 - 11, 0.4, 2.4, ext - 24, 'railing');
  collision.addSolid(promenadeX + 12.4, 1.2, ext / 2 + 11, 0.4, 2.4, ext - 24, 'railing');

  // Slipway down into the harbour.
  for (let i = 0; i < 5; i++) {
    const y = 0.54 - i * 0.4;
    slipBuilder.box(promenadeX + 14 + i * 1.7, y - 0.2, 7, 1.8, 0.4, 24, 4, 4, 0);
    collision.addPlatform(promenadeX + 14 + i * 1.7, y - 0.2, 7, 1.9, 0.44, 24, 'slipway');
  }
  const slipMesh = new Mesh(slipBuilder.build(), materials.sidewalk);
  slipMesh.receiveShadow = true;
  group.add(slipMesh);

  // ---- Harbour water -----------------------------------------------------
  const waterNormal = waterNormalTexture();
  waterNormal.repeat.set(70, 70);
  const waterMat = new MeshStandardMaterial({
    color: 0x22414b,
    roughness: 0.07,
    metalness: 0.6,
    normalMap: waterNormal,
    normalScale: new Vector2(0.5, 0.5),
    envMapIntensity: 1,
  });
  const waterGeo = new PlaneGeometry(2400, 2400, 1, 1);
  waterGeo.rotateX(-Math.PI / 2);
  const water = new Mesh(waterGeo, waterMat);
  water.position.set(layout.water.minX + 1200, layout.water.level, 0);
  water.name = 'harbour';
  group.add(water);

  // ---- Distant skyline ---------------------------------------------------
  const sky = new MeshBuilder();
  const skyRng = new Rng(layout.seed + 555);
  for (let i = 0; i < 110; i++) {
    const angle = skyRng.range(0, Math.PI * 2);
    const radius = skyRng.range(430, 1500);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (x > 180 && Math.abs(z) < 700) continue;
    const w = skyRng.range(18, 55);
    const d = skyRng.range(18, 55);
    const h = skyRng.range(30, 190) * (radius > 800 ? 1.25 : 1);
    sky.box(x, h / 2, z, w, h, d, 16, 16, 0);
  }
  const skylineMat = new MeshStandardMaterial({ color: 0x4b5359, roughness: 0.9, metalness: 0.15 });
  const skyline = new Mesh(sky.build(), skylineMat);
  skyline.name = 'distantSkyline';
  group.add(skyline);

  // ---- Harbour boom: prevents swimming out of the playable water ---------
  collision.addSolid(layout.water.minX + 62, -0.2, 7, 0.6, 2.2, 260, 'boom');
  void rng;

  const result: StreetsResult = {
    group,
    trafficLights,
    water,
    update(dt: number, nightFactor: number, camX: number, camZ: number): void {
      waterNormal.offset.x += dt * 0.006;
      waterNormal.offset.y += dt * 0.004;
      water.position.x = Math.max(layout.water.minX + 1200, camX + 900);
      water.position.z = camZ;
      materials.lightPool.opacity = Math.max(0, nightFactor - 0.15) * 0.5;
      materials.lampGlow.emissiveIntensity = 0.15 + nightFactor * 2.6;
      materials.floodlight.opacity = 0.12 + nightFactor * 0.25;
      trafficLights.update(nightFactor);
    },
  };
  void renderer;
  return result;
}
