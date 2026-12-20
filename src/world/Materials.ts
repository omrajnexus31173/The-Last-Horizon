/**
 * Shared static materials. One instance of each is reused across the whole
 * district so the renderer can batch state changes.
 */
import {
  AdditiveBlending,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type WebGLRenderer,
} from 'three';
import { asphaltTexture, concreteTexture, particleTexture } from './Textures';

export interface WorldMaterials {
  asphalt: MeshStandardMaterial;
  sidewalk: MeshStandardMaterial;
  curb: MeshStandardMaterial;
  paintWhite: MeshStandardMaterial;
  paintYellow: MeshStandardMaterial;
  metalDark: MeshStandardMaterial;
  metalLight: MeshStandardMaterial;
  metalRust: MeshStandardMaterial;
  wood: MeshStandardMaterial;
  foliage: MeshStandardMaterial;
  foliageDark: MeshStandardMaterial;
  grass: MeshStandardMaterial;
  trunk: MeshStandardMaterial;
  concreteWall: MeshStandardMaterial;
  concreteDark: MeshStandardMaterial;
  gravel: MeshStandardMaterial;
  lampGlow: MeshStandardMaterial;
  windowGlass: MeshStandardMaterial;
  signAmber: MeshStandardMaterial;
  signCyan: MeshStandardMaterial;
  signRed: MeshStandardMaterial;
  rubber: MeshStandardMaterial;
  lightPool: MeshBasicMaterial;
  floodlight: MeshBasicMaterial;
  water: MeshStandardMaterial;
  dispose(): void;
}

export function createWorldMaterials(
  quality: 'low' | 'medium' | 'high',
  renderer: WebGLRenderer | null,
): WorldMaterials {
  const aniso = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const asphalt = asphaltTexture(quality);
  const concrete = concreteTexture(quality);
  asphalt.anisotropy = aniso;
  concrete.anisotropy = aniso;

  const asphaltMat = new MeshStandardMaterial({ map: asphalt, roughness: 0.92, metalness: 0.02, color: 0xa8abae });
  const sidewalkMat = new MeshStandardMaterial({ map: concrete, roughness: 0.9, metalness: 0.02, color: 0xc3c0b7 });
  const curbMat = new MeshStandardMaterial({ color: 0xa8a59c, roughness: 0.85 });
  const paintWhite = new MeshStandardMaterial({ color: 0xe8e6dd, roughness: 0.65, metalness: 0.05 });
  const paintYellow = new MeshStandardMaterial({ color: 0xd8b056, roughness: 0.65 });
  const metalDark = new MeshStandardMaterial({ color: 0x2d3234, roughness: 0.45, metalness: 0.8 });
  const metalLight = new MeshStandardMaterial({ color: 0x8d969a, roughness: 0.38, metalness: 0.85 });
  const metalRust = new MeshStandardMaterial({ color: 0x6b4a38, roughness: 0.85, metalness: 0.5 });
  const wood = new MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.85 });
  const foliage = new MeshStandardMaterial({ color: 0x47603a, roughness: 0.95 });
  const foliageDark = new MeshStandardMaterial({ color: 0x374d2f, roughness: 0.98 });
  const grass = new MeshStandardMaterial({ color: 0x556b3f, roughness: 0.98 });
  const trunk = new MeshStandardMaterial({ color: 0x4a3b2c, roughness: 0.95 });
  const concreteWall = new MeshStandardMaterial({ map: concrete, color: 0x9c998f, roughness: 0.92 });
  const concreteDark = new MeshStandardMaterial({ map: concrete, color: 0x6b6c68, roughness: 0.94 });
  const gravel = new MeshStandardMaterial({ color: 0x55524c, roughness: 1 });
  const lampGlow = new MeshStandardMaterial({ color: 0xfff2d6, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.4 });
  const windowGlass = new MeshStandardMaterial({
    color: 0x4c6670,
    roughness: 0.08,
    metalness: 0.6,
    transparent: true,
    opacity: 0.55,
    side: DoubleSide,
  });
  const signAmber = new MeshStandardMaterial({ color: 0x2a2318, emissive: 0xffae4d, emissiveIntensity: 1.2, roughness: 0.5 });
  const signCyan = new MeshStandardMaterial({ color: 0x182629, emissive: 0x66d8e0, emissiveIntensity: 0.9, roughness: 0.5 });
  const signRed = new MeshStandardMaterial({ color: 0x2a1414, emissive: 0xff4d4d, emissiveIntensity: 0.9, roughness: 0.5 });
  const rubber = new MeshStandardMaterial({ color: 0x1b1c1d, roughness: 0.95 });
  const lightPool = new MeshBasicMaterial({
    map: particleTexture('255,206,140'),
    transparent: true,
    opacity: 0,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const floodlight = new MeshBasicMaterial({
    map: particleTexture('220,235,255'),
    transparent: true,
    opacity: 0.25,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const water = new MeshStandardMaterial({ color: 0x203a44, roughness: 0.15, metalness: 0.4 });

  const all = [
    asphaltMat, sidewalkMat, curbMat, paintWhite, paintYellow, metalDark, metalLight, metalRust, wood,
    foliage, foliageDark, grass, trunk, concreteWall, concreteDark, gravel, lampGlow, windowGlass, signAmber,
    signCyan, signRed, rubber, lightPool, floodlight, water,
  ];

  return {
    asphalt: asphaltMat,
    sidewalk: sidewalkMat,
    curb: curbMat,
    paintWhite,
    paintYellow,
    metalDark,
    metalLight,
    metalRust,
    wood,
    foliage,
    foliageDark,
    grass,
    trunk,
    concreteWall,
    concreteDark,
    gravel,
    lampGlow,
    windowGlass,
    signAmber,
    signCyan,
    signRed,
    rubber,
    lightPool,
    floodlight,
    water,
    dispose(): void {
      for (const m of all) m.dispose();
    },
  };
}

/** Shared material for the animated harbour water (custom shader). */
export function createWaterMaterial(sunColor: { value: import('three').Color }): MeshStandardMaterial {
  void sunColor;
  return new MeshStandardMaterial({ color: 0x203a44, roughness: 0.12, metalness: 0.55 });
}
