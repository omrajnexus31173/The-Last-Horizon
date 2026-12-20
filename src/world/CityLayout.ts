/**
 * NOVA CITY — HARBORLINE DISTRICT layout generator.
 *
 * Pure data (no THREE imports) so the layout can be unit tested headlessly.
 * The district is a 6x6 block grid (≈560 m across) with an arterial road ring,
 * a harbour waterfront to the east, a central plaza, a transit station,
 * a corporate tower, residential streets and an industrial fringe.
 *
 * All five regions of Aurelia are represented in the world map meta data, but
 * only HARBORLINE is built for this build — the rest are documented as
 * out-of-service rather than faked.
 */
import { Rng } from '../core/Utils';

export type BlockType =
  | 'downtown'
  | 'commercial'
  | 'residential'
  | 'industrial'
  | 'park'
  | 'plaza'
  | 'station'
  | 'waterfront';

export type BuildingStyle = 'glass' | 'concrete' | 'brick' | 'industrial' | 'landmark';

export interface RoadSegment {
  axis: 'x' | 'z';
  /** Centerline coordinate perpendicular to the road axis. */
  center: number;
  width: number;
  /** Extent along the road axis. */
  from: number;
  to: number;
}

export interface BlockInfo {
  id: string;
  ix: number;
  iz: number;
  cx: number;
  cz: number;
  /** Building envelope half-size (inside sidewalks). */
  half: number;
  type: BlockType;
  name?: string;
}

export interface BuildingSpec {
  id: string;
  blockId: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  style: BuildingStyle;
  /** Ground floor retail / lobby treatment. */
  hasStorefront: boolean;
  roofDetails: boolean;
  landmark?: string;
}

export interface Landmark {
  id: string;
  name: string;
  x: number;
  z: number;
  description: string;
}

export interface LootSpot {
  id: string;
  x: number;
  z: number;
  type: 'cash' | 'medkit' | 'part' | 'intel';
}

export interface StreetFurniture {
  kind: 'lamp' | 'tree' | 'bench' | 'bin' | 'sign' | 'bollard' | 'plant';
  x: number;
  z: number;
  rotation: number;
  variant: number;
}

