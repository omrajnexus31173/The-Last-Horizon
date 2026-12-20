/**
 * Procedural vehicle models. Each car is assembled from merged body panels,
 * a greenhouse with glass, four wheels with rims, and emissive lights.
 * Model space: +Z forward, +X right, origin on the ground at the centre.
 */
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import type { VehicleSpec } from '../data/vehicles';
import { MeshBuilder } from '../world/MeshBuilder';

export interface VehicleModel {
  root: Group;
  wheels: { group: Group; mesh: Mesh; front: boolean }[];
  headlightMat: MeshStandardMaterial;
  taillightMat: MeshStandardMaterial;
  brakeMat: MeshStandardMaterial;
  bodyMat: MeshStandardMaterial;
  dispose(): void;
}

interface PanelSet {
  body: MeshBuilder;
  trim: MeshBuilder;
  glass: MeshBuilder;
  chrome: MeshBuilder;
  head: MeshBuilder;
  tail: MeshBuilder;
  plate: MeshBuilder;
}

const panel = (): PanelSet => ({
  body: new MeshBuilder(),
  trim: new MeshBuilder(),
  glass: new MeshBuilder(),
  chrome: new MeshBuilder(),
  head: new MeshBuilder(),
  tail: new MeshBuilder(),
  plate: new MeshBuilder(),
});

