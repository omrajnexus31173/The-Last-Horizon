/**
 * Alex Carter's body: a stylised but anatomically proportioned low-poly
 * character assembled from primitives so the browser build has no external
 * asset dependency.
 *
 * The skeleton is jointed (hips → thigh → knee → shin → ankle and
 * shoulder → elbow → wrist) so the procedural walk/run cycle can bend knees
 * and elbows instead of swinging rigid capsules. Model space is metres with
 * the origin on the ground between the feet and +Z forward, matching the
 * player's yaw convention.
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

/** Standing hip height, in metres, for a ~1.80 m character. */
const HIP_Y = 0.95;
const THIGH = 0.43;
const SHIN = 0.46;

interface ArmChain {
  shoulder: Group;
  elbow: Group;
  forearm: Mesh;
}

interface LegChain {
  hip: Group;
  knee: Group;
  ankle: Group;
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

  private readonly hips: Group;
  private readonly upper: Group;
  private readonly chest: Mesh;
  private readonly head: Group;
  private readonly leftArm: ArmChain;
  private readonly rightArm: ArmChain;
  private readonly leftLeg: LegChain;
  private readonly rightLeg: LegChain;
  private readonly contact: Mesh;

  private walkPhase = 0;
  private swimPhase = 0;
  private crouchBlend = 0;
  private runBlend = 0;
  private moveBlend = 0;
  private breathe = 0;

  constructor(outfit: Outfit = DEFAULT_OUTFIT) {
    this.root.name = 'playerModel';
    this.jacketMat = new MeshStandardMaterial({ color: new Color(outfit.jacket), roughness: 0.78, metalness: 0.04 });
    this.trouserMat = new MeshStandardMaterial({ color: new Color(outfit.trousers), roughness: 0.88 });
    this.skinMat = new MeshStandardMaterial({ color: new Color(outfit.skin), roughness: 0.68 });
    this.hairMat = new MeshStandardMaterial({ color: new Color(outfit.hair), roughness: 0.82 });
    this.shoeMat = new MeshStandardMaterial({ color: new Color(outfit.shoes), roughness: 0.65 });
    this.shirtMat = new MeshStandardMaterial({ color: new Color(outfit.shirt), roughness: 0.8 });

    // ---- Pelvis -----------------------------------------------------------
    this.hips = new Group();
    this.hips.position.y = HIP_Y;
    this.root.add(this.hips);

    const pelvis = new Mesh(new BoxGeometry(0.3, 0.2, 0.2), this.trouserMat);
    pelvis.position.y = -0.01;
    this.hips.add(pelvis);

    // ---- Torso, head and arms --------------------------------------------
    this.upper = new Group();
    this.hips.add(this.upper);

    // Chest: capsule 0.155 radius + 0.2 barrel ≈ 0.51 m from waist to collar.
    const chestGeo = new CapsuleGeometry(0.155, 0.2, 6, 14);
    chestGeo.scale(1.22, 1, 0.76);
    this.chest = new Mesh(chestGeo, this.jacketMat);
    this.chest.position.y = 0.27;
    this.upper.add(this.chest);

    // Waist seam so the jacket reads as a garment rather than a barrel.
    const waist = new Mesh(new CylinderGeometry(0.158, 0.152, 0.07, 12), this.trouserMat);
    waist.scale.z = 0.78;
    waist.position.y = 0.02;
    this.upper.add(waist);

    // Shoulders / trapezius.
    for (const sx of [-1, 1]) {
      const pad = new Mesh(new SphereGeometry(0.082, 10, 8), this.jacketMat);
      pad.scale.set(1, 0.82, 0.92);
      pad.position.set(sx * 0.175, 0.455, 0);
      this.upper.add(pad);
    }

    // Shirt collar, sitting on the neckline.
    const collar = new Mesh(new CylinderGeometry(0.082, 0.106, 0.07, 12), this.shirtMat);
    collar.scale.z = 0.86;
    collar.position.y = 0.515;
    this.upper.add(collar);

    const neck = new Mesh(new CylinderGeometry(0.048, 0.054, 0.11, 10), this.skinMat);
    neck.position.y = 0.555;
    this.upper.add(neck);

    // ---- Head -------------------------------------------------------------
    this.head = new Group();
    this.head.position.y = 0.60;
    this.upper.add(this.head);

    const skull = new Mesh(new SphereGeometry(0.104, 18, 14), this.skinMat);
    skull.scale.set(0.93, 1.1, 0.97);
    skull.position.y = 0.105;
    this.head.add(skull);

    const jaw = new Mesh(new SphereGeometry(0.078, 12, 10), this.skinMat);
    jaw.scale.set(0.9, 0.8, 0.92);
    jaw.position.set(0, 0.045, 0.012);
    this.head.add(jaw);

    // Hair cap: slightly larger sphere clipped to the top and back.
    const hair = new Mesh(new SphereGeometry(0.108, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), this.hairMat);
    hair.scale.set(0.96, 1.06, 1.0);
    hair.position.y = 0.118;
    hair.rotation.x = -0.12;
    this.head.add(hair);

    const nose = new Mesh(new BoxGeometry(0.03, 0.045, 0.042), this.skinMat);
    nose.position.set(0, 0.095, 0.098);
    this.head.add(nose);

    for (const sx of [-1, 1]) {
      const ear = new Mesh(new SphereGeometry(0.026, 8, 6), this.skinMat);
      ear.scale.set(0.5, 1, 0.85);
      ear.position.set(sx * 0.096, 0.1, 0.004);
      this.head.add(ear);
    }

    // ---- Arms -------------------------------------------------------------
    this.leftArm = this.buildArm(-1);
    this.rightArm = this.buildArm(1);

    // ---- Legs -------------------------------------------------------------
    this.leftLeg = this.buildLeg(-1);
    this.rightLeg = this.buildLeg(1);

    // ---- Contact shadow ---------------------------------------------------
    this.contact = new Mesh(new PlaneGeometry(1.35, 1.35), new MeshBasicMaterial({
      map: contactShadowTexture(),
      transparent: true,
      depthWrite: false,
      opacity: 0.42,
    }));
    this.contact.name = 'contactShadow';
    this.contact.rotation.x = -Math.PI / 2;
    this.contact.position.y = 0.03;
    this.contact.renderOrder = 1;
    this.root.add(this.contact);

    this.root.traverse((o) => {
      const m = o as Mesh;
      if (m.isMesh && m !== this.contact) {
        m.castShadow = true;
        m.receiveShadow = false;
      }
    });
  }

