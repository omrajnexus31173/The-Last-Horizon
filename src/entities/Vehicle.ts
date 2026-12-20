/**
 * Drivable vehicle with arcade-sim handling.
 *
 * The model is a kinematic bicycle with lateral grip: forward/lateral velocity
 * are separated each step, the rear tyre grip is capped (so the tail can slide
 * under handbrake or excess throttle) and yaw rate comes from the steering
 * angle and wheelbase. Collisions bleed speed, damage the car and push it out
 * of geometry so it can never tunnel into buildings.
 */
import { Group, Vector3 } from 'three';
import type { CollisionWorld } from '../physics/Collision';
import type { VehicleSpec } from '../data/vehicles';
import { buildVehicleModel, type VehicleModel } from './VehicleModel';
import { clamp, damp } from '../core/Utils';

export interface VehicleInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1
  handbrake: boolean;
}

export interface VehicleContext {
  collision: CollisionWorld;
  obstacles?: { x: number; z: number; radius: number }[];
}

const EMPTY_INPUT: VehicleInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };

export class Vehicle {
  readonly root = new Group();
  private readonly tilt = new Group();
  readonly model: VehicleModel;
  readonly position = new Vector3();
  readonly velocity = new Vector3();
  readonly spawn: { x: number; z: number; heading: number };
  readonly spec: VehicleSpec;
  readonly instanceId: string;
  heading = 0;
  steer = 0;
  speed = 0;
  rpm = 900;
  condition = 100;
  occupied = false;
  engineOn = true;
  braking = false;
  handbrake = false;
  lightsOn = false;
  color: string;
  hornTimer = 0;
  onCollision?: (impact: number, x: number, z: number) => void;
  private forwardSpeed = 0;
  private lateralSpeed = 0;
  private throttleSmooth = 0;
  private brakeSmooth = 0;
  private readonly resolveOut = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
  private readonly tmpV = new Vector3();
  private impactCooldown = 0;
  private wheelSpin = 0;

  constructor(spec: VehicleSpec, instanceId: string, x: number, z: number, heading: number, color?: string) {
    this.spec = spec;
    this.instanceId = instanceId;
    this.color = color ?? spec.colors[0];
    this.spawn = { x, z, heading };
    this.heading = heading;
    this.position.set(x, 0, z);
    this.model = buildVehicleModel(spec, this.color);
    this.root.name = `vehicle_${instanceId}`;
    this.root.userData.vehicleId = instanceId;
    this.tilt.add(this.model.root);
    this.root.add(this.tilt);
    this.root.rotation.y = heading;
    this.root.position.copy(this.position);
  }

  get speedKmh(): number {
    return Math.abs(this.speed) * 3.6;
  }

  get radius(): number {
    return this.spec.width * 0.52 + 0.12;
  }

  get isWrecked(): boolean {
    return this.condition <= 0;
  }

  get displayName(): string {
    return `${this.spec.brand} ${this.spec.name}`;
  }

  setColor(color: string): void {
    this.color = color;
    this.model.bodyMat.color.set(color);
  }

