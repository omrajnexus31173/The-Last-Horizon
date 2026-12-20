/**
 * Data-driven mission framework.
 *
 * A mission is a list of objectives evaluated by type. The manager never
 * touches the world directly: it emits effects and notifications that the game
 * layer applies, which keeps missions unit-testable and future mission packs
 * (side contracts, faction work) purely data.
 */
import type { FactionId } from './Factions';
import type { ItemId } from '../data/economy';

export type ObjectiveType =
  | 'reach'
  | 'talk'
  | 'examine'
  | 'vehicle_enter'
  | 'drive_to'
  | 'deliver'
  | 'choice'
  | 'wait';

export type Effect =
  | { type: 'money'; amount: number; reason: string }
  | { type: 'faction'; faction: FactionId; amount: number; reason: string }
  | { type: 'relation'; npcId: string; amount: number }
  | {
      type: 'memory';
      id: string;
      category: 'story' | 'choice' | 'faction' | 'relationship' | 'property' | 'discovery' | 'crime' | 'business';
      summary: string;
      value?: string | number | boolean;
    }
  | { type: 'flag'; key: string; value: string | number | boolean }
  | { type: 'item'; id: ItemId; count: number }
  | { type: 'takeItem'; id: ItemId; count: number }
  | { type: 'notify'; text: string; kind?: 'info' | 'success' | 'warn' | 'objective' }
  | { type: 'heat'; district: string; amount: number }
  | { type: 'chapter'; chapter: number; title: string }
  | { type: 'heal'; amount: number }
  | { type: 'mission'; id: string }
  | { type: 'buy'; item: ItemId; price: number }
  | { type: 'property'; id: string }
  | { type: 'repair'; price: number; vehicleId?: string };

export interface MissionChoice {
  id: string;
  prompt: string;
  options: {
    id: string;
    label: string;
    detail?: string;
    effects: Effect[];
  }[];
}

export interface MissionObjective {
  id: string;
  type: ObjectiveType;
  title: string;
  hint?: string;
  target?: {
    x?: number;
    z?: number;
    radius?: number;
    npcId?: string;
    interactableId?: string;
    vehicleId?: string;
  };
  duration?: number;
  timeLimit?: number;
  optional?: boolean;
  onStart?: Effect[];
  onComplete?: Effect[];
  requireItem?: ItemId;
  consumeItem?: boolean;
}

export interface MissionDef {
  id: string;
  title: string;
  chapter: number;
  chapterTitle: string;
  giver: string;
  summary: string;
  description: string;
  autoStart?: boolean;
  requires?: { mission?: string; flag?: string };
  objectives: MissionObjective[];
  choice?: MissionChoice;
  onStart?: Effect[];
  onComplete?: Effect[];
  failure?: { type: 'timer' | 'none'; seconds?: number; message: string };
  marker?: { x: number; z: number };
  markerColor?: string;
  repeatable?: boolean;
  side?: boolean;
}

export interface MissionRuntime {
  id: string;
  stage: number;
  elapsed: number;
  stageElapsed: number;
  completedObjectives: string[];
  choiceId: string | null;
  choiceOption: string | null;
  startedAt: number;
}

export interface MissionsState {
  active: MissionRuntime | null;
  completed: string[];
  failed: string[];
  started: string[];
  optional: string[];
  choices: Record<string, string>;
}

export const createMissionsState = (): MissionsState => ({
  active: null,
  completed: [],
  failed: [],
  started: [],
  optional: [],
  choices: {},
});

export interface MissionWorldSnapshot {
  playerX: number;
  playerZ: number;
  inVehicle: boolean;
  vehicleId: string | null;
  hasItem: ((id: ItemId) => boolean) | null;
  time: number;
}

export interface MissionCallbacks {
  onEffects?: (effects: Effect[], source: string) => void;
  onObjective?: (mission: MissionDef, objective: MissionObjective, index: number) => void;
  onStarted?: (mission: MissionDef) => void;
  onCompleted?: (mission: MissionDef) => void;
  onFailed?: (mission: MissionDef, reason: string) => void;
  onChoice?: (mission: MissionDef, choice: MissionChoice) => void;
  onChanged?: () => void;
}

export class MissionManager {
  readonly defs = new Map<string, MissionDef>();
  state: MissionsState = createMissionsState();
  callbacks: MissionCallbacks = {};
  private choicePending = false;

  constructor(defs: MissionDef[]) {
    for (const def of defs) this.defs.set(def.id, def);
  }

  get activeDef(): MissionDef | null {
    return this.state.active ? this.defs.get(this.state.active.id) ?? null : null;
  }

  get activeRuntime(): MissionRuntime | null {
    return this.state.active;
  }

  get currentObjective(): MissionObjective | null {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return null;
    return def.objectives[rt.stage] ?? null;
  }

  get isChoicePending(): boolean {
    return this.choicePending;
  }

  isCompleted(id: string): boolean {
    return this.state.completed.includes(id);
  }

