/**
 * Lightweight collision world.
 *
 * The city is built from axis-aligned volumes, which lets us use a very cheap
 * and robust solver instead of a full rigid-body engine:
 *  - `solids` block horizontal movement (buildings, walls, vehicles, fences)
 *  - `platforms` provide walkable ground (roads, sidewalks, interiors, ramps)
 *  - `triggers` are non-solid volumes used for water / mission zones
 *
 * A uniform spatial hash keeps queries O(nearby boxes) instead of O(all).
 */
import type { Vector3 } from 'three';

export interface ColliderBox {
  id: string;
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  tag: string;
}

export interface RayHit {
  distance: number;
  point: { x: number; y: number; z: number };
  box: ColliderBox;
}

const CELL = 20;

const makeBox = (
  id: string,
  cx: number,
  cy: number,
  cz: number,
  sx: number,
  sy: number,
  sz: number,
  tag: string,
): ColliderBox => ({
  id,
  minX: cx - sx / 2,
  maxX: cx + sx / 2,
  minY: cy - sy / 2,
  maxY: cy + sy / 2,
  minZ: cz - sz / 2,
  maxZ: cz + sz / 2,
  tag,
});

export class CollisionWorld {
  readonly solids: ColliderBox[] = [];
  readonly platforms: ColliderBox[] = [];
  readonly triggers: ColliderBox[] = [];
  private solidGrid = new Map<string, ColliderBox[]>();
  private platformGrid = new Map<string, ColliderBox[]>();
  private gridDirty = true;
  private nextId = 0;

  addSolid(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    tag = 'solid',
  ): ColliderBox {
    const box = makeBox(`s${this.nextId++}`, cx, cy, cz, sx, sy, sz, tag);
    this.solids.push(box);
    this.gridDirty = true;
    return box;
  }

  addPlatform(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    tag = 'platform',
  ): ColliderBox {
    const box = makeBox(`p${this.nextId++}`, cx, cy, cz, sx, sy, sz, tag);
    this.platforms.push(box);
    this.gridDirty = true;
    return box;
  }

  addTrigger(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    tag: string,
  ): ColliderBox {
    const box = makeBox(`t${this.nextId++}`, cx, cy, cz, sx, sy, sz, tag);
    this.triggers.push(box);
    return box;
  }

  clear(): void {
    this.solids.length = 0;
    this.platforms.length = 0;
    this.triggers.length = 0;
    this.solidGrid.clear();
    this.platformGrid.clear();
    this.gridDirty = true;
  }

  private key(cx: number, cz: number): string {
    return `${cx}:${cz}`;
  }

  private rebuild(): void {
    this.solidGrid.clear();
    this.platformGrid.clear();
    for (const box of this.solids) this.insert(this.solidGrid, box);
    for (const box of this.platforms) this.insert(this.platformGrid, box);
    this.gridDirty = false;
  }

