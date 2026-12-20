/**
 * District architecture: turns BuildingSpec data into merged block meshes,
 * registers collision volumes and prepares night-time emissive facades.
 */
import {
  Group,
  Mesh,
  MeshStandardMaterial,
  type WebGLRenderer,
} from 'three';
import type { BuildingSpec, BuildingStyle, CityLayout } from './CityLayout';
import { MeshBuilder } from './MeshBuilder';
import { facadeTextures, roofTexture, shopfrontTexture } from './Textures';
import { CollisionWorld } from '../physics/Collision';
import { Rng } from '../core/Utils';

export interface BuildingMaterials {
  facade: Record<BuildingStyle, MeshStandardMaterial>;
  roof: MeshStandardMaterial;
  shop: MeshStandardMaterial;
  crown: MeshStandardMaterial;
  /** Update night emissive strength (0 = day, 1 = full night). */
  setNight(factor: number): void;
  dispose(): void;
}

export function createBuildingMaterials(
  quality: 'low' | 'medium' | 'high',
  maxAnisotropy: number,
): BuildingMaterials {
  const make = (style: BuildingStyle): MeshStandardMaterial => {
    const { map, emissive } = facadeTextures(style, quality);
    map.anisotropy = maxAnisotropy;
    emissive.anisotropy = maxAnisotropy;
    const glassy = style === 'glass' || style === 'landmark';
    const mat = new MeshStandardMaterial({
      map,
      emissiveMap: emissive,
      emissive: 0xffffff,
      emissiveIntensity: 0,
      roughness: glassy ? 0.22 : style === 'industrial' ? 0.72 : 0.88,
      metalness: glassy ? 0.5 : style === 'industrial' ? 0.3 : 0.04,
      envMapIntensity: glassy ? 1.15 : 0.55,
    });
    return mat;
  };

  const facade = {
    glass: make('glass'),
    concrete: make('concrete'),
    brick: make('brick'),
    industrial: make('industrial'),
    landmark: make('landmark'),
  } as Record<BuildingStyle, MeshStandardMaterial>;

  const roofTex = roofTexture();
  roofTex.anisotropy = maxAnisotropy;
  const roof = new MeshStandardMaterial({ map: roofTex, roughness: 0.94, metalness: 0.05 });

  const shopTex = shopfrontTexture();
  shopTex.map.anisotropy = maxAnisotropy;
  const shop = new MeshStandardMaterial({
    map: shopTex.map,
    emissiveMap: shopTex.emissive,
    emissive: 0xffffff,
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0.2,
  });

  const crown = new MeshStandardMaterial({
    color: 0xffb050,
    emissive: 0xffa040,
    emissiveIntensity: 0,
    roughness: 0.5,
    metalness: 0.4,
  });

  const all = [...Object.values(facade), roof, shop];

  return {
    facade,
    roof,
    shop,
    crown,
    setNight(factor: number): void {
      const f = Math.max(0, Math.min(1, factor));
      for (const style of Object.keys(facade) as BuildingStyle[]) {
        facade[style].emissiveIntensity = f * (style === 'glass' || style === 'landmark' ? 0.85 : 0.6);
      }
      shop.emissiveIntensity = f * 1.6;
      crown.emissiveIntensity = 0.2 + f * 1.8;
    },
    dispose(): void {
      for (const m of all) m.dispose();
    },
  };
}

interface BlockBucket {
  facade: Map<BuildingStyle, MeshBuilder>;
  roof: MeshBuilder;
  shop: MeshBuilder;
  crown: MeshBuilder;
}

const bucketFor = (map: Map<string, BlockBucket>, blockId: string): BlockBucket => {
  let b = map.get(blockId);
  if (!b) {
    b = { facade: new Map(), roof: new MeshBuilder(), shop: new MeshBuilder(), crown: new MeshBuilder() };
    map.set(blockId, b);
  }
  return b;
};