  isAvailable(def: MissionDef): boolean {
    if (this.state.active) return false;
    if (this.isCompleted(def.id) && !def.repeatable) return false;
    if (def.requires?.mission && !this.isCompleted(def.requires.mission)) return false;
    return true;
  }

  /** Missions whose start marker should appear on the map right now. */
  availableMissions(): MissionDef[] {
    return [...this.defs.values()].filter((d) => this.isAvailable(d));
  }

  start(id: string): boolean {
    const def = this.defs.get(id);
    if (!def) return false;
    if (this.state.active) {
      if (this.state.active.id === id) return false;
      return false;
    }
    if (this.isCompleted(id) && !def.repeatable) return false;
    const runtime: MissionRuntime = {
      id,
      stage: 0,
      elapsed: 0,
      stageElapsed: 0,
      completedObjectives: [],
      choiceId: null,
      choiceOption: null,
      startedAt: Date.now(),
    };
    this.state.active = runtime;
    this.choicePending = false;
    if (!this.state.started.includes(id)) this.state.started.push(id);
    this.callbacks.onStarted?.(def);
    this.callbacks.onEffects?.(
      [
        { type: 'notify', text: `NEW MISSION — ${def.title}`, kind: 'objective' },
        ...(def.onStart ?? []),
      ],
      `mission:${id}:start`,
    );
    this.triggerObjectiveStart();
    this.callbacks.onChanged?.();
    return true;
  }

  private triggerObjectiveStart(): void {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return;
    const objective = def.objectives[rt.stage];
    if (!objective) return;
    if (objective.onStart?.length) {
      this.callbacks.onEffects?.(objective.onStart, `mission:${def.id}:objective:${objective.id}`);
    }
    this.callbacks.onObjective?.(def, objective, rt.stage);
    this.callbacks.onEffects?.([
      { type: 'notify', text: `OBJECTIVE — ${objective.title}`, kind: 'info' },
    ], `mission:${def.id}:objective-notify`);
    if (objective.type === 'choice' && def.choice) {
      this.choicePending = true;
      this.callbacks.onChoice?.(def, def.choice);
    }
  }

  update(dt: number, snapshot: MissionWorldSnapshot): void {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return;
    rt.elapsed += dt;
    rt.stageElapsed += dt;

    if (def.failure?.type === 'timer' && def.failure.seconds) {
      if (rt.elapsed >= def.failure.seconds) {
        this.fail(def.failure.message);
        return;
      }
    }

    const objective = def.objectives[rt.stage];
    if (!objective) return;
    if (objective.timeLimit && rt.stageElapsed > objective.timeLimit) {
      this.fail(`Time expired — ${objective.title}`);
      return;
    }

    if (objective.type === 'reach' || objective.type === 'drive_to' || objective.type === 'deliver') {
      const t = objective.target;
      if (t?.x === undefined || t.z === undefined) return;
      if (objective.type === 'drive_to' && !snapshot.inVehicle) return;
      if (objective.type === 'deliver' && objective.requireItem && snapshot.hasItem && !snapshot.hasItem(objective.requireItem)) {
        return;
      }
      const radius = t.radius ?? 6;
      const d = Math.hypot(snapshot.playerX - t.x, snapshot.playerZ - t.z);
      if (d <= radius) this.completeObjective();
    } else if (objective.type === 'wait') {
      if (rt.stageElapsed >= (objective.duration ?? 3)) this.completeObjective();
    }
  }

  /** External gameplay event hook (talking, examining, entering a car). */
  notify(kind: 'talk' | 'examine' | 'vehicle_enter' | 'enter_vehicle', id: string): boolean {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return false;
    const objective = def.objectives[rt.stage];
    if (!objective) return false;
    if (kind === 'talk' && objective.type === 'talk' && objective.target?.npcId === id) {
      this.completeObjective();
      return true;
    }
    if (kind === 'examine' && objective.type === 'examine' && objective.target?.interactableId === id) {
      this.completeObjective();
      return true;
    }
    if (kind === 'vehicle_enter' && objective.type === 'vehicle_enter') {
      if (!objective.target?.vehicleId || objective.target.vehicleId === id) {
        this.completeObjective();
        return true;
      }
    }
    return false;
  }

  completeObjective(optionalId?: string): void {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return;
    if (optionalId) {
      if (!this.state.optional.includes(`${def.id}:${optionalId}`)) {
        this.state.optional.push(`${def.id}:${optionalId}`);
        this.callbacks.onEffects?.([{ type: 'notify', text: 'OPTIONAL OBJECTIVE COMPLETE', kind: 'success' }], 'optional');
      }
      return;
    }
    const objective = def.objectives[rt.stage];
    if (!objective) return;
    if (!rt.completedObjectives.includes(objective.id)) rt.completedObjectives.push(objective.id);
    if (objective.onComplete?.length) {
      this.callbacks.onEffects?.(objective.onComplete, `mission:${def.id}:objective:${objective.id}`);
    }
    if (objective.consumeItem && objective.requireItem) {
      this.callbacks.onEffects?.([{ type: 'takeItem', id: objective.requireItem, count: 1 }], 'mission:consume');
    }
    this.choicePending = false;

    // Advance past optional objectives only if they were satisfied? Optional
    // steps are always skipped on the main path and listed as bonus content.
    let next = rt.stage + 1;
    while (next < def.objectives.length && def.objectives[next].optional) {
      next++;
    }
    rt.stage = next;
    rt.stageElapsed = 0;
    if (rt.stage >= def.objectives.length) {
      this.complete();
    } else {
      this.triggerObjectiveStart();
      this.callbacks.onChanged?.();
    }
  }

