/**
 * Named story characters placed in the district. They use the same body rig as
 * the player so the cast stays visually consistent, and they turn to face the
 * player when approached.
 */
import { Group, Vector3 } from 'three';
import { PlayerModel } from '../entities/PlayerModel';
import { CHARACTERS, type CharacterDef } from '../data/characters';
import { damp } from '../core/Utils';

export interface NPC {
  def: CharacterDef;
  root: Group;
  model: PlayerModel;
  facing: number;
  baseFacing: number;
  position: Vector3;
  idlePhase: number;
}

export class NPCSystem {
  readonly group = new Group();
  readonly npcs = new Map<string, NPC>();

  constructor() {
    this.group.name = 'npcs';
    for (const def of CHARACTERS) {
      const model = new PlayerModel(def.outfit);
      const root = new Group();
      root.name = `npc_${def.id}`;
      root.position.set(def.x, 0.18, def.z);
      root.rotation.y = def.yaw;
      root.add(model.root);
      const npc: NPC = {
        def,
        root,
        model,
        facing: def.yaw,
        baseFacing: def.yaw,
        position: new Vector3(def.x, 0.18, def.z),
        idlePhase: Math.random() * 6,
      };
      this.group.add(root);
      this.npcs.set(def.id, npc);
    }
  }

  get(id: string): NPC | undefined {
    return this.npcs.get(id);
  }

  update(dt: number, playerPos: Vector3, playerVisible: boolean): void {
    for (const npc of this.npcs.values()) {
      const dx = playerPos.x - npc.position.x;
      const dz = playerPos.z - npc.position.z;
      const dist = Math.hypot(dx, dz);
      let targetFacing = npc.baseFacing;
      if (playerVisible && dist < 7) {
        targetFacing = Math.atan2(dx, dz);
      }
      // Shortest-arc interpolation.
      let diff = ((targetFacing - npc.facing + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      npc.facing += diff * Math.min(1, dt * 3.5);
      npc.root.rotation.y = npc.facing;
      npc.idlePhase += dt;
      // Idle animation: a slow weight shift and breathing.
      npc.model.animate(dt, 0, 5, true, false, false, false);
      const breathe = Math.sin(npc.idlePhase * 1.1) * 0.006;
      npc.root.position.y = 0.18 + breathe;
      diff = 0;
    }
    void damp;
  }
}
