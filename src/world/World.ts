/**
 * World assembly: owns the collision world, the district layout, all static
 * geometry, the named NPC cast, the safehouse interior and the environment.
 */
import { Group, Mesh, PointLight, Scene, Vector3, type WebGLRenderer } from 'three';
import { generateCity, type CityLayout } from './CityLayout';
import { CollisionWorld } from '../physics/Collision';
import { buildBuildings, type BuildingsResult } from './Buildings';
import { buildStreets, type StreetsResult } from './Streets';
import { buildStreetProps, type PropsResult } from './Props';
import { buildLandmarks, type LandmarksResult } from './Landmarks';
import { Environment } from './Environment';
import { NPCSystem } from './NPCs';
import { buildInterior, INTERIOR_ORIGIN, type InteriorResult } from './Interior';
import { createWorldMaterials, type WorldMaterials } from './Materials';
import { MeshBuilder } from './MeshBuilder';

export interface RelayNode {
  id: string;
  x: number;
  z: number;
}

export class World {
  readonly layout: CityLayout;
  readonly collision = new CollisionWorld();
  readonly group = new Group();
  readonly environment = new Environment();
  readonly materials: WorldMaterials;
  readonly buildings: BuildingsResult;
  readonly streets: StreetsResult;
  readonly props: PropsResult;
  readonly landmarks: LandmarksResult;
  readonly npcs = new NPCSystem();
  readonly interior: InteriorResult;
  readonly relayNodes: RelayNode[] = [
    { id: 'relay-node-1', x: -152, z: 80 },
    { id: 'relay-node-2', x: 122, z: 152 },
    { id: 'relay-node-3', x: 44, z: -75.5 },
  ];
  readonly waterLevel: number;
  private readonly tmpPlayer = new Vector3();
  private readonly tmpCamera = new Vector3();

  constructor(renderer: WebGLRenderer | null, scene: Scene, quality: 'low' | 'medium' | 'high') {
    this.layout = generateCity();
    this.materials = createWorldMaterials(quality, renderer);
    this.waterLevel = this.layout.water.level;
    this.group.name = 'world';
    scene.add(this.group);
    scene.fog = this.environment.fogRef;

    this.group.add(this.environment.root);
    this.buildings = buildBuildings(this.layout, this.collision, quality, renderer);
    this.streets = buildStreets(this.layout, this.collision, this.materials, renderer);
    this.props = buildStreetProps(this.layout, this.collision, this.materials);
    this.landmarks = buildLandmarks(this.layout, this.collision, this.materials);
    this.group.add(this.buildings.group, this.streets.group, this.props.group, this.landmarks.group);

    // Relay cabinets used by the "Static" investigation.
    this.buildRelayCabinets();
    this.addWaterVolume();

    this.group.add(this.npcs.group);

    this.interior = buildInterior(this.collision, this.materials);
    this.group.add(this.interior.group);
    const interiorLight = new PointLight(0xffd9a8, 26, 16, 2);
    interiorLight.position.set(INTERIOR_ORIGIN.x, INTERIOR_ORIGIN.y + 2.4, INTERIOR_ORIGIN.z);
    this.group.add(interiorLight);
    const interiorLight2 = new PointLight(0xa8c8e0, 10, 12, 2);
    interiorLight2.position.set(INTERIOR_ORIGIN.x + 5, INTERIOR_ORIGIN.y + 2.2, INTERIOR_ORIGIN.z - 1);
    this.group.add(interiorLight2);
  }

  private buildRelayCabinets(): void {
    const builder = new MeshBuilder();
    const lights = new MeshBuilder();
    const signMat = this.materials.signCyan;
    for (const node of this.relayNodes) {
      // Cabinet sits against the kerb, rotated to face the street.
      builder.box(node.x, 0.98, node.z, 0.9, 1.6, 0.6, 1, 2, 0);
      builder.box(node.x, 1.86, node.z, 1.02, 0.12, 0.72, 1, 1, 0);
      builder.box(node.x, 0.3, node.z + 0.34, 0.7, 0.24, 0.06, 1, 1, 0);
      lights.box(node.x, 1.6, node.z + 0.32, 0.5, 0.1, 0.03, 1, 1, 0);
      this.collision.addSolid(node.x, 0.95, node.z, 1.0, 1.7, 0.7, 'relayCabinet');
    }
    const cab = new Mesh(builder.build(), this.materials.metalDark);
    cab.castShadow = true;
    cab.receiveShadow = true;
    const glow = new Mesh(lights.build(), signMat);
    this.group.add(cab, glow);
  }

  private addWaterVolume(): void {
    // Swim volume east of the quay, with a seabed so the player sinks rather
    // than standing on an invisible plane.
    this.collision.addTrigger(333, -2.2, 0, 62, 4, 420, 'water');
    this.collision.addPlatform(334, -3.6, 0, 96, 0.4, 460, 'seabed');
    // Harbour entrance marker (visual only).
  }

  update(dt: number, cameraX: number, cameraZ: number, playerX: number, playerZ: number, playerY: number, time: number): void {
    this.tmpPlayer.set(playerX, playerY, playerZ);
    this.tmpCamera.set(cameraX, playerY + 2, cameraZ);
    this.environment.update(dt, this.tmpPlayer, this.tmpCamera);
    this.streets.update(dt, this.environment.nightFactor, cameraX, cameraZ);
    this.landmarks.update(dt, time);
    this.npcs.update(dt, this.tmpPlayer, true);
    this.buildings.materials.setNight(this.environment.nightFactor);
    this.applyNight(this.environment.nightFactor);
  }

  /** Signage / shop emissives follow the clock too. */
  applyNight(night: number): void {
    this.materials.signAmber.emissiveIntensity = 1.2 + night * 1.6;
    this.materials.signCyan.emissiveIntensity = 0.9 + night * 1.2;
    this.materials.signRed.emissiveIntensity = 0.9 + night * 1.2;
    this.materials.windowGlass.opacity = 0.55;
    this.materials.floodlight.opacity = 0.1 + night * 0.35;
  }
}
