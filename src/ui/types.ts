/** Shared contracts between the game simulation and the interface layer. */
import type { Settings } from '../core/Settings';
import type { Player } from '../entities/Player';
import type { Vehicle } from '../entities/Vehicle';
import type { WorldMemory } from '../systems/WorldMemory';
import type { Economy } from '../systems/Economy';
import type { MissionManager } from '../systems/Missions';
import type { SaveSystem } from '../systems/SaveSystem';
import type { AudioSystem } from '../audio/AudioSystem';
import type { World } from '../world/World';
import type { Environment } from '../world/Environment';
import type { Outfit } from '../entities/PlayerModel';
import type { ItemId } from '../data/economy';
import type { NPCSystem } from '../world/NPCs';

export interface GameStats {
  distanceWalked: number;
  distanceDriven: number;
  missionsCompleted: number;
  crashes: number;
  peopleMet: number;
  savedAtSafehouse: number;
  crashesThisSession: number;
}

export interface GameUIHost {
  readonly settings: Settings;
  readonly memory: WorldMemory;
  readonly economy: Economy;
  readonly missions: MissionManager;
  readonly player: Player;
  readonly saveSystem: SaveSystem;
  readonly audio: AudioSystem;
  readonly world: World;
  readonly environment: Environment;
  readonly npcs: NPCSystem;
  readonly stats: GameStats;
  readonly playtime: number;
  readonly day: number;
  readonly chapter: number;
  readonly chapterTitle: string;
  readonly outfit: Outfit;
  readonly currentVehicle: Vehicle | null;
  readonly vehicles: Vehicle[];
  readonly interaction: import('../systems/Interaction').InteractionSystem;
  readonly waypoint: { x: number; z: number } | null;

  resume(): void;
  pause(): void;
  newGame(): void;
  continueGame(): boolean;
  saveToSlot(slot: string): { ok: boolean; error?: string };
  loadFromSlot(slot: string): boolean;
  quitToMenu(): void;
  requestExit(): void;
  applySettings(): void;
  setCameraMode(mode: 'third' | 'first'): void;
  cycleCamera(): void;
  toggleCameraPerspective(): void;
  useItem(id: ItemId): void;
  setOutfit(outfit: Outfit): void;
  startMission(id: string): void;
  setWaypoint(x: number, z: number): void;
  clearWaypoint(): void;
  repairVehicle(id?: string): void;
  saveAtBed(): void;
  openWardrobe(): void;
  openTerminal(): void;
  buyProperty(id: string): void;
  upgradeBusiness(id: string): void;
  recoverVehicle(id: string): void;
  setVehicleColor(id: string, color: string): void;
  keyLabel(action: import('../core/Settings').ActionName): string;
  notify(text: string, kind?: NotificationKind, duration?: number): void;
  formatPlaytime(seconds?: number): string;
}

export type NotificationKind = 'info' | 'success' | 'warn' | 'money' | 'objective';

export interface MapMarker {
  id: string;
  kind: 'player' | 'mission' | 'objective' | 'landmark' | 'shop' | 'property' | 'vehicle' | 'npc' | 'waypoint';
  x: number;
  z: number;
  label: string;
  detail: string;
  color: string;
  missionId?: string;
  action?: 'mission' | 'waypoint' | 'vehicle' | 'property' | 'npc';
}