export interface BuildingsResult {
  group: Group;
  materials: BuildingMaterials;
  stats: { buildings: number; triangles: number };
}

export function buildBuildings(
  layout: CityLayout,
  collision: CollisionWorld,
  quality: 'low' | 'medium' | 'high',
  renderer: WebGLRenderer | null,
): BuildingsResult {
  const materials = createBuildingMaterials(quality, renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4);
  const group = new Group();
  group.name = 'buildings';
  const buckets = new Map<string, BlockBucket>();
  const rng = new Rng(layout.seed + 99);
  const groundY = 0.18;
  let triangles = 0;

  for (const b of layout.buildings) {
    const bucket = bucketFor(buckets, b.blockId);
    addBuilding(bucket, b, rng, collision, groundY);
  }

  for (const [blockId, bucket] of buckets) {
    const blockGroup = new Group();
    blockGroup.name = `block_${blockId}`;
    let hasContent = false;
    for (const [style, builder] of bucket.facade) {
      if (builder.isEmpty) continue;
      const geo = builder.build();
      const mesh = new Mesh(geo, materials.facade[style]);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      blockGroup.add(mesh);
      triangles += geo.getAttribute('position').count / 3;
      hasContent = true;
    }
    if (!bucket.roof.isEmpty) {
      const geo = bucket.roof.build();
      const mesh = new Mesh(geo, materials.roof);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      blockGroup.add(mesh);
      triangles += geo.getAttribute('position').count / 3;
      hasContent = true;
    }
    if (!bucket.shop.isEmpty) {
      const geo = bucket.shop.build();
      const mesh = new Mesh(geo, materials.shop);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      blockGroup.add(mesh);
      triangles += geo.getAttribute('position').count / 3;
      hasContent = true;
    }
    if (!bucket.crown.isEmpty) {
      const geo = bucket.crown.build();
      const mesh = new Mesh(geo, materials.crown);
      mesh.matrixAutoUpdate = false;
      blockGroup.add(mesh);
      triangles += geo.getAttribute('position').count / 3;
      hasContent = true;
    }
    if (hasContent) group.add(blockGroup);
  }

  return { group, materials, stats: { buildings: layout.buildings.length, triangles } };
}

