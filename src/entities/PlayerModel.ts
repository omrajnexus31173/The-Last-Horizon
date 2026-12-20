/**
 * Alex Carter's body: a stylised, anatomically proportioned low-poly character
 * assembled from primitives so the browser build has no external asset
 * dependency. Animation is procedural (idle sway, walk/run cycle, crouch,
 * swim, vehicle sit) and reads well from both camera modes.
 */
import {
  CanvasTexture,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  BoxGeometry,
} from 'three';

export interface Outfit {
  jacket: string;
  trousers: string;
  shoes: string;
  hair: string;
  skin: string;
  shirt: string;
}

export const DEFAULT_OUTFIT: Outfit = {
  jacket: '#3a4048',
  trousers: '#22252b',
  shoes: '#151719',
  hair: '#241c18',
  skin: '#c39a78',
  shirt: '#8d948f',
};

export const OUTFIT_PRESETS: { id: string; name: string; outfit: Outfit }[] = [
  { id: 'field', name: 'Field Jacket', outfit: { ...DEFAULT_OUTFIT } },
  {
    id: 'harbour',
    name: 'Harbour Grey',
    outfit: { jacket: '#4d5a62', trousers: '#2c3138', shoes: '#1a1d1f', hair: '#1f1b18', skin: '#c39a78', shirt: '#b9c3c2' },
  },
  {
    id: 'night',
    name: 'Night Courier',
    outfit: { jacket: '#22262c', trousers: '#171a1e', shoes: '#0e1012', hair: '#241c18', skin: '#a97f5e', shirt: '#3b4648' },
  },
  {
    id: 'civic',
    name: 'Civic Formal',
    outfit: { jacket: '#6b5c47', trousers: '#31302c', shoes: '#221f1b', hair: '#2b211b', skin: '#d0a682', shirt: '#e2ddd0' },
  },
  {
    id: 'utility',
    name: 'Utility Olive',
    outfit: { jacket: '#575f45', trousers: '#333629', shoes: '#1c1d17', hair: '#1c1712', skin: '#b58a68', shirt: '#8c9280' },
  },
];

interface Limb {
  pivot: Group;
  mesh: Mesh;
}

/** Radial falloff used by the contact shadow under the character. */
function contactShadowTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(0, 0, 0, 1)');
  gradient.addColorStop(0.55, 'rgba(0, 0, 0, 0.65)');
  gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.needsUpdate = true;
  return texture;
}

export class PlayerModel {
  readonly root = new Group();
  private readonly jacketMat: MeshStandardMaterial;
  private readonly trouserMat: MeshStandardMaterial;
  private readonly skinMat: MeshStandardMaterial;
  private readonly hairMat: MeshStandardMaterial;
  private readonly shoeMat: MeshStandardMaterial;
  private readonly shirtMat: MeshStandardMaterial;
  private readonly torso: Mesh;
  private readonly head: Group;
  private readonly hips: Group;
  private readonly leftArm: Limb;
  private readonly rightArm: Limb;
  private readonly leftLeg: Limb;
  private readonly rightLeg: Limb;
  private walkPhase = 0;
  private swimPhase = 0;
  private crouchBlend = 0;
  private runBlend = 0;