  update(dt: number, input: VehicleInput, ctx: VehicleContext): void {
    const spec = this.spec;
    const controls = this.occupied ? input : EMPTY_INPUT;
    this.braking = controls.brake > 0.05 && this.forwardSpeed > 0.8;
    this.handbrake = controls.handbrake;
    this.impactCooldown = Math.max(0, this.impactCooldown - dt);
    this.hornTimer = Math.max(0, this.hornTimer - dt);

    // Smoothed pedals keep keyboard driving from feeling binary.
    this.throttleSmooth = damp(this.throttleSmooth, controls.throttle, 9, dt);
    this.brakeSmooth = damp(this.brakeSmooth, controls.brake, 11, dt);
    const throttle = this.isWrecked ? 0 : this.throttleSmooth;
    const brake = this.brakeSmooth;

    const sin = Math.sin(this.heading);
    const cos = Math.cos(this.heading);
    // Forward vector (+Z at heading 0), right vector (+X at heading 0).
    const fwdX = sin;
    const fwdZ = cos;
    const rightX = cos;
    const rightZ = -sin;

    this.forwardSpeed = this.velocity.x * fwdX + this.velocity.z * fwdZ;
    this.lateralSpeed = this.velocity.x * rightX + this.velocity.z * rightZ;

    // ---- Steering angle --------------------------------------------------
    const speedRatio = clamp(Math.abs(this.forwardSpeed) / spec.maxSpeed, 0, 1);
    const steerLimit = spec.steerMax * (1 - speedRatio * 0.62);
    const targetSteer = controls.steer * steerLimit;
    this.steer = damp(this.steer, targetSteer, 9, dt);

    // ---- Longitudinal forces --------------------------------------------
    const damageFactor = 0.65 + (this.condition / 100) * 0.35;
    if (throttle > 0.02) {
      if (this.forwardSpeed < -0.6) {
        this.forwardSpeed += spec.brake * throttle * damageFactor * dt;
      } else {
        const available = 1 - clamp(this.forwardSpeed / (spec.maxSpeed * damageFactor), 0, 1);
        this.forwardSpeed += spec.accel * throttle * available * damageFactor * dt;
      }
    }
    if (brake > 0.02) {
      if (this.forwardSpeed > 0.6) {
        this.forwardSpeed -= spec.brake * brake * dt;
      } else {
        const available = 1 - clamp(-this.forwardSpeed / spec.reverseSpeed, 0, 1);
        this.forwardSpeed -= spec.accel * 0.7 * brake * available * dt;
      }
    }

    // Engine braking + rolling resistance.
    if (throttle < 0.05) {
      this.forwardSpeed -= Math.sign(this.forwardSpeed) * 1.4 * dt;
    }
    if (this.handbrake) {
      this.forwardSpeed -= Math.sign(this.forwardSpeed) * Math.min(Math.abs(this.forwardSpeed), 13 * dt);
    }
    // Aerodynamic drag.
    this.forwardSpeed -= this.forwardSpeed * Math.abs(this.forwardSpeed) * 0.0011 * dt;
    this.forwardSpeed = clamp(this.forwardSpeed, -spec.reverseSpeed, spec.maxSpeed);

    // ---- Lateral grip / drift -------------------------------------------
    const baseGrip = spec.grip * (this.handbrake ? 0.22 : 1) * (this.isWrecked ? 0.55 : 1);
    // Sliding is easier at high speed and when the throttle is pinned.
    const gripLoss = 1 - Math.min(0.35, speedRatio * 0.25);
    this.lateralSpeed *= Math.exp(-baseGrip * gripLoss * dt);
    this.lateralSpeed = clamp(this.lateralSpeed, -14, 14);

    // ---- Yaw -------------------------------------------------------------
    const yawRate = (this.forwardSpeed / spec.wheelbase) * Math.tan(this.steer) * (this.handbrake ? 1.45 : 1);
    const maxYaw = 2.4;
    this.heading += clamp(yawRate, -maxYaw, maxYaw) * dt;

    // Rebuild velocity in world space after the heading change.
    const nSin = Math.sin(this.heading);
    const nCos = Math.cos(this.heading);
    this.velocity.x = nSin * this.forwardSpeed + nCos * this.lateralSpeed;
    this.velocity.z = nCos * this.forwardSpeed - nSin * this.lateralSpeed;

    // ---- Integration + static collision ---------------------------------
    const nx = this.position.x + this.velocity.x * dt;
    const nz = this.position.z + this.velocity.z * dt;
    ctx.collision.resolveCircle(nx, nz, this.radius, this.position.y + 0.2, this.position.y + spec.height, this.resolveOut);
    this.position.x = this.resolveOut.x;
    this.position.z = this.resolveOut.z;
    if (this.resolveOut.hit) {
      const vn = this.velocity.x * this.resolveOut.nx + this.velocity.z * this.resolveOut.nz;
      if (vn < 0) {
        const impact = Math.abs(vn) + Math.abs(this.forwardSpeed) * 0.15;
        this.velocity.x -= this.resolveOut.nx * vn * 1.18;
        this.velocity.z -= this.resolveOut.nz * vn * 1.18;
        this.forwardSpeed = this.velocity.x * nSin + this.velocity.z * nCos;
        this.lateralSpeed = this.velocity.x * nCos - this.velocity.z * nSin;
        if (impact > 3 && this.impactCooldown <= 0) {
          this.applyDamage((impact - 2.5) * 2.2);
          this.onCollision?.(impact, this.position.x, this.position.z);
          this.impactCooldown = 0.25;
        }
      }
    }
    // Dynamic obstacles (other vehicles, pedestrians ignored for response).
    if (ctx.obstacles) {
      for (const ob of ctx.obstacles) {
        const dx = this.position.x - ob.x;
        const dz = this.position.z - ob.z;
        const d = Math.hypot(dx, dz);
        const minD = this.radius + ob.radius;
        if (d < minD && d > 1e-4) {
          const push = (minD - d) * 0.5;
          this.position.x += (dx / d) * push;
          this.position.z += (dz / d) * push;
          const vn = (this.velocity.x * dx + this.velocity.z * dz) / d;
          if (vn < 0) {
            this.velocity.x -= (dx / d) * vn * 1.1;
            this.velocity.z -= (dz / d) * vn * 1.1;
            if (Math.abs(vn) > 4 && this.impactCooldown <= 0) {
              this.applyDamage(Math.abs(vn) * 1.4);
              this.onCollision?.(Math.abs(vn), this.position.x, this.position.z);
              this.impactCooldown = 0.3;
            }
          }
        }
      }
    }
    this.speed = Math.hypot(this.velocity.x, this.velocity.z) * Math.sign(this.forwardSpeed || 1);

    // ---- Ground following + suspension ----------------------------------
    const ground = ctx.collision.groundHeight(this.position.x, this.position.z, this.position.y + 0.8, 0.9);
    this.position.y = damp(this.position.y, Math.max(0, ground), 18, dt);
    // Visual weight transfer: nose dive under braking, squat on throttle.
    const accelLong = (this.forwardSpeed - (this.tmpV.x || 0)) / Math.max(dt, 0.001);
    this.tmpV.x = this.forwardSpeed;
    const pitchTarget = clamp(-accelLong * 0.0025, -0.055, 0.055);
    const rollTarget = clamp(this.steer * this.forwardSpeed * 0.0022, -0.06, 0.06);
    this.tilt.rotation.x = damp(this.tilt.rotation.x, pitchTarget + (this.handbrake ? -0.02 : 0), 6, dt);
    this.tilt.rotation.z = damp(this.tilt.rotation.z, rollTarget, 6, dt);

    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;

    // ---- Wheels ----------------------------------------------------------
    this.wheelSpin += (this.forwardSpeed * dt) / spec.wheelRadius;
    for (const wheel of this.model.wheels) {
      wheel.mesh.rotation.x = this.wheelSpin;
      if (wheel.front) wheel.group.rotation.y = this.steer;
    }

    // ---- Lights / engine state ------------------------------------------
    this.model.taillightMat.emissiveIntensity = this.braking || this.handbrake ? 2.4 : 0.3;
    this.model.headlightMat.emissiveIntensity = this.lightsOn ? 2.6 : 0.25;
    this.rpm = 900 + Math.abs(this.forwardSpeed) / spec.maxSpeed * 5200 + throttle * 900;
  }