export function buildVehicleModel(spec: VehicleSpec, color: string, detailed = true): VehicleModel {
  const root = new Group();
  root.name = `vehicle_${spec.id}`;
  const p = panel();
  const L = spec.length;
  const W = spec.width;
  const H = spec.height;
  const wheelR = spec.wheelRadius;

  const bodyMat = new MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.55, envMapIntensity: 1.1 });
  const trimMat = new MeshStandardMaterial({ color: 0x1a1d1f, roughness: 0.65, metalness: 0.3 });
  const glassMat = new MeshStandardMaterial({ color: 0x2a3c44, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.78 });
  const chromeMat = new MeshStandardMaterial({ color: 0x9aa4a8, roughness: 0.22, metalness: 0.95 });
  const headMat = new MeshStandardMaterial({ color: 0xdfe8ee, emissive: 0xdfe8ee, emissiveIntensity: 0.15, roughness: 0.2 });
  const tailMat = new MeshStandardMaterial({ color: 0x5a1414, emissive: 0xff2a22, emissiveIntensity: 0.25, roughness: 0.35 });
  const plateMat = new MeshStandardMaterial({ color: 0xd8d8ce, roughness: 0.7 });
  const tyreMat = new MeshStandardMaterial({ color: 0x141516, roughness: 0.95 });
  const rimMat = new MeshStandardMaterial({ color: 0x9aa0a3, roughness: 0.3, metalness: 0.9 });

  const isVan = spec.category === 'van';
  const isBus = spec.category === 'bus';
  const bodyBottom = wheelR + 0.12;
  const beltline = isVan ? bodyBottom + 1.5 : isBus ? bodyBottom + 2.1 : bodyBottom + 0.62;

  // ---- Lower body --------------------------------------------------------
  p.body.box(0, bodyBottom + 0.14, 0, W * 0.98, 0.42, L * 0.97, 3, 3, 0);
  p.trim.box(0, bodyBottom - 0.06, 0, W * 0.9, 0.2, L * 0.86, 3, 3, 0);

  if (isBus) {
    p.body.box(0, bodyBottom + 1.35, 0, W, 1.9, L, 3, 3, 0);
    p.body.box(0, bodyBottom + 2.4, 0, W * 0.98, 0.35, L * 0.98, 3, 3, 0);
    p.glass.box(0, bodyBottom + 1.75, 0, W + 0.02, 0.85, L * 0.9, 3, 3, 0);
    p.trim.box(0, bodyBottom + 0.55, 0, W + 0.01, 0.2, L * 0.98, 2, 2, 0);
  } else {
    // Main body volume.
    p.body.box(0, bodyBottom + 0.45, 0, W * 0.97, 0.5, L * 0.99, 3, 3, 0);
    if (isVan) {
      p.body.box(0, bodyBottom + 1.15, -0.15, W * 0.95, 0.95, L * 0.9, 3, 3, 0);
    }
    // Bonnet / boot shaping.
    const bonnetZ = L * 0.36;
    p.body.box(0, bodyBottom + 0.72, bonnetZ, W * 0.9, 0.16, L * 0.26, 3, 3, 0);
    p.body.box(0, bodyBottom + 0.74, -L * 0.4, W * 0.92, 0.18, L * 0.18, 3, 3, 0);

    // Greenhouse.
    const cabinLen = isVan ? L * 0.72 : spec.category === 'sports' ? L * 0.4 : L * 0.46;
    const cabinZ = isVan ? -0.3 : spec.category === 'sports' ? -0.55 : -0.35;
    const roofY = Math.max(beltline + 0.42, H - 0.1);
    const cabinH = roofY - beltline + 0.08;
    p.body.box(0, beltline + cabinH / 2, cabinZ, W * 0.82, cabinH, cabinLen, 3, 3, 0);
    // Roof panel.
    p.body.box(0, roofY, cabinZ, W * 0.8, 0.07, cabinLen * 0.94, 3, 3, 0);
    // Glass band around the greenhouse (slightly proud of the body).
    p.glass.box(0, beltline + cabinH * 0.56, cabinZ, W * 0.84, cabinH * 0.62, cabinLen * 0.99, 3, 3, 0);
    // A-pillar wedge / windscreen rake: thin dark panels at both ends.
    p.trim.box(0, beltline + cabinH * 0.5, cabinZ + cabinLen / 2, W * 0.8, cabinH * 0.9, 0.05, 2, 2, 0);
    p.trim.box(0, beltline + cabinH * 0.5, cabinZ - cabinLen / 2, W * 0.8, cabinH * 0.9, 0.05, 2, 2, 0);
    // Centre pillars.
    p.trim.box(W * 0.4, beltline + cabinH * 0.55, cabinZ, 0.06, cabinH * 0.7, 0.12, 1, 1, 0);
    p.trim.box(-W * 0.4, beltline + cabinH * 0.55, cabinZ, 0.06, cabinH * 0.7, 0.12, 1, 1, 0);
  }

  // ---- Bumpers, grille, lights ------------------------------------------
  const noseZ = L / 2 - 0.04;
  const tailZ = -L / 2 + 0.04;
  p.trim.box(0, bodyBottom + 0.18, noseZ, W * 0.98, 0.32, 0.22, 2, 2, 0);
  p.trim.box(0, bodyBottom + 0.2, tailZ, W * 0.98, 0.3, 0.2, 2, 2, 0);
  if (!isBus) {
    p.trim.box(0, bodyBottom + 0.45, noseZ - 0.02, W * 0.55, 0.26, 0.12, 2, 2, 0);
    p.chrome.box(0, bodyBottom + 0.45, noseZ + 0.02, W * 0.5, 0.05, 0.04, 1, 1, 0);
  }
  // Headlights.
  const headY = bodyBottom + 0.62;
  for (const sx of [-1, 1]) {
    p.head.box(sx * W * 0.33, headY, noseZ + 0.02, W * 0.24, 0.13, 0.08, 1, 1, 0);
    p.tail.box(sx * W * 0.34, headY + 0.02, tailZ - 0.02, W * 0.24, 0.11, 0.06, 1, 1, 0);
  }
  if (isBus) {
    p.head.box(0, bodyBottom + 2.3, noseZ + 0.02, W * 0.55, 0.2, 0.08, 1, 1, 0);
  }
  p.plate.box(0, bodyBottom + 0.18, tailZ - 0.06, 0.48, 0.14, 0.03, 1, 1, 0);

  // Side mirrors.
  for (const sx of [-1, 1]) {
    p.trim.box(sx * (W * 0.52), beltline + 0.16, spec.category === 'sports' ? -0.1 : 0.65, 0.18, 0.09, 0.12, 1, 1, 0);
  }

  // Sport spoiler.
  if (spec.category === 'sports' && detailed) {
    p.body.box(0, bodyBottom + 0.86, -L * 0.46, W * 0.72, 0.05, 0.3, 2, 2, 0);
    for (const sx of [-1, 1]) {
      p.trim.box(sx * W * 0.3, bodyBottom + 0.78, -L * 0.46, 0.06, 0.16, 0.22, 1, 1, 0);
    }
  }

  // Van cargo rack / bus AC unit.
  if (isVan) {
    p.trim.box(0, H + 0.02, -0.4, W * 0.7, 0.08, L * 0.45, 2, 2, 0);
  }

  const addMerged = (builder: MeshBuilder, mat: MeshStandardMaterial): Mesh | null => {
    if (builder.isEmpty) return null;
    const mesh = new Mesh(builder.build() as BufferGeometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  };

  addMerged(p.body, bodyMat);
  addMerged(p.trim, trimMat);
  addMerged(p.glass, glassMat);
  addMerged(p.chrome, chromeMat);
  addMerged(p.head, headMat);
  addMerged(p.tail, tailMat);
  addMerged(p.plate, plateMat);

  // ---- Wheels ------------------------------------------------------------
  const wheels: VehicleModel['wheels'] = [];
  const wheelGeo = new CylinderGeometry(wheelR, wheelR, 0.26, 18, 1);
  wheelGeo.rotateZ(Math.PI / 2);
  const rimGeo = new CylinderGeometry(wheelR * 0.62, wheelR * 0.62, 0.27, 12, 1);
  rimGeo.rotateZ(Math.PI / 2);
  const spokeGeo = new CylinderGeometry(wheelR * 0.09, wheelR * 0.09, 0.29, 6, 1);
  spokeGeo.rotateZ(Math.PI / 2);

  const axleZ = spec.wheelbase / 2;
  const axleX = spec.width / 2 - 0.1;
  for (const [x, z, front] of [
    [-axleX, axleZ, true],
    [axleX, axleZ, true],
    [-axleX, -axleZ, false],
    [axleX, -axleZ, false],
  ] as const) {
    const hub = new Group();
    hub.position.set(x, wheelR, z);
    const tyre = new Mesh(wheelGeo, tyreMat);
    tyre.castShadow = true;
    const rim = new Mesh(rimGeo, rimMat);
    for (let s = 0; s < 3; s++) {
      const spoke = new Mesh(spokeGeo, rimMat);
      spoke.rotation.x = (s / 3) * Math.PI;
      rim.add(spoke);
    }
    hub.add(tyre, rim);
    root.add(hub);
    wheels.push({ group: hub, mesh: tyre, front });
  }

  // Brake light glow material is shared with the tail lamp.
  return {
    root,
    wheels,
    headlightMat: headMat,
    taillightMat: tailMat,
    brakeMat: tailMat,
    bodyMat,
    dispose(): void {
      root.traverse((obj) => {
        const mesh = obj as Mesh;
        mesh.geometry?.dispose();
      });
      bodyMat.dispose();
      trimMat.dispose();
      glassMat.dispose();
      chromeMat.dispose();
      headMat.dispose();
      tailMat.dispose();
      plateMat.dispose();
      tyreMat.dispose();
      rimMat.dispose();
      wheelGeo.dispose();
      rimGeo.dispose();
      spokeGeo.dispose();
    },
  };
}