export interface CityLayout {
  seed: number;
  /** Half extent of the walkable district. */
  extent: number;
  roadCenters: number[];
  roadWidth: number;
  sidewalkWidth: number;
  blocks: BlockInfo[];
  buildings: BuildingSpec[];
  roads: RoadSegment[];
  intersections: { x: number; z: number }[];
  furniture: StreetFurniture[];
  loot: LootSpot[];
  landmarks: Landmark[];
  water: { minX: number; maxX: number; minZ: number; maxZ: number; level: number };
  vehicleSpawns: { id: string; model: string; x: number; z: number; heading: number; owner: boolean }[];
  spawn: { x: number; z: number; yaw: number };
  interiorDoor: { x: number; z: number; yaw: number };
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

export const GRID_INDEX = [-3, -2, -1, 0, 1, 2, 3];
export const ROAD_CENTERS = GRID_INDEX.map((i) => i * 80);
export const ROAD_WIDTH = 14;
export const SIDEWALK_WIDTH = 4.5;
export const BLOCK_HALF_BUILD = 40 - ROAD_WIDTH / 2 - SIDEWALK_WIDTH - 1.5; // 27
export const CITY_EXTENT = 280;

// Indexed [ix][iz] where cx = -200 + ix*80, cz = -200 + iz*80.
const BLOCK_TYPES: BlockType[][] = [
  ['industrial', 'industrial', 'industrial', 'residential', 'residential', 'waterfront'],
  ['industrial', 'industrial', 'residential', 'park', 'residential', 'waterfront'],
  ['commercial', 'commercial', 'residential', 'plaza', 'residential', 'waterfront'],
  ['commercial', 'commercial', 'station', 'downtown', 'downtown', 'waterfront'],
  ['commercial', 'commercial', 'commercial', 'downtown', 'downtown', 'waterfront'],
  ['industrial', 'industrial', 'commercial', 'commercial', 'industrial', 'industrial'],
];

const LANDMARK_BLOCK: Record<string, string> = {
  '3:3': 'vantage',
  '3:2': 'station',
  '1:4': 'safehouse',
  '5:5': 'workshop',
  '0:0': 'substation',
  '4:2': 'arcade',
};

const blockCenter = (i: number): number => -200 + i * 80;

export function generateCity(seed = 20471105): CityLayout {
  const rng = new Rng(seed);
  const blocks: BlockInfo[] = [];
  const buildings: BuildingSpec[] = [];
  const furniture: StreetFurniture[] = [];
  const loot: LootSpot[] = [];
  const intersections: { x: number; z: number }[] = [];
  const roads: RoadSegment[] = [];

  for (const x of ROAD_CENTERS) {
    roads.push({ axis: 'z', center: x, width: ROAD_WIDTH, from: -CITY_EXTENT, to: CITY_EXTENT });
  }
  for (const z of ROAD_CENTERS) {
    roads.push({ axis: 'x', center: z, width: ROAD_WIDTH, from: -CITY_EXTENT, to: CITY_EXTENT });
  }
  for (const x of ROAD_CENTERS) {
    for (const z of ROAD_CENTERS) intersections.push({ x, z });
  }

  for (let ix = 0; ix < 6; ix++) {
    for (let iz = 0; iz < 6; iz++) {
      const cx = blockCenter(ix);
      const cz = blockCenter(iz);
      const type = BLOCK_TYPES[ix][iz];
      const id = `${ix}:${iz}`;
      const block: BlockInfo = {
        id,
        ix,
        iz,
        cx,
        cz,
        half: BLOCK_HALF_BUILD,
        type,
        name: blockName(id, type),
      };
      blocks.push(block);

      if (type === 'park' || type === 'plaza') {
        addParkFurniture(rng, cx, cz, furniture, type === 'plaza');
        continue;
      }
      if (type === 'station') continue; // station geometry is custom built
      if (LANDMARK_BLOCK[id] === 'safehouse') {
        buildings.push(...buildSafehouseBlock(rng, block));
        continue;
      }
      if (LANDMARK_BLOCK[id] === 'workshop') {
        buildings.push(...buildWorkshopBlock(rng, block));
        continue;
      }
      if (LANDMARK_BLOCK[id] === 'substation') {
        continue; // fenced yard + custom structures
      }
      if (LANDMARK_BLOCK[id] === 'arcade') {
        buildings.push(...buildArcadeBlock(rng, block));
        continue;
      }
      if (LANDMARK_BLOCK[id] === 'vantage') {
        buildings.push(...buildVantageBlock(rng, block));
        continue;
      }

      buildings.push(...subdivideBlock(rng, block));

      // Street-side clutter on the sidewalk ring.
      addSidewalkFurniture(rng, cx, cz, furniture, type);
    }
  }

  // Hand-placed loot spots: exploration rewards, not random clutter.
  loot.push(
    { id: 'loot_alley_1', x: 118, z: 39, type: 'cash' },
    { id: 'loot_roof_skip', x: -186, z: -162, type: 'part' },
    { id: 'loot_plaza_bench', x: -22, z: 56, type: 'medkit' },
    { id: 'loot_substation', x: -206, z: -206, type: 'intel' },
    { id: 'loot_underpass', x: 48, z: -235, type: 'cash' },
    { id: 'loot_marina_crate', x: 238, z: -178, type: 'medkit' },
  );

  const landmarks: Landmark[] = [
    { id: 'vantage', name: 'Vantage Tower', x: 40, z: 40, description: 'Corporate headquarters of Vantage Systems.' },
    { id: 'plaza', name: 'Central Plaza', x: -40, z: 40, description: 'The civic heart of Harborline. The Blackout memorial stands here.' },
    { id: 'station', name: 'Harborline Transit Central', x: 40, z: -40, description: 'Elevated rail hub and bus interchange.' },
    { id: 'safehouse', name: 'Carter Safehouse', x: -120, z: 120, description: 'A rented fourth-floor apartment. Bed, wardrobe and terminal.' },
    { id: 'workshop', name: 'Cross Motors', x: 200, z: 200, description: "Daniel Cross's independent workshop and garage." },
    { id: 'substation', name: 'Relay Station 14 (abandoned)', x: -200, z: -200, description: 'Decommissioned ORION relay. Still drawing power.' },
    { id: 'arcade', name: 'Lumen Arcade & Café', x: 120, z: -40, description: 'Coffee, electronics and courier work.' },
    { id: 'park', name: 'Kestrel Park', x: -120, z: 40, description: 'Terraced park above the old tram cut.' },
    { id: 'waterfront', name: 'Harborline Promenade', x: 262, z: 0, description: 'Waterfront walk with views across the strait.' },
  ];

  return {
    seed,
    extent: CITY_EXTENT,
    roadCenters: ROAD_CENTERS,
    roadWidth: ROAD_WIDTH,
    sidewalkWidth: SIDEWALK_WIDTH,
    blocks,
    buildings,
    roads,
    intersections,
    furniture,
    loot,
    landmarks,
    water: { minX: 302, maxX: 1500, minZ: -800, maxZ: 800, level: -0.9 },
    vehicleSpawns: [
      { id: 'veh_kestrel', model: 'kestrel-gt', x: 186, z: 186, heading: -2.4, owner: true },
      { id: 'veh_sedan', model: 'meridian-s', x: -58, z: 22, heading: 0.1, owner: false },
      { id: 'veh_van', model: 'haul-150', x: 6, z: -62, heading: Math.PI, owner: false },
      { id: 'veh_sport', model: 'kestrel-gt', x: 250, z: -120, heading: -Math.PI / 2, owner: false },
      { id: 'veh_sedan2', model: 'meridian-s', x: -180, z: 80, heading: Math.PI / 2, owner: false },
    ],
    spawn: { x: 200, z: 168, yaw: 0 },
    interiorDoor: { x: -108, z: 106.4, yaw: 0 },
    bounds: { minX: -268, maxX: 268, minZ: -268, maxZ: 268 },
  };
}

function blockName(id: string, type: BlockType): string {
  const landmark = LANDMARK_BLOCK[id];
  if (landmark === 'vantage') return 'Vantage Plaza';
  if (landmark === 'station') return 'Transit Central';
  if (landmark === 'safehouse') return 'Rowan Street';
  if (landmark === 'workshop') return 'Cross Motors';
  if (landmark === 'substation') return 'Relay Yard';
  if (landmark === 'arcade') return 'Lumen Arcade';
  const names: Record<BlockType, string[]> = {
    downtown: ['Meridian Row', 'Kessler Square', 'Tower Walk'],
    commercial: ['Market Street', 'Lantern Row', 'Cobalt Arcade'],
    residential: ['Rowan Street', 'Alder Court', 'Wick Lane'],
    industrial: ['Foundry Row', 'Dock Works', 'Gear Yard'],
    park: ['Kestrel Park'],
    plaza: ['Central Plaza'],
    station: ['Transit Central'],
    waterfront: ['Harbor Walk', 'Pier Nine'],
  };
  const list = names[type];
  const n = Number(id.split(':')[0]) + Number(id.split(':')[1]) * 3;
  return list[n % list.length];
}

function addParkFurniture(rng: Rng, cx: number, cz: number, out: StreetFurniture[], fancy: boolean): void {
  // Perimeter tree line.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 22 + rng.range(-1.5, 1.5);
    out.push({ kind: 'tree', x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, rotation: rng.range(0, 6.28), variant: rng.int(0, 2) });
  }
  for (let i = 0; i < (fancy ? 8 : 5); i++) {
    const a = rng.range(0, Math.PI * 2);
    const r = rng.range(6, 18);
    out.push({ kind: 'bench', x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r, rotation: rng.range(0, 6.28), variant: 0 });
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    out.push({ kind: 'lamp', x: cx + Math.cos(a) * 20, z: cz + Math.sin(a) * 20, rotation: 0, variant: 1 });
  }
}

