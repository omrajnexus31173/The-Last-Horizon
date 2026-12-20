/**
 * Alex Carter — responsive on-foot controller.
 *
 * Design goals:
 *  - snappy but weighty acceleration, ~0.1 s to reach walk speed
 *  - coyote-time jumps, step-up onto 18 cm kerbs, sliding along walls
 *  - stamina-gated sprint, crouch, swimming with buoyancy
 *  - no tunnelling: horizontal motion is resolved against the collision world
 *    every frame, and vertical motion is ground-snapped.
 */
import { Group, Vector3 } from 'three';
import { CollisionWorld } from '../physics/Collision';
import { PlayerModel, type Outfit } from './PlayerModel';
import { clamp, damp } from '../core/Utils';

export interface PlayerContext {
  collision: CollisionWorld;
  waterLevel: number;
  /** Solid circles (vehicles) the player should not walk through. */
  dynamicObstacles?: { x: number; z: number; radius: number }[];
}

export interface MoveCommand {
  /** -1..1 strafe (right positive) */
  moveX: number;
  /** -1..1 forward (1 = forward) */
  moveZ: number;
  cameraYaw: number;
  sprint: boolean;
  jumpPressed: boolean;
  crouch: boolean;
}

export const PLAYER = {
  radius: 0.36,
  height: 1.8,
  crouchHeight: 1.28,
  eyeHeight: 1.66,
  crouchEyeHeight: 1.14,
  walkSpeed: 2.15,
  runSpeed: 4.7,
  sprintSpeed: 7.5,
  crouchSpeed: 1.4,
  swimSpeed: 2.4,
  groundAccel: 13,
  airAccel: 3.2,
  gravity: 21,
  jumpVelocity: 6.4,
  maxFallSpeed: 55,
  stepHeight: 0.55,
  staminaMax: 100,
  sprintDrain: 11,
  staminaRegen: 17,
};

export class Player {
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly model: PlayerModel;
  readonly root = new Group();
  yaw = Math.PI;
  pitch = -0.05;
  cameraMode: 'third' | 'first' = 'third';
  grounded = true;
  crouching = false;
  sprinting = false;
  swimming = false;
  inVehicle = false;
  health = 100;
  stamina = PLAYER.staminaMax;
  exhausted = false;
  footstepTime = 0;
  bobPhase = 0;
  landedImpact = 0;
  lastDamageAt = -100;
  onFootstep?: (intensity: number) => void;
  onLand?: (impact: number) => void;
  onJump?: () => void;
  onSwim?: () => void;
  private coyote = 0;
  private jumpBuffer = 0;
  private groundY = 0;
  private facingYaw = Math.PI;
  private readonly resolveOut = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
  private airTime = 0;
  private fallSpeed = 0;

  constructor(outfit?: Outfit) {
    this.model = new PlayerModel(outfit);
    this.root.add(this.model.root);
    this.root.name = 'player';
  }

  get height(): number {
    return this.crouching ? PLAYER.crouchHeight : PLAYER.height;
  }

  get eyeHeight(): number {
    return this.crouching ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight;
  }

  get speed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  get facing(): number {
    return this.facingYaw;
  }

  get groundHeight(): number {
    return this.groundY;
  }

  reset(x: number, z: number, yaw: number, collision: CollisionWorld): void {
    this.position.set(x, collision.groundHeight(x, z, 3, 3), z);
    this.velocity.set(0, 0, 0);
    this.yaw = yaw;
    this.pitch = -0.04;
    this.facingYaw = yaw + Math.PI;
    this.health = 100;
    this.stamina = PLAYER.staminaMax;
    this.exhausted = false;
    this.crouching = false;
    this.swimming = false;
    this.inVehicle = false;
    this.grounded = true;
    this.root.position.copy(this.position);
  }

  applyLook(dx: number, dy: number, sensitivity: number, invertY: boolean): void {
    const scale = 0.0022 * sensitivity;
    this.yaw -= dx * scale;
    this.pitch -= (invertY ? -dy : dy) * scale;
    this.pitch = clamp(this.pitch, -1.35, 1.3);
    // Keep yaw in a sane range to avoid float drift over long sessions.
    if (this.yaw > Math.PI * 4 || this.yaw < -Math.PI * 4) this.yaw = this.yaw % (Math.PI * 2);
  }

  toggleCamera(): void {
    this.cameraMode = this.cameraMode === 'third' ? 'first' : 'third';
  }

  setCrouch(crouch: boolean): void {
    this.crouching = crouch;
  }

  takeDamage(amount: number, _source = 'unknown'): void {
    if (this.health <= 0) return;
    this.health = clamp(this.health - amount, 0, 100);
    this.lastDamageAt = performance.now() / 1000;
  }

  heal(amount: number): void {
    this.health = clamp(this.health + amount, 0, 100);
  }