  constructor(outfit: Outfit = DEFAULT_OUTFIT) {
    this.root.name = 'playerModel';
    this.jacketMat = new MeshStandardMaterial({ color: new Color(outfit.jacket), roughness: 0.82, metalness: 0.05 });
    this.trouserMat = new MeshStandardMaterial({ color: new Color(outfit.trousers), roughness: 0.9 });
    this.skinMat = new MeshStandardMaterial({ color: new Color(outfit.skin), roughness: 0.72 });
    this.hairMat = new MeshStandardMaterial({ color: new Color(outfit.hair), roughness: 0.85 });
    this.shoeMat = new MeshStandardMaterial({ color: new Color(outfit.shoes), roughness: 0.7 });
    this.shirtMat = new MeshStandardMaterial({ color: new Color(outfit.shirt), roughness: 0.85 });

    // Torso sits on a hips pivot so it can tilt for sprint / swim.
    this.hips = new Group();
    this.hips.position.y = 0.92;
    this.root.add(this.hips);

    const torsoGeo = new CapsuleGeometry(0.17, 0.18, 4, 10);
    torsoGeo.scale(1.28, 1, 0.78);
    this.torso = new Mesh(torsoGeo, this.jacketMat);
    this.torso.position.y = 0.26;
    this.torso.castShadow = true;
    this.hips.add(this.torso);

    const shoulders = new Group();
    shoulders.position.y = 0.42;
    this.hips.add(shoulders);

    // Neck + head.
    const neck = new Mesh(new CylinderGeometry(0.055, 0.065, 0.1, 8), this.skinMat);
    neck.position.y = 0.07;
    shoulders.add(neck);
    this.head = new Group();
    this.head.position.y = 0.22;
    shoulders.add(this.head);
    const skull = new Mesh(new SphereGeometry(0.108, 16, 12), this.skinMat);
    skull.scale.set(0.94, 1.12, 1.0);
    skull.castShadow = true;
    this.head.add(skull);
    const hair = new Mesh(new SphereGeometry(0.116, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), this.hairMat);
    hair.position.y = 0.022;
    hair.rotation.x = -0.1;
    this.head.add(hair);
    // Nose gives the silhouette a facing direction in third person.
    const nose = new Mesh(new BoxGeometry(0.035, 0.045, 0.045), this.skinMat);
    nose.position.set(0, -0.01, 0.104);
    this.head.add(nose);

    // Arms: hinged at the shoulder line, just below the collar.
    this.leftArm = this.makeLimb(shoulders, -0.235, 0.11, 0.072, this.jacketMat, 0.6);
    this.rightArm = this.makeLimb(shoulders, 0.235, 0.11, 0.072, this.jacketMat, 0.6);
    // Hands.
    for (const arm of [this.leftArm, this.rightArm]) {
      const hand = new Mesh(new SphereGeometry(0.056, 10, 8), this.skinMat);
      hand.position.y = -0.31;
      arm.pivot.add(hand);
    }

    // Legs.
    this.leftLeg = this.makeLimb(this.hips, -0.095, -0.06, 0.085, this.trouserMat, 0.76);
    this.rightLeg = this.makeLimb(this.hips, 0.095, -0.06, 0.085, this.trouserMat, 0.76);
    for (const leg of [this.leftLeg, this.rightLeg]) {
      const shoe = new Mesh(new BoxGeometry(0.13, 0.09, 0.27), this.shoeMat);
      shoe.position.set(0, -0.79, 0.05);
      shoe.castShadow = true;
      leg.pivot.add(shoe);
    }

    // A shirt collar breaks up the jacket silhouette. It sits on the neck
    // line (just above the torso top), not floating above the shoulders.
    const collar = new Mesh(new CylinderGeometry(0.1, 0.135, 0.09, 10), this.shirtMat);
    collar.position.y = 0.09;
    collar.scale.z = 0.8;
    shoulders.add(collar);

    // A soft contact patch keeps the character visually planted on the
    // pavement; it is cheap and survives renderers with limited shadow support.
    const blob = new Mesh(new PlaneGeometry(1.5, 1.5), new MeshBasicMaterial({
      map: contactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    }));
    blob.name = 'contactShadow';
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.035;
    blob.renderOrder = 1;
    this.root.add(blob);

    this.root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m !== blob) {
        m.castShadow = true;
        m.receiveShadow = false;
      }
    });
  }

  private makeLimb(
    parent: Group,
    x: number,
    y: number,
    radius: number,
    mat: MeshStandardMaterial,
    length = 0.66,
  ): Limb {
    const pivot = new Group();
    pivot.position.set(x, y, 0);
    parent.add(pivot);
    const mesh = new Mesh(new CapsuleGeometry(radius, Math.max(0.05, length - radius * 2), 4, 8), mat);
    mesh.position.y = -length / 2;
    mesh.castShadow = true;
    pivot.add(mesh);
    return { pivot, mesh };
  }

  setOutfit(outfit: Outfit): void {
    this.jacketMat.color.set(outfit.jacket);
    this.trouserMat.color.set(outfit.trousers);
    this.skinMat.color.set(outfit.skin);
    this.hairMat.color.set(outfit.hair);
    this.shoeMat.color.set(outfit.shoes);
    this.shirtMat.color.set(outfit.shirt);
  }

  setVisible(v: boolean): void {
    this.root.visible = v;
  }

  /**
   * @param speed horizontal speed in m/s
   * @param maxSpeed reference speed used to blend walk→sprint
   * @param onGround whether the character is supported
   * @param crouching crouch state
   * @param swimming swim state
   * @param sitting vehicle seat pose
   */
  animate(
    dt: number,
    speed: number,
    maxSpeed: number,
    onGround: boolean,
    crouching: boolean,
    swimming: boolean,
    sitting: boolean,
    aiming = false,
  ): void {
    const moving = speed > 0.15;
    const speedRatio = Math.min(1, speed / Math.max(0.001, maxSpeed));
    this.runBlend += ((moving ? speedRatio : 0) - this.runBlend) * Math.min(1, dt * 8);
    this.crouchBlend += ((crouching ? 1 : 0) - this.crouchBlend) * Math.min(1, dt * 9);

    const cadence = 5.4 + speedRatio * 6.5;
    if (moving && onGround) this.walkPhase += dt * cadence;
    else if (swimming && moving) this.swimPhase += dt * 5.4;
    else this.walkPhase += dt * 1.6;

    const swingAmp = 0.22 + this.runBlend * 0.62;
    const swing = Math.sin(this.walkPhase) * swingAmp;
    const armSwing = Math.sin(this.walkPhase + Math.PI) * swingAmp * 0.85;

    if (sitting) {
      this.hips.position.y = 0.6;
      this.hips.rotation.x = 0.08;
      this.leftLeg.pivot.rotation.x = -1.45;
      this.rightLeg.pivot.rotation.x = -1.45;
      this.leftArm.pivot.rotation.x = -0.55;
      this.rightArm.pivot.rotation.x = -0.55;
      this.leftArm.pivot.rotation.z = 0.12;
      this.rightArm.pivot.rotation.z = -0.12;
      this.head.rotation.x = 0;
      return;
    }

    if (swimming) {
      this.hips.position.y = 0.78;
      this.hips.rotation.x = 0.32;
      this.leftArm.pivot.rotation.x = Math.sin(this.swimPhase) * 1.15 - 0.35;
      this.rightArm.pivot.rotation.x = Math.sin(this.swimPhase + Math.PI) * 1.15 - 0.35;
      this.leftArm.pivot.rotation.z = 0.5;
      this.rightArm.pivot.rotation.z = -0.5;
      this.leftLeg.pivot.rotation.x = Math.sin(this.swimPhase * 1.6) * 0.42;
      this.rightLeg.pivot.rotation.x = Math.sin(this.swimPhase * 1.6 + Math.PI) * 0.42;
      this.head.rotation.x = -0.35;
      return;
    }

    // Idle breathing + weight shift.
    const idle = moving ? 0 : Math.sin(this.walkPhase * 0.7) * 0.012;
    this.hips.position.y = 0.92 - this.crouchBlend * 0.3 + idle;
    this.hips.rotation.x = this.runBlend * 0.1 - this.crouchBlend * 0.06;

    this.leftLeg.pivot.rotation.x = moving ? swing : 0;
    this.rightLeg.pivot.rotation.x = moving ? -swing : 0;
    this.leftArm.pivot.rotation.x = moving ? armSwing : Math.sin(this.walkPhase * 0.8) * 0.03;
    this.rightArm.pivot.rotation.x = moving ? -armSwing : -Math.sin(this.walkPhase * 0.8) * 0.03;
    this.leftArm.pivot.rotation.z = 0.07 + this.crouchBlend * 0.05;
    this.rightArm.pivot.rotation.z = -0.07 - this.crouchBlend * 0.05;

    if (!onGround) {
      this.leftLeg.pivot.rotation.x = -0.35;
      this.rightLeg.pivot.rotation.x = 0.25;
      this.leftArm.pivot.rotation.x = -0.4;
      this.rightArm.pivot.rotation.x = -0.4;
    }

    if (aiming) {
      this.rightArm.pivot.rotation.x = -1.35;
      this.leftArm.pivot.rotation.x = -1.2;
      this.rightArm.pivot.rotation.z = -0.1;
    }

    this.head.rotation.x = this.runBlend * -0.06;
  }
}
