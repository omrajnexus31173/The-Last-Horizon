/**
 * Street furniture and vegetation. Instanced meshes keep the draw-call count
 * flat no matter how much clutter the district gains.
 */
import {
  Color,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  Object3D,
  type BufferGeometry,
  type Material,
} from 'three';
import type { CityLayout, StreetFurniture } from './CityLayout';
import { CollisionWorld } from '../physics/Collision';
import type { WorldMaterials } from './Materials';
import { MeshBuilder } from './MeshBuilder';
import { Rng } from '../core/Utils';

const benchGeometry = (): BufferGeometry => {
  const b = new MeshBuilder();
  // Seat
  b.box(0, 0.45, 0, 1.9, 0.09, 0.52, 1, 1, 0);
  // Backrest
  b.box(0, 0.76, -0.22, 1.9, 0.42, 0.08, 1, 1, 0);
  // Legs
  b.box(-0.78, 0.22, 0, 0.1, 0.45, 0.46, 1, 1, 0);
  b.box(0.78, 0.22, 0, 0.1, 0.45, 0.46, 1, 1, 0);
  return b.build();
};

const binGeometry = (): BufferGeometry => {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.34, 1.0, 10, 1, 1);
  b.box(0, 1.02, 0, 0.7, 0.06, 0.7, 1, 1, 0);
  return b.build();
};

const bollardGeometry = (): BufferGeometry => {
  const b = new MeshBuilder();
  b.cylinder(0, 0, 0, 0.11, 0.95, 8, 1, 1);
  b.box(0, 0.97, 0, 0.24, 0.1, 0.24, 1, 1, 0);
  return b.build();
};

const planterGeometry = (): BufferGeometry => {
  const b = new MeshBuilder();
  b.box(0, 0.35, 0, 1.4, 0.7, 1.4, 1, 1, 0);
  return b.build();
};

export interface PropsResult {
  group: Group;
  stats: { trees: number; benches: number };
}

export function buildStreetProps(
  layout: CityLayout,
  collision: CollisionWorld,
  materials: WorldMaterials,
): PropsResult {
  const group = new Group();
  group.name = 'props';
  const rng = new Rng(layout.seed + 808);
  const dummy = new Object3D();

  const trees = layout.furniture.filter((f) => f.kind === 'tree');
  const benches = layout.furniture.filter((f) => f.kind === 'bench');
  const bins = layout.furniture.filter((f) => f.kind === 'bin');
  const bollards = layout.furniture.filter((f) => f.kind === 'bollard');

  const trunkGeo = new CylinderGeometry(0.16, 0.28, 3.6, 7, 1);
  trunkGeo.translate(0, 1.8, 0);
  const canopyGeo = new IcosahedronGeometry(1.0, 1);
  const trunkMesh = new InstancedMesh(trunkGeo, materials.trunk, Math.max(1, trees.length));
  const canopyMesh = new InstancedMesh(canopyGeo, materials.foliage, Math.max(1, trees.length * 2));
  const canopyColor = new Color();
  let canopyIdx = 0;
  trees.forEach((t, i) => {
    dummy.position.set(t.x, 0.16, t.z);
    dummy.rotation.set(0, t.rotation, 0);
    const scale = 0.85 + t.variant * 0.16;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    trunkMesh.setMatrixAt(i, dummy.matrix);
    const h = 3.4 * scale;
    for (let c = 0; c < 2; c++) {
      const r = (1.9 + c * 0.5) * scale;
      dummy.position.set(t.x + (c === 0 ? 0 : rng.range(-0.7, 0.7)), 0.16 + h + c * 1.0, t.z + (c === 0 ? 0 : rng.range(-0.7, 0.7)));
      dummy.rotation.set(rng.range(0, 1), rng.range(0, 6), 0);
      dummy.scale.set(r, r * 0.85, r);
      dummy.updateMatrix();
      canopyMesh.setMatrixAt(canopyIdx, dummy.matrix);
      canopyColor.setHSL(0.26 + rng.range(-0.03, 0.03), 0.26 + rng.range(-0.05, 0.05), 0.24 + rng.range(-0.03, 0.04));
      canopyMesh.setColorAt(canopyIdx, canopyColor);
      canopyIdx++;
    }
    collision.addSolid(t.x, 1.8, t.z, 0.6, 3.6, 0.6, 'tree');
  });
  trunkMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  trunkMesh.castShadow = true;
  canopyMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  group.add(trunkMesh, canopyMesh);

  const placeInstanced = (
    items: StreetFurniture[],
    geo: BufferGeometry,
    mat: Material,
    yOffset: number,
    collide: (f: StreetFurniture) => void,
  ): void => {
    if (items.length === 0) return;
    const mesh = new InstancedMesh(geo, mat, items.length);
    items.forEach((f, i) => {
      dummy.position.set(f.x, yOffset, f.z);
      dummy.rotation.set(0, f.rotation, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      collide(f);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  };

  placeInstanced(benches, benchGeometry(), materials.wood, 0.17, (f) =>
    collision.addSolid(f.x, 0.6, f.z, 2.0, 1.0, 0.65, 'bench'),
  );
  placeInstanced(bins, binGeometry(), materials.metalDark, 0.17, (f) =>
    collision.addSolid(f.x, 0.6, f.z, 0.7, 1.1, 0.7, 'bin'),
  );
  placeInstanced(bollards, bollardGeometry(), materials.metalLight, 0.17, (f) =>
    collision.addSolid(f.x, 0.5, f.z, 0.26, 1.0, 0.26, 'bollard'),
  );

  // Planters around the plaza edge.
  const planters: StreetFurniture[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    planters.push({ kind: 'plant', x: -40 + Math.cos(a) * 24, z: 40 + Math.sin(a) * 24, rotation: a, variant: 0 });
  }
  placeInstanced(planters, planterGeometry(), materials.curb, 0.17, (f) =>
    collision.addSolid(f.x, 0.5, f.z, 1.4, 0.7, 1.4, 'planter'),
  );
  const bushGeo = new IcosahedronGeometry(0.9, 1);
  const bushes = new InstancedMesh(bushGeo, materials.foliageDark, planters.length);
  planters.forEach((p, i) => {
    dummy.position.set(p.x, 1.05, p.z);
    dummy.rotation.set(0, p.rotation, 0);
    dummy.scale.set(1.1, 0.85, 1.1);
    dummy.updateMatrix();
    bushes.setMatrixAt(i, dummy.matrix);
  });
  bushes.instanceMatrix.needsUpdate = true;
  bushes.castShadow = true;
  group.add(bushes);

  // Grass sods for park and plaza blocks.
  const grass = new MeshBuilder();
  for (const block of layout.blocks) {
    if (block.type !== 'park' && block.type !== 'plaza') continue;
    grass.plane(block.cx, 0.165, block.cz, 54, 54, 8);
  }
  const grassMesh = new Mesh(grass.build(), materials.grass);
  grassMesh.receiveShadow = true;
  group.add(grassMesh);

  return { group, stats: { trees: trees.length, benches: benches.length } };
}

export function makeMatrix(x: number, y: number, z: number, ry = 0): Matrix4 {
  const m = new Matrix4();
  const o = new Object3D();
  o.position.set(x, y, z);
  o.rotation.y = ry;
  o.updateMatrix();
  m.copy(o.matrix);
  return m;
}
