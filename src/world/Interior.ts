/**
 * Carter Safehouse interior — a small, fully walkable apartment cell placed
 * far below the city so it can share the global collision world without
 * affecting the district.
 */
import {
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from 'three';
import { CollisionWorld } from '../physics/Collision';
import type { WorldMaterials } from './Materials';
import { MeshBuilder } from './MeshBuilder';

export const INTERIOR_ORIGIN = { x: 420, y: -80, z: 420 };

export interface InteriorAnchors {
  entry: { x: number; y: number; z: number; yaw: number };
  exit: { x: number; y: number; z: number };
  bed: { x: number; y: number; z: number };
  wardrobe: { x: number; y: number; z: number };
  terminal: { x: number; y: number; z: number };
  cityView: { x: number; y: number; z: number };
}

export interface InteriorResult {
  group: Group;
  anchors: InteriorAnchors;
  floorY: number;
}

const W = 12;
const D = 9;
const H = 2.85;

export function buildInterior(collision: CollisionWorld, materials: WorldMaterials): InteriorResult {
  const group = new Group();
  group.name = 'safehouseInterior';
  const ox = INTERIOR_ORIGIN.x;
  const oy = INTERIOR_ORIGIN.y;
  const oz = INTERIOR_ORIGIN.z;

  const shell = new MeshBuilder();
  const trim = new MeshBuilder();
  const furniture = new MeshBuilder();
  const dark = new MeshBuilder();

  // Floor, ceiling, walls.
  shell.box(ox, oy - 0.1, oz, W + 0.6, 0.2, D + 0.6, 4, 4, 0);
  shell.plane(ox, oy + 0.01, oz, W, D, 3);
  shell.box(ox, oy + H, oz, W + 0.6, 0.16, D + 0.6, 4, 4, 0);
  const wallT = 0.22;
  shell.box(ox, oy + H / 2, oz - D / 2, W, H, wallT, 6, 3, 0);
  shell.box(ox, oy + H / 2, oz + D / 2, W, H, wallT, 6, 3, 0);
  shell.box(ox - W / 2, oy + H / 2, oz, wallT, H, D, 6, 3, 0);
  shell.box(ox + W / 2, oy + H / 2, oz, wallT, H, D, 6, 3, 0);
  collision.addPlatform(ox, oy - 0.1, oz, W, 0.2, D, 'interiorFloor');
  collision.addSolid(ox, oy + H / 2, oz - D / 2, W, H, wallT + 0.2, 'interiorWall');
  collision.addSolid(ox, oy + H / 2, oz + D / 2, W, H, wallT + 0.2, 'interiorWall');
  collision.addSolid(ox - W / 2, oy + H / 2, oz, wallT + 0.2, H, D, 'interiorWall');
  collision.addSolid(ox + W / 2, oy + H / 2, oz, wallT + 0.2, H, D, 'interiorWall');

  // Window wall segment looking over the city: build a frame with a glowing
  // skyline canvas so the room reads as elevated.
  const viewX = ox + W / 2 - 0.05;
  const viewZ = oz - 1.2;
  trim.box(viewX, oy + 1.7, viewZ, 0.08, 2.0, 5.4, 2, 2, 0);
  const cityTex = makeCityViewTexture();
  const cityPlane = new Mesh(
    new PlaneGeometry(5.2, 1.9),
    new MeshBasicMaterial({ map: cityTex, toneMapped: false }),
  );
  cityPlane.position.set(ox + W / 2 - 0.14, oy + 1.7, viewZ);
  cityPlane.rotation.y = -Math.PI / 2;
  group.add(cityPlane);

  // Rug.
  furniture.plane(ox - 1.2, oy + 0.02, oz + 0.6, 4.6, 3.4, 4);

  // Bed along the north wall.
  const bedX = ox - 3.4;
  const bedZ = oz - D / 2 + 1.15;
  furniture.box(bedX, oy + 0.25, bedZ, 2.1, 0.4, 2.9, 2, 2, 0);
  furniture.box(bedX, oy + 0.58, bedZ - 1.15, 2.1, 0.7, 0.18, 2, 2, 0);
  trim.box(bedX, oy + 0.52, bedZ + 0.35, 2.0, 0.16, 1.4, 2, 2, 0);
  collision.addSolid(bedX, oy + 0.3, bedZ, 2.2, 0.6, 3.0, 'bed');

  // Wardrobe.
  const wrX = ox - 5.3;
  const wrZ = oz + 2.9;
  furniture.box(wrX, oy + 1.1, wrZ, 1.2, 2.2, 2.4, 2, 2, 0);
  trim.box(wrX, oy + 1.1, wrZ + 1.22, 1.24, 2.24, 0.04, 2, 2, 0);
  collision.addSolid(wrX, oy + 1.1, wrZ, 1.3, 2.2, 2.5, 'wardrobe');

  // Desk and terminal along the west wall.
  const deskX = ox - 5.0;
  const deskZ = oz - 2.2;
  furniture.box(deskX, oy + 0.74, deskZ, 1.5, 0.08, 2.4, 2, 2, 0);
  for (const dz of [-1.1, 1.1]) {
    trim.box(deskX - 0.5, oy + 0.37, deskZ + dz, 0.08, 0.74, 0.08, 1, 1, 0);
    trim.box(deskX + 0.5, oy + 0.37, deskZ + dz, 0.08, 0.74, 0.08, 1, 1, 0);
  }
  collision.addSolid(deskX, oy + 0.4, deskZ, 1.5, 0.8, 2.4, 'desk');
  // Monitor.
  dark.box(deskX + 0.1, oy + 1.12, deskZ, 0.08, 0.62, 0.95, 1, 1, 0);
  trim.box(deskX + 0.1, oy + 0.83, deskZ, 0.12, 0.02, 0.3, 1, 1, 0);
  const screen = new Mesh(
    new PlaneGeometry(0.88, 0.54),
    new MeshBasicMaterial({ map: makeScreenTexture(), toneMapped: false }),
  );
  screen.position.set(deskX + 0.145, oy + 1.12, deskZ);
  screen.rotation.y = Math.PI / 2;
  group.add(screen);
  // Chair.
  dark.box(deskX + 1.15, oy + 0.46, deskZ, 0.55, 0.08, 0.55, 1, 1, 0);
  dark.box(deskX + 1.15, oy + 0.78, deskZ - 0.24, 0.55, 0.62, 0.08, 1, 1, 0);
  dark.box(deskX + 1.15, oy + 0.22, deskZ, 0.08, 0.44, 0.08, 1, 1, 0);

  // Kitchenette along the south wall.
  furniture.box(ox + 3.5, oy + 0.45, oz + D / 2 - 0.55, 3.4, 0.9, 0.8, 2, 2, 0);
  trim.box(ox + 3.5, oy + 0.92, oz + D / 2 - 0.55, 3.5, 0.06, 0.9, 2, 2, 0);
  dark.box(ox + 3.5, oy + 1.8, oz + D / 2 - 0.9, 1.6, 0.7, 0.5, 2, 2, 0);
  collision.addSolid(ox + 3.5, oy + 0.45, oz + D / 2 - 0.55, 3.5, 0.9, 0.9, 'counter');

  // Entry door on the south wall.
  dark.box(ox + 0.2, oy + 1.05, oz + D / 2 - 0.1, 1.1, 2.1, 0.12, 1, 2, 0);
  trim.box(ox + 0.2, oy + 2.18, oz + D / 2 - 0.12, 1.3, 0.1, 0.16, 1, 1, 0);
  trim.box(ox + 0.68, oy + 1.05, oz + D / 2 - 0.18, 0.08, 0.16, 0.08, 1, 1, 0);

  // Ceiling lights.
  dark.box(ox - 2.5, oy + H - 0.06, oz, 1.4, 0.06, 0.3, 1, 1, 0);
  dark.box(ox + 2.5, oy + H - 0.06, oz, 1.4, 0.06, 0.3, 1, 1, 0);
  const lampMat = new MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: 0xffd9a0,
    emissiveIntensity: 2.4,
    roughness: 0.5,
  });
  for (const lx of [ox - 2.5, ox + 2.5]) {
    const lamp = new Mesh(new PlaneGeometry(1.3, 0.24), lampMat);
    lamp.rotation.x = Math.PI / 2;
    lamp.position.set(lx, oy + H - 0.1, oz);
    group.add(lamp);
  }
  const ambient = new Mesh(
    new PlaneGeometry(W, D),
    new MeshBasicMaterial({ color: 0x1a1712, transparent: true, opacity: 0.0 }),
  );
  ambient.rotation.x = -Math.PI / 2;
  ambient.position.set(ox, oy + 0.02, oz);
  group.add(ambient);

  const shellMesh = new Mesh(shell.build(), materials.concreteWall);
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  const trimMesh = new Mesh(trim.build(), materials.wood);
  trimMesh.castShadow = true;
  trimMesh.receiveShadow = true;
  const furnitureMesh = new Mesh(furniture.build(), materials.wood);
  furnitureMesh.castShadow = true;
  furnitureMesh.receiveShadow = true;
  const darkMesh = new Mesh(dark.build(), materials.metalDark);
  darkMesh.castShadow = true;
  darkMesh.receiveShadow = true;
  group.add(shellMesh, trimMesh, furnitureMesh, darkMesh);

  return {
    group,
    floorY: oy,
    anchors: {
      entry: { x: ox + 0.2, y: oy, z: oz + D / 2 - 1.4, yaw: 0 },
      exit: { x: ox + 0.2, y: oy, z: oz + D / 2 + 1.4 },
      bed: { x: bedX, y: oy, z: bedZ + 1.9 },
      wardrobe: { x: wrX + 1.2, y: oy, z: wrZ },
      terminal: { x: deskX + 1.1, y: oy, z: deskZ },
      cityView: { x: viewX - 1, y: oy, z: viewZ },
    },
  };
}

function makeCityViewTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0b1420');
  grad.addColorStop(0.6, '#152433');
  grad.addColorStop(1, '#2a3038');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);
  // Distant towers with lit windows.
  let x = 0;
  let seed = 1337;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  while (x < 512) {
    const w = 10 + rnd() * 34;
    const h = 40 + rnd() * 150;
    ctx.fillStyle = '#0d141b';
    ctx.fillRect(x, 256 - h, w, h);
    for (let wy = 256 - h + 6; wy < 248; wy += 9) {
      for (let wx = x + 3; wx < x + w - 3; wx += 6) {
        if (rnd() > 0.55) {
          ctx.fillStyle = rnd() > 0.75 ? 'rgba(255,210,150,0.85)' : 'rgba(150,190,210,0.5)';
          ctx.fillRect(wx, wy, 2.4, 3.2);
        }
      }
    }
    x += w + 2;
  }
  // Street glow.
  const glow = ctx.createLinearGradient(0, 210, 0, 256);
  glow.addColorStop(0, 'rgba(255,170,90,0)');
  glow.addColorStop(1, 'rgba(255,170,90,0.22)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 210, 512, 46);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}

function makeScreenTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#0a1418';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = '#5fd8c8';
  ctx.font = '700 18px monospace';
  ctx.fillText('ECLIPSE // CASE FILE', 12, 28);
  ctx.font = '12px monospace';
  ctx.fillStyle = '#87a8ad';
  const lines = [
    'LENA CARTER — ORION RELAY ASSURANCE',
    'STATUS: MISSING / DECEASED (DISPUTED)',
    'FILE: REDACTED BY NSD 14/11/2042',
    '',
    'RELAY 14 — POWER DRAW: ACTIVE',
    'SIGNAL HEARTBEAT: 04:12 DAILY',
    '',
    '> OPEN EVIDENCE ARCHIVE',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 12, 52 + i * 13));
  ctx.strokeStyle = '#1f3d42';
  ctx.strokeRect(6, 6, 244, 148);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
