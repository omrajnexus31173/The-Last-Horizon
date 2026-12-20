/**
 * WORLD MEMORY — the defining persistence layer of ECLIPSE.
 *
 * Only *meaningful* decisions are recorded (story choices, faction-altering
 * acts, property changes, discoveries, relationship shifts). Ambient noise
 * (every pedestrian bumped) is deliberately not stored so saves stay small and
 * consequences stay legible.
 */
import type { FactionId } from './Factions';

export type MemoryValue = string | number | boolean;

export interface MemoryEvent {
  /** Stable id — recording the same id twice is a no-op. */
  id: string;
  category: 'story' | 'choice' | 'faction' | 'relationship' | 'property' | 'discovery' | 'crime' | 'business';
  summary: string;
  value?: MemoryValue;
  chapter?: number;
  /** In-game day/hour for the journal timeline. */
  day: number;
  hour: number;
  timestamp: number;
}

export interface WorldMemoryState {
  events: MemoryEvent[];
  flags: Record<string, MemoryValue>;
  /** NPC id → -100..100 */
  relations: Record<string, number>;
  /** Faction id → -100..100 */
  factionRep: Record<string, number>;
  /** District heat (0..100) — how watched the player is. */
  districtHeat: Record<string, number>;
  endingsSeen: string[];
}

export const createMemoryState = (): WorldMemoryState => ({
  events: [],
  flags: {},
  relations: {},
  factionRep: {},
  districtHeat: {},
  endingsSeen: [],
});

const MAX_EVENTS = 400;

export class WorldMemory {
  state: WorldMemoryState = createMemoryState();
  private listeners: ((event: MemoryEvent) => void)[] = [];

  onChange(fn: (event: MemoryEvent) => void): void {
    this.listeners.push(fn);
  }

  /** Returns true if the event was new (used for rewards / notifications). */
  record(
    id: string,
    category: MemoryEvent['category'],
    summary: string,
    opts: { value?: MemoryValue; chapter?: number; day?: number; hour?: number } = {},
  ): boolean {
    if (this.has(id)) return false;
    const event: MemoryEvent = {
      id,
      category,
      summary,
      value: opts.value,
      chapter: opts.chapter,
      day: Math.floor(opts.day ?? 1),
      hour: Math.floor(opts.hour ?? 0),
      timestamp: Date.now(),
    };
    this.state.events.push(event);
    if (this.state.events.length > MAX_EVENTS) this.state.events.shift();
    for (const fn of this.listeners) fn(event);
    return true;
  }

  has(id: string): boolean {
    return this.state.events.some((e) => e.id === id);
  }

  find(id: string): MemoryEvent | undefined {
    return this.state.events.find((e) => e.id === id);
  }

  setFlag(key: string, value: MemoryValue): void {
    this.state.flags[key] = value;
  }

  flag(key: string, fallback: MemoryValue = false): MemoryValue {
    return this.state.flags[key] ?? fallback;
  }

  adjustRelation(npcId: string, delta: number): number {
    const next = clampRelation((this.state.relations[npcId] ?? 0) + delta);
    this.state.relations[npcId] = next;
    return next;
  }

  relation(npcId: string): number {
    return this.state.relations[npcId] ?? 0;
  }

  adjustFaction(faction: FactionId, delta: number): number {
    const next = clampRelation((this.state.factionRep[faction] ?? 0) + delta);
    this.state.factionRep[faction] = next;
    return next;
  }

  factionRep(faction: FactionId): number {
    return this.state.factionRep[faction] ?? 0;
  }

  adjustHeat(district: string, delta: number): number {
    const next = Math.max(0, Math.min(100, (this.state.districtHeat[district] ?? 0) + delta));
    this.state.districtHeat[district] = next;
    return next;
  }

  heat(district: string): number {
    return this.state.districtHeat[district] ?? 0;
  }

  addEnding(id: string): void {
    if (!this.state.endingsSeen.includes(id)) this.state.endingsSeen.push(id);
  }

  /** Most recent events first, limited for UI. */
  recent(limit = 12): MemoryEvent[] {
    return [...this.state.events].reverse().slice(0, limit);
  }

  countCategory(category: MemoryEvent['category']): number {
    return this.state.events.filter((e) => e.category === category).length;
  }

  serialize(): WorldMemoryState {
    return JSON.parse(JSON.stringify(this.state)) as WorldMemoryState;
  }

  deserialize(data: Partial<WorldMemoryState> | null | undefined): void {
    const base = createMemoryState();
    if (!data || typeof data !== 'object') {
      this.state = base;
      return;
    }
    this.state = {
      events: Array.isArray(data.events)
        ? data.events.filter((e) => e && typeof e.id === 'string').slice(-MAX_EVENTS)
        : [],
      flags: data.flags && typeof data.flags === 'object' ? { ...base.flags, ...data.flags } : {},
      relations: data.relations && typeof data.relations === 'object' ? { ...base.relations, ...data.relations } : {},
      factionRep:
        data.factionRep && typeof data.factionRep === 'object' ? { ...base.factionRep, ...data.factionRep } : {},
      districtHeat:
        data.districtHeat && typeof data.districtHeat === 'object' ? { ...base.districtHeat, ...data.districtHeat } : {},
      endingsSeen: Array.isArray(data.endingsSeen) ? data.endingsSeen.filter((x) => typeof x === 'string') : [],
    };
  }
}

const clampRelation = (v: number): number => Math.max(-100, Math.min(100, Math.round(v)));