  setHeadlights(on: boolean): void {
    this.lightsOn = on;
  }

  applyDamage(amount: number): void {
    this.condition = clamp(this.condition - Math.max(0, amount), 0, 100);
    if (this.condition <= 0) {
      this.engineOn = false;
      this.velocity.multiplyScalar(0.4);
    }
  }

  repair(amount = 100): void {
    this.condition = clamp(this.condition + amount, 0, 100);
    if (this.condition > 5) this.engineOn = true;
  }

  /** Place the car back at its spawn (used by "recover vehicle"). */
  respawn(): void {
    this.position.set(this.spawn.x, 0, this.spawn.z);
    this.heading = this.spawn.heading;
    this.velocity.set(0, 0, 0);
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.condition = Math.max(this.condition, 25);
    this.engineOn = true;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
  }

  stopAndPark(): void {
    this.occupied = false;
    this.velocity.set(0, 0, 0);
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.throttleSmooth = 0;
    this.brakeSmooth = 0;
    this.steer = 0;
  }

  horn(): void {
    if (this.hornTimer > 0) return;
    this.hornTimer = 0.6;
  }

  serialize(): Record<string, unknown> {
    return {
      id: this.instanceId,
      spec: this.spec.id,
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      heading: this.heading,
      condition: this.condition,
      color: this.color,
    };
  }

  deserialize(data: Record<string, unknown>): void {
    const x = Number(data.x);
    const z = Number(data.z);
    if (Number.isFinite(x) && Number.isFinite(z)) this.position.set(x, Number(data.y) || 0, z);
    this.heading = Number(data.heading) || 0;
    this.condition = clamp(Number(data.condition) || 100, 0, 100);
    if (typeof data.color === 'string' && data.color.startsWith('#')) this.setColor(data.color);
    this.velocity.set(0, 0, 0);
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.root.position.copy(this.position);
    this.root.rotation.y = this.heading;
  }
}
