/**
 * Headless tests for the pure simulation modules. No DOM or WebGL is touched,
 * so these run in plain Node through Vitest.
 */
import { describe, expect, it, vi } from 'vitest';

import { SaveSystem, SAVE_VERSION, type SaveGame, type SaveStorage } from '../src/systems/SaveSystem';
import { MissionManager, type MissionDef, type MissionsState } from '../src/systems/Missions';
import { DialogueSystem, type DialogueTree, type DialogueContext } from '../src/systems/Dialogue';
import { Economy } from '../src/systems/Economy';
import { PROPERTIES } from '../src/data/economy';
import { WorldMemory } from '../src/systems/WorldMemory';
import { OUTFIT_PRESETS } from '../src/entities/PlayerModel';

class MemoryStorage implements SaveStorage {
  data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

const emptyMissions = (): MissionsState => ({
  active: null,
  completed: [],
  failed: [],
  started: [],
  optional: [],
  choices: {},
});

function makeSave(overrides: Partial<SaveGame> = {}): SaveGame {
  return {
    version: SAVE_VERSION,
    slot: '',
    createdAt: 1,
    updatedAt: 2,
    playtime: 120,
    chapter: 0,
    chapterTitle: 'PROLOGUE',
    player: { x: 1, y: 0.2, z: 2, yaw: 0, pitch: 0, health: 100, stamina: 100, cameraMode: 'third' },
    outfit: { ...OUTFIT_PRESETS[0].outfit },
    world: { hour: 8.4, weather: 'clear', day: 1 },
    memory: new WorldMemory().serialize(),
    economy: new Economy().serialize(),
    missions: emptyMissions(),
    vehicles: [],
    location: { mode: 'foot', vehicleId: null },
    stats: { distanceWalked: 0, distanceDriven: 0, missionsCompleted: 0, crashes: 0, peopleMet: 0, savedAtSafehouse: 0 },
    discovered: [],
    ...overrides,
  };
}

describe('SaveSystem', () => {
  it('round-trips a save through storage', () => {
    const storage = new MemoryStorage();
    const saves = new SaveSystem(storage);
    expect(saves.save('1', makeSave()).ok).toBe(true);
    const loaded = saves.load('1');
    expect(loaded.save).not.toBeNull();
    expect(loaded.recovered).toBe(false);
    expect(loaded.save?.chapterTitle).toBe('PROLOGUE');
    expect(loaded.save?.version).toBe(SAVE_VERSION);
  });

  it('lists slots, picks the newest and deletes', () => {
    const storage = new MemoryStorage();
    const saves = new SaveSystem(storage);
    expect(saves.hasAny()).toBe(false);
    expect(saves.latestSlot()).toBeNull();
    saves.save('1', makeSave({ chapterTitle: 'ONE' }));
    const older = Date.now() - 5_000;
    const auto = makeSave({ chapterTitle: 'AUTO' });
    storage.setItem('eclipse.save.v3.auto', JSON.stringify({ ...auto, slot: 'auto', updatedAt: older }));
    const list = saves.list();
    expect(list).toHaveLength(4);
    expect(list.find((s) => s.slot === '1')?.savedAt).toBeGreaterThan(0);
    expect(saves.latestSlot()).toBe('1');
    saves.delete('1');
    expect(saves.load('1').save).toBeNull();
  });

  it('rejects an invalid payload and flags corruption in the slot list', () => {
    const storage = new MemoryStorage();
    const saves = new SaveSystem(storage);
    storage.setItem('eclipse.save.v3.2', '{"version":3}');
    const result = saves.load('2');
    expect(result.save).toBeNull();
    expect(result.error).toBeTruthy();
    expect(saves.list().find((s) => s.slot === '2')?.corrupt).toBe(true);
  });

  it('recovers from the backup when the primary slot is corrupt', () => {
    const storage = new MemoryStorage();
    const saves = new SaveSystem(storage);
    saves.save('1', makeSave({ chapterTitle: 'GOOD' }));
    storage.setItem('eclipse.save.backup.1', storage.getItem('eclipse.save.v3.1')!);
    storage.setItem('eclipse.save.v3.1', 'not json at all');
    const result = saves.load('1');
    expect(result.recovered).toBe(true);
    expect(result.save?.chapterTitle).toBe('GOOD');
  });

  it('reports unavailable storage instead of throwing', () => {
    const saves = new SaveSystem(null);
    expect(saves.available).toBe(false);
    expect(saves.save('1', makeSave())).toEqual({ ok: false, error: 'Storage unavailable' });
    expect(saves.list()).toEqual([]);
    expect(saves.hasAny()).toBe(false);
  });
});

const missionFixture = (): MissionDef[] => [
  {
    id: 'test-chain',
    title: 'Test Chain',
    chapter: 1,
    chapterTitle: 'CHAPTER ONE',
    giver: 'tester',
    summary: 'A three-step test mission.',
    description: 'Walk, talk, decide.',
    objectives: [
      { id: 'o1', title: 'Reach the corner', type: 'reach', target: { x: 10, z: 10, radius: 4 } },
      { id: 'o2', title: 'Talk to Maya', type: 'talk', target: { npcId: 'maya' } },
      { id: 'o3', title: 'Make the call', type: 'choice' },
    ],
    choice: {
      id: 'decision',
      prompt: 'Which way?',
      options: [
        { id: 'honest', label: 'Tell the truth', effects: [{ type: 'money', amount: 120, reason: 'Test payout' }] },
        { id: 'quiet', label: 'Say nothing', effects: [{ type: 'money', amount: -40, reason: 'Test cost' }] },
      ],
    },
    onComplete: [{ type: 'money', amount: 300, reason: 'Contract complete' }],
    marker: { x: 10, z: 10 },
  },
  {
    id: 'test-timed',
    title: 'Test Timed',
    chapter: 1,
    chapterTitle: 'CHAPTER ONE',
    giver: 'tester',
    summary: 'Fails on a timer.',
    description: 'Timer failure coverage.',
    objectives: [{ id: 'wait', title: 'Survive', type: 'wait', duration: 30, timeLimit: 5 }],
  },
];

describe('MissionManager', () => {
  it('runs a mission through reach → talk → choice → complete', () => {
    const missions = new MissionManager(missionFixture());
    const effects: string[] = [];
    const completed = vi.fn();
    missions.callbacks = {
      onEffects: (list) => effects.push(...list.map((e) => e.type)),
      onCompleted: completed,
      onChoice: vi.fn(),
    };

    expect(missions.start('test-chain')).toBe(true);
    expect(missions.currentObjective?.id).toBe('o1');
    expect(missions.isAvailable(missions.defs.get('test-chain')!)).toBe(false);

    const snapshot = {
      playerX: 11,
      playerZ: 9,
      inVehicle: false,
      vehicleId: null,
      hasItem: () => false,
      time: 0,
    };
    missions.update(0.1, snapshot);
    expect(missions.currentObjective?.id).toBe('o2');

    expect(missions.notify('talk', 'maya')).toBe(true);
    expect(missions.currentObjective?.id).toBe('o3');
    expect(missions.isChoicePending).toBe(true);

    expect(missions.choose('honest')).toBe(true);
    expect(missions.isCompleted('test-chain')).toBe(true);
    expect(completed).toHaveBeenCalledTimes(1);
    expect(effects).toContain('money');
    expect(effects).toContain('notify');
  });

  it('refuses to start a second mission while one is active', () => {
    const missions = new MissionManager(missionFixture());
    missions.start('test-chain');
    expect(missions.start('test-timed')).toBe(false);
    expect(missions.activeDef?.id).toBe('test-chain');
  });

  it('fails a mission when the objective timer expires', () => {
    const missions = new MissionManager(missionFixture());
    const onFailed = vi.fn();
    missions.callbacks = { onFailed };
    missions.start('test-timed');
    missions.update(6, { playerX: 0, playerZ: 0, inVehicle: false, vehicleId: null, hasItem: null, time: 6 });
    expect(onFailed).toHaveBeenCalled();
    expect(missions.state.failed).toContain('test-timed');
    expect(missions.activeDef).toBeNull();
  });

  it('round-trips an active runtime through serialize/deserialize', () => {
    const missions = new MissionManager(missionFixture());
    missions.start('test-chain');
    missions.update(1, { playerX: 10, playerZ: 10, inVehicle: false, vehicleId: null, hasItem: null, time: 1 });
    const state = missions.serialize();
    expect(state.active?.stage).toBe(1);

    const restored = new MissionManager(missionFixture());
    restored.deserialize(state);
    expect(restored.activeRuntime?.stage).toBe(1);
    expect(restored.currentObjective?.id).toBe('o2');
  });

  it('drops unknown mission ids when loading a save', () => {
    const missions = new MissionManager(missionFixture());
    missions.deserialize({
      active: { id: 'nope', stage: 0, elapsed: 0, stageElapsed: 0, completedObjectives: [], choiceId: null, choiceOption: null, startedAt: 0 },
      completed: ['nope', 'test-chain'],
      failed: [],
      started: [],
      optional: [],
      choices: {},
    });
    expect(missions.activeDef).toBeNull();
    expect(missions.state.completed).toEqual(['test-chain']);
  });
});

const dialogueTree = (): DialogueTree => ({
  npcId: 'tester',
  speaker: 'Tester',
  start: 'root',
  nodes: {
    root: {
      id: 'root',
      lines: [{ speaker: 'Tester', text: 'First line.' }, { speaker: 'Maya', text: 'Second line.' }],
      options: [
        { text: 'Ask about the relay', next: 'relay' },
        { text: 'Leave', once: true },
        { text: 'Secret option', next: 'relay', condition: { flag: 'secret' } },
      ],
    },
    relay: {
      id: 'relay',
      lines: [{ speaker: 'Tester', text: 'The relay is warm.' }],
      options: [{ text: 'End', effects: [{ type: 'flag', key: 'askedRelay', value: true }] }],
    },
  },
});

function context(flags: Record<string, boolean> = {}): DialogueContext {
  const used = new Set<string>();
  return {
    hasFlag: (flag) => flags[flag] === true,
    missionComplete: () => false,
    missionStarted: () => false,
    relation: () => 0,
    chapter: 0,
    usedOnce: (key) => used.has(key),
    markOnce: (key) => used.add(key),
  };
}

describe('DialogueSystem', () => {
  it('pages lines then exposes condition-filtered options', () => {
    const dialogue = new DialogueSystem([dialogueTree()], context());
    const onShow = vi.fn();
    dialogue.callbacks = { onShow };
    expect(dialogue.open('tester')).toBe(true);
    expect(dialogue.active?.lineIndex).toBe(0);
    dialogue.advance();
    expect(dialogue.active?.lineIndex).toBe(1);
    expect(onShow).toHaveBeenCalledTimes(2);
    const labels = dialogue.options().map((o) => o.option.text);
    expect(labels).toEqual(['Ask about the relay', 'Leave']);
  });

  it('reveals flag-gated options and applies effects', () => {
    const flags: Record<string, boolean> = { secret: true };
    const dialogue = new DialogueSystem([dialogueTree()], context(flags));
    const onEffect = vi.fn();
    dialogue.callbacks = { onEffect };
    dialogue.open('tester');
    expect(dialogue.options()).toHaveLength(3);
    dialogue.choose(2);
    expect(dialogue.active?.nodeId).toBe('relay');
    dialogue.choose(0);
    expect(onEffect).toHaveBeenCalledWith([{ type: 'flag', key: 'askedRelay', value: true }], expect.any(String));
    expect(dialogue.isOpen()).toBe(false);
  });

  it('hides one-time options after they are used and closes cleanly', () => {
    const ctx = context();
    const dialogue = new DialogueSystem([dialogueTree()], ctx);
    const onEnd = vi.fn();
    dialogue.callbacks = { onEnd };
    dialogue.open('tester');
    dialogue.advance();
    dialogue.choose(1);
    expect(dialogue.isOpen()).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);

    dialogue.open('tester');
    dialogue.advance();
    expect(dialogue.options().map((o) => o.option.text)).toEqual(['Ask about the relay']);
  });

  it('returns false for unknown speakers', () => {
    const dialogue = new DialogueSystem([dialogueTree()], context());
    expect(dialogue.open('nobody')).toBe(false);
    expect(dialogue.advance()).toBe(false);
  });
});