function addSidewalkFurniture(rng: Rng, cx: number, cz: number, out: StreetFurniture[], type: BlockType): void {
  const edge = 33.5;
  for (let i = 0; i < 4; i++) {
    const t = -24 + i * 16;
    out.push({ kind: 'lamp', x: cx + t, z: cz - edge, rotation: 0, variant: 0 });
    out.push({ kind: 'lamp', x: cx + t, z: cz + edge, rotation: Math.PI, variant: 0 });
    out.push({ kind: 'lamp', x: cx - edge, z: cz + t, rotation: Math.PI / 2, variant: 0 });
    out.push({ kind: 'lamp', x: cx + edge, z: cz + t, rotation: -Math.PI / 2, variant: 0 });
  }
  if (type === 'residential' || type === 'commercial' || type === 'downtown') {
    for (let i = 0; i < 3; i++) {
      const side = rng.int(0, 3);
      const t = rng.range(-26, 26);
      const sx = side === 0 ? cx + t : side === 1 ? cx + t : side === 2 ? cx - edge + 2 : cx + edge - 2;
      const sz = side === 0 ? cz - edge + 2 : side === 1 ? cz + edge - 2 : cz + t;
      out.push({ kind: rng.chance(0.45) ? 'bench' : rng.chance(0.5) ? 'tree' : 'bollard', x: sx, z: sz, rotation: rng.range(0, 6.28), variant: rng.int(0, 2) });
    }
  }
}