  private insert(grid: Map<string, ColliderBox[]>, box: ColliderBox): void {
    const x0 = Math.floor(box.minX / CELL);
    const x1 = Math.floor(box.maxX / CELL);
    const z0 = Math.floor(box.minZ / CELL);
    const z1 = Math.floor(box.maxZ / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const k = this.key(x, z);
        let list = grid.get(k);
        if (!list) {
          list = [];
          grid.set(k, list);
        }
        list.push(box);
      }
    }
  }

  private query(
    grid: Map<string, ColliderBox[]>,
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    out: Set<ColliderBox>,
  ): void {
    if (this.gridDirty) this.rebuild();
    const x0 = Math.floor(minX / CELL);
    const x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL);
    const z1 = Math.floor(maxZ / CELL);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const list = grid.get(this.key(x, z));
        if (!list) continue;
        for (const box of list) {
          if (box.maxX < minX || box.minX > maxX || box.maxZ < minZ || box.minZ > maxZ) continue;
          out.add(box);
        }
      }
    }
  }

  /** Highest walkable surface below (or slightly above) the given height. */
  groundHeight(x: number, z: number, currentY: number, stepUp = 0.6): number {
    const hits = new Set<ColliderBox>();
    this.query(this.platformGrid, x, z, x, z, hits);
    let best = 0;
    for (const box of hits) {
      if (box.maxY <= currentY + stepUp && box.maxY > best) best = box.maxY;
    }
    return best;
  }

  /** Whether a point is inside any trigger volume with the given tag. */
  pointInTrigger(x: number, y: number, z: number, tag: string): ColliderBox | null {
    for (const box of this.triggers) {
      if (box.tag !== tag) continue;
      if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY && z >= box.minZ && z <= box.maxZ) {
        return box;
      }
    }
    return null;
  }

  /** Circle-vs-AABB resolution used by the player and vehicles. */
  resolveCircle(
    x: number,
    z: number,
    radius: number,
    feetY: number,
    headY: number,
    out: { x: number; z: number; hit: boolean; nx: number; nz: number },
    includeTag?: (tag: string) => boolean,
  ): void {
    out.x = x;
    out.z = z;
    out.hit = false;
    out.nx = 0;
    out.nz = 0;
    const hits = new Set<ColliderBox>();
    this.query(this.solidGrid, x - radius, z - radius, x + radius, z + radius, hits);
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const box of hits) {
        if (box.maxY <= feetY + 0.35 || box.minY >= headY) continue;
        if (includeTag && !includeTag(box.tag)) continue;
        const cx = Math.max(box.minX, Math.min(out.x, box.maxX));
        const cz = Math.max(box.minZ, Math.min(out.z, box.maxZ));
        let dx = out.x - cx;
        let dz = out.z - cz;
        let d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        if (d < 1e-5) {
          // Center is inside the box: push out through the nearest face.
          const toLeft = out.x - box.minX;
          const toRight = box.maxX - out.x;
          const toBack = out.z - box.minZ;
          const toFront = box.maxZ - out.z;
          const m = Math.min(toLeft, toRight, toBack, toFront);
          if (m === toLeft) {
            out.x = box.minX - radius;
            dx = -1;
            dz = 0;
          } else if (m === toRight) {
            out.x = box.maxX + radius;
            dx = 1;
            dz = 0;
          } else if (m === toBack) {
            out.z = box.minZ - radius;
            dx = 0;
            dz = -1;
          } else {
            out.z = box.maxZ + radius;
            dx = 0;
            dz = 1;
          }
          d = 1;
        }
        const push = radius - d;
        const nx = dx / d;
        const nz = dz / d;
        out.x += nx * push;
        out.z += nz * push;
        out.hit = true;
        out.nx = nx;
        out.nz = nz;
        moved = true;
      }
      if (!moved) break;
    }
  }

  /** Ray vs solids (slab method). Used for camera collision and line-of-sight. */
  raycast(
    origin: Vector3 | { x: number; y: number; z: number },
    dir: Vector3 | { x: number; y: number; z: number },
    maxDist: number,
    ignore?: (tag: string) => boolean,
  ): RayHit | null {
    if (this.gridDirty) this.rebuild();
    const ex = origin.x + dir.x * maxDist;
    const ez = origin.z + dir.z * maxDist;
    const hits = new Set<ColliderBox>();
    this.query(
      this.solidGrid,
      Math.min(origin.x, ex) - 1,
      Math.min(origin.z, ez) - 1,
      Math.max(origin.x, ex) + 1,
      Math.max(origin.z, ez) + 1,
      hits,
    );
    let best: RayHit | null = null;
    for (const box of hits) {
      if (ignore && ignore(box.tag)) continue;
      const t = rayBox(origin, dir, box, maxDist);
      if (t !== null && (!best || t < best.distance)) {
        best = {
          distance: t,
          point: { x: origin.x + dir.x * t, y: origin.y + dir.y * t, z: origin.z + dir.z * t },
          box,
        };
      }
    }
    return best;
  }

  /** True when nothing solid blocks the segment a→b. */
  lineOfSight(
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
  ): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    const dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-4) return true;
    const dir = { x: dx / len, y: dy / len, z: dz / len };
    const hit = this.raycast({ x: ax, y: ay, z: az }, dir, len - 0.15);
    return hit === null;
  }

  /** Number of colliders inside a radius — a cheap density probe for AI. */
  countNear(x: number, z: number, radius: number): number {
    const hits = new Set<ColliderBox>();
    this.query(this.solidGrid, x - radius, z - radius, x + radius, z + radius, hits);
    return hits.size;
  }
}

function rayBox(
  origin: { x: number; y: number; z: number },
  dir: { x: number; y: number; z: number },
  box: ColliderBox,
  maxDist: number,
): number | null {
  let tmin = 0;
  let tmax = maxDist;
  for (const axis of ['x', 'y', 'z'] as const) {
    const o = origin[axis];
    const d = dir[axis];
    const min = axis === 'x' ? box.minX : axis === 'y' ? box.minY : box.minZ;
    const max = axis === 'x' ? box.maxX : axis === 'y' ? box.maxY : box.maxZ;
    if (Math.abs(d) < 1e-8) {
      if (o < min || o > max) return null;
      continue;
    }
    let t1 = (min - o) / d;
    let t2 = (max - o) / d;
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}
