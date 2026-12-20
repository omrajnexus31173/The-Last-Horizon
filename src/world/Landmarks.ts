/**
 * Hand-authored landmark set dressing: Transit Central, Central Plaza and the
 * Blackout memorial, Kestrel Park, the abandoned Relay Station 14, Cross
 * Motors, the Lumen Arcade terrace, the safehouse doorway and the harbour
 * promenade with moored boats.
 *
 * These props are what turn the generated grid into a place with identity.
 */
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  type Texture,
} from 'three';
import type { CityLayout } from './CityLayout';
import { CollisionWorld } from '../physics/Collision';
import type { WorldMaterials } from './Materials';
import { MeshBuilder } from './MeshBuilder';
import { signTexture } from './Textures';
import { Rng } from '../core/Utils';

interface Bobber {
  mesh: Mesh;
  baseY: number;
  phase: number;
  amp: number;
}

export interface LandmarksResult {
  group: Group;
  update(dt: number, time: number): void;
  /** Named positions used by the mission and interaction layers. */
  anchors: Record<string, { x: number; z: number; yaw: number }>;
}

export function buildLandmarks(
  layout: CityLayout,
  collision: CollisionWorld,
  materials: WorldMaterials,
): LandmarksResult {
  const group = new Group();
  group.name = 'landmarks';
  const rng = new Rng(layout.seed + 1234);
  const bobbers: Bobber[] = [];
  const signage: Mesh[] = [];
  const staticMetal = new MeshBuilder();
  const staticConcrete = new MeshBuilder();
  const staticDark = new MeshBuilder();
  const staticGlowAmber = new MeshBuilder();

  const sign = (
    text: string,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    face: '+z' | '-z' | '+x' | '-x',
    opts: Parameters<typeof signTexture>[1] = {},
  ): Mesh => {
    const tex: Texture = signTexture(text, opts);
    const mat = new MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: 0xffffff,
      emissiveIntensity: 0.35,
      roughness: 0.6,
      metalness: 0.1,
      transparent: false,
    });
    const plane = new Mesh(new PlaneGeometry(width, height), mat);
    plane.position.set(x, y, z);
    if (face === '-z') plane.rotation.y = Math.PI;
    if (face === '+x') plane.rotation.y = Math.PI / 2;
    if (face === '-x') plane.rotation.y = -Math.PI / 2;
    plane.name = `sign_${text}`;
    signage.push(plane);
    group.add(plane);
    return plane;
  };

  // ======================= TRANSIT CENTRAL ==============================
  // Station hall.
  staticConcrete.box(40, 4.6, -46, 28, 8.2, 16, 8, 8, 0);
  collision.addSolid(40, 4.6, -46, 28, 8.2, 16, 'station');
  staticMetal.box(40, 9.2, -46, 30, 0.5, 18, 4, 4, 0);
  // Glass entrance colonnade facing the street.
  for (let i = 0; i < 5; i++) {
    staticMetal.cylinder(28 + i * 6, 0.18, -35.5, 0.28, 5.4, 8, 1, 1);
    collision.addSolid(28 + i * 6, 2.7, -35.5, 0.6, 5.4, 0.6, 'stationColumn');
  }
  staticMetal.box(40, 5.6, -34.5, 32, 0.4, 8, 4, 4, 0);
  staticGlowAmber.box(40, 5.3, -30.6, 30, 0.12, 0.12, 1, 1, 0);
  sign('TRANSIT CENTRAL', 40, 6.6, -34.2, 12, 1.5, '+z', { sub: 'Harborline · Lines A · C · R', fg: '#eef3f4', accent: '#7fd0d8', bg: '#11181b' });
  sign('TRANSIT CENTRAL', 40, 6.6, -57.8, 12, 1.5, '-z', { sub: 'Harborline · Lines A · C · R', fg: '#eef3f4', accent: '#7fd0d8', bg: '#11181b' });
  // Bus shelters along the north kerb.
  for (const [sx, sz] of [[18, -29], [62, -29]] as const) {
    staticMetal.box(sx, 2.9, sz, 7, 0.16, 2.8, 2, 2, 0);
    staticMetal.box(sx, 0.18, sz, 7, 0.1, 0.12, 1, 1, 0);
    for (const dx of [-3.2, 3.2]) {
      staticMetal.cylinder(sx + dx, 0.18, sz - 1.2, 0.09, 2.8, 6, 1, 1);
      staticMetal.cylinder(sx + dx, 0.18, sz + 1.2, 0.09, 2.8, 6, 1, 1);
      collision.addSolid(sx + dx, 1.5, sz - 1.2, 0.3, 2.8, 0.3, 'shelter');
      collision.addSolid(sx + dx, 1.5, sz + 1.2, 0.3, 2.8, 0.3, 'shelter');
    }
    staticMetal.box(sx, 1.5, sz + 1.35, 7, 2.4, 0.08, 2, 2, 0);
  }

  // ======================= CENTRAL PLAZA ================================
  const px = -40;
  const pz = 40;
  // Paving rings and paths.
  staticConcrete.plane(px, 0.172, pz, 46, 46, 4);
  staticDark.plane(px, 0.176, pz, 6, 46, 4);
  staticDark.plane(px, 0.176, pz, 46, 6, 4);
  // Fountain.
  const basin = new MeshBuilder();
  basin.cylinder(px, 0.18, pz, 7.4, 0.9, 20, 8, 1, 7.0);
  const basinMesh = new Mesh(basin.build(), materials.concreteWall);
  basinMesh.castShadow = true;
  basinMesh.receiveShadow = true;
  group.add(basinMesh);
  const fWater = new Mesh(new PlaneGeometry(13.6, 13.6), materials.water);
  fWater.rotation.x = -Math.PI / 2;
  fWater.position.set(px, 0.92, pz);
  group.add(fWater);
  const plume = new MeshBuilder();
  plume.cylinder(px, 0.9, pz, 1.1, 2.6, 12, 2, 2, 1.5);
  plume.box(px, 3.6, pz, 2.4, 0.16, 2.4, 1, 1, 0);
  const plumeMesh = new Mesh(plume.build(), materials.concreteWall);
  plumeMesh.castShadow = true;
  group.add(plumeMesh);
  const fwater2 = new Mesh(new PlaneGeometry(2.2, 2.2), materials.water);
  fwater2.rotation.x = -Math.PI / 2;
  fwater2.position.set(px, 3.7, pz);
  group.add(fwater2);
  collision.addSolid(px, 0.7, pz, 15, 1.4, 15, 'fountain');
  // Memorial obelisk.
  const mx = -58;
  const mz = 52;
  staticConcrete.box(mx, 0.3, mz, 7, 0.6, 7, 3, 3, 0);
  staticConcrete.box(mx, 0.75, mz, 5.4, 0.5, 5.4, 3, 3, 0);
  const obelisk = new MeshBuilder();
  obelisk.box(mx, 5.4, mz, 1.9, 9, 1.9, 2, 6, 0);
  const obeliskMesh = new Mesh(obelisk.build(), new MeshStandardMaterial({ color: 0x2b2f31, roughness: 0.5, metalness: 0.35 }));
  obeliskMesh.castShadow = true;
  group.add(obeliskMesh);
  staticGlowAmber.box(mx, 1.15, mz + 3.5, 3.6, 0.5, 0.1, 1, 1, 0);
  sign('THE BLACKOUT', mx, 5.9, mz + 0.98, 1.8, 0.45, '+z', { bg: '#22262a', fg: '#e8c98c', accent: '#5c4a30' });
  sign('2042', mx, 3.6, mz + 0.98, 1.4, 0.35, '+z', { bg: '#22262a', fg: '#c9d3d6', accent: '#3c474a' });
  collision.addSolid(mx, 5, mz, 2.4, 10, 2.4, 'memorial');
  // Flags.
  for (let i = 0; i < 3; i++) {
    staticMetal.cylinder(-32 + i * 5, 0.18, 20, 0.09, 9, 6, 1, 1);
    staticConcrete.box(-32 + i * 5 + 0.9, 8.1, 20, 1.7, 0.9, 0.06, 1, 1, 0);
    collision.addSolid(-32 + i * 5, 4.6, 20, 0.3, 9, 0.3, 'flagpole');
  }
  // Planters handled by Props.

  // ======================= KESTREL PARK =================================
  const kx = -120;
  const kz = 40;
  staticConcrete.plane(kx, 0.173, kz, 6, 48, 4);
  staticConcrete.plane(kx, 0.173, kz, 48, 6, 4);
  // Pond with a stone rim.
  staticConcrete.cylinder(kx + 12, 0.16, kz - 12, 8.4, 0.5, 20, 4, 1, 7.8);
  const pond = new Mesh(new PlaneGeometry(15, 15), materials.water);
  pond.rotation.x = -Math.PI / 2;
  pond.position.set(kx + 12, 0.4, kz - 12);
  group.add(pond);
  // Stone footbridge across the pond.
  staticConcrete.box(kx + 12, 0.62, kz - 12, 17, 0.25, 2.4, 3, 3, 0);
  collision.addPlatform(kx + 12, 0.55, kz - 12, 17, 0.25, 2.4, 'bridge');
  // Simple gazebo.
  staticMetal.cylinder(kx - 14, 0.18, kz + 14, 0.15, 3.4, 6, 1, 1);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    staticMetal.cylinder(kx - 14 + Math.cos(a) * 2.4, 0.18, kz + 14 + Math.sin(a) * 2.4, 0.13, 3.2, 6, 1, 1);
    collision.addSolid(kx - 14 + Math.cos(a) * 2.4, 1.6, kz + 14 + Math.sin(a) * 2.4, 0.3, 3.2, 0.3, 'gazebo');
  }
  staticMetal.box(kx - 14, 3.5, kz + 14, 6, 0.35, 6, 2, 2, 0);

  // ======================= RELAY STATION 14 =============================
  const rx = -200;
  const rz = -200;
  staticDark.plane(rx, 0.175, rz, 52, 52, 6);
  // Chain-link perimeter with a gate on the east side.
  const yard = 23;
  const posts: { x: number; z: number }[] = [];
  for (let t = -yard; t <= yard; t += 4) {
    posts.push({ x: rx + t, z: rz - yard });
    posts.push({ x: rx + t, z: rz + yard });
    posts.push({ x: rx - yard, z: rz + t });
  }
  for (let t = -yard; t <= yard; t += 4) {
    if (t > -6 && t < 8) continue; // gate opening on the east fence
    posts.push({ x: rx + yard, z: rz + t });
  }
  const fenceMesh = new MeshBuilder();
  for (const p of posts) {
    fenceMesh.box(p.x, 1.4, p.z, 0.09, 2.8, 0.09, 1, 1, 0);
  }
  fenceMesh.box(rx, 2.7, rz - yard, yard * 2, 0.07, 0.07, 1, 1, 0);
  fenceMesh.box(rx, 2.7, rz + yard, yard * 2, 0.07, 0.07, 1, 1, 0);
  fenceMesh.box(rx - yard, 2.7, rz, 0.07, 0.07, yard * 2, 1, 1, 0);
  fenceMesh.box(rx + yard, 2.7, rz - 14.5, 0.07, 0.07, 17, 1, 1, 0);
  fenceMesh.box(rx + yard, 2.7, rz + 15.5, 0.07, 0.07, 15, 1, 1, 0);
  const yardFence = new Mesh(fenceMesh.build(), materials.metalDark);
  yardFence.castShadow = true;
  group.add(yardFence);
  collision.addSolid(rx, 1.4, rz - yard, yard * 2, 2.8, 0.4, 'yardFence');
  collision.addSolid(rx, 1.4, rz + yard, yard * 2, 2.8, 0.4, 'yardFence');
  collision.addSolid(rx - yard, 1.4, rz, 0.4, 2.8, yard * 2, 'yardFence');
  collision.addSolid(rx + yard, 1.4, rz - 14.5, 0.4, 2.8, 17, 'yardFence');
  collision.addSolid(rx + yard, 1.4, rz + 15.5, 0.4, 2.8, 15, 'yardFence');
  // Open gate leaf.
  staticDark.box(rx + yard, 1.4, rz + 10.4, 0.1, 2.8, 5, 1, 1, 0);
  // Transformers.
  for (const [tx, tz, rot] of [[-212, -212, 0.1], [-201, -206, 0.3], [-192, -213, 0.15]] as const) {
    staticDark.box(tx, 1.35, tz, 4.2, 2.3, 3, 2, 2, 0);
    for (let i = 0; i < 5; i++) {
      staticDark.box(tx, 1.35, tz - 1.6 - i * 0.16, 4.0, 2.2, 0.06, 1, 1, 0);
    }
    for (let i = 0; i < 3; i++) {
      staticGlowAmber.cylinder(tx - 1.2 + i * 1.2, 2.5, tz, 0.14, 1.1, 6, 1, 1);
    }
    collision.addSolid(tx, 1.35, tz, 4.6, 2.7, 3.4, 'transformer');
    void rot;
  }
  // Relay tower.
  const towerX = -206;
  const towerZ = -186;
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) {
    staticMetal.box(towerX + dx, 9, towerZ + dz, 0.16, 18, 0.16, 1, 6, 0);
  }
  for (let y = 2; y < 18; y += 3) {
    staticMetal.box(towerX, y, towerZ - 1.6, 3.2, 0.1, 0.1, 1, 1, 0);
    staticMetal.box(towerX, y, towerZ + 1.6, 3.2, 0.1, 0.1, 1, 1, 0);
    staticMetal.box(towerX - 1.6, y, towerZ, 0.1, 0.1, 3.2, 1, 1, 0);
    staticMetal.box(towerX + 1.6, y, towerZ, 0.1, 0.1, 3.2, 1, 1, 0);
  }
  staticGlowAmber.box(towerX, 18.2, towerZ, 1.0, 0.36, 1.0, 1, 1, 0);
  for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]] as const) {
    collision.addSolid(towerX + dx, 9, towerZ + dz, 0.5, 18, 0.5, 'tower');
  }
  // Control shed.
  staticConcrete.box(-186, 2.3, -206, 9, 4.2, 7, 4, 4, 0);
  staticDark.box(-186, 4.5, -206, 9.6, 0.3, 7.6, 3, 3, 0);
  sign('RELAY 14', -186, 3.5, -202.3, 4.2, 0.9, '+z', { sub: 'ORION GRID · 2041', bg: '#1b1f21', fg: '#d8dedf', accent: '#7d8b8f' });
  collision.addSolid(-186, 2.3, -206, 9, 4.6, 7, 'shed');
  // Warning signs + cable drums.
  staticDark.box(rx + yard - 0.2, 1.8, rz + 8.4, 0.1, 1.2, 1.8, 1, 1, 0);
  sign('HIGH VOLTAGE', rx + yard - 0.28, 2.0, rz + 8.4, 1.7, 0.42, '-x', { bg: '#d9a63a', fg: '#1a1a16', accent: '#8a6a20' });
  sign('NO ENTRY', rx + yard - 0.28, 1.5, rz + 13, 1.5, 0.38, '-x', { bg: '#b23a2e', fg: '#f6ece0', accent: '#7d2a20' });
  for (let i = 0; i < 3; i++) {
    staticDark.cylinder(-214 + i * 2.4, 0.18, -190, 0.75, 1.6, 10, 2, 2);
    collision.addSolid(-214 + i * 2.4, 0.95, -190, 1.6, 1.6, 1.6, 'cableDrum');
  }
  staticDark.box(-194, 0.9, -188, 2.2, 1.6, 1.4, 2, 2, 0);
  collision.addSolid(-194, 0.9, -188, 2.4, 1.8, 1.6, 'generator');

  // ======================= CROSS MOTORS =================================
  // Roller doors on the south facade (building spans x 189..223, z 193..219).
  for (const dx of [198, 214]) {
    staticDark.box(dx, 2.8, 192.9, 7, 5.2, 0.24, 3, 3, 0);
    for (let i = 0; i < 12; i++) {
      staticMetal.box(dx, 0.5 + i * 0.42, 192.75, 6.8, 0.06, 0.06, 1, 1, 0);
    }
    staticGlowAmber.box(dx, 5.5, 192.7, 7.2, 0.14, 0.14, 1, 1, 0);
  }
  sign('CROSS MOTORS', 206, 6.3, 192.6, 10, 1.3, '+z', { sub: 'Independent service · since 2039', fg: '#f1e7d6', accent: '#d9a95c', bg: '#191512' });
  // Forecourt canopy.
  for (const [cx, cz] of [[190, 184], [212, 184], [190, 196], [212, 196]] as const) {
    staticMetal.cylinder(cx, 0.18, cz, 0.19, 4.6, 8, 1, 1);
    collision.addSolid(cx, 2.4, cz, 0.45, 4.6, 0.45, 'canopyColumn');
  }
  staticMetal.box(201, 4.8, 190, 26, 0.35, 14, 4, 4, 0);
  staticGlowAmber.box(201, 4.58, 190, 24, 0.08, 0.08, 1, 1, 0);
  // Tools and tyres.
  for (let i = 0; i < 4; i++) {
    staticDark.cylinder(188 + i * 0.3, 0.18 + i * 0.32, 178, 0.62, 0.34, 12, 2, 2);
  }
  collision.addSolid(188.5, 0.8, 178, 1.4, 1.4, 1.4, 'tyres');
  staticMetal.box(218, 0.8, 180, 1.4, 1.2, 2.2, 2, 2, 0);
  collision.addSolid(218, 0.8, 180, 1.6, 1.4, 2.4, 'toolChest');
  for (let i = 0; i < 2; i++) {
    staticDark.cylinder(224 + i * 1.1, 0.85, 188, 0.42, 1.36, 10, 2, 2);
    collision.addSolid(224 + i * 1.1, 0.85, 188, 0.9, 1.4, 0.9, 'drum');
  }
  sign('OPEN', 194, 3.6, 192.5, 1.6, 0.4, '+z', { bg: '#14211a', fg: '#8ff0b8', accent: '#2f5f45' });

  // ======================= LUMEN ARCADE =================================
  // Building spans x 105..135, z -56..-32; storefront faces +z.
  staticMetal.box(120, 3.9, -30.6, 30, 0.25, 3.4, 3, 3, 0);
  for (let i = 0; i < 6; i++) {
    staticMetal.cylinder(108 + i * 4.8, 0.18, -30.2, 0.11, 3.9, 6, 1, 1);
    collision.addSolid(108 + i * 4.8, 2, -30.2, 0.3, 4, 0.3, 'awningPost');
  }
  sign('LUMEN', 120, 5.4, -31.4, 7, 1.1, '+z', { sub: 'Arcade · Coffee · Electronics', fg: '#f4f6f4', accent: '#7fd8d2', bg: '#101a1b' });
  sign('COFFEE', 113, 3.2, -32.4, 3.2, 0.7, '+z', { fg: '#ffd6a0', accent: '#a3703a', bg: '#1c1712' });
  // Terrace furniture.
  for (let i = 0; i < 3; i++) {
    const tx = 111 + i * 5.5;
    staticMetal.cylinder(tx, 0.18, -26.5, 0.55, 0.08, 12, 2, 2);
    staticMetal.cylinder(tx, 0.18, -26.5, 0.09, 0.72, 6, 1, 1);
    staticMetal.box(tx, 0.9, -26.5, 1.1, 0.06, 1.1, 1, 1, 0);
    for (const [ox, oz] of [[-0.9, 0], [0.9, 0], [0, -0.9], [0, 0.9]] as const) {
      staticDark.box(tx + ox, 0.45, -26.5 + oz, 0.5, 0.5, 0.5, 1, 1, 0);
    }
    collision.addSolid(tx, 0.5, -26.5, 1.6, 0.9, 1.6, 'table');
  }

  // ======================= SAFEHOUSE ENTRY ==============================
  staticConcrete.box(-108, 0.32, 106.2, 3.2, 0.28, 1.4, 2, 2, 0);
  staticDark.box(-108, 1.65, 107.0, 1.5, 2.9, 0.16, 1, 2, 0);
  staticGlowAmber.box(-108, 2.86, 105.6, 1.2, 0.14, 0.16, 1, 1, 0);
  staticGlowAmber.box(-109.9, 2.5, 106.0, 0.12, 0.36, 0.1, 1, 1, 0);
  sign('204', -108, 2.35, 106.9, 0.6, 0.24, '+z', { bg: '#1c1a17', fg: '#e8d9b8', accent: '#4a3f2e' });
  sign('ROWAN HOUSE', -111.5, 3.4, 106.9, 2.6, 0.5, '+z', { bg: '#221f1a', fg: '#d8cdb6', accent: '#4a4032' });

  // ======================= VANTAGE ENTRANCE =============================
  sign('VANTAGE', 40, 7.4, 24.2, 12, 1.6, '+z', { sub: 'Systems · Nova City', fg: '#f0f2f2', accent: '#d9a95c', bg: '#101416' });
  for (let i = 0; i < 4; i++) {
    staticMetal.cylinder(30 + i * 6.6, 0.18, 22.4, 0.22, 5, 8, 1, 1);
    collision.addSolid(30 + i * 6.6, 2.5, 22.4, 0.5, 5, 0.5, 'vantageColumn');
  }
  staticMetal.box(40, 5.2, 23, 28, 0.35, 4, 4, 4, 0);
  staticDark.box(40, 1.6, 23, 14, 3.2, 0.35, 3, 3, 0);

  // ======================= HARBOUR PROMENADE ============================
  // Kiosk.
  staticConcrete.box(288, 1.6, 26, 6.4, 3.2, 4.4, 4, 4, 0);
  staticMetal.box(288, 3.4, 26, 7, 0.3, 5, 3, 3, 0);
  staticGlowAmber.box(288, 2.4, 23.7, 5.6, 0.5, 0.1, 1, 1, 0);
  sign('HARBOUR KIOSK', 288, 3.0, 23.75, 4.4, 0.8, '+z', { sub: 'Coffee · News · Tickets', fg: '#f2efe6', accent: '#e0b070', bg: '#1a1c1a' });
  collision.addSolid(288, 1.8, 26, 6.4, 3.6, 4.4, 'kiosk');
  // Lamp line along the waterfront.
  for (let z = -240; z <= 240; z += 24) {
    staticMetal.cylinder(294, 0.18, z, 0.12, 6.2, 6, 1, 1);
    staticGlowAmber.box(294, 6.3, z, 0.5, 0.16, 0.5, 1, 1, 0);
    collision.addSolid(294, 3.1, z, 0.3, 6.2, 0.3, 'pole');
  }
  // Moored boats.
  const boatMat = new MeshStandardMaterial({ color: 0xe8e6df, roughness: 0.5, metalness: 0.1 });
  const cabinMat = new MeshStandardMaterial({ color: 0x30414a, roughness: 0.4, metalness: 0.3 });
  for (let i = 0; i < 5; i++) {
    const bx = 318 + rng.range(0, 30);
    const bz = -80 + i * 34 + rng.range(-6, 6);
    const hull = new MeshBuilder();
    hull.box(0, 0.6, 0, 3.2, 1.2, 9, 2, 2, 0);
    hull.box(0, 1.3, 3.2, 2.6, 0.8, 2.4, 2, 2, 0);
    const boat = new Mesh(hull.build(), i % 2 === 0 ? boatMat : cabinMat);
    boat.position.set(bx, -0.9, bz);
    boat.rotation.y = rng.range(-0.2, 0.2);
    boat.castShadow = true;
    group.add(boat);
    // Mooring buoy.
    const buoy = new MeshBuilder();
    buoy.cylinder(0, 0, 0, 0.35, 0.5, 8, 1, 1);
    const buoyMesh = new Mesh(buoy.build(), materials.signRed);
    buoyMesh.position.set(bx - 6, -0.7, bz);
    group.add(buoyMesh);
    bobbers.push({ mesh: boat, baseY: -0.9, phase: rng.range(0, 6), amp: 0.07 });
  }
  // Gantry cranes on the far quay (visual scale).
  for (let i = 0; i < 3; i++) {
    const cx = 420 + i * 60;
    const cz = -260 + i * 200;
    for (const [dx, dz] of [[-8, -8], [8, -8], [-8, 8], [8, 8]] as const) {
      staticMetal.box(cx + dx, 14, cz + dz, 0.6, 28, 0.6, 1, 8, 0);
    }
    staticMetal.box(cx, 28, cz, 24, 0.8, 2, 2, 2, 0);
    staticMetal.box(cx + 10, 22, cz, 1.2, 12, 1.2, 1, 4, 0);
  }

  // Commit the merged static meshes.
  const metalMesh = new Mesh(staticMetal.build(), materials.metalLight);
  metalMesh.castShadow = true;
  metalMesh.receiveShadow = true;
  const concreteMesh = new Mesh(staticConcrete.build(), materials.concreteWall);
  concreteMesh.castShadow = true;
  concreteMesh.receiveShadow = true;
  const darkMesh = new Mesh(staticDark.build(), materials.metalDark);
  darkMesh.castShadow = true;
  darkMesh.receiveShadow = true;
  const glowMesh = new Mesh(staticGlowAmber.build(), materials.signAmber);
  group.add(metalMesh, concreteMesh, darkMesh, glowMesh);

  const anchors: Record<string, { x: number; z: number; yaw: number }> = {
    memorial: { x: -58, z: 55.2, yaw: Math.PI },
    fountain: { x: -40, z: 49.5, yaw: Math.PI },
    station: { x: 40, z: -30.5, yaw: Math.PI },
    workshopDoor: { x: 206, z: 194.6, yaw: Math.PI },
    cafeCounter: { x: 120, z: -31.2, yaw: Math.PI },
    safehouseDoor: { x: -108, z: 106.6, yaw: Math.PI },
    kiosk: { x: 288, z: 23.9, yaw: Math.PI },
    substationGate: { x: -177, z: -200, yaw: -Math.PI / 2 },
    substationShed: { x: -186, z: -202.2, yaw: Math.PI },
    vantageLobby: { x: 40, z: 23.6, yaw: Math.PI },
    parkBench: { x: -120, z: 40, yaw: 0 },
    promenade: { x: 292, z: 7, yaw: -Math.PI / 2 },
  };

  return {
    group,
    anchors,
    update(_dt: number, time: number): void {
      for (const b of bobbers) {
        b.mesh.position.y = b.baseY + Math.sin(time * 0.9 + b.phase) * b.amp;
        b.mesh.rotation.z = Math.sin(time * 0.7 + b.phase) * 0.012;
      }
      for (const m of signage) {
        const mat = m.material as MeshStandardMaterial;
        mat.emissiveIntensity = 0.25 + Math.sin(time * 0.6) * 0.02;
      }
      void MeshBasicMaterial;
    },
  };
}