/** Split a block envelope into 2–4 lots and extrude building specs. */
function subdivideBlock(rng: Rng, block: BlockInfo): BuildingSpec[] {
  const out: BuildingSpec[] = [];
  const type = block.type;
  const lots: { x: number; z: number; w: number; d: number }[] = [];
  const h = block.half;
  const gap = 3;

  if (type === 'downtown') {
    if (rng.chance(0.5)) {
      lots.push({ x: block.cx - (h + gap) / 2, z: block.cz, w: h - gap / 2, d: h * 2 });
      lots.push({ x: block.cx + (h + gap) / 2, z: block.cz, w: h - gap / 2, d: h * 2 });
    } else {
      const w = h - gap / 2;
      lots.push({ x: block.cx - (h + gap) / 2, z: block.cz - (h + gap) / 2, w, d: w });
      lots.push({ x: block.cx + (h + gap) / 2, z: block.cz - (h + gap) / 2, w, d: w });
      lots.push({ x: block.cx, z: block.cz + (h + gap) / 2, w: h * 2, d: h - gap / 2 });
    }
  } else if (type === 'industrial') {
    lots.push({ x: block.cx, z: block.cz - 8, w: h * 1.7, d: h * 0.9 });
    lots.push({ x: block.cx - h * 0.55, z: block.cz + 16, w: h * 0.8, d: 12 });
  } else if (type === 'waterfront') {
    lots.push({ x: block.cx - 12, z: block.cz - 6, w: 24, d: 30 });
    lots.push({ x: block.cx + 14, z: block.cz + 10, w: 18, d: 22 });
  } else {
    // Residential / commercial: street-facing rows.
    const rows = rng.chance(0.5) ? 2 : 1;
    const cols = rng.int(2, 3);
    const lotW = (h * 2) / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const w = lotW - gap;
        lots.push({
          x: block.cx - h + lotW * (c + 0.5),
          z: block.cz - h + 16 + r * (h - 6) * (rows === 1 ? 0 : 1),
          w,
          d: rows === 1 ? h * 1.7 : 20,
        });
      }
    }
  }

  lots.forEach((lot, i) => {
    const flavor = rng.next();
    let height: number;
    let style: BuildingStyle;
    if (type === 'downtown') {
      height = 44 + flavor * 68;
      style = rng.chance(0.7) ? 'glass' : 'concrete';
    } else if (type === 'commercial') {
      height = 14 + flavor * 18;
      style = rng.chance(0.45) ? 'glass' : rng.chance(0.5) ? 'concrete' : 'brick';
    } else if (type === 'industrial') {
      height = 7 + flavor * 7;
      style = 'industrial';
    } else if (type === 'waterfront') {
      height = 16 + flavor * 22;
      style = rng.chance(0.6) ? 'glass' : 'concrete';
    } else {
      height = 10 + flavor * 13;
      style = rng.chance(0.5) ? 'brick' : 'concrete';
    }
    out.push({
      id: `${block.id}_b${i}`,
      blockId: block.id,
      x: lot.x,
      z: lot.z,
      width: lot.w,
      depth: lot.d,
      height,
      style,
      hasStorefront: type === 'commercial' || type === 'downtown' || (type === 'residential' && rng.chance(0.4)),
      roofDetails: height > 12,
    });
  });
  return out;
}