  private buildArm(side: 1 | -1): ArmChain {
    const shoulder = new Group();
    shoulder.position.set(side * 0.208, 0.44, 0);
    this.upper.add(shoulder);

    const upperGeo = new CapsuleGeometry(0.053, 0.185, 5, 10);
    upperGeo.scale(1, 1, 0.94);
    const upperArm = new Mesh(upperGeo, this.jacketMat);
    upperArm.position.y = -0.145;
    shoulder.add(upperArm);

    const elbow = new Group();
    elbow.position.y = -0.29;
    shoulder.add(elbow);

    const foreGeo = new CapsuleGeometry(0.045, 0.175, 5, 10);
    foreGeo.scale(1, 1, 0.94);
    const forearm = new Mesh(foreGeo, this.jacketMat);
    forearm.position.y = -0.135;
    elbow.add(forearm);

    // Shirt cuff between sleeve and hand.
    const cuff = new Mesh(new CylinderGeometry(0.047, 0.044, 0.035, 10), this.shirtMat);
    cuff.position.y = -0.262;
    elbow.add(cuff);

    const hand = new Mesh(new SphereGeometry(0.047, 10, 8), this.skinMat);
    hand.scale.set(0.85, 1.15, 0.62);
    hand.position.y = -0.295;
    elbow.add(hand);

    return { shoulder, elbow, forearm };
  }

