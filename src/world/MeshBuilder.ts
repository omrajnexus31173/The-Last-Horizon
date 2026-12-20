/**
 * Minimal geometry builder used to merge thousands of static faces into a
 * handful of draw calls. Faces are emitted non-indexed (6 verts per quad)
 * which removes index bookkeeping at the cost of a little memory — ideal for
 * a browser build with a hard draw-call budget.
 */
import { BufferAttribute, BufferGeometry } from 'three';

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export class MeshBuilder {
  private pos: number[] = [];
  private nrm: number[] = [];
  private uv: number[] = [];

  get isEmpty(): boolean {
    return this.pos.length === 0;
  }

  /** Quad given in counter-clockwise order (when viewed from the front). */
  quad(
    a: Vec3,
    b: Vec3,
    c: Vec3,
    d: Vec3,
    normal: Vec3,
    uvA: [number, number] = [0, 0],
    uvB: [number, number] = [1, 0],
    uvC: [number, number] = [1, 1],
    uvD: [number, number] = [0, 1],
  ): void {
    const verts = [a, b, c, a, c, d];
    const uvs = [uvA, uvB, uvC, uvA, uvC, uvD];
    for (let i = 0; i < 6; i++) {
      const v = verts[i];
      this.pos.push(v.x, v.y, v.z);
      this.nrm.push(normal.x, normal.y, normal.z);
      this.uv.push(uvs[i][0], uvs[i][1]);
    }
  }

  /** Axis aligned box with world-space UV tiling on each face. */
  box(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    tileU = 4,
    tileV = 4,
    uvOffset = 0,
  ): void {
    const hx = sx / 2;
    const hy = sy / 2;
    const hz = sz / 2;
    const x0 = cx - hx;
    const x1 = cx + hx;
    const y0 = cy - hy;
    const y1 = cy + hy;
    const z0 = cz - hz;
    const z1 = cz + hz;
    const uW = sx / tileU;
    const uD = sz / tileU;
    const vH = sy / tileV;
    const o = uvOffset;

    // +Z
    this.quad(
      { x: x0, y: y0, z: z1 }, { x: x1, y: y0, z: z1 }, { x: x1, y: y1, z: z1 }, { x: x0, y: y1, z: z1 },
      { x: 0, y: 0, z: 1 }, [o, 0], [o + uW, 0], [o + uW, vH], [o, vH],
    );
    // -Z
    this.quad(
      { x: x1, y: y0, z: z0 }, { x: x0, y: y0, z: z0 }, { x: x0, y: y1, z: z0 }, { x: x1, y: y1, z: z0 },
      { x: 0, y: 0, z: -1 }, [o, 0], [o + uW, 0], [o + uW, vH], [o, vH],
    );
    // +X
    this.quad(
      { x: x1, y: y0, z: z1 }, { x: x1, y: y0, z: z0 }, { x: x1, y: y1, z: z0 }, { x: x1, y: y1, z: z1 },
      { x: 1, y: 0, z: 0 }, [o, 0], [o + uD, 0], [o + uD, vH], [o, vH],
    );
    // -X
    this.quad(
      { x: x0, y: y0, z: z0 }, { x: x0, y: y0, z: z1 }, { x: x0, y: y1, z: z1 }, { x: x0, y: y1, z: z0 },
      { x: -1, y: 0, z: 0 }, [o, 0], [o + uD, 0], [o + uD, vH], [o, vH],
    );
    // +Y (roof / top)
    this.quad(
      { x: x0, y: y1, z: z1 }, { x: x1, y: y1, z: z1 }, { x: x1, y: y1, z: z0 }, { x: x0, y: y1, z: z0 },
      { x: 0, y: 1, z: 0 }, [0, 0], [uW, 0], [uW, uD], [0, uD],
    );
    // -Y
    this.quad(
      { x: x0, y: y0, z: z0 }, { x: x1, y: y0, z: z0 }, { x: x1, y: y0, z: z1 }, { x: x0, y: y0, z: z1 },
      { x: 0, y: -1, z: 0 }, [0, 0], [uW, 0], [uW, uD], [0, uD],
    );
  }

  /** Cylinder aligned to Y (used for lamps, poles, fountains, tanks). */
  cylinder(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    height: number,
    segments = 10,
    tileU = 2,
    tileV = 2,
    bottomRadius = radius,
  ): void {
    const y0 = cy;
    const y1 = cy + height;
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const r0 = radius;
      const r1 = bottomRadius;
      const x0 = cx + Math.cos(a0) * r0;
      const z0 = cz + Math.sin(a0) * r0;
      const x1 = cx + Math.cos(a1) * r0;
      const z1 = cz + Math.sin(a1) * r0;
      const bx0 = cx + Math.cos(a0) * r1;
      const bz0 = cz + Math.sin(a0) * r1;
      const bx1 = cx + Math.cos(a1) * r1;
      const bz1 = cz + Math.sin(a1) * r1;
      const nx = Math.cos((a0 + a1) / 2);
      const nz = Math.sin((a0 + a1) / 2);
      this.quad(
        { x: bx0, y: y0, z: bz0 }, { x: bx1, y: y0, z: bz1 }, { x: x1, y: y1, z: z1 }, { x: x0, y: y1, z: z0 },
        { x: nx, y: 0, z: nz },
        [i / segments * tileU, 0], [(i + 1) / segments * tileU, 0], [(i + 1) / segments * tileU, tileV], [i / segments * tileU, tileV],
      );
    }
    // Top cap (triangle fan emitted as degenerate quads).
    for (let i = 0; i < segments; i++) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const x0 = cx + Math.cos(a0) * radius;
      const z0 = cz + Math.sin(a0) * radius;
      const x1 = cx + Math.cos(a1) * radius;
      const z1 = cz + Math.sin(a1) * radius;
      this.quad(
        { x: cx, y: y1, z: cz }, { x: x0, y: y1, z: z0 }, { x: x1, y: y1, z: z1 }, { x: cx, y: y1, z: cz },
        { x: 0, y: 1, z: 0 }, [0.5, 0.5], [0, 0], [1, 0], [0.5, 0.5],
      );
    }
  }

  /** Horizontal plane facing up, used for roads, sidewalks and water. */
  plane(cx: number, y: number, cz: number, sx: number, sz: number, tile = 8): void {
    this.quad(
      { x: cx - sx / 2, y, z: cz + sz / 2 },
      { x: cx + sx / 2, y, z: cz + sz / 2 },
      { x: cx + sx / 2, y, z: cz - sz / 2 },
      { x: cx - sx / 2, y, z: cz - sz / 2 },
      { x: 0, y: 1, z: 0 },
      [0, 0], [sx / tile, 0], [sx / tile, sz / tile], [0, sz / tile],
    );
  }

  build(): BufferGeometry {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(this.pos), 3));
    geo.setAttribute('normal', new BufferAttribute(new Float32Array(this.nrm), 3));
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    return geo;
  }

  get triangleCount(): number {
    return this.pos.length / 9;
  }
}