function buildSafehouseBlock(rng: Rng, block: BlockInfo): BuildingSpec[] {
  const out: BuildingSpec[] = [];
  // Four-storey walk-up with the safehouse door at z 108 (south face).
  out.push({
    id: 'safehouse_block',
    blockId: block.id,
    x: -118,
    z: 118,
    width: 26,
    depth: 22,
    height: 15,
    style: 'brick',
    hasStorefront: true,
    roofDetails: true,
    landmark: 'safehouse',
  });
  out.push({
    id: 'safehouse_neighbour',
    blockId: block.id,
    x: -88,
    z: 124,
    width: 22,
    depth: 18,
    height: 11.5,
    style: 'concrete',
    hasStorefront: true,
    roofDetails: true,
  });
  out.push({
    id: 'safehouse_walkup',
    blockId: block.id,
    x: -150,
    z: 124,
    width: 20,
    depth: 16,
    height: 13,
    style: 'brick',
    hasStorefront: false,
    roofDetails: true,
  });
  void rng;
  return out;
}

function buildWorkshopBlock(_rng: Rng, block: BlockInfo): BuildingSpec[] {
  return [
    {
      id: 'workshop_main',
      blockId: block.id,
      x: 206,
      z: 206,
      width: 34,
      depth: 26,
      height: 9,
      style: 'industrial',
      hasStorefront: false,
      roofDetails: true,
      landmark: 'workshop',
    },
    {
      id: 'workshop_store',
      blockId: block.id,
      x: 172,
      z: 190,
      width: 16,
      depth: 22,
      height: 6.5,
      style: 'industrial',
      hasStorefront: false,
      roofDetails: true,
    },
  ];
}

function buildArcadeBlock(_rng: Rng, block: BlockInfo): BuildingSpec[] {
  return [
    {
      id: 'arcade_main',
      blockId: block.id,
      x: 120,
      z: -44,
      width: 30,
      depth: 24,
      height: 15,
      style: 'concrete',
      hasStorefront: true,
      roofDetails: true,
      landmark: 'arcade',
    },
    {
      id: 'arcade_neighbour',
      blockId: block.id,
      x: 152,
      z: -46,
      width: 20,
      depth: 20,
      height: 19,
      style: 'glass',
      hasStorefront: true,
      roofDetails: false,
    },
  ];
}

function buildVantageBlock(_rng: Rng, block: BlockInfo): BuildingSpec[] {
  return [
    {
      id: 'vantage_tower',
      blockId: block.id,
      x: 40,
      z: 40,
      width: 32,
      depth: 32,
      height: 118,
      style: 'landmark',
      hasStorefront: true,
      roofDetails: true,
      landmark: 'vantage',
    },
    {
      id: 'vantage_podium',
      blockId: block.id,
      x: 18,
      z: 58,
      width: 20,
      depth: 20,
      height: 16,
      style: 'glass',
      hasStorefront: true,
      roofDetails: true,
    },
  ];
}

export const AURELIA_REGIONS = [
  {
    id: 'nova-city',
    name: 'Nova City',
    playable: true,
    status: 'Harborline District playable (this build)',
    description: 'Capital metropolis. Corporate towers, transit, harbour and the Blackout memorial.',
  },
  {
    id: 'greenvale',
    name: 'Greenvale',
    playable: false,
    status: 'World map entry only — geometry not built',
    description: 'Rural valleys, farms and forest roads east of the capital.',
  },
  {
    id: 'solara-coast',
    name: 'Solara Coast',
    playable: false,
    status: 'World map entry only — geometry not built',
    description: 'Marina, beaches, resorts and coastal highways to the south.',
  },
  {
    id: 'frostpeak',
    name: 'Frostpeak',
    playable: false,
    status: 'World map entry only — geometry not built',
    description: 'Snowbound mountains and remote research installations.',
  },
  {
    id: 'redhaven',
    name: 'Redhaven',
    playable: false,
    status: 'World map entry only — geometry not built',
    description: 'Industrial frontier: factories, mines and freight terminals.',
  },
] as const;