function addBuilding(
  bucket: BlockBucket,
  b: BuildingSpec,
  rng: Rng,
  collision: CollisionWorld,
  groundY: number,
): void {
  const band = b.hasStorefront ? 4.2 : 0;
  const wallBottom = groundY + band;
  const wallHeight = b.height - band;
  if (wallHeight <= 0.5) return;
  const uvOffset = rng.range(0, 1);

  // Walls (four sides + caps covered by roof deck).
  let facade = bucket.facade.get(b.style);
  if (!facade) {
    facade = new MeshBuilder();
    bucket.facade.set(b.style, facade);
  }
  const tile = b.style === 'glass' || b.style === 'landmark'
    ? { w: 9, h: 15 }
    : b.style === 'industrial'
      ? { w: 12, h: 8 }
      : b.style === 'brick'
        ? { w: 8, h: 6.5 }
        : { w: 10, h: 9 };

  const x0 = b.x - b.width / 2;
  const x1 = b.x + b.width / 2;
  const z0 = b.z - b.depth / 2;
  const z1 = b.z + b.depth / 2;
  const yb = wallBottom;
  const yt = groundY + b.height;
  const uW = b.width / tile.w;
  const uD = b.depth / tile.w;
  const vH = wallHeight / tile.h;
  const o = uvOffset;

  facade.quad(
    { x: x0, y: yb, z: z1 }, { x: x1, y: yb, z: z1 }, { x: x1, y: yt, z: z1 }, { x: x0, y: yt, z: z1 },
    { x: 0, y: 0, z: 1 }, [o, 0], [o + uW, 0], [o + uW, vH], [o, vH],
  );
  facade.quad(
    { x: x1, y: yb, z: z0 }, { x: x0, y: yb, z: z0 }, { x: x0, y: yt, z: z0 }, { x: x1, y: yt, z: z0 },
    { x: 0, y: 0, z: -1 }, [o, 0], [o + uW, 0], [o + uW, vH], [o, vH],
  );
  facade.quad(
    { x: x1, y: yb, z: z1 }, { x: x1, y: yb, z: z0 }, { x: x1, y: yt, z: z0 }, { x: x1, y: yt, z: z1 },
    { x: 1, y: 0, z: 0 }, [o, 0], [o + uD, 0], [o + uD, vH], [o, vH],
  );
  facade.quad(
    { x: x0, y: yb, z: z0 }, { x: x0, y: yb, z: z1 }, { x: x0, y: yt, z: z1 }, { x: x0, y: yt, z: z0 },
    { x: -1, y: 0, z: 0 }, [o, 0], [o + uD, 0], [o + uD, vH], [o, vH],
  );

  if (band > 0) {
    bucket.shop.box(b.x, groundY + band / 2, b.z, b.width, band, b.depth, 10, 4.2, uvOffset);
  }

  // Roof deck with a parapet lip.
  const deckY = yt + 0.12;
  bucket.roof.box(b.x, deckY, b.z, b.width + 0.3, 0.24, b.depth + 0.3, 5, 5, uvOffset);
  const parapet = 0.55;
  bucket.roof.box(b.x, deckY + parapet / 2, b.z + b.depth / 2, b.width + 0.3, parapet, 0.3, 2, 2, 0);
  bucket.roof.box(b.x, deckY + parapet / 2, b.z - b.depth / 2, b.width + 0.3, parapet, 0.3, 2, 2, 0);
  bucket.roof.box(b.x - b.width / 2, deckY + parapet / 2, b.z, 0.3, parapet, b.depth, 2, 2, 0);
  bucket.roof.box(b.x + b.width / 2, deckY + parapet / 2, b.z, 0.3, parapet, b.depth, 2, 2, 0);

  if (b.roofDetails) {
    const units = Math.max(1, Math.floor((b.width * b.depth) / 220));
    for (let i = 0; i < units; i++) {
      const ux = b.x + rng.range(-b.width * 0.3, b.width * 0.3);
      const uz = b.z + rng.range(-b.depth * 0.3, b.depth * 0.3);
      const uw = rng.range(1.8, 3.4);
      const ud = rng.range(1.5, 2.6);
      const uh = rng.range(0.7, 1.4);
      bucket.roof.box(ux, deckY + uh / 2, uz, uw, uh, ud, 2, 2, 0);
      // Antenna / vent stack.
      if (rng.chance(0.35)) {
        bucket.roof.cylinder(ux + uw / 2 + 0.4, deckY, uz, 0.1, rng.range(2, 6), 6, 1, 1);
      }
    }
  }

  if (b.landmark === 'vantage') {
    // Amber crown: two emissive bands near the top and a mast.
    bucket.crown.box(b.x, yt - 2.2, b.z, b.width + 0.35, 0.9, b.depth + 0.35, 4, 4, 0);
    bucket.crown.box(b.x, yt - 15, b.z, b.width + 0.35, 0.5, b.depth + 0.35, 4, 4, 0);
    bucket.roof.cylinder(b.x, yt, b.z, 0.25, 18, 6, 1, 1);
    bucket.crown.box(b.x, yt + 18.2, b.z, 0.8, 0.8, 0.8, 1, 1, 0);
    // Podium canopy.
    bucket.roof.box(b.x, groundY + 4.4, b.z + b.depth / 2 + 2.4, 18, 0.4, 5, 4, 4, 0);
  }

  // One collision volume covers the whole footprint. The footprint sits inside
  // the block envelope, so it never intrudes into a sidewalk.
  collision.addSolid(b.x, groundY + b.height / 2, b.z, b.width, b.height, b.depth, 'building');
}
