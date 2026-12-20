/**
 * Versioned save system with validation, an automatic backup slot and
 * corruption recovery. Saves are plain JSON so they are inspectable and easy
 * to migrate.
 */
import type { WorldMemoryState } from './WorldMemory';
import type { EconomyState } from './Economy';
import type { MissionsState } from './Missions';
import type { Outfit } from '../entities/PlayerModel';

export const SAVE_VERSION = 3;
const PREFIX = 'eclipse.save.v3.';
const BACKUP_PREFIX = 'eclipse.save.backup.';

export interface SaveStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface VehicleSave {
  id: string;
  spec: string;
  x: number;
  y: number;
  z: number;
  heading: number;
  condition: number;
  color: string;
}

export interface SaveGame {
  version: number;
  slot: string;
  createdAt: number;
  updatedAt: number;
  playtime: number;
  chapter: number;
  chapterTitle: string;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    pitch: number;
    health: number;
    stamina: number;
    cameraMode: 'third' | 'first';
  };
  outfit: Outfit;
  world: { hour: number; weather: string; day: number };
  memory: WorldMemoryState;
  economy: EconomyState;
  missions: MissionsState;
  vehicles: VehicleSave[];
  location: { mode: 'foot' | 'vehicle' | 'interior'; vehicleId?: string | null };
  stats: {
    distanceWalked: number;
    distanceDriven: number;
    missionsCompleted: number;
    crashes: number;
    peopleMet: number;
    savedAtSafehouse: number;
  };
  discovered: string[];
}

export interface SaveSummary {
  slot: string;
  savedAt: number;
  chapter: number;
  chapterTitle: string;
  money: number;
  playtime: number;
  corrupt?: boolean;
}

const defaultStorage = (): SaveStorage | null => {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage;
  } catch {
    return null;
  }
};

export class SaveSystem {
  constructor(private storage: SaveStorage | null = defaultStorage()) {}

  get available(): boolean {
    return this.storage !== null;
  }

  private key(slot: string): string {
    return `${PREFIX}${slot}`;
  }

