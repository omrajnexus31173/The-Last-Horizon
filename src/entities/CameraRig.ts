/**
 * Camera rig for on-foot and vehicle play.
 *
 * Third person: orbit camera with collision pull-in, shoulder offset and
 * smoothing. First person: eye-level camera with subtle head bob.
 * Both modes share yaw/pitch so switching preserves aim.
 * Vehicle: chase and bonnet/cockpit views.
 */
import { PerspectiveCamera, Vector3 } from 'three';
import type { CollisionWorld } from '../physics/Collision';
import type { Settings } from '../core/Settings';
import { clamp, damp } from '../core/Utils';
import type { Player } from './Player';
import type { Vehicle } from './Vehicle';

export type VehicleView = 'chase' | 'far' | 'bonnet';

export const IGNORE_CAMERA_TAGS = (tag: string): boolean =>
  tag === 'pole' || tag === 'bench' || tag === 'bin' || tag === 'bollard' || tag === 'planter' ||
  tag === 'tree' || tag === 'sign' || tag === 'railing' || tag === 'boundary' || tag === 'shelter';

export class CameraRig {
  readonly camera: PerspectiveCamera;
  mode: 'third' | 'first' = 'third';
  vehicleView: VehicleView = 'chase';
  distance = 4.3;
  private blend = 0; // 0 = third, 1 = first
  private readonly desired = new Vector3();
  private readonly pivot = new Vector3();
  private readonly rayDir = new Vector3();
  private readonly lookTarget = new Vector3();
  private trauma = 0;
  private bobTime = 0;
  private fovBoost = 0;
  private readonly shakeOffset = new Vector3();
  private collisionDistance = 4.3;
  private readonly tmpA = new Vector3();
  private readonly tmpB = new Vector3();

  constructor(private readonly settings: Settings) {
    this.camera = new PerspectiveCamera(settings.data.graphics.fov, 1, 0.08, 3000);
    this.camera.rotation.order = 'YXZ';
  }

  addTrauma(amount: number): void {
    this.trauma = clamp(this.trauma + amount, 0, 1);
  }

  setMode(mode: 'third' | 'first'): void {
    this.mode = mode;
    if (mode === 'first') this.blend = 1;
  }

  applyFov(aspect: number): void {
    this.camera.aspect = aspect;
    const base = this.settings.data.graphics.fov;
    this.camera.fov = base + this.fovBoost;
    this.camera.updateProjectionMatrix();
  }

  updateOnFoot(dt: number, player: Player, collision: CollisionWorld): void {
    const target = this.mode === 'first' ? 1 : 0;
    this.blend = damp(this.blend, target, 12, dt);
    const sens = this.settings.data.gameplay;
    const speedRatio = clamp(player.speed / 7.5, 0, 1);
    this.fovBoost = damp(this.fovBoost, player.sprinting ? 6 : 0, 3, dt);

    // Head bob (first person) / subtle sway (third person).
    this.bobTime += dt * (2 + player.speed * 1.5);
    const bobAmp = (player.swimming ? 0.035 : player.crouching ? 0.012 : 0.022) * Math.min(1, speedRatio * 1.4);
    const bobY = Math.sin(this.bobTime * 2.2) * bobAmp;
    const bobX = Math.cos(this.bobTime * 1.1) * bobAmp * 0.6;

    const eyeY = player.position.y + player.eyeHeight;
    // Third-person pivot slightly above the shoulders.
    this.pivot.set(player.position.x, player.position.y + (player.crouching ? 1.1 : 1.5), player.position.z);

    const yaw = player.yaw;
    const pitch = player.pitch;
    const cosP = Math.cos(pitch);
    // View forward direction (camera -Z rotated by yaw/pitch).
    const fx = -Math.sin(yaw) * cosP;
    const fy = Math.sin(pitch);
    const fz = -Math.cos(yaw) * cosP;

    // Third-person candidate.
    const dist = this.distance * (player.sprinting ? 1.08 : 1);
    this.rayDir.set(-fx, -fy + 0.18, -fz).normalize();
    const desiredX = this.pivot.x + this.rayDir.x * dist + Math.cos(yaw) * 0.32;
    const desiredY = this.pivot.y + this.rayDir.y * dist + 0.35;
    const desiredZ = this.pivot.z + this.rayDir.z * dist - Math.sin(yaw) * 0.32;
    this.desired.set(desiredX, desiredY, desiredZ);

    // Camera collision: pull in when geometry blocks the view.
    const toCam = this.tmpA.set(this.desired.x - this.pivot.x, this.desired.y - this.pivot.y, this.desired.z - this.pivot.z);
    const len = toCam.length();
    let allowed = len;
    if (len > 0.001) {
      toCam.divideScalar(len);
      const hit = collision.raycast(this.pivot, toCam, len + 0.3, IGNORE_CAMERA_TAGS);
      if (hit) allowed = Math.max(0.9, hit.distance - 0.35);
    }
    // Snap in quickly, ease out slowly to avoid popping.
    this.collisionDistance = allowed < this.collisionDistance
      ? allowed
      : damp(this.collisionDistance, allowed, 5, dt);
    const scale = len > 0.001 ? this.collisionDistance / len : 1;
    const thirdX = this.pivot.x + (this.desired.x - this.pivot.x) * scale;
    const thirdY = this.pivot.y + (this.desired.y - this.pivot.y) * scale;
    const thirdZ = this.pivot.z + (this.desired.z - this.pivot.z) * scale;

    // First-person candidate.
    const firstX = player.position.x + bobX * 0.35;
    const firstY = eyeY + bobY;
    const firstZ = player.position.z;

    const t = this.easeInOut(this.blend);
    let cx = thirdX + (firstX - thirdX) * t;
    let cy = thirdY + (firstY - thirdY) * t;
    let cz = thirdZ + (firstZ - thirdZ) * t;

    // Trauma shake.
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    if (this.settings.data.gameplay.cameraShake && this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      this.shakeOffset.set(
        (Math.sin(this.bobTime * 37.1) + Math.sin(this.bobTime * 17.7)) * shake * 0.13,
        (Math.sin(this.bobTime * 29.3) + Math.sin(this.bobTime * 11.9)) * shake * 0.13,
        (Math.sin(this.bobTime * 41.7)) * shake * 0.09,
      );
      cx += this.shakeOffset.x;
      cy += this.shakeOffset.y;
      cz += this.shakeOffset.z;
    }

    this.camera.position.set(cx, cy, cz);
    // A steep look-up angle can push the orbit camera through the street;
    // keep it above the pavement so the view never ends up underground.
    this.camera.position.y = Math.max(this.camera.position.y, player.position.y + 0.45);
    this.camera.rotation.set(pitch, yaw, Math.sin(this.bobTime) * 0.004 * (1 - this.blend));

    // Keep the player model visible only in third person.
    player.model.setVisible(this.blend < 0.75 && !player.inVehicle);
    void sens;
  }

