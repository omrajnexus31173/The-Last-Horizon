/**
 * Ambient traffic simulation.
 *
 * Cars follow the grid's lane network, obey the traffic-light state of the
 * intersection ahead, queue behind one another and brake for the player.
 * Vehicles are culled and respawned around the player to keep the simulation
 * local and the frame budget flat.
 */
import { Group, Mesh, Object3D } from 'three';
import { specFor, TRAFFIC_COLORS, type VehicleSpec } from '../data/vehicles';
import { buildVehicleModel, type VehicleModel } from '../entities/VehicleModel';
import { Rng, clamp, damp } from '../core/Utils';
import type { CityLayout } from './CityLayout';
import type { TrafficLightSystem } from './Streets';

type Axis = 'x' | 'z';

interface TrafficCar {
  id: number;
  spec: VehicleSpec;
  model: VehicleModel;
  axis: Axis;
  dir: 1 | -1;
  roadCenter: number;
  along: number;
  speed: number;
  targetSpeed: number;
  heading: number;
  turn: { newAxis: Axis; newDir: 1 | -1; fromX: number; fromZ: number; toX: number; toZ: number; t: number; dur: number } | null;
  decidedTurn: boolean;
  desiredDir: 1 | -1 | null;
  y: number;
}

const LANE_OFFSET = 3.5;
const ROADS = [-240, -160, -80, 0, 80, 160, 240];
const EDGE = 258;

const laneOffset = (axis: Axis, dir: 1 | -1): number =>
  axis === 'z' ? (dir === 1 ? -LANE_OFFSET : LANE_OFFSET) : dir === 1 ? LANE_OFFSET : -LANE_OFFSET;

export class Traffic {
  readonly group = new Group();
  private cars: TrafficCar[] = [];
  private nextId = 1;
  private rng = new Rng(4412);
  private desiredCount = 12;
  private readonly root = new Group();
  private readonly obstacles: { x: number; z: number; radius: number }[] = [];
  private playerVehicleId: string | null = null;

  constructor(layout: CityLayout, quality: 'low' | 'medium' | 'high') {
    void layout;
    this.root.name = 'traffic';
    this.group.add(this.root);
    this.desiredCount = quality === 'low' ? 7 : quality === 'medium' ? 12 : 16;
    for (let i = 0; i < this.desiredCount; i++) this.spawnCar(0, 0, true);
  }

  private randomRoad(): { axis: Axis; dir: 1 | -1; roadCenter: number; along: number } {
    const axis: Axis = this.rng.chance(0.5) ? 'x' : 'z';
    const dir: 1 | -1 = this.rng.chance(0.5) ? 1 : -1;
    const roadCenter = this.rng.pick(ROADS);
    const along = this.rng.range(-230, 230);
    return { axis, dir, roadCenter, along };
  }

  private spawnCar(playerX: number, playerZ: number, initial = false): void {
    let attempt = 0;
    let road = this.randomRoad();
    while (attempt++ < 12) {
      road = this.randomRoad();
      const pos = this.positionFor(road.axis, road.roadCenter, road.along, road.dir);
      if (initial) break;
      const d = Math.hypot(pos.x - playerX, pos.z - playerZ);
      if (d > 70 && d < 190) break;
    }
    const roll = this.rng.next();
    const specId = roll < 0.62 ? 'meridian-s' : roll < 0.9 ? 'haul-150' : 'kestrel-gt';
    const spec = specFor(specId);
    const color = this.rng.pick(TRAFFIC_COLORS);
    const model = buildVehicleModel(spec, color, false);
    const pos = this.positionFor(road.axis, road.roadCenter, road.along, road.dir);
    model.root.position.set(pos.x, 0, pos.z);
    const heading = this.headingFor(road.axis, road.dir);
    model.root.rotation.y = heading;
    this.root.add(model.root);

    const car: TrafficCar = {
      id: this.nextId++,
      spec,
      model,
      axis: road.axis,
      dir: road.dir,
      roadCenter: road.roadCenter,
      along: road.along,
      speed: this.rng.range(6, 11),
      targetSpeed: 10,
      heading,
      turn: null,
      decidedTurn: false,
      desiredDir: null,
      y: 0,
    };
    this.cars.push(car);
  }

  private positionFor(axis: Axis, roadCenter: number, along: number, dir: 1 | -1): { x: number; z: number } {
    const off = roadCenter + laneOffset(axis, dir);
    return axis === 'z' ? { x: off, z: along } : { x: along, z: off };
  }

  private headingFor(axis: Axis, dir: 1 | -1): number {
    if (axis === 'z') return dir === 1 ? 0 : Math.PI;
    return dir === 1 ? Math.PI / 2 : -Math.PI / 2;
  }