  save(slot: string, data: SaveGame): { ok: boolean; error?: string } {
    if (!this.storage) return { ok: false, error: 'Storage unavailable' };
    const payload: SaveGame = {
      ...data,
      version: SAVE_VERSION,
      slot,
      updatedAt: Date.now(),
    };
    try {
      const json = JSON.stringify(payload);
      // Keep the previous good save as a recovery point.
      const existing = this.storage.getItem(this.key(slot));
      if (existing && this.validate(existing).ok) {
        this.storage.setItem(`${BACKUP_PREFIX}${slot}`, existing);
      }
      this.storage.setItem(this.key(slot), json);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'Write failed' };
    }
  }

  load(slot: string): { save: SaveGame | null; recovered: boolean; error?: string } {
    if (!this.storage) return { save: null, recovered: false, error: 'Storage unavailable' };
    const primary = this.storage.getItem(this.key(slot));
    const first = primary ? this.validate(primary) : { ok: false, error: 'Empty slot' };
    if (first.ok && first.save) return { save: first.save, recovered: false };

    const backup = this.storage.getItem(`${BACKUP_PREFIX}${slot}`);
    if (backup) {
      const second = this.validate(backup);
      if (second.ok && second.save) {
        return { save: second.save, recovered: true, error: 'Primary slot was corrupt — restored backup.' };
      }
    }
    return { save: null, recovered: false, error: first.error ?? 'Unreadable save' };
  }

  /** Validate + migrate a raw JSON string. */
  validate(raw: string): { ok: boolean; save?: SaveGame; error?: string } {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'Save file is not valid JSON' };
    }
    if (!parsed || typeof parsed !== 'object') return { ok: false, error: 'Save file is empty' };
    const data = parsed as Partial<SaveGame>;
    if (typeof data.version !== 'number') return { ok: false, error: 'Missing save version' };
    if (data.version > SAVE_VERSION) return { ok: false, error: 'Save is from a newer build' };
    if (!data.player || typeof data.player.x !== 'number' || typeof data.player.z !== 'number') {
      return { ok: false, error: 'Player data missing' };
    }
    if (!data.world || typeof data.world.hour !== 'number') return { ok: false, error: 'World data missing' };
    if (!data.economy || typeof data.economy.money !== 'number') return { ok: false, error: 'Economy data missing' };
    if (!data.missions || !Array.isArray(data.missions.completed)) {
      return { ok: false, error: 'Mission data missing' };
    }
    const migrated: SaveGame = {
      version: SAVE_VERSION,
      slot: typeof data.slot === 'string' ? data.slot : '1',
      createdAt: Number(data.createdAt) || Date.now(),
      updatedAt: Number(data.updatedAt) || Date.now(),
      playtime: Number(data.playtime) || 0,
      chapter: Number(data.chapter) || 0,
      chapterTitle: typeof data.chapterTitle === 'string' ? data.chapterTitle : 'The Blackout Files',
      player: {
        x: data.player.x,
        y: Number(data.player.y) || 0,
        z: data.player.z,
        yaw: Number(data.player.yaw) || 0,
        pitch: Number(data.player.pitch) || 0,
        health: Number(data.player.health) || 100,
        stamina: Number(data.player.stamina) || 100,
        cameraMode: data.player.cameraMode === 'first' ? 'first' : 'third',
      },
      outfit: data.outfit ?? {
        jacket: '#3a4048', trousers: '#22252b', shoes: '#151719', hair: '#241c18', skin: '#c39a78', shirt: '#8d948f',
      },
      world: {
        hour: Math.max(0, Math.min(23.99, Number(data.world.hour) || 8)),
        weather: typeof data.world.weather === 'string' ? data.world.weather : 'clear',
        day: Number(data.world.day) || 1,
      },
      memory: data.memory ?? { events: [], flags: {}, relations: {}, factionRep: {}, districtHeat: {}, endingsSeen: [] },
      economy: data.economy,
      missions: data.missions,
      vehicles: Array.isArray(data.vehicles) ? data.vehicles : [],
      location: {
        mode: data.location?.mode === 'vehicle' ? 'vehicle' : data.location?.mode === 'interior' ? 'interior' : 'foot',
        vehicleId: typeof data.location?.vehicleId === 'string' ? data.location.vehicleId : null,
      },
      stats: {
        distanceWalked: Number(data.stats?.distanceWalked) || 0,
        distanceDriven: Number(data.stats?.distanceDriven) || 0,
        missionsCompleted: Number(data.stats?.missionsCompleted) || 0,
        crashes: Number(data.stats?.crashes) || 0,
        peopleMet: Number(data.stats?.peopleMet) || 0,
        savedAtSafehouse: Number(data.stats?.savedAtSafehouse) || 0,
      },
      discovered: Array.isArray(data.discovered) ? data.discovered.filter((d) => typeof d === 'string') : [],
    };
    return { ok: true, save: migrated };
  }

  list(): SaveSummary[] {
    if (!this.storage) return [];
    const slots = ['auto', '1', '2', '3'];
    return slots.map((slot) => {
      const raw = this.storage!.getItem(this.key(slot));
      if (!raw) return { slot, savedAt: 0, chapter: 0, chapterTitle: '', money: 0, playtime: 0 };
      const result = this.validate(raw);
      if (!result.ok || !result.save) {
        return { slot, savedAt: 0, chapter: 0, chapterTitle: 'Corrupt save', money: 0, playtime: 0, corrupt: true };
      }
      return {
        slot,
        savedAt: result.save.updatedAt,
        chapter: result.save.chapter,
        chapterTitle: result.save.chapterTitle,
        money: result.save.economy.money,
        playtime: result.save.playtime,
      };
    });
  }

  hasAny(): boolean {
    return this.list().some((s) => s.savedAt > 0);
  }

  latestSlot(): string | null {
    const withData = this.list().filter((s) => s.savedAt > 0);
    if (withData.length === 0) return null;
    withData.sort((a, b) => b.savedAt - a.savedAt);
    return withData[0].slot;
  }

  delete(slot: string): void {
    this.storage?.removeItem(this.key(slot));
    this.storage?.removeItem(`${BACKUP_PREFIX}${slot}`);
  }
}