describe('Economy', () => {
  it('never spends below zero and records the ledger', () => {
    const economy = new Economy();
    economy.deserialize({ ...economy.serialize(), money: 100, ledger: [], inventory: [], properties: [], businesses: [] });
    expect(economy.spend(150, 'Too expensive')).toBe(false);
    expect(economy.money).toBe(100);
    expect(economy.spend(40, 'Coffee')).toBe(true);
    expect(economy.money).toBe(60);
    expect(economy.state.ledger.at(-1)?.description).toBe('Coffee');
  });

  it('buys a property once and pays daily business income', () => {
    const economy = new Economy();
    economy.deserialize({
      money: 50_000,
      ledger: [],
      inventory: [],
      properties: ['safehouse'],
      businesses: [],
    });
    economy.currentDay = 1;
    const business = Object.values(PROPERTIES).find((p) => p.kind === 'business');
    expect(business).toBeTruthy();
    if (!business) return;
    expect(economy.buyProperty(business.id)).toBe(true);
    expect(economy.ownsProperty(business.id)).toBe(true);
    expect(economy.buyProperty(business.id)).toBe(false);
    const payout = economy.tickDailyIncome(2);
    expect(payout.total).toBeGreaterThan(0);
    expect(economy.tickDailyIncome(2).total).toBe(0);
  });

  it('cap-stacks inventory and respects item counts', () => {
    const economy = new Economy();
    economy.addItem('medkit', 5);
    expect(economy.hasItem('medkit', 1)).toBe(true);
    expect(economy.removeItem('medkit', 99)).toBe(false);
  });
});

describe('WorldMemory', () => {
  it('deduplicates events and clamps faction reputation', () => {
    const memory = new WorldMemory();
    expect(memory.record('e1', 'discovery', 'Found the plaza.')).toBe(true);
    expect(memory.record('e1', 'discovery', 'Found the plaza again.')).toBe(false);
    memory.adjustFaction('outlanders', 999);
    expect(memory.factionRep('outlanders')).toBe(100);
    memory.adjustFaction('outlanders', -500);
    expect(memory.factionRep('outlanders')).toBe(-100);
    expect(memory.has('e1')).toBe(true);
    expect(memory.countCategory('discovery')).toBe(1);
    expect(memory.recent(1)).toHaveLength(1);
  });

  it('caps the event log and survives malformed saves', () => {
    const memory = new WorldMemory();
    for (let i = 0; i < 450; i++) memory.record(`evt-${i}`, 'story', `Event ${i}`);
    expect(memory.state.events.length).toBeLessThanOrEqual(400);
    memory.deserialize({ events: 'nope' } as unknown as Parameters<WorldMemory['deserialize']>[0]);
    expect(memory.state.events).toEqual([]);
    expect(memory.state.flags).toEqual({});
  });
});
