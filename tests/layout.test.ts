/**
 * Layout sanity: every hand-placed interaction point, vehicle and character
 * must sit outside the generated building footprints. These coordinates are
 * easy to break when the city generator changes, so they are pinned here.
 */
import { describe, expect, it } from 'vitest';
import { generateCity } from '../src/world/CityLayout';
import { CHARACTERS } from '../src/data/characters';

const layout = generateCity();

interface Point {
  name: string;
  x: number;
  z: number;
}

const insideBuilding = (x: number, z: number, margin = 0.35): string | null => {
  for (const b of layout.buildings) {
    if (Math.abs(x - b.x) < b.width / 2 + margin && Math.abs(z - b.z) < b.depth / 2 + margin) {
      return b.id;
    }
  }
  return null;
};

const points: Point[] = [
  { name: 'player spawn', ...layout.spawn },
  ...layout.vehicleSpawns.map((v) => ({ name: v.id, x: v.x, z: v.z })),
  ...CHARACTERS.map((c) => ({ name: `npc:${c.id}`, x: c.x, z: c.z })),
  ...layout.loot.map((l) => ({ name: l.id, x: l.x, z: l.z })),
  { name: 'safehouse door', x: layout.interiorDoor.x, z: layout.interiorDoor.z },
  { name: 'memorial', x: -58, z: 52 },
  { name: 'relay shed', x: -186, z: -202.2 },
  { name: 'relay console', x: -181.4, z: -206 },
  { name: 'relay node 1', x: -152, z: 80 },
  { name: 'relay node 2', x: 122, z: 152 },
  { name: 'relay node 3', x: 44, z: -75.5 },
  { name: 'workshop door', x: 206, z: 191.6 },
  { name: 'station board', x: 40, z: -30.5 },
  { name: 'vantage entrance', x: 40, z: 22.8 },
  { name: 'cafe counter', x: 120, z: -31.2 },
  { name: 'kiosk counter', x: 288, z: 22 },
  { name: 'stranded car', x: 78.5, z: 114 },
];

describe('CityLayout', () => {
  it('places every interaction point clear of building footprints', () => {
    const blocked = points
      .map((p) => ({ ...p, building: insideBuilding(p.x, p.z) }))
      .filter((p) => p.building !== null);
    expect(blocked).toEqual([]);
  });

  it('keeps spawn, vehicles and NPCs inside the playable bounds', () => {
    // The promenade runs east of the road-grid bounds, up to the water's edge.
    const promenadeEdge = layout.water.minX - 2;
    for (const p of points) {
      expect(p.x).toBeGreaterThan(layout.bounds.minX);
      expect(p.x).toBeLessThan(promenadeEdge);
      expect(p.z).toBeGreaterThan(layout.bounds.minZ);
      expect(p.z).toBeLessThan(layout.bounds.maxZ);
    }
  });

  it('generates a deterministic city from its seed', () => {
    const again = generateCity();
    expect(again.buildings.length).toBe(layout.buildings.length);
    expect(again.buildings[0].x).toBe(layout.buildings[0].x);
    expect(again.buildings[0].z).toBe(layout.buildings[0].z);
    expect(again.vehicleSpawns.map((v) => v.id)).toEqual(layout.vehicleSpawns.map((v) => v.id));
  });

  it('has the landmarks the missions reference', () => {
    const ids = new Set(layout.landmarks.map((l) => l.id));
    for (const id of ['vantage', 'plaza', 'station', 'safehouse', 'workshop', 'substation', 'arcade', 'park', 'waterfront']) {
      expect(ids.has(id)).toBe(true);
    }
  });
});