  /** Record the player's decision for a `choice` objective. */
  choose(optionId: string): boolean {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt || !def.choice) return false;
    const option = def.choice.options.find((o) => o.id === optionId);
    if (!option) return false;
    rt.choiceOption = optionId;
    this.state.choices[def.id] = optionId;
    this.choicePending = false;
    this.callbacks.onEffects?.(option.effects, `mission:${def.id}:choice:${optionId}`);
    const objective = def.objectives[rt.stage];
    if (objective?.type === 'choice') this.completeObjective();
    this.callbacks.onChanged?.();
    return true;
  }

  private complete(): void {
    const def = this.activeDef;
    const rt = this.state.active;
    if (!def || !rt) return;
    if (!this.state.completed.includes(def.id)) this.state.completed.push(def.id);
    this.state.active = null;
    this.choicePending = false;
    this.callbacks.onEffects?.(
      [
        { type: 'notify', text: `MISSION COMPLETE — ${def.title}`, kind: 'success' },
        ...(def.onComplete ?? []),
      ],
      `mission:${def.id}:complete`,
    );
    this.callbacks.onCompleted?.(def);
    this.callbacks.onChanged?.();
  }

  fail(reason: string): void {
    const def = this.activeDef;
    if (!def) return;
    if (!this.state.failed.includes(def.id)) this.state.failed.push(def.id);
    this.state.active = null;
    this.choicePending = false;
    this.callbacks.onEffects?.([{ type: 'notify', text: `MISSION FAILED — ${reason}`, kind: 'warn' }], 'mission:fail');
    this.callbacks.onFailed?.(def, reason);
    this.callbacks.onChanged?.();
  }

  abort(): void {
    const def = this.activeDef;
    if (!def) return;
    this.state.failed.push(def.id);
    this.state.active = null;
    this.choicePending = false;
    this.callbacks.onEffects?.([{ type: 'notify', text: `MISSION ABANDONED — ${def.title}`, kind: 'warn' }], 'mission:abort');
    this.callbacks.onChanged?.();
  }

  /** Marker for the active objective (used by HUD/minimap and the map). */
  objectiveMarker(): { x: number; z: number; title: string; kind: ObjectiveType } | null {
    const objective = this.currentObjective;
    if (!objective) return null;
    const t = objective.target;
    if (t?.x === undefined || t.z === undefined) return null;
    return { x: t.x, z: t.z, title: objective.title, kind: objective.type };
  }

  serialize(): MissionsState {
    return JSON.parse(JSON.stringify(this.state)) as MissionsState;
  }

  deserialize(data: Partial<MissionsState> | null | undefined): void {
    const base = createMissionsState();
    if (!data || typeof data !== 'object') {
      this.state = base;
      return;
    }
    const validIds = (list: unknown): string[] =>
      Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string' && this.defs.has(x)) : [];
    const active = data.active && typeof data.active.id === 'string' && this.defs.has(data.active.id)
      ? {
          id: data.active.id,
          stage: Math.max(0, Math.min(Number(data.active.stage) || 0, this.defs.get(data.active.id)!.objectives.length - 1)),
          elapsed: Number(data.active.elapsed) || 0,
          stageElapsed: Number(data.active.stageElapsed) || 0,
          completedObjectives: Array.isArray(data.active.completedObjectives) ? data.active.completedObjectives.filter((x) => typeof x === 'string') : [],
          choiceId: typeof data.active.choiceId === 'string' ? data.active.choiceId : null,
          choiceOption: typeof data.active.choiceOption === 'string' ? data.active.choiceOption : null,
          startedAt: Number(data.active.startedAt) || Date.now(),
        }
      : null;
    this.state = {
      active,
      completed: validIds(data.completed),
      failed: validIds(data.failed),
      started: validIds(data.started),
      optional: Array.isArray(data.optional) ? data.optional.filter((x) => typeof x === 'string') : [],
      choices: data.choices && typeof data.choices === 'object' ? { ...data.choices } : {},
    };
    if (active) {
      const def = this.defs.get(active.id)!;
      const objective = def.objectives[active.stage];
      if (objective) this.callbacks.onObjective?.(def, objective, active.stage);
      if (objective?.type === 'choice' && def.choice) {
        this.choicePending = true;
        this.callbacks.onChoice?.(def, def.choice);
      }
    }
    this.callbacks.onChanged?.();
  }
}