  updateVehicle(dt: number, vehicle: Vehicle, collision: CollisionWorld, playerYawOffset = 0): void {
    this.blend = damp(this.blend, 0, 10, dt);
    this.fovBoost = damp(this.fovBoost, Math.min(10, vehicle.speed * 0.55), 2.5, dt);
    this.bobTime += dt;
    const heading = vehicle.heading + playerYawOffset;
    const speedFactor = clamp(vehicle.speed / 40, 0, 1);

    if (this.vehicleView === 'bonnet') {
      const forwardX = Math.sin(vehicle.heading);
      const forwardZ = Math.cos(vehicle.heading);
      this.camera.position.set(
        vehicle.position.x + forwardX * 1.2,
        vehicle.position.y + 1.15,
        vehicle.position.z + forwardZ * 1.2,
      );
      this.camera.rotation.set(-0.04, vehicle.heading + Math.PI, 0);
      return;
    }

    const far = this.vehicleView === 'far';
    const dist = (far ? 10.5 : 6.6) + speedFactor * 2.2;
    const height = (far ? 3.6 : 2.35) + speedFactor * 0.4;
    const backX = -Math.sin(heading);
    const backZ = -Math.cos(heading);
    this.desired.set(
      vehicle.position.x + backX * dist,
      vehicle.position.y + height,
      vehicle.position.z + backZ * dist,
    );
    this.pivot.set(vehicle.position.x, vehicle.position.y + 1.1, vehicle.position.z);
    const dir = this.tmpA.set(this.desired.x - this.pivot.x, this.desired.y - this.pivot.y, this.desired.z - this.pivot.z);
    const len = dir.length();
    dir.divideScalar(Math.max(0.001, len));
    let allowed = len;
    const hit = collision.raycast(this.pivot, dir, len + 0.4, IGNORE_CAMERA_TAGS);
    if (hit) allowed = Math.max(1.6, hit.distance - 0.4);
    this.collisionDistance = damp(this.collisionDistance, allowed, allowed < this.collisionDistance ? 30 : 6, dt);
    const scale = len > 0.001 ? this.collisionDistance / len : 1;
    const targetX = this.pivot.x + (this.desired.x - this.pivot.x) * scale;
    const targetY = Math.max(vehicle.position.y + 1.1, this.pivot.y + (this.desired.y - this.pivot.y) * scale);
    const targetZ = this.pivot.z + (this.desired.z - this.pivot.z) * scale;

    this.camera.position.x = damp(this.camera.position.x, targetX, 9, dt);
    this.camera.position.y = damp(this.camera.position.y, targetY, 9, dt);
    this.camera.position.z = damp(this.camera.position.z, targetZ, 9, dt);

    // Look a little ahead of the car for speed readability.
    const ahead = 4 + vehicle.speed * 0.35;
    this.lookTarget.set(
      vehicle.position.x + Math.sin(heading) * ahead,
      vehicle.position.y + 1.15,
      vehicle.position.z + Math.cos(heading) * ahead,
    );
    this.camera.lookAt(this.lookTarget);

    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    if (this.settings.data.gameplay.cameraShake && this.trauma > 0.001) {
      const shake = this.trauma * this.trauma;
      this.camera.position.x += Math.sin(this.bobTime * 41) * shake * 0.18;
      this.camera.position.y += Math.sin(this.bobTime * 31) * shake * 0.16;
    }
  }

  private easeInOut(t: number): number {
    return t * t * (3 - 2 * t);
  }

  forwardVector(out: Vector3): Vector3 {
    const cp = Math.cos(this.camera.rotation.x);
    return out.set(
      -Math.sin(this.camera.rotation.y) * cp,
      Math.sin(this.camera.rotation.x),
      -Math.cos(this.camera.rotation.y) * cp,
    );
  }

  /** Ray from the camera centre for interactions / aiming. */
  aimRay(): { origin: Vector3; dir: Vector3 } {
    const origin = this.camera.position.clone();
    const dir = this.forwardVector(this.tmpB.clone());
    return { origin, dir };
  }
}