  update(
    dt: number,
    playerX: number,
    playerZ: number,
    playerVehicle: { x: number; z: number; id: string } | null,
    lights: TrafficLightSystem,
    hour: number,
    onHitPlayer?: (x: number, z: number) => void,
  ): void {
    // Density follows the day rhythm (rush hour peaks, quiet at 03:00).
    const rush = (hour > 7 && hour < 10) || (hour > 16 && hour < 19.5) ? 1 : hour > 0.5 && hour < 5.5 ? 0.35 : 0.7;
    const desired = Math.max(3, Math.round(this.desiredCount * rush));
    while (this.cars.length < desired) this.spawnCar(playerX, playerZ);

    this.playerVehicleId = playerVehicle?.id ?? null;

    for (const car of this.cars) {
      if (car.turn) {
        this.updateTurn(car, dt);
        continue;
      }

      // ---- Intersection awareness ---------------------------------------
      const nextIntersection = this.nextIntersectionAlong(car);
      const distanceToIntersection = Math.abs(nextIntersection - car.along);
      let lightBlocked = false;
      if (distanceToIntersection < 16) {
        const worldPos = this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
        const crossPos = car.axis === 'z'
          ? { x: car.roadCenter, z: nextIntersection }
          : { x: nextIntersection, z: car.roadCenter };
        const state = lights.stateAt(crossPos.x, crossPos.z).state;
        const nsGo = state === 'ns-green' || state === 'ns-amber';
        const ewGo = state === 'ew-green' || state === 'ew-amber';
        const canGo = car.axis === 'z' ? nsGo : ewGo;
        if (!canGo) lightBlocked = true;
        // Decide a turn once per intersection.
        if (!car.decidedTurn && distanceToIntersection < 22) {
          car.decidedTurn = true;
          const r = this.rng.next();
          if (r < 0.24) car.desiredDir = -1;
          else if (r < 0.48) car.desiredDir = 1;
          else car.desiredDir = null;
        }
        if (!lightBlocked && car.desiredDir !== null && distanceToIntersection < 3.2) {
          this.beginTurn(car, nextIntersection, car.desiredDir);
          continue;
        }
        if (distanceToIntersection < 1.5 && car.desiredDir === null) {
          car.decidedTurn = false;
        }
        void worldPos;
      }

      // ---- Obstacle awareness -------------------------------------------
      let blocked = lightBlocked && distanceToIntersection < 12;
      const fwdX = Math.sin(car.heading);
      const fwdZ = Math.cos(car.heading);
      const pos = this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
      for (const other of this.cars) {
        if (other.id === car.id) continue;
        const op = this.positionFor(other.axis, other.roadCenter, other.along, other.dir);
        const dx = op.x - pos.x;
        const dz = op.z - pos.z;
        const ahead = dx * fwdX + dz * fwdZ;
        const lateral = Math.abs(dx * -fwdZ + dz * fwdX);
        if (ahead > 0 && ahead < 9.5 && lateral < 2.2) {
          blocked = true;
          if (ahead < 5.5) car.targetSpeed = 0;
          break;
        }
      }
      // Brake for the player (on foot or driving).
      const px = playerVehicle ? playerVehicle.x : playerX;
      const pz = playerVehicle ? playerVehicle.z : playerZ;
      const pdx = px - pos.x;
      const pdz = pz - pos.z;
      const pAhead = pdx * fwdX + pdz * fwdZ;
      const pLateral = Math.abs(pdx * -fwdZ + pdz * fwdX);
      if (pAhead > 0 && pAhead < 11 && pLateral < 3.4) {
        blocked = true;
        if (pAhead < 8) car.targetSpeed = 0;
        if (pAhead < 4.4 && car.speed > 3 && onHitPlayer) onHitPlayer(pos.x, pos.z);
      }

      const cruise = this.cruiseSpeed(car, hour);
      car.targetSpeed = blocked ? 0 : cruise;
      car.speed = damp(car.speed, car.targetSpeed, blocked ? 6 : 1.6, dt);

      // ---- Advance along the lane ---------------------------------------
      const step = car.speed * dt * car.dir;
      car.along += step;
      if (car.along > EDGE) car.along = EDGE;
      if (car.along < -EDGE) car.along = -EDGE;
      const newPos = this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
      car.model.root.position.set(newPos.x, car.y, newPos.z);
      const targetHeading = this.headingFor(car.axis, car.dir);
      let diff = ((targetHeading - car.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      car.heading += diff * Math.min(1, dt * 8);
      car.model.root.rotation.y = car.heading;

      // ---- Wheels --------------------------------------------------------
      const spin = (car.speed * dt) / car.spec.wheelRadius;
      for (const wheel of car.model.wheels) wheel.mesh.rotation.x += spin;
      car.model.headlightMat.emissiveIntensity = hour > 18.5 || hour < 6.5 ? 2.2 : 0.25;
      car.model.taillightMat.emissiveIntensity = car.targetSpeed === 0 ? 2.0 : 0.35;

      // Reset turn decision once past the intersection.
      if (Math.abs(car.along - nextIntersection) > 8) car.decidedTurn = false;
    }

    // Despawn distant traffic, respawn near the player.
    for (let i = this.cars.length - 1; i >= 0; i--) {
      const car = this.cars[i];
      const pos = this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
      const d = Math.hypot(pos.x - playerX, pos.z - playerZ);
      if (d > 265) {
        this.root.remove(car.model.root);
        car.model.dispose();
        this.cars.splice(i, 1);
      }
    }
    while (this.cars.length < desired) this.spawnCar(playerX, playerZ);
  }

  private cruiseSpeed(car: TrafficCar, hour: number): number {
    const nightFactor = hour > 19 || hour < 6 ? 0.75 : 1;
    const base = car.spec.category === 'van' ? 10 : car.spec.category === 'sports' ? 14.5 : 12.2;
    return base * nightFactor;
  }

  private nextIntersectionAlong(car: TrafficCar): number {
    const { along, dir } = car;
    if (dir === 1) {
      const next = Math.ceil((along + 0.001) / 80) * 80;
      return clamp(next, -240, 240);
    }
    const next = Math.floor((along - 0.001) / 80) * 80;
    return clamp(next, -240, 240);
  }

  private beginTurn(car: TrafficCar, intersection: number, turnDir: 1 | -1): void {
    const current = this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
    const newAxis: Axis = car.axis === 'z' ? 'x' : 'z';
    // left/right relative to travel direction.
    const leftSign = car.axis === 'z' ? (car.dir === 1 ? 1 : -1) : car.dir === 1 ? 1 : -1;
    const newDir: 1 | -1 = turnDir === 1 ? (leftSign as 1 | -1) : ((-leftSign) as 1 | -1);
    const newCenter = intersection;
    // End position: on the new road a few metres past the intersection.
    const newLane = newCenter + laneOffset(newAxis, newDir);
    const alongStart = car.axis === 'z' ? current.x : current.z;
    const toX = newAxis === 'z' ? newLane : alongStart + newDir * 1.5;
    const toZ = newAxis === 'z' ? alongStart + newDir * 1.5 : newLane;
    car.turn = {
      newAxis,
      newDir,
      fromX: current.x,
      fromZ: current.z,
      toX,
      toZ,
      t: 0,
      dur: 1.1,
    };
    car.model.taillightMat.emissiveIntensity = 1.6;
  }

  private updateTurn(car: TrafficCar, dt: number): void {
    const turn = car.turn!;
    turn.t = Math.min(1, turn.t + dt / turn.dur);
    const t = turn.t;
    const eased = t * t * (3 - 2 * t);
    const x = turn.fromX + (turn.toX - turn.fromX) * eased;
    const z = turn.fromZ + (turn.toZ - turn.fromZ) * eased;
    car.model.root.position.set(x, car.y, z);
    const targetHeading = this.headingFor(turn.newAxis, turn.newDir);
    let diff = ((targetHeading - car.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    car.heading += diff * Math.min(1, dt * 6);
    car.model.root.rotation.y = car.heading;
    car.model.root.rotation.z = Math.sin(t * Math.PI) * 0.03;
    const spin = (car.speed * dt) / car.spec.wheelRadius;
    for (const wheel of car.model.wheels) wheel.mesh.rotation.x += spin;

    if (t >= 1) {
      car.axis = turn.newAxis;
      car.dir = turn.newDir;
      car.roadCenter = turn.newAxis === 'z' ? x : z;
      car.along = turn.newAxis === 'z' ? z : x;
      car.turn = null;
      car.decidedTurn = false;
      car.desiredDir = null;
      car.model.root.rotation.z = 0;
    }
  }

  /** Vehicles for player collision avoidance. */
  obstacleList(excludeId: string | null): { x: number; z: number; radius: number }[] {
    this.obstacles.length = 0;
    for (const car of this.cars) {
      if (this.playerVehicleId && excludeId && this.playerVehicleId === excludeId) {
        // no-op: traffic ids never equal vehicle ids, kept for clarity
      }
      const pos = car.turn
        ? { x: car.model.root.position.x, z: car.model.root.position.z }
        : this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
      this.obstacles.push({ x: pos.x, z: pos.z, radius: car.spec.width * 0.55 + 0.1 });
    }
    return this.obstacles;
  }

  /** Nearest traffic car to a point (used by the vehicle camera/audio). */
  nearest(x: number, z: number): { distance: number; speed: number } | null {
    let best: { distance: number; speed: number } | null = null;
    for (const car of this.cars) {
      const pos = car.turn
        ? { x: car.model.root.position.x, z: car.model.root.position.z }
        : this.positionFor(car.axis, car.roadCenter, car.along, car.dir);
      const d = Math.hypot(pos.x - x, pos.z - z);
      if (!best || d < best.distance) best = { distance: d, speed: car.speed };
    }
    return best;
  }

  get count(): number {
    return this.cars.length;
  }

  clear(): void {
    for (const car of this.cars) {
      this.root.remove(car.model.root);
      car.model.dispose();
    }
    this.cars.length = 0;
  }
}

export type { Mesh, Object3D };