  update(dt: number, ctx: PlayerContext, cmd: MoveCommand): void {
    if (this.inVehicle) return;
    const c = ctx.collision;

    // ---- Water detection -------------------------------------------------
    const inWaterZone = c.pointInTrigger(this.position.x, this.position.y + 0.4, this.position.z, 'water') !== null;
    const surface = ctx.waterLevel;
    this.swimming = inWaterZone && this.position.y < surface - 0.55;

    // ---- Desired horizontal velocity -------------------------------------
    const sinY = Math.sin(cmd.cameraYaw);
    const cosY = Math.cos(cmd.cameraYaw);
    let dirX = -sinY * cmd.moveZ + cosY * cmd.moveX;
    let dirZ = -cosY * cmd.moveZ - sinY * cmd.moveX;
    const inputLen = Math.hypot(dirX, dirZ);
    if (inputLen > 1) {
      dirX /= inputLen;
      dirZ /= inputLen;
    }
    const wantsMove = inputLen > 0.08;

    if (this.stamina <= 0.5) this.exhausted = true;
    if (this.exhausted && this.stamina > 28) this.exhausted = false;

    const canSprint = cmd.sprint && !this.crouching && wantsMove && !this.exhausted && (this.grounded || this.swimming);
    this.sprinting = canSprint;
    if (canSprint) {
      this.stamina = Math.max(0, this.stamina - PLAYER.sprintDrain * dt);
    } else {
      const regen = this.grounded ? PLAYER.staminaRegen : PLAYER.staminaRegen * 0.35;
      this.stamina = Math.min(PLAYER.staminaMax, this.stamina + regen * dt);
    }

    let targetSpeed: number;
    if (this.swimming) targetSpeed = PLAYER.swimSpeed * (canSprint ? 1.35 : 1);
    else if (this.crouching) targetSpeed = PLAYER.crouchSpeed;
    else if (canSprint) targetSpeed = PLAYER.sprintSpeed;
    else if (wantsMove) targetSpeed = PLAYER.runSpeed;
    else targetSpeed = 0;

    const targetX = dirX * targetSpeed;
    const targetZ = dirZ * targetSpeed;
    const accel = this.swimming ? 4 : this.grounded ? PLAYER.groundAccel : PLAYER.airAccel;
    this.velocity.x = damp(this.velocity.x, targetX, accel, dt);
    this.velocity.z = damp(this.velocity.z, targetZ, accel, dt);
    if (!wantsMove && this.grounded && !this.swimming) {
      // Stronger stop than start so tapping feels precise.
      this.velocity.x = damp(this.velocity.x, 0, 18, dt);
      this.velocity.z = damp(this.velocity.z, 0, 18, dt);
    }

    // ---- Vertical --------------------------------------------------------
    this.jumpBuffer = cmd.jumpPressed ? 0.16 : Math.max(0, this.jumpBuffer - dt);
    this.coyote = this.grounded ? 0.12 : Math.max(0, this.coyote - dt);

    if (this.swimming) {
      const targetY = surface - 1.32;
      const buoyancy = (targetY - this.position.y) * 6.5;
      this.velocity.y = damp(this.velocity.y, buoyancy, 3.2, dt);
      // Bob gently at the surface.
      this.velocity.y += Math.sin(performance.now() / 700) * 0.06 * dt;
      if (cmd.jumpPressed && this.stamina > 12) {
        this.velocity.y = Math.max(this.velocity.y, 3.4);
        this.stamina -= 8;
      }
    } else {
      this.velocity.y -= PLAYER.gravity * dt;
      if (this.velocity.y < -PLAYER.maxFallSpeed) this.velocity.y = -PLAYER.maxFallSpeed;
      if (this.jumpBuffer > 0 && this.coyote > 0 && !this.crouching) {
        this.velocity.y = PLAYER.jumpVelocity;
        this.jumpBuffer = 0;
        this.coyote = 0;
        this.grounded = false;
        this.stamina = Math.max(0, this.stamina - 5);
        this.onJump?.();
      }
    }

    // ---- Horizontal integration + collision -----------------------------
    const nextX = this.position.x + this.velocity.x * dt;
    const nextZ = this.position.z + this.velocity.z * dt;
    const feet = this.position.y;
    c.resolveCircle(nextX, nextZ, PLAYER.radius, feet, feet + this.height, this.resolveOut);
    this.position.x = this.resolveOut.x;
    this.position.z = this.resolveOut.z;
    if (this.resolveOut.hit) {
      const dot = this.velocity.x * this.resolveOut.nx + this.velocity.z * this.resolveOut.nz;
      if (dot < 0) {
        this.velocity.x -= this.resolveOut.nx * dot;
        this.velocity.z -= this.resolveOut.nz * dot;
      }
    }
    // Vehicles are dynamic obstacles: push out of their circles.
    if (ctx.dynamicObstacles) {
      for (const ob of ctx.dynamicObstacles) {
        const dx = this.position.x - ob.x;
        const dz = this.position.z - ob.z;
        const d = Math.hypot(dx, dz);
        const minD = ob.radius + PLAYER.radius;
        if (d < minD && d > 0.0001) {
          const push = minD - d;
          this.position.x += (dx / d) * push;
          this.position.z += (dz / d) * push;
          const vd = (this.velocity.x * dx + this.velocity.z * dz) / d;
          if (vd < 0) {
            this.velocity.x -= (dx / d) * vd;
            this.velocity.z -= (dz / d) * vd;
          }
        }
      }
    }

    // ---- Ground resolution ----------------------------------------------
    const wasGrounded = this.grounded;
    this.groundY = c.groundHeight(this.position.x, this.position.z, this.position.y, PLAYER.stepHeight);
    if (this.swimming) {
      // Buoyancy owns vertical position while swimming.
      this.grounded = false;
      if (this.position.y < surface - 2.4) {
        this.position.y = surface - 2.4;
        this.velocity.y = Math.max(0, this.velocity.y);
      }
    } else {
      const previouslyAbove = this.position.y >= this.groundY - 0.02;
      this.position.y += this.velocity.y * dt;
      if (this.position.y <= this.groundY) {
        this.position.y = this.groundY;
        if (!wasGrounded && this.fallSpeed < -8) {
          const impact = Math.min(1, (-this.fallSpeed - 8) / 20);
          this.landedImpact = impact;
          if (this.fallSpeed < -14) this.takeDamage((Math.abs(this.fallSpeed) - 14) * 3.2, 'fall');
          this.onLand?.(impact);
        }
        this.velocity.y = 0;
        this.grounded = true;
      } else {
        this.grounded = false;
        if (previouslyAbove && this.velocity.y < -6) {
          this.fallSpeed = this.velocity.y;
        }
      }
      if (this.grounded) {
        this.fallSpeed = 0;
        this.airTime = 0;
      } else {
        this.airTime += dt;
      }
    }

    // ---- Facing / animation ---------------------------------------------
    if (this.cameraMode === 'first') {
      this.facingYaw = this.yaw + Math.PI;
    } else if (wantsMove) {
      const targetFacing = Math.atan2(dirX, dirZ);
      const diff = ((targetFacing - this.facingYaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      this.facingYaw += diff * Math.min(1, dt * 12);
    }
    this.root.position.copy(this.position);
    this.root.rotation.y = this.facingYaw;
    this.model.animate(
      dt,
      this.speed,
      PLAYER.sprintSpeed,
      this.grounded,
      this.crouching,
      this.swimming,
      false,
    );

    // ---- Footsteps -------------------------------------------------------
    if ((this.grounded || this.swimming) && this.speed > 0.6) {
      const stride = this.swimming ? 0.62 : this.crouching ? 0.78 : 0.5 + (1 - Math.min(1, this.speed / PLAYER.sprintSpeed)) * 0.2;
      this.bobPhase += dt * (this.swimming ? 3 : this.speed * 1.9);
      this.footstepTime -= dt;
      if (this.footstepTime <= 0) {
        this.footstepTime = stride;
        if (this.swimming) this.onSwim?.();
        else this.onFootstep?.(Math.min(1, this.speed / PLAYER.sprintSpeed));
      }
    } else {
      this.footstepTime = 0;
    }

    // ---- Boundary safety -------------------------------------------------
    const b = 290;
    if (Math.abs(this.position.x) > b) this.position.x = Math.sign(this.position.x) * b;
    if (Math.abs(this.position.z) > b) this.position.z = Math.sign(this.position.z) * b;
    if (this.position.y < -6) {
      // Fell out of the world (should not happen with fencing): recover.
      this.position.set(200, 1, 168);
      this.velocity.set(0, 0, 0);
      this.takeDamage(15, 'void');
    }
  }

  /** Camera head position in world space. */
  headPosition(out: Vector3): Vector3 {
    return out.set(this.position.x, this.position.y + this.eyeHeight, this.position.z);
  }

  serialize(): Record<string, unknown> {
    return {
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      yaw: this.yaw,
      pitch: this.pitch,
      health: this.health,
      stamina: this.stamina,
      cameraMode: this.cameraMode,
    };
  }

  deserialize(data: Record<string, unknown>, collision: CollisionWorld): void {
    const x = Number(data.x);
    const z = Number(data.z);
    if (Number.isFinite(x) && Number.isFinite(z)) {
      this.position.set(x, Number(data.y) || 0, z);
      this.position.y = collision.groundHeight(x, z, this.position.y + 1, 3);
    }
    this.yaw = Number(data.yaw) || Math.PI;
    this.pitch = Number(data.pitch) || 0;
    this.health = clamp(Number(data.health) || 100, 0, 100);
    this.stamina = clamp(Number(data.stamina) || 100, 0, 100);
    this.cameraMode = data.cameraMode === 'first' ? 'first' : 'third';
    this.velocity.set(0, 0, 0);
    this.root.position.copy(this.position);
  }
}