  private buildLeg(side: 1 | -1): LegChain {
    const hip = new Group();
    hip.position.set(side * 0.098, -0.02, 0);
    this.hips.add(hip);

    const thighGeo = new CapsuleGeometry(0.078, THIGH - 0.15, 5, 10);
    thighGeo.scale(1, 1, 0.96);
    const thigh = new Mesh(thighGeo, this.trouserMat);
    thigh.position.y = -THIGH / 2;
    hip.add(thigh);

    const knee = new Group();
    knee.position.y = -THIGH;
    hip.add(knee);

    const shinGeo = new CapsuleGeometry(0.06, SHIN - 0.12, 5, 10);
    shinGeo.scale(1, 1, 0.94);
    const shin = new Mesh(shinGeo, this.trouserMat);
    shin.position.y = -SHIN / 2;
    knee.add(shin);

    const ankle = new Group();
    ankle.position.y = -SHIN;
    knee.add(ankle);

    const shoe = new Mesh(new BoxGeometry(0.108, 0.075, 0.26), this.shoeMat);
    shoe.position.set(0, -0.004, 0.045);
    ankle.add(shoe);
    const heel = new Mesh(new BoxGeometry(0.104, 0.055, 0.1), this.shoeMat);
    heel.position.set(0, 0.02, -0.035);
    ankle.add(heel);

    return { hip, knee, ankle };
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

  /** Lift the contact patch off the ground while airborne. */
  setContactOpacity(opacity: number): void {
    (this.contact.material as MeshBasicMaterial).opacity = opacity;
  }

  /**
   * @param speed horizontal speed in m/s
   * @param maxSpeed reference speed used to blend walk→sprint
   * @param onGround whether the character is supported
   * @param crouching crouch state
   * @param swimming swim state
   * @param sitting vehicle seat pose
   * @param aiming weapon-ready pose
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
    const moving = speed > 0.12;
    const speedRatio = Math.min(1, speed / Math.max(0.001, maxSpeed));
    const blend = Math.min(1, dt * 9);
    this.runBlend += ((moving ? speedRatio : 0) - this.runBlend) * blend;
    this.moveBlend += ((moving ? 1 : 0) - this.moveBlend) * Math.min(1, dt * 10);
    this.crouchBlend += ((crouching ? 1 : 0) - this.crouchBlend) * blend;
    this.breathe += dt * 1.6;

    const run = this.runBlend;
    const crouch = this.crouchBlend;

    // Cadence: ~1.9 steps/s walking, ~3.1 at a full sprint.
    const cadence = 5.8 + run * 4.6;
    if (moving && onGround) this.walkPhase += dt * cadence;
    else if (!moving) this.walkPhase += dt * 1.2;
    if (swimming && moving) this.swimPhase += dt * 4.6;

    if (sitting) {
      this.hips.position.y = 0.63;
      this.hips.rotation.set(0, 0, 0);
      this.upper.rotation.set(0.06, 0, 0);
      this.head.rotation.set(0, 0, 0);
      for (const leg of [this.leftLeg, this.rightLeg]) {
        leg.hip.rotation.set(-1.42, 0, 0);
        leg.knee.rotation.set(1.3, 0, 0);
        leg.ankle.rotation.set(0.12, 0, 0);
      }
      this.leftArm.shoulder.rotation.set(-0.5, 0, 0.1);
      this.rightArm.shoulder.rotation.set(-0.5, 0, -0.1);
      this.leftArm.elbow.rotation.set(-0.85, 0, 0);
      this.rightArm.elbow.rotation.set(-0.85, 0, 0);
      this.contact.visible = false;
      return;
    }
    this.contact.visible = true;

    if (swimming) {
      this.hips.position.y = 0.72 + Math.sin(this.swimPhase * 0.8) * 0.02;
      this.hips.rotation.set(1.15, 0, 0);
      this.upper.rotation.set(-0.1, 0, 0);
      this.head.rotation.set(-0.95, 0, 0);
      const stroke = Math.sin(this.swimPhase);
      this.leftArm.shoulder.rotation.set(-1.6 + stroke * 1.1, 0, 0.32);
      this.rightArm.shoulder.rotation.set(-1.6 - stroke * 1.1, 0, -0.32);
      this.leftArm.elbow.rotation.set(-0.35 - Math.max(0, stroke) * 0.5, 0, 0);
      this.rightArm.elbow.rotation.set(-0.35 - Math.max(0, -stroke) * 0.5, 0, 0);
      this.leftLeg.hip.rotation.set(Math.sin(this.swimPhase * 2) * 0.3, 0, 0);
      this.rightLeg.hip.rotation.set(Math.sin(this.swimPhase * 2 + Math.PI) * 0.3, 0, 0);
      this.leftLeg.knee.rotation.set(0.25, 0, 0);
      this.rightLeg.knee.rotation.set(0.25, 0, 0);
      this.contact.visible = false;
      return;
    }

    // ---- Ground locomotion -------------------------------------------------
    const amp = 0.45 + run * 0.58;
    const kneeAmp = 0.6 + run * 0.95;
    const armAmp = 0.35 + run * 0.45;
    const p = this.walkPhase;

    const strideBlend = this.moveBlend;
    const legPose = (leg: LegChain, phase: number, side: 1 | -1): void => {
      const swing = Math.sin(phase) * amp * strideBlend;
      // Knee flexes through the swing phase (leg travelling forward).
      const flex = 0.03 + Math.max(0, -Math.cos(phase)) * kneeAmp * strideBlend;
      leg.hip.rotation.x = swing - crouch * 0.85;
      leg.knee.rotation.x = flex + crouch * 1.15;
      // Keep the sole roughly parallel to the ground, with a touch of toe-off.
      leg.ankle.rotation.x = -(swing + flex) * 0.72 - crouch * 0.45 + Math.max(0, Math.sin(phase)) * 0.12;
      leg.hip.rotation.z = side * (0.02 + crouch * 0.04);
    };

    legPose(this.leftLeg, p, -1);
    legPose(this.rightLeg, p + Math.PI, 1);

    if (!onGround) {
      this.leftLeg.hip.rotation.x = -0.42;
      this.rightLeg.hip.rotation.x = 0.2;
      this.leftLeg.knee.rotation.x = 0.85;
      this.rightLeg.knee.rotation.x = 0.35;
      this.leftArm.shoulder.rotation.x = -0.55;
      this.rightArm.shoulder.rotation.x = -0.55;
    }

    // Arms swing opposite the legs, elbows bending as they come forward.
    const swingL = -Math.sin(p) * armAmp * strideBlend;
    const swingR = -Math.sin(p + Math.PI) * armAmp * strideBlend;
    this.leftArm.shoulder.rotation.x = swingL - run * 0.25;
    this.rightArm.shoulder.rotation.x = swingR - run * 0.25;
    this.leftArm.shoulder.rotation.z = 0.09 + run * 0.05;
    this.rightArm.shoulder.rotation.z = -0.09 - run * 0.05;
    this.leftArm.elbow.rotation.x = -(0.16 + Math.max(0, swingL) * 1.4 + run * 0.55);
    this.rightArm.elbow.rotation.x = -(0.16 + Math.max(0, swingR) * 1.4 + run * 0.55);

    if (aiming) {
      this.rightArm.shoulder.rotation.x = -1.42;
      this.rightArm.shoulder.rotation.z = -0.12;
      this.rightArm.elbow.rotation.x = -0.22;
      this.leftArm.shoulder.rotation.x = -1.12;
      this.leftArm.elbow.rotation.x = -0.75;
      this.upper.rotation.y = 0.18;
    }

    // Body: vertical bob at twice the step rate, slight weight shift.
    const bob = (0.012 + run * 0.03) * (1 - Math.cos(p * 2));
    this.hips.position.y = HIP_Y - bob - crouch * 0.33;
    this.hips.rotation.z = Math.sin(p) * (0.025 + run * 0.02);
    this.hips.rotation.x = 0;

    this.upper.rotation.y = Math.sin(p) * (0.07 + run * 0.05);
    this.upper.rotation.x = run * 0.12 + crouch * 0.16;
    this.upper.rotation.z = -Math.sin(p) * 0.02;

    // Head counter-rotates to stay level and looks slightly into the turn.
    this.head.rotation.y = -this.upper.rotation.y * 0.55;
    this.head.rotation.x = -this.upper.rotation.x * 0.45;

    // Idle breathing and weight shift when standing still.
    if (!moving) {
      const breath = Math.sin(this.breathe) * 0.006;
      this.chest.position.y = 0.27 + breath;
      this.chest.scale.set(1.22 + breath * 0.8, 1, 0.76);
      this.head.rotation.y += Math.sin(this.breathe * 0.37) * 0.06;
      this.hips.position.y += Math.sin(this.breathe * 0.8) * 0.004;
    } else {
      this.chest.position.y = 0.27;
      this.chest.scale.set(1.22, 1, 0.76);
    }

    this.contact.visible = true;
  }
}
