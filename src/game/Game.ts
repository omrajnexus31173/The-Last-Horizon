/**
 * ECLIPSE: THE LAST HORIZON — browser edition.
 * Game orchestrator: owns the renderer, simulation systems, input routing,
 * mission/dialogue integration, save lifecycle and the menu/game state machine.
 */
import {
  ACESFilmicToneMapping,
  Color,
  Group,
  Mesh,
  MeshBasicMaterial,
  PMREMGenerator,
  Scene,
  SRGBColorSpace,
  SpotLight,
  Vector3,
  WebGLRenderer,
  CylinderGeometry,
  RingGeometry,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

import { Settings, type CameraMode } from '../core/Settings';
import { Input } from '../core/Input';
import { clamp } from '../core/Utils';
import { World } from '../world/World';
import { Traffic } from '../world/Traffic';
import { Pedestrians } from '../world/Pedestrians';
import type { Environment, WeatherType } from '../world/Environment';
import { Player } from '../entities/Player';
import { CameraRig } from '../entities/CameraRig';
import { Vehicle } from '../entities/Vehicle';
import { specFor } from '../data/vehicles';
import { INTERIOR_ORIGIN } from '../world/Interior';
import { CHARACTERS, CHARACTERS_BY_ID } from '../data/characters';
import { DIALOGUES } from '../data/dialogues';
import { MISSIONS } from '../data/missions';
import { InteractionSystem } from '../systems/Interaction';
import { DialogueSystem, type DialogueNode } from '../systems/Dialogue';
import { MissionManager, type Effect } from '../systems/Missions';
import { WorldMemory } from '../systems/WorldMemory';
import { Economy } from '../systems/Economy';
import { SaveSystem, SAVE_VERSION, type SaveGame, type VehicleSave } from '../systems/SaveSystem';
import { AudioSystem } from '../audio/AudioSystem';
import { UIRoot } from '../ui/UIRoot';
import type { GameStats, GameUIHost, NotificationKind } from '../ui/types';
import type { Outfit } from '../entities/PlayerModel';
import { DEFAULT_OUTFIT, OUTFIT_PRESETS } from '../entities/PlayerModel';
import { ITEMS, PROPERTIES, type ItemId } from '../data/economy';
import { formatClock, formatMoney } from '../core/Utils';

type Mode = 'boot' | 'menu' | 'playing' | 'paused';

const frame = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => resolve()));

export class Game implements GameUIHost {
  readonly settings = new Settings();
  readonly audio = new AudioSystem();
  readonly saveSystem = new SaveSystem();
  readonly memory = new WorldMemory();
  readonly economy = new Economy();
  readonly interaction = new InteractionSystem();
  readonly stats: GameStats = {
    distanceWalked: 0,
    distanceDriven: 0,
    missionsCompleted: 0,
    crashes: 0,
    peopleMet: 0,
    savedAtSafehouse: 0,
    crashesThisSession: 0,
  };
  playtime = 0;
  day = 1;
  chapter = 0;
  chapterTitle = 'PROLOGUE — FIVE YEARS MISSING';
  outfit: Outfit = { ...DEFAULT_OUTFIT };
  waypoint: { x: number; z: number } | null = null;

  private renderer!: WebGLRenderer;
  private scene = new Scene();
  private rig!: CameraRig;
  private input!: Input;
  world!: World;
  private traffic!: Traffic;
  private pedestrians!: Pedestrians;
  player!: Player;
  private fleet: Vehicle[] = [];
  private currentVehicleRef: Vehicle | null = null;
  missions!: MissionManager;
  private dialogue!: DialogueSystem;
  private ui!: UIRoot;
  private mode: Mode = 'boot';
  private lastFrame = 0;
  private elapsed = 0;
  private lastHour = 8.4;
  private menuAngle = 0.8;
  private autosaveTimer = 0;
  private selectedVehicleLook = 0;
  private crouchToggle = false;
  private inInterior = false;
  private interiorReturn = { x: 200, z: 168, yaw: Math.PI };
  private flashlight!: SpotLight;
  private flashlightOn = false;
  private headlight!: SpotLight;
  private waypointBeacon!: Group;
  private discovered = new Set<string>();
  private lowFpsWarned = false;
  private fpsSamples: number[] = [];
  private saveCreatedAt = Date.now();
  private vehicleInteractables: { id: string; vehicle: Vehicle }[] = [];
  private stalledHelped = false;
  private hudHintTimer = 8;
  private lastPlayerHealth = 100;
  private lootDefs = new Map<string, { money?: number; item?: ItemId; label: string; summary: string }>();
  private initialised = false;
  private suppressAutosave = false;

  constructor(private readonly canvas: HTMLCanvasElement) {}

  // ======================= Boot =======================
  async boot(): Promise<void> {
    this.settings.load();
    this.audio.setVolumes({ ...this.settings.data.audio });
    this.loading('Preparing renderer', 0.06);
    await frame();

    try {
      this.setupRenderer();
    } catch (err) {
      this.showFatal(
        err instanceof Error
          ? `${err.message}. WebGL 2 is required for this build.`
          : 'WebGL 2 could not be initialised. Enable hardware acceleration and reload.',
      );
      return;
    }

    this.rig = new CameraRig(this.settings);
    this.rig.applyFov(window.innerWidth / Math.max(1, window.innerHeight));
    this.input = new Input(this.settings, this.canvas);
    this.input.attach();

    this.memory.deserialize(null);
    this.economy.deserialize(null);

    this.loading('Building Harborline district', 0.22);
    await frame();
    this.world = new World(this.renderer, this.scene, this.settings.data.graphics.quality);
    this.traffic = new Traffic(this.world.layout, this.settings.data.graphics.quality);
    this.pedestrians = new Pedestrians(this.world.layout);
    this.scene.add(this.traffic.group, this.pedestrians.group);

    this.loading('Wiring gameplay systems', 0.62);
    await frame();
    this.player = new Player(this.outfit);
    this.scene.add(this.player.root);
    this.player.onFootstep = (intensity) => this.audio.footstep(intensity);
    this.player.onLand = (impact) => this.audio.land(impact);
    this.player.onJump = () => undefined;
    this.player.onSwim = () => this.audio.footstep(0.4);
    this.createVehicles();
    this.createLightingHelpers();
    this.createWaypointBeacon();
    this.setupMissions();
    this.setupDialogue();
    this.setupWorldInteractions();

    this.loading('Establishing ORION link', 0.82);
    await frame();
    this.ui = new UIRoot(this, this.world.layout);
    this.bindUiGlobals();

    this.loading('Calibrating audio', 0.94);
    await frame();
    this.applySettings();
    this.player.reset(this.world.layout.spawn.x, this.world.layout.spawn.z, Math.PI, this.world.collision);
    this.player.model.setVisible(false);
    this.enterMenuMode();
    this.ui.finishLoading();
    this.ui.showMainMenu();
    this.loading('Ready', 1);

    this.initialised = true;
    this.lastFrame = performance.now();
    requestAnimationFrame(this.loop);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.mode === 'playing') this.pause();
    });
  }

  private setupRenderer(): void {
    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: this.settings.data.graphics.quality !== 'low',
      powerPreference: 'high-performance',
      stencil: false,
    });
    if (!this.renderer.capabilities.isWebGL2) {
      throw new Error('WebGL 2 context unavailable');
    }
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = this.settings.data.graphics.shadows;
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.scene.background = new Color(0x101820);

    // Neutral studio environment for metal / glass reflections.
    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const envMap = pmrem.fromScene(room, 0.04).texture;
    this.scene.environment = envMap;
    this.scene.environmentIntensity = 0.35;
    room.dispose();
    pmrem.dispose();

    window.addEventListener('resize', () => this.onResize());
  }

  private onResize(): void {
    if (!this.renderer || !this.rig) return;
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.rig.applyFov(window.innerWidth / Math.max(1, window.innerHeight));
  }

  private loading(status: string, progress: number): void {
    const fill = document.getElementById('loading-fill');
    const label = document.getElementById('loading-status');
    if (fill) fill.style.width = `${Math.round(clamp(progress, 0, 1) * 100)}%`;
    if (label) label.textContent = status;
  }

  private showFatal(message: string): void {
    const overlay = document.getElementById('error-overlay');
    const text = document.getElementById('error-message');
    const loadingEl = document.getElementById('loading');
    if (text) text.textContent = message;
    overlay?.classList.remove('hidden');
    loadingEl?.classList.add('hidden');
  }

  // ======================= Setup helpers =======================
  private createVehicles(): void {
    const colors: Record<string, string> = {
      veh_kestrel: '#8c1f22',
      veh_sedan: '#4b5057',
      veh_van: '#b6b2a6',
      veh_sport: '#232a2f',
      veh_sedan2: '#394c5c',
    };
    for (const spawn of this.world.layout.vehicleSpawns) {
      const spec = specFor(spawn.model);
      const vehicle = new Vehicle(spec, spawn.id, spawn.x, spawn.z, spawn.heading, colors[spawn.id] ?? spec.colors[0]);
      vehicle.position.y = this.world.collision.groundHeight(spawn.x, spawn.z, 2, 2);
      this.fleet.push(vehicle);
      this.scene.add(vehicle.root);
      vehicle.onCollision = (impact, x, z) => {
        if (impact < 4) return;
        this.stats.crashes++;
        this.stats.crashesThisSession++;
        this.rig.addTrauma(clamp(impact / 26, 0.1, 0.85));
        this.audio.vehicleImpact(impact);
        if (impact > 16) this.ui?.hud.flashDamage(0.25);
        void x;
        void z;
      };

      this.interaction.register({
        id: `vehicle-${vehicle.instanceId}`,
        kind: 'vehicle',
        label: () => (vehicle.isWrecked ? `Inspect wrecked ${vehicle.spec.name}` : `Enter ${vehicle.spec.name}`),
        x: spawn.x,
        y: 0.6,
        z: spawn.z,
        radius: 4.2,
        aimY: 0.9,
        enabled: () => this.mode === 'playing' && !this.inInterior && this.currentVehicleRef === null,
        onInteract: () => this.enterVehicle(vehicle),
      });
      this.vehicleInteractables.push({ id: `vehicle-${vehicle.instanceId}`, vehicle });
    }

    // A stalled car for the roadside encounter.
    const stalled = new Vehicle(specFor('meridian-s'), 'veh_stalled', 78.5, 114, 0.2, '#5d6268');
    stalled.condition = 12;
    stalled.position.y = this.world.collision.groundHeight(78.5, 114, 2, 2);
    this.scene.add(stalled.root);
  }

  private createLightingHelpers(): void {
    this.flashlight = new SpotLight(0xfff2d8, 0, 26, 0.42, 0.35, 1.4);
    this.flashlight.position.set(0, 0, 0);
    this.flashlight.target.position.set(0, 0, -1);
    this.scene.add(this.flashlight, this.flashlight.target);

    this.headlight = new SpotLight(0xe8f1ff, 0, 70, 0.55, 0.4, 1.2);
    this.headlight.target.position.set(0, 0, 1);
    this.scene.add(this.headlight, this.headlight.target);
  }

  private createWaypointBeacon(): void {
    this.waypointBeacon = new Group();
    const beamMat = new MeshBasicMaterial({ color: 0xe8d9b8, transparent: true, opacity: 0.16, depthWrite: false });
    const beam = new Mesh(new CylinderGeometry(0.5, 0.9, 26, 10, 1, true), beamMat);
    beam.position.y = 13;
    const ringMat = new MeshBasicMaterial({ color: 0xe8d9b8, transparent: true, opacity: 0.5, depthWrite: false });
    const ring = new Mesh(new RingGeometry(2.2, 2.7, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.25;
    this.waypointBeacon.add(beam, ring);
    this.waypointBeacon.visible = false;
    this.scene.add(this.waypointBeacon);
  }

  private setupMissions(): void {
    this.missions = new MissionManager(MISSIONS);
    this.missions.callbacks = {
      onEffects: (effects, source) => this.applyEffects(effects, source),
      onObjective: (_def, objective) => {
        this.ui?.hud.setKeysHintVisible(false);
        this.autosave('Objective updated');
        void objective;
      },
      onStarted: (def) => {
        this.notify(`Mission started — ${def.title}`, 'objective');
        this.audio.uiConfirm();
      },
      onCompleted: (def) => {
        this.stats.missionsCompleted++;
        this.audio.missionComplete();
        this.autosave('Mission complete');
        // The prologue flows straight into Chapter 1 once the dust settles.
        if (def.id === 'five-years-missing' && !this.missions.isCompleted('the-return')) {
          window.setTimeout(() => {
            if (this.mode === 'playing' || this.mode === 'paused') this.missions.start('the-return');
          }, 2600);
        }
      },
      onFailed: (def) => {
        this.notify(`Mission failed — ${def.title}`, 'warn', 6);
      },
      onChoice: (def, choice) => {
        if (!this.ui) return;
        this.input.exitPointerLock();
        this.ui.showChoice(
          'DECISION',
          choice.prompt,
          choice.options.map((o) => ({ label: o.label, detail: o.detail })),
          (index) => {
            const option = choice.options[index];
            if (!option) return;
            this.missions.choose(option.id);
            this.audio.uiConfirm();
            if (this.mode === 'playing') this.input.requestPointerLock();
          },
        );
        void def;
      },
      onChanged: () => this.refreshMissionCache(),
    };
  }

  private setupDialogue(): void {
    this.dialogue = new DialogueSystem(DIALOGUES, {
      hasFlag: (flag) => this.memory.flag(flag) === true,
      missionComplete: (id) => this.missions.isCompleted(id),
      missionStarted: (id) => this.missions.state.started.includes(id),
      relation: (id) => this.memory.relation(id),
      chapter: this.chapter,
      usedOnce: (key) => this.memory.flag(`once:${key}`) === true,
      markOnce: (key) => this.memory.setFlag(`once:${key}`, true),
    });
    this.dialogue.callbacks = {
      onShow: (state, node) => this.renderDialogue(state, node),
      onEffect: (effects, source) => this.applyEffects(effects, source),
      onEnd: () => {
        this.ui.dialogue.hide();
        if (this.mode === 'playing') this.input.requestPointerLock();
      },
    };
  }

  private setupWorldInteractions(): void {
    const L = this.world.layout;
    const landmarks = this.world.landmarks.anchors;

    // Characters.
    for (const def of CHARACTERS) {
      this.interaction.register({
        id: `npc-${def.id}`,
        kind: 'talk',
        label: `Talk to ${def.name}`,
        x: def.x,
        y: 0.2,
        z: def.z,
        radius: 3.4,
        aimY: 1.6,
        enabled: () => this.mode === 'playing' && !this.inInterior,
        onInteract: () => this.openDialogue(def.id),
      });
    }

    // Safehouse and interior.
    this.interaction.register({
      id: 'safehouse-door',
      kind: 'door',
      label: 'Enter the safehouse',
      x: L.interiorDoor.x,
      y: 0.2,
      z: L.interiorDoor.z,
      radius: 3.0,
      aimY: 1.5,
      enabled: () => !this.inInterior,
      onInteract: () => this.enterInterior(),
    });
    this.interaction.register({
      id: 'interior-exit',
      kind: 'door',
      label: 'Leave the safehouse',
      x: INTERIOR_ORIGIN.x + 0.2,
      y: INTERIOR_ORIGIN.y + 0.2,
      z: INTERIOR_ORIGIN.z + 3.5,
      radius: 2.6,
      aimY: INTERIOR_ORIGIN.y + 1.5,
      enabled: () => this.inInterior,
      onInteract: () => this.exitInterior(),
    });
    const bed = this.world.interior.anchors.bed;
    this.interaction.register({
      id: 'interior-bed',
      kind: 'save',
      label: 'Sleep and save',
      x: bed.x,
      y: INTERIOR_ORIGIN.y + 0.2,
      z: bed.z,
      radius: 2.4,
      aimY: INTERIOR_ORIGIN.y + 1.1,
      enabled: () => this.inInterior,
      onInteract: () => this.saveAtBed(),
    });
    const wardrobe = this.world.interior.anchors.wardrobe;
    this.interaction.register({
      id: 'interior-wardrobe',
      kind: 'use',
      label: 'Open wardrobe',
      x: wardrobe.x,
      y: INTERIOR_ORIGIN.y + 0.2,
      z: wardrobe.z,
      radius: 2.2,
      aimY: INTERIOR_ORIGIN.y + 1.2,
      enabled: () => this.inInterior,
      onInteract: () => this.openWardrobe(),
    });
    const terminal = this.world.interior.anchors.terminal;
    this.interaction.register({
      id: 'interior-terminal',
      kind: 'use',
      label: 'Review the case file',
      x: terminal.x,
      y: INTERIOR_ORIGIN.y + 0.2,
      z: terminal.z,
      radius: 2.3,
      aimY: INTERIOR_ORIGIN.y + 1.2,
      enabled: () => this.inInterior,
      onInteract: () => this.openTerminal(),
    });

    // Landmark interactions.
    this.interaction.register({
      id: 'memorial-plaque',
      kind: 'examine',
      label: 'Read the Blackout memorial',
      x: landmarks.memorial.x,
      y: 0.2,
      z: landmarks.memorial.z,
      radius: 3.6,
      aimY: 2.0,
      onInteract: () => {
        this.notify('MEMORIAL — 11 November 2042. "The lights went out at 04:12. Aurelia has not agreed on what happened since."', 'info', 8);
        if (this.memory.record('discovery:memorial', 'discovery', 'Read the Blackout memorial in Central Plaza.')) {
          this.audio.pickup();
        }
        this.missions.notify('examine', 'memorial-plaque');
      },
    });
    this.interaction.register({
      id: 'relay-shed-door',
      kind: 'door',
      label: 'Open the relay shed',
      x: -186,
      y: 0.2,
      z: -202.2,
      radius: 3.4,
      aimY: 1.5,
      onInteract: () => {
        this.audio.door();
        this.memory.setFlag('relayShedOpen', true);
        this.notify('The shed door groans open. Inside, the console is still warm.', 'info', 5);
        this.missions.notify('examine', 'relay-shed-door');
      },
    });
    this.interaction.register({
      id: 'relay-console',
      kind: 'examine',
      label: 'Read the relay console',
      x: -181.4,
      y: 0.2,
      z: -206,
      radius: 3.2,
      aimY: 1.3,
      onInteract: () => {
        if (!this.memory.flag('relayShedOpen')) {
          this.notify('The console is inside the shed. Open the shed door first.', 'warn');
          return;
        }
        this.notify('ORION LOG: 04:12 heartbeat repeated 1,826 days. Origin: an internal schedule, not an outside signal.', 'info', 8);
        this.audio.pickup();
        this.missions.notify('examine', 'relay-console');
      },
    });
    for (const node of this.world.relayNodes) {
      this.interaction.register({
        id: node.id,
        kind: 'examine',
        label: 'Scan relay cabinet',
        x: node.x,
        y: 0.2,
        z: node.z,
        radius: 3.0,
        aimY: 1.3,
        onInteract: () => {
          this.notify('RELAY SCAN: a maintenance heartbeat is broadcasting to a node that no longer exists.', 'info', 6);
          this.memory.record(`discovery:${node.id}`, 'discovery', `Scanned relay cabinet ${node.id.replace('relay-node-', '')} for Maya.`);
          this.audio.pickup();
          this.missions.notify('examine', node.id);
        },
      });
    }
    this.interaction.register({
      id: 'workshop-door',
      kind: 'examine',
      label: 'Inspect the workshop',
      x: 206,
      y: 0.2,
      z: 191.6,
      radius: 3.0,
      aimY: 1.4,
      onInteract: () => {
        this.notify('CROSS MOTORS — the bay is Daniel\'s. Talk to him about a service contract.', 'info', 4);
      },
    });
    this.interaction.register({
      id: 'station-board',
      kind: 'examine',
      label: 'Read the transit board',
      x: 40,
      y: 0.2,
      z: -30.5,
      radius: 3.4,
      aimY: 1.6,
      onInteract: () => {
        this.notify('NEXT DEPARTURES — Line A: Rowan St 3 min · Line C: Dock Works 7 min · Line R: SUSPENDED (Vantage maintenance)', 'info', 7);
        this.memory.record('discovery:transit', 'discovery', 'Read the transit board: Line R is suspended for Vantage maintenance.');
      },
    });
    this.interaction.register({
      id: 'vantage-lobby',
      kind: 'examine',
      label: 'Inspect the Vantage entrance',
      x: 40,
      y: 0.2,
      z: 22.8,
      radius: 3.6,
      aimY: 1.6,
      onInteract: () => {
        this.notify('VANTAGE SYSTEMS — visitor screening required. Victor Hale is expected on the executive floor.', 'info', 5);
        this.memory.record('discovery:vantage-lobby', 'discovery', 'Approached the Vantage Systems headquarters entrance.');
      },
    });
    this.interaction.register({
      id: 'cafe-counter',
      kind: 'shop',
      label: 'Order at the Lumen counter',
      x: 120,
      y: 0.2,
      z: -31.2,
      radius: 3.2,
      aimY: 1.5,
      onInteract: () => this.openDialogue('nia'),
    });
    this.interaction.register({
      id: 'kiosk-counter',
      kind: 'shop',
      label: 'Talk to the kiosk vendor',
      x: 288,
      y: 0.2,
      z: 23.9,
      radius: 3.2,
      aimY: 1.5,
      onInteract: () => this.openDialogue('kai'),
    });

    // Exploration pickups.
    this.lootDefs.set('loot_alley_1', { money: 180, label: 'Take the dropped cash', summary: 'Found cash in a service alley.' });
    this.lootDefs.set('loot_roof_skip', { item: 'vehicle-part', label: 'Salvage the control module', summary: 'Salvaged a drive-by-wire module from a skip.' });
    this.lootDefs.set('loot_plaza_bench', { item: 'medkit', label: 'Take the medkit', summary: 'Picked up a field medkit in Central Plaza.' });
    this.lootDefs.set('loot_substation', { item: 'intel-chip', label: 'Recover the ORION fragment', summary: 'Recovered an ORION data fragment from the relay yard.' });
    this.lootDefs.set('loot_underpass', { money: 240, label: 'Take the cash', summary: 'Found cash under the transit underpass.' });
    this.lootDefs.set('loot_marina_crate', { item: 'medkit', label: 'Open the harbour crate', summary: 'Opened a supply crate at Pier Nine.' });
    for (const loot of this.world.layout.loot) this.registerLootItem(loot.id);

    // Random encounter: stranded driver.
    this.registerStalledEncounter();
    this.interaction.get('stalled-car')!.onInteract = () => {
      this.stalledHelped = true;
      this.interaction.unregister('stalled-car');
      this.ui.hud.subtitle('STRANDED DRIVER — "Relay coil died. You just saved me two hours and a phone call."', 5);
      this.economy.earn(140, 'Helped a stranded driver', 'pickup');
      this.memory.adjustRelation('kai', 3);
      this.memory.adjustFaction('outlanders', 4);
      this.memory.record('encounter:stranded-driver', 'story', "Fixed a stranded driver's relay coil on Rowan Street.", { value: true });
      this.notify('+A$140 · The Outlanders hear about it', 'success');
      this.audio.uiConfirm();
    };

    // Endpoints of the Streetline circuit are handled by mission markers.
  }

  private bindUiGlobals(): void {
    this.canvas.addEventListener('mousedown', () => {
      if (this.mode === 'playing' && !this.dialogue.isOpen() && !this.ui.isMapOpen) {
        this.input.requestPointerLock();
        void this.audio.init().then(() => this.audio.setVolumes({ ...this.settings.data.audio }));
      }
    });
    document.addEventListener('pointerdown', () => {
      void this.audio.init().then(() => this.audio.setVolumes({ ...this.settings.data.audio }));
    });
    window.addEventListener('blur', () => {
      if (this.mode === 'playing' && !this.dialogue.isOpen()) this.pause();
    });
    // Audio parameters can only be created after a gesture.
    void this.audio.init().then(() => this.audio.setVolumes({ ...this.settings.data.audio }));
  }

  // ======================= Main loop =======================
  private loop = (now: number): void => {
    const dtRaw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = clamp(Number.isFinite(dtRaw) ? dtRaw : 0.016, 0.0005, 0.05);
    const fps = 1 / Math.max(0.0005, dt);
    this.elapsed += dt;

    if (this.mode === 'menu') {
      this.updateMenu(dt);
    } else if (this.mode === 'playing' || this.mode === 'paused') {
      this.updateGame(dt);
    }

    this.renderer?.render(this.scene, this.rig.camera);
    this.ui?.update(dt, fps);
    this.input?.endFrame();

    if (dt > 0.033) {
      this.fpsSamples.push(dt);
      if (this.fpsSamples.length > 180) this.fpsSamples.shift();
    }
    this.checkPerformance();

    requestAnimationFrame(this.loop);
  };

  private checkPerformance(): void {
    if (this.lowFpsWarned || this.fpsSamples.length < 120 || this.mode !== 'playing') return;
    const avg = this.fpsSamples.reduce((a, b) => a + b, 0) / this.fpsSamples.length;
    if (avg > 0.05) {
      this.lowFpsWarned = true;
      this.notify('Performance below 20 FPS — lower quality or render scale in Settings for smoother play.', 'warn', 9);
    }
  }

  private updateMenu(dt: number): void {
    this.menuAngle += dt * 0.045;
    const radius = 230;
    const camX = 40 + Math.cos(this.menuAngle) * radius;
    const camZ = 40 + Math.sin(this.menuAngle) * radius;
    const camY = 64 + Math.sin(this.menuAngle * 0.6) * 12;
    this.rig.camera.position.set(camX, camY, camZ);
    this.rig.camera.lookAt(10, 26, 10);
    this.rig.camera.fov = 56;
    this.rig.camera.updateProjectionMatrix();

    this.world.update(dt, camX, camZ, camX, camZ, 1.5, this.elapsed);
    this.traffic.update(dt, camX, camZ, null, this.world.streets.trafficLights, this.world.environment.hour, undefined);
    this.pedestrians.update(dt, camX, camZ, this.world.environment.hour, this.settings.data.graphics.quality === 'low' ? 0.6 : 1);
    this.waypointBeacon.visible = false;
    this.player.model.setVisible(false);
    this.audio.setMusicState('menu');
    this.audio.update(dt, {
      inVehicle: false,
      throttle: 0,
      speed: 0,
      rpm: 0,
      rain: this.world.environment.weatherBlend.rain,
      wind: this.world.environment.weatherBlend.wind,
      night: this.world.environment.nightFactor,
      music: 'menu',
      paused: false,
    });
  }

  private updateGame(dt: number): void {
    const paused = this.mode === 'paused';
    const overlay = this.dialogue.isOpen() || this.ui.choiceOpen || this.ui.isMapOpen;
    const canControl = !paused && !overlay;

    // ---- Input routing ---------------------------------------------------
    this.handleGlobalKeys();

    if (canControl) this.handleGameplayInput(dt);
    else this.handleOverlayKeys();

    // ---- Simulation ------------------------------------------------------
    const collision = this.world.collision;
    const obstacles = this.collectDynamicObstacles();

    if (!paused) {
      if (this.currentVehicleRef) {
        const vehicle = this.currentVehicleRef;
        const move = this.input.movement();
        const driveInput = {
          throttle: canControl ? Math.max(0, move.z) : 0,
          brake: canControl ? Math.max(0, -move.z) : 0,
          steer: canControl ? move.x : 0,
          handbrake: canControl && this.input.isDown('jump'),
        };
        vehicle.occupied = true;
        vehicle.update(dt, driveInput, { collision, obstacles: obstacles.filter((o) => o.id !== vehicle.instanceId).map((o) => o) });
        this.player.position.copy(vehicle.position);
        this.player.position.y += 0.1;
        this.player.velocity.set(0, 0, 0);
        const lookDecay = Math.abs(vehicle.speed) > 3 ? 2.2 : 0.6;
        this.selectedVehicleLook = this.decayAngle(this.selectedVehicleLook, lookDecay, dt);
        this.rig.updateVehicle(dt, vehicle, collision, this.selectedVehicleLook);
        if (vehicle.hornTimer > 0.5) this.audio.horn();
      } else {
        this.player.inVehicle = false;
        if (canControl && this.input.pointerLocked) {
          const look = this.input.look();
          this.player.applyLook(look.x, look.y, this.settings.data.gameplay.mouseSensitivity, this.settings.data.gameplay.invertY);
        }
        const move = canControl ? this.input.movement() : { x: 0, z: 0 };
        const cmd = {
          moveX: move.x,
          moveZ: move.z,
          cameraYaw: this.player.yaw,
          sprint: canControl && this.input.isDown('sprint'),
          jumpPressed: canControl && this.input.wasPressed('jump'),
          crouch: this.crouchToggle,
        };
        this.player.update(dt, { collision, waterLevel: this.world.waterLevel, dynamicObstacles: obstacles }, cmd);
        this.rig.updateOnFoot(dt, this.player, collision);
      }

      // Track distance.
      const moved = this.player.speed * dt;
      if (this.currentVehicleRef) this.stats.distanceDriven += Math.abs(this.currentVehicleRef.speed) * dt;
      else this.stats.distanceWalked += moved;

      // Traffic + crowd.
      this.traffic.update(
        dt,
        this.player.position.x,
        this.player.position.z,
        this.currentVehicleRef
          ? { x: this.currentVehicleRef.position.x, z: this.currentVehicleRef.position.z, id: this.currentVehicleRef.instanceId }
          : null,
        this.world.streets.trafficLights,
        this.world.environment.hour,
        (x, z) => {
          if (!this.currentVehicleRef && Math.hypot(x - this.player.position.x, z - this.player.position.z) < 2.2) {
            this.player.takeDamage(4, 'traffic');
            this.rig.addTrauma(0.2);
          }
        },
      );
      const weatherFactor = this.world.environment.isWet ? 0.45 : this.world.environment.weather === 'fog' ? 0.7 : 1;
      this.pedestrians.setHeat(this.memory.heat('Harborline'));
      this.pedestrians.update(dt, this.player.position.x, this.player.position.z, this.world.environment.hour, weatherFactor);

      // World / environment / NPCs.
      this.world.update(
        dt,
        this.rig.camera.position.x,
        this.rig.camera.position.z,
        this.player.position.x,
        this.player.position.z,
        this.player.position.y,
        this.elapsed,
      );

      // Mission progress.
      this.missions.update(dt, {
        playerX: this.player.position.x,
        playerZ: this.player.position.z,
        inVehicle: this.currentVehicleRef !== null,
        vehicleId: this.currentVehicleRef?.instanceId ?? null,
        hasItem: (id) => this.economy.hasItem(id),
        time: this.elapsed,
      });

      this.updateWorldInteractionPrompts(overlay);
      this.updateWaypointBeacon(dt);
      this.updateTimeAndDay(dt);
      this.updateLandmarkDiscovery();
      this.updateVehicleInteractions();
      this.updateFlashlights();
      this.checkPlayerDeath();

      this.playtime += dt;
      this.autosaveTimer -= dt;
      if (this.autosaveTimer <= 0) {
        this.autosaveTimer = 180;
        this.autosave('Autosave');
      }
    }

    // Audio (runs while paused too so the engine settles).
    this.audio.update(dt, {
      inVehicle: this.currentVehicleRef !== null,
      throttle: this.currentVehicleRef ? this.currentVehicleRef.speed / Math.max(1, this.currentVehicleRef.spec.maxSpeed) : 0,
      speed: this.currentVehicleRef?.speed ?? 0,
      rpm: this.currentVehicleRef?.rpm ?? 0,
      rain: this.world.environment.weatherBlend.rain,
      wind: this.world.environment.weatherBlend.wind,
      night: this.world.environment.nightFactor,
      music: this.dialogue.isOpen() ? 'tension' : this.currentVehicleRef ? 'explore' : 'explore',
      paused,
    });
    this.hudHintTimer -= dt;
    if (this.hudHintTimer <= 0) this.ui.hud.setKeysHintVisible(false);
    this.ui.hud.showPauseHint(this.mode === 'playing' && !this.input.pointerLocked && !overlay && this.initialised);
    this.lastPlayerHealth = this.player.health;
  }

  // ======================= Input =======================
  private handleGlobalKeys(): void {
    if (this.mode !== 'playing' && this.mode !== 'paused') return;
    const paused = this.mode === 'paused';

    if (this.input.wasPressed('map') && !this.ui.choiceOpen && !this.dialogue.isOpen()) {
      if (this.ui.isMapOpen) this.ui.closeMap();
      else if (!paused) {
        this.ui.openMap();
        this.input.exitPointerLock();
      }
      return;
    }

    if (this.input.wasPressedAny('F5')) {
      const result = this.saveToSlot('1');
      this.notify(result.ok ? 'Quick saved to slot 1' : `Quick save failed: ${result.error}`, result.ok ? 'success' : 'warn');
    }
    if (this.input.wasPressedAny('F9')) {
      if (this.loadFromSlot('1')) this.notify('Quick loaded slot 1', 'success');
      else this.notify('Quick load failed — no slot 1 save', 'warn');
    }
    if (this.input.wasPressedAny('F1')) {
      this.ui.hud.setKeysHintVisible(true);
      this.hudHintTimer = 12;
    }

    if (this.input.wasPressed('pause')) {
      if (this.dialogue.isOpen()) this.closeDialogue();
      else if (this.ui.isMapOpen) this.ui.closeMap();
      else if (this.ui.choiceOpen) return;
      else if (paused) this.resume();
      else this.pause();
    }
  }

  private handleGameplayInput(dt: number): void {
    if (this.input.wasPressed('camera')) this.cycleCameraInternal();
    if (this.input.wasPressed('crouch')) this.crouchToggle = !this.crouchToggle;
    if (this.input.wasPressed('vehicle')) {
      if (this.currentVehicleRef) this.exitVehicle();
      else {
        const target = this.interaction.current;
        if (target?.item.kind === 'vehicle') target.item.onInteract();
        else this.enterNearestVehicle();
      }
    }
    if (this.input.wasPressed('interact')) {
      if (this.currentVehicleRef) {
        this.notify('Exit the vehicle with F to interact on foot.', 'info', 3);
      } else {
        const target = this.interaction.current;
        if (target) {
          this.audio.uiClick();
          target.item.onInteract();
        }
      }
    }
    if (this.input.wasPressed('phone')) {
      this.pause();
      this.ui.showPause('contacts');
    }
    if (this.input.wasPressed('flashlight')) {
      this.flashlightOn = !this.flashlightOn;
      this.audio.uiClick();
    }
    if (this.input.wasPressed('horn') && this.currentVehicleRef) {
      this.currentVehicleRef.horn();
      this.audio.horn();
    }
    // Vehicle free-look with the mouse.
    if (this.currentVehicleRef && this.input.pointerLocked) {
      const look = this.input.look();
      this.selectedVehicleLook = clamp(this.selectedVehicleLook - look.x * 0.0022, -2.4, 2.4);
    }
    void dt;
  }

  private handleOverlayKeys(): void {
    if (this.ui.isMapOpen) {
      if (this.input.wasPressed('pause')) this.ui.closeMap();
      return;
    }
    if (this.dialogue.isOpen()) {
      if (this.input.wasPressed('interact') || this.input.wasPressedAny('Space', 'Enter', 'Mouse0')) {
        const current = this.dialogue.current();
        const atLastLine = current ? this.dialogue.active?.lineIndex === current.node.lines.length - 1 : false;
        const options = this.dialogue.options();
        if (!(atLastLine && options.length > 0)) {
          this.dialogue.advance();
        }
      }
      return;
    }
    if (this.ui.choiceOpen) return;
  }

  private cycleCameraInternal(): void {
    if (this.currentVehicleRef) {
      const order: ('chase' | 'far' | 'bonnet')[] = ['chase', 'far', 'bonnet'];
      const idx = order.indexOf(this.rig.vehicleView);
      this.rig.vehicleView = order[(idx + 1) % order.length];
      this.notify(`Camera — ${this.rig.vehicleView}`, 'info', 1.8);
    } else {
      this.player.cameraMode = this.player.cameraMode === 'third' ? 'first' : 'third';
      this.rig.setMode(this.player.cameraMode);
      this.notify(this.player.cameraMode === 'first' ? 'First person' : 'Third person', 'info', 1.8);
    }
    this.audio.uiClick();
  }

  private decayAngle(value: number, rate: number, dt: number): number {
    if (Math.abs(value) < 0.01) return 0;
    return value * Math.exp(-rate * dt);
  }

  private collectDynamicObstacles(): { x: number; z: number; radius: number; id: string }[] {
    const out: { x: number; z: number; radius: number; id: string }[] = [];
    for (const v of this.fleet) {
      if (v === this.currentVehicleRef) continue;
      out.push({ x: v.position.x, z: v.position.z, radius: v.radius, id: v.instanceId });
    }
    for (const t of this.traffic.obstacleList(null)) {
      out.push({ x: t.x, z: t.z, radius: t.radius, id: 'traffic' });
    }
    return out;
  }

  // ======================= Prompts & world state =======================
  private updateWorldInteractionPrompts(overlay: boolean): void {
    if (overlay) {
      this.ui.hud.setPrompt(null);
      return;
    }
    if (this.currentVehicleRef) {
      this.ui.hud.setPrompt({ key: this.input.label('vehicle'), label: `Exit ${this.currentVehicleRef.spec.name}` });
      return;
    }
    this.interaction.update(
      this.player.position.x,
      this.player.position.y,
      this.player.position.z,
      this.player.yaw,
      this.world.collision,
    );
    const target = this.interaction.current;
    if (target) {
      const key = target.item.kind === 'vehicle' ? this.input.label('vehicle') : this.input.label('interact');
      this.ui.hud.setPrompt({ key, label: target.label });
    } else {
      this.ui.hud.setPrompt(null);
    }
  }

  private updateVehicleInteractions(): void {
    for (const entry of this.vehicleInteractables) {
      const item = this.interaction.get(entry.id);
      if (item) {
        item.x = entry.vehicle.position.x;
        item.z = entry.vehicle.position.z;
        item.y = entry.vehicle.position.y + 0.4;
      }
    }
  }

  private updateWaypointBeacon(dt: number): void {
    if (!this.waypoint) {
      this.waypointBeacon.visible = false;
      return;
    }
    this.waypointBeacon.visible = true;
    this.waypointBeacon.position.set(this.waypoint.x, this.player.position.y, this.waypoint.z);
    const pulse = 1 + Math.sin(this.elapsed * 2.4) * 0.08;
    this.waypointBeacon.scale.set(pulse, 1, pulse);
    const distance = Math.hypot(this.waypoint.x - this.player.position.x, this.waypoint.z - this.player.position.z);
    if (distance < 6) {
      this.notify('Waypoint reached', 'success', 2.5);
      this.clearWaypoint();
    }
    void dt;
  }

  private updateFlashlights(): void {
    const night = this.world.environment.nightFactor;
    const cam = this.rig.camera;
    const forward = new Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    this.flashlight.position.copy(cam.position).add(forward.clone().multiplyScalar(0.2));
    this.flashlight.target.position.copy(cam.position).add(forward.clone().multiplyScalar(12));
    this.flashlight.intensity = this.flashlightOn ? 18 : 0;

    const vehicle = this.currentVehicleRef;
    if (vehicle && night > 0.35) {
      const fwd = new Vector3(Math.sin(vehicle.heading), 0, Math.cos(vehicle.heading));
      this.headlight.position.copy(vehicle.position).add(fwd.clone().multiplyScalar(2)).add(new Vector3(0, 0.8, 0));
      this.headlight.target.position.copy(vehicle.position).add(fwd.clone().multiplyScalar(38)).add(new Vector3(0, 0.2, 0));
      this.headlight.intensity = 55;
      vehicle.setHeadlights(true);
    } else {
      this.headlight.intensity = 0;
      vehicle?.setHeadlights(night > 0.5);
    }
  }

  private updateTimeAndDay(dt: number): void {
    const hour = this.world.environment.hour;
    if (hour < this.lastHour - 12) {
      this.day++;
      this.lastHour = hour;
      const income = this.economy.tickDailyIncome(this.day);
      if (income.total > 0) {
        this.notify(`Business revenue +${formatMoney(income.total)}`, 'money', 6);
      }
      this.notify(`Day ${this.day} · ${formatClock(hour)}`, 'info', 3.2);
      this.autosave('New day');
    }
    this.lastHour = hour;
    void dt;
  }

  private updateLandmarkDiscovery(): void {
    for (const lm of this.world.layout.landmarks) {
      if (this.discovered.has(lm.id)) continue;
      const d = Math.hypot(this.player.position.x - lm.x, this.player.position.z - lm.z);
      if (d < 42) {
        this.discovered.add(lm.id);
        if (this.memory.record(`discovery:landmark:${lm.id}`, 'discovery', `Discovered ${lm.name}.`)) {
          this.notify(`DISCOVERED — ${lm.name}`, 'objective', 4.5);
          this.audio.pickup();
        }
      }
    }
  }

  private checkPlayerDeath(): void {
    if (this.player.health > 0 || this.player.inVehicle) return;
    if (this.player.health <= 0 && this.lastPlayerHealth > 0) {
      const fee = Math.min(this.economy.money, 250);
      if (fee > 0) this.economy.spend(fee, 'Emergency medical treatment', 'service');
      this.player.health = 65;
      this.player.position.set(-108, 0.18, 103);
      this.player.position.y = this.world.collision.groundHeight(-108, 103, 2, 2);
      this.player.velocity.set(0, 0, 0);
      this.player.stamina = 60;
      this.rig.addTrauma(0.4);
      this.notify(`You were patched up at Rowan Street. Medical fee ${formatMoney(fee)}.`, 'warn', 6);
      this.autosave('After injury');
    }
  }

  // ======================= Vehicles =======================
  private enterVehicle(vehicle: Vehicle, silent = false): void {
    if (this.currentVehicleRef || this.mode !== 'playing' || this.inInterior) return;
    if (vehicle.isWrecked) {
      this.notify('The engine is destroyed. Repair it before driving.', 'warn');
      return;
    }
    this.currentVehicleRef = vehicle;
    vehicle.occupied = true;
    this.player.inVehicle = true;
    this.player.position.copy(vehicle.position);
    this.player.position.y += 0.2;
    this.player.model.setVisible(false);
    this.rig.vehicleView = 'chase';
    this.selectedVehicleLook = 0;
    if (!silent) {
      this.missions.notify('vehicle_enter', vehicle.instanceId);
      this.audio.door();
      this.audio.setMusicState('explore');
      this.notify(`Driving — ${vehicle.spec.brand} ${vehicle.spec.name}`, 'info', 2.4);
      this.ui.hud.setPrompt(null);
    }
  }

  private enterNearestVehicle(): void {
    let best: Vehicle | null = null;
    let bestD = 5;
    for (const vehicle of this.fleet) {
      const d = Math.hypot(vehicle.position.x - this.player.position.x, vehicle.position.z - this.player.position.z);
      if (d < bestD) {
        bestD = d;
        best = vehicle;
      }
    }
    if (best) this.enterVehicle(best);
  }

  private exitVehicle(): void {
    const vehicle = this.currentVehicleRef;
    if (!vehicle) return;
    vehicle.stopAndPark();
    this.currentVehicleRef = null;
    this.player.inVehicle = false;
    this.rig.setMode(this.player.cameraMode);
    // Find a safe spot on the left side of the car.
    const offsetX = Math.cos(vehicle.heading) * 2.2;
    const offsetZ = -Math.sin(vehicle.heading) * 2.2;
    const out = { x: 0, z: 0, hit: false, nx: 0, nz: 0 };
    this.world.collision.resolveCircle(
      vehicle.position.x + offsetX,
      vehicle.position.z + offsetZ,
      this.player.height > 1.5 ? 0.36 : 0.36,
      vehicle.position.y + 0.2,
      vehicle.position.y + 1.8,
      out,
    );
    this.player.position.set(out.x, vehicle.position.y + 0.2, out.z);
    this.player.position.y = this.world.collision.groundHeight(out.x, out.z, this.player.position.y + 0.6, 0.7);
    this.player.velocity.set(0, 0, 0);
    this.player.model.setVisible(this.player.cameraMode === 'third');
    this.audio.door();
    this.notify(`${vehicle.spec.name} parked`, 'info', 2);
  }

  // ======================= Interior =======================
  private enterInterior(): void {
    if (this.inInterior) return;
    this.interiorReturn = { x: this.player.position.x, z: this.player.position.z, yaw: this.player.yaw };
    this.inInterior = true;
    this.audio.door();
    this.audio.setIndoors(true);
    this.player.crouching = false;
    this.crouchToggle = false;
    const a = this.world.interior.anchors.entry;
    this.player.position.set(a.x, a.y, a.z);
    this.player.velocity.set(0, 0, 0);
    this.player.yaw = a.yaw;
    this.player.pitch = 0;
    this.rig.setMode(this.player.cameraMode);
    this.notify('Carter Safehouse — Rowan Street', 'info', 3);
  }

  private exitInterior(): void {
    if (!this.inInterior) return;
    this.inInterior = false;
    this.audio.door();
    this.audio.setIndoors(false);
    this.player.position.set(this.world.layout.interiorDoor.x, 0.18, this.world.layout.interiorDoor.z + 1.2);
    this.player.position.y = this.world.collision.groundHeight(this.player.position.x, this.player.position.z, 2, 2);
    this.player.yaw = this.interiorReturn.yaw;
    this.rig.setMode(this.player.cameraMode);
    this.notify('Back on Rowan Street', 'info', 2.4);
  }

  // ======================= Dialogue =======================
  private openDialogue(npcId: string): void {
    if (this.mode !== 'playing' || this.dialogue.isOpen()) return;
    this.interaction.update(this.player.position.x, this.player.position.y, this.player.position.z, this.player.yaw, this.world.collision);
    if (!this.dialogue.open(npcId)) return;
    this.input.exitPointerLock();
    this.player.velocity.set(0, 0, 0);
    const character = CHARACTERS_BY_ID[npcId];
    if (character) {
      if (this.memory.record(`met:${npcId}`, 'relationship', `Spoke with ${character.name}.`)) {
        this.stats.peopleMet++;
      }
    }
    this.missions.notify('talk', npcId);
    this.ui.hud.setPrompt(null);
    this.dialogue.setContext({
      hasFlag: (flag) => this.memory.flag(flag) === true,
      missionComplete: (id) => this.missions.isCompleted(id),
      missionStarted: (id) => this.missions.state.started.includes(id),
      relation: (id) => this.memory.relation(id),
      chapter: this.chapter,
      usedOnce: (key) => this.memory.flag(`once:${key}`) === true,
      markOnce: (key) => this.memory.setFlag(`once:${key}`, true),
    });
  }

  private renderDialogue(state: import('../systems/Dialogue').DialogueRuntimeState, node: DialogueNode): void {
    const line = node.lines[state.lineIndex] ?? node.lines[0];
    const options = this.dialogue.options();
    const atLastLine = state.lineIndex >= node.lines.length - 1;
    this.ui.dialogue.show(
      {
        speaker: line?.speaker ?? '',
        text: line?.text ?? '',
        progress: `${state.lineIndex + 1} / ${node.lines.length}`,
        options: atLastLine ? options.map((o, i) => ({ index: i, text: o.option.text })) : [],
        hint: atLastLine && options.length > 0 ? 'Choose 1–4 or click' : 'E / Space / Click to continue',
      },
      (index) => {
        this.dialogue.choose(index);
        this.audio.uiClick();
      },
    );
  }

  private closeDialogue(): void {
    if (!this.dialogue.isOpen()) return;
    this.dialogue.close();
    this.input.requestPointerLock();
  }

  // ======================= Effects =======================
  applyEffects(effects: Effect[], _source: string): void {
    for (const effect of effects) {
      switch (effect.type) {
        case 'money':
          if (effect.amount >= 0) {
            this.economy.earn(effect.amount, effect.reason);
            this.notify(`+${formatMoney(effect.amount)} — ${effect.reason}`, 'money', 5);
          } else if (this.economy.spend(Math.abs(effect.amount), effect.reason)) {
            this.notify(`−${formatMoney(Math.abs(effect.amount))} — ${effect.reason}`, 'money', 5);
          } else {
            this.notify('Insufficient funds.', 'warn');
          }
          break;
        case 'faction': {
          const rep = this.memory.adjustFaction(effect.faction, effect.amount);
          this.notify(
            `${effect.amount > 0 ? '+' : ''}${effect.amount} ${effect.faction.toUpperCase()} reputation — ${effect.reason} (now ${rep})`,
            effect.amount > 0 ? 'success' : 'warn',
            5,
          );
          break;
        }
        case 'relation': {
          const rel = this.memory.adjustRelation(effect.npcId, effect.amount);
          this.notify(
            `${effect.amount > 0 ? 'Trust up' : 'Trust down'} — ${CHARACTERS_BY_ID[effect.npcId]?.name ?? effect.npcId} (${rel})`,
            effect.amount > 0 ? 'success' : 'warn',
            4.5,
          );
          break;
        }
        case 'memory':
          this.memory.record(effect.id, effect.category, effect.summary, { value: effect.value, day: this.day, hour: Math.floor(this.world.environment.hour) });
          break;
        case 'flag':
          this.memory.setFlag(effect.key, effect.value);
          break;
        case 'item':
          this.economy.addItem(effect.id, effect.count);
          this.notify(`Received: ${ITEMS[effect.id].name}${effect.count > 1 ? ` ×${effect.count}` : ''}`, 'success');
          this.audio.pickup();
          break;
        case 'takeItem':
          this.economy.removeItem(effect.id, effect.count);
          break;
        case 'notify':
          this.notify(effect.text, (effect.kind ?? 'info') as NotificationKind, 5);
          break;
        case 'heat': {
          const heat = this.memory.adjustHeat(effect.district, effect.amount);
          this.notify(`District heat ${effect.amount > 0 ? '+' : ''}${effect.amount} in ${effect.district} (${heat})`, effect.amount > 0 ? 'warn' : 'info', 4.5);
          break;
        }
        case 'chapter':
          this.chapter = effect.chapter;
          this.chapterTitle = effect.title;
          this.notify(effect.title, 'objective', 7);
          break;
        case 'heal':
          this.player.heal(effect.amount);
          break;
        case 'mission':
          if (!this.missions.start(effect.id)) {
            this.notify('That mission cannot be started right now.', 'warn');
          }
          break;
        case 'buy':
          if (this.economy.spend(effect.price, `Purchased ${ITEMS[effect.item].name}`, 'purchase')) {
            this.economy.addItem(effect.item, 1);
            this.notify(`Purchased ${ITEMS[effect.item].name} for ${formatMoney(effect.price)}`, 'success');
            this.audio.uiConfirm();
          } else {
            this.notify(`Not enough money — ${ITEMS[effect.item].name} costs ${formatMoney(effect.price)}`, 'warn');
          }
          break;
        case 'property':
          this.buyProperty(effect.id);
          break;
        case 'repair':
          this.repairVehicle(undefined, effect.price);
          break;
      }
    }
  }

  // ======================= Host actions =======================
  resume(): void {
    if (this.mode !== 'paused') return;
    this.mode = 'playing';
    this.ui.showGame();
    this.ui.closeMap();
    this.input.requestPointerLock();
    this.audio.uiClick();
    this.lastFrame = performance.now();
  }

  pause(): void {
    if (this.mode !== 'playing') return;
    this.mode = 'paused';
    this.input.exitPointerLock();
    this.input.clearHeldKeys();
    this.ui.showPause('map');
    this.ui.hud.setPrompt(null);
    this.audio.setMusicState('pause');
  }

  newGame(): void {
    this.memory.deserialize(null);
    this.economy.deserialize(null);
    this.missions.deserialize(null);
    this.outfit = { ...OUTFIT_PRESETS[0].outfit };
    this.player.model.setOutfit(this.outfit);
    this.day = 1;
    this.chapter = 0;
    this.chapterTitle = 'PROLOGUE — FIVE YEARS MISSING';
    this.playtime = 0;
    this.stats.distanceWalked = 0;
    this.stats.distanceDriven = 0;
    this.stats.missionsCompleted = 0;
    this.stats.crashes = 0;
    this.stats.crashesThisSession = 0;
    this.stats.peopleMet = 0;
    this.stats.savedAtSafehouse = 0;
    this.waypoint = null;
    this.stalledHelped = false;
    this.discovered.clear();
    this.crouchToggle = false;
    this.inInterior = false;
    this.interiorReturn = { x: this.world.layout.spawn.x, z: this.world.layout.spawn.z, yaw: Math.PI };
    this.currentVehicleRef = null;
    this.player.inVehicle = false;
    this.interaction.unregister('stalled-car');
    this.registerStalledEncounter();
    for (const loot of this.world.layout.loot) this.registerLootItem(loot.id);

    for (const v of this.fleet) {
      v.respawn();
      v.condition = 100;
      v.occupied = false;
    }
    const spawn = this.world.layout.spawn;
    this.player.reset(spawn.x, spawn.z, Math.PI, this.world.collision);
    this.player.model.setVisible(true);
    this.player.model.setOutfit(this.outfit);
    this.rig.setMode(this.settings.data.gameplay.defaultCamera);
    this.player.cameraMode = this.settings.data.gameplay.defaultCamera;
    this.world.environment.setWeather('clear', true);
    this.world.environment.setTime(8.4);
    this.world.environment.setAutoWeather(true);
    this.day = 1;
    this.lastHour = 8.4;
    this.mode = 'playing';
    this.hudHintTimer = 12;
    this.ui.hud.setKeysHintVisible(true);
    this.ui.showGame();
    this.audio.setMusicState('explore');
    this.audio.setIndoors(false);
    this.input.requestPointerLock();
    this.missions.start('five-years-missing');
    this.notify('Aurelia, 2047. Harborline District.', 'objective', 5);
    this.autosaveTimer = 180;
    void this.audio.init();
  }

  continueGame(): boolean {
    const slot = this.saveSystem.latestSlot();
    if (!slot) return false;
    return this.loadFromSlot(slot);
  }

  saveToSlot(slot: string): { ok: boolean; error?: string } {
    if (!this.initialised) return { ok: false, error: 'Game not ready' };
    const save = this.buildSave();
    const result = this.saveSystem.save(slot, save);
    if (result.ok) this.ui.toast('Game saved');
    return result;
  }

  loadFromSlot(slot: string): boolean {
    const result = this.saveSystem.load(slot);
    if (!result.save) {
      this.notify(result.error ?? 'Save could not be loaded', 'warn', 6);
      return false;
    }
    const save = result.save;
    this.suppressAutosave = true;
    this.memory.deserialize(save.memory);
    this.economy.deserialize(save.economy);
    this.missions.deserialize(save.missions);
    this.chapter = save.chapter;
    this.chapterTitle = save.chapterTitle;
    this.day = save.world.day;
    this.playtime = save.playtime;
    this.stats.distanceWalked = save.stats.distanceWalked;
    this.stats.distanceDriven = save.stats.distanceDriven;
    this.stats.missionsCompleted = save.stats.missionsCompleted;
    this.stats.crashes = save.stats.crashes;
    this.stats.peopleMet = save.stats.peopleMet;
    this.stats.savedAtSafehouse = save.stats.savedAtSafehouse;
    this.saveCreatedAt = save.createdAt || Date.now();
    this.outfit = { ...save.outfit };
    this.player.model.setOutfit(this.outfit);
    this.discovered = new Set(save.discovered);
    this.waypoint = null;
    this.inInterior = false;
    this.stalledHelped = this.memory.has('encounter:stranded-driver');
    this.currentVehicleRef = null;
    this.player.inVehicle = false;

    for (const v of this.fleet) {
      const data = save.vehicles.find((entry) => entry.id === v.instanceId);
      if (data) v.deserialize(data as unknown as Record<string, unknown>);
      else v.respawn();
      v.occupied = false;
    }
    this.player.deserialize(save.player as unknown as Record<string, unknown>, this.world.collision);
    this.player.model.setVisible(save.player.cameraMode === 'third');
    this.player.cameraMode = save.player.cameraMode;
    this.rig.setMode(save.player.cameraMode);
    this.world.environment.setTime(save.world.hour);
    this.world.environment.setWeather(save.world.weather as WeatherType, true);
    this.world.environment.setAutoWeather(true);
    this.lastHour = save.world.hour;
    this.mode = 'playing';
    this.ui.showGame();
    this.ui.closeMap();
    this.audio.setMusicState('explore');
    this.input.requestPointerLock();
    this.lastFrame = performance.now();
    this.autosaveTimer = 180;

    if (save.location.mode === 'vehicle' && save.location.vehicleId) {
      const vehicle = this.fleet.find((v) => v.instanceId === save.location.vehicleId);
      if (vehicle) this.enterVehicle(vehicle, true);
    } else if (save.location.mode === 'interior') {
      this.enterInterior();
    }
    this.suppressAutosave = false;
    if (result.recovered) this.notify(result.error ?? 'Recovered from backup save', 'warn', 6);
    this.notify(`Loaded — ${save.chapterTitle}`, 'success', 4);
    this.autosaveTimer = 180;
    return true;
  }

  private buildSave(): SaveGame {
    const p = this.player.serialize();
    return {
      version: SAVE_VERSION,
      slot: '',
      createdAt: this.saveCreatedAt,
      updatedAt: Date.now(),
      playtime: this.playtime,
      chapter: this.chapter,
      chapterTitle: this.chapterTitle,
      player: {
        x: Number(p.x) || 0,
        y: Number(p.y) || 0,
        z: Number(p.z) || 0,
        yaw: Number(p.yaw) || 0,
        pitch: Number(p.pitch) || 0,
        health: this.player.health,
        stamina: this.player.stamina,
        cameraMode: this.player.cameraMode,
      },
      outfit: { ...this.outfit },
      world: { hour: this.world.environment.hour, weather: this.world.environment.weather, day: this.day },
      memory: this.memory.serialize(),
      economy: this.economy.serialize(),
      missions: this.missions.serialize(),
      vehicles: this.fleet.map<VehicleSave>((v) => ({
        id: v.instanceId,
        spec: v.spec.id,
        x: v.position.x,
        y: v.position.y,
        z: v.position.z,
        heading: v.heading,
        condition: v.condition,
        color: v.color,
      })),
      location: {
        mode: this.currentVehicleRef ? 'vehicle' : this.inInterior ? 'interior' : 'foot',
        vehicleId: this.currentVehicleRef?.instanceId ?? null,
      },
      stats: {
        distanceWalked: this.stats.distanceWalked,
        distanceDriven: this.stats.distanceDriven,
        missionsCompleted: this.stats.missionsCompleted,
        crashes: this.stats.crashes,
        peopleMet: this.stats.peopleMet,
        savedAtSafehouse: this.stats.savedAtSafehouse,
      },
      discovered: [...this.discovered],
    };
  }

  private autosave(reason: string): void {
    if (!this.initialised || this.suppressAutosave || this.mode === 'menu') return;
    const result = this.saveSystem.save('auto', this.buildSave());
    if (!result.ok) this.notify(`Autosave failed: ${result.error}`, 'warn');
    else if (reason !== 'Autosave') this.notify(`Autosaved — ${reason}`, 'info', 2.4);
  }

  quitToMenu(): void {
    if (this.mode === 'playing') this.autosave('Returned to menu');
    this.mode = 'menu';
    this.input.exitPointerLock();
    this.dialogue.close();
    this.ui.dialogue.hide();
    this.ui.hideChoice();
    this.ui.closeMap();
    this.ui.hud.setPrompt(null);
    this.currentVehicleRef?.stopAndPark();
    this.currentVehicleRef = null;
    this.player.inVehicle = false;
    this.player.model.setVisible(false);
    this.enterMenuMode();
    this.ui.showMainMenu();
    this.audio.setMusicState('menu');
    this.audio.setIndoors(false);
  }

  private enterMenuMode(): void {
    if (this.world) {
      this.world.environment.setAutoWeather(false);
      this.world.environment.setWeather('clear', true);
      this.world.environment.setTime(18.2);
      this.world.environment.setAutoWeather(true);
    }
    this.waypointBeacon.visible = false;
  }

  requestExit(): void {
    this.autosave('Exiting');
    window.close();
    window.setTimeout(() => {
      this.notify('The browser blocked closing this tab. You can close it manually — your progress is saved.', 'info', 8);
    }, 350);
  }

  applySettings(): void {
    if (!this.renderer) return;
    const g = this.settings.data.graphics;
    const dpr = Math.min(window.devicePixelRatio || 1, g.quality === 'high' ? 2 : g.quality === 'medium' ? 1.5 : 1);
    this.renderer.setPixelRatio(Math.max(0.6, dpr * g.renderScale));
    this.renderer.shadowMap.enabled = g.shadows;
    this.scene.traverse((obj) => {
      const mesh = obj as Mesh;
      if (mesh.material) {
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of mats) mat.needsUpdate = true;
      }
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.rig.applyFov(window.innerWidth / Math.max(1, window.innerHeight));
    this.audio.setVolumes({ ...this.settings.data.audio });
    this.settings.save();
  }

  setCameraMode(mode: CameraMode): void {
    this.player.cameraMode = mode;
    this.rig.setMode(mode);
    if (!this.currentVehicleRef) this.player.model.setVisible(mode === 'third');
  }

  cycleCamera(): void {
    this.cycleCameraInternal();
  }

  toggleCameraPerspective(): void {
    this.cycleCameraInternal();
  }

  useItem(id: ItemId): void {
    const def = ITEMS[id];
    if (!def || !def.usable) return;
    if (!this.economy.hasItem(id, 1)) {
      this.notify('You do not have that item.', 'warn');
      return;
    }
    if (def.consumable) this.economy.removeItem(id, 1);
    if (def.heal) {
      this.player.heal(def.heal);
      this.notify(`Used ${def.name} — health ${Math.round(this.player.health)}`, 'success');
      this.audio.uiConfirm();
    }
  }

  setOutfit(outfit: Outfit): void {
    this.outfit = { ...outfit };
    this.player.model.setOutfit(this.outfit);
    this.notify('Outfit updated', 'info', 2);
    this.audio.uiClick();
  }

  startMission(id: string): void {
    if (this.missions.start(id)) {
      this.ui.hud.setKeysHintVisible(false);
      this.audio.uiConfirm();
      if (this.ui.isMapOpen) this.ui.closeMap();
      if (this.mode === 'paused') this.resume();
      this.input.requestPointerLock();
    } else {
      this.notify('Mission cannot be started right now (another mission may be active).', 'warn');
    }
  }

  setWaypoint(x: number, z: number): void {
    this.waypoint = { x, z };
    this.audio.uiConfirm();
    this.notify(`Waypoint set — ${Math.round(Math.hypot(x - this.player.position.x, z - this.player.position.z))} m away`, 'info', 3);
  }

  clearWaypoint(): void {
    this.waypoint = null;
  }

  repairVehicle(id?: string, price = 150): void {
    const vehicle = id ? this.fleet.find((v) => v.instanceId === id) : this.currentVehicleRef ?? this.nearestVehicle();
    if (!vehicle) {
      this.notify('No vehicle in range to repair.', 'warn');
      return;
    }
    if (vehicle.condition >= 100) {
      this.notify('That vehicle is already in full condition.', 'info');
      return;
    }
    if (!this.economy.spend(price, `Repair — ${vehicle.spec.name}`, 'repair')) {
      this.notify(`Repair costs ${formatMoney(price)} — insufficient funds.`, 'warn');
      return;
    }
    vehicle.repair(100);
    this.notify(`${vehicle.spec.name} repaired — ${formatMoney(price)}`, 'success');
    this.audio.uiConfirm();
  }

  private nearestVehicle(): Vehicle | null {
    let best: Vehicle | null = null;
    let bestD = 12;
    for (const v of this.fleet) {
      const d = Math.hypot(v.position.x - this.player.position.x, v.position.z - this.player.position.z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  saveAtBed(): void {
    if (!this.inInterior) return;
    this.player.heal(60);
    this.player.stamina = 100;
    this.stats.savedAtSafehouse++;
    this.day++;
    this.world.environment.setTime(7.4);
    this.world.environment.setWeather('clear', true);
    this.economy.tickDailyIncome(this.day);
    const result = this.saveSystem.save('1', this.buildSave());
    this.notify(
      result.ok
        ? `Slept until 07:24 · Day ${this.day} · Saved to slot 1`
        : `Sleep saved locally failed: ${result.error}`,
      result.ok ? 'success' : 'warn',
      6,
    );
    this.audio.uiConfirm();
    this.autosave('Slept at safehouse');
  }

  openWardrobe(): void {
    this.pause();
    this.ui.showPause('character');
  }

  openTerminal(): void {
    this.dialogue.setContext({
      hasFlag: (flag) => this.memory.flag(flag) === true,
      missionComplete: (id) => this.missions.isCompleted(id),
      missionStarted: (id) => this.missions.state.started.includes(id),
      relation: (id) => this.memory.relation(id),
      chapter: this.chapter,
      usedOnce: (key) => this.memory.flag(`once:${key}`) === true,
      markOnce: (key) => this.memory.setFlag(`once:${key}`, true),
    });
    this.dialogue.open('terminal');
    this.input.exitPointerLock();
    this.missions.notify('talk', 'terminal');
  }

  buyProperty(id: string): void {
    const def = PROPERTIES[id];
    if (!def) return;
    if (this.economy.ownsProperty(id)) {
      this.notify('You already own that property.', 'info');
      return;
    }
    if (this.economy.buyProperty(id)) {
      this.notify(`Acquired ${def.name} — ${formatMoney(def.price)}`, 'success', 5);
      this.memory.record(`property:${id}`, 'property', `Acquired ${def.name}.`, { day: this.day });
      this.audio.uiConfirm();
      this.autosave('Property acquired');
    } else {
      this.notify(`Cannot afford ${def.name} (${formatMoney(def.price)}).`, 'warn');
    }
  }

  upgradeBusiness(id: string): void {
    if (this.economy.upgradeBusiness(id)) {
      this.notify(`Business upgraded — ${PROPERTIES[id]?.name ?? id}`, 'success');
      this.audio.uiConfirm();
    } else {
      this.notify('Upgrade failed — check funds or ownership.', 'warn');
    }
  }

  recoverVehicle(id: string): void {
    const vehicle = this.fleet.find((v) => v.instanceId === id);
    if (!vehicle) return;
    vehicle.respawn();
    this.notify(`${vehicle.spec.name} recovered to Cross Motors`, 'success');
  }

  setVehicleColor(id: string, color: string): void {
    const vehicle = this.fleet.find((v) => v.instanceId === id);
    if (!vehicle) return;
    vehicle.setColor(color);
    this.notify('Vehicle repainted', 'info', 2);
  }

  keyLabel(action: import('../core/Settings').ActionName): string {
    return this.input.label(action);
  }

  notify(text: string, kind: NotificationKind = 'info', duration = 4.6): void {
    if (this.ui) this.ui.notify(text, kind, duration);
    else {
      const loading = document.getElementById('loading-status');
      if (loading) loading.textContent = text;
    }
  }

  formatPlaytime(seconds?: number): string {
    const total = Math.floor(seconds ?? this.playtime);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  }

  // ======================= Small helpers =======================
  private refreshMissionCache(): void {
    if (!this.ui) return;
    if (this.missions.activeDef) this.ui.hud.setKeysHintVisible(false);
  }

  private registerLootItem(lootId: string): void {
    const loot = this.world.layout.loot.find((entry) => entry.id === lootId);
    const data = this.lootDefs.get(lootId);
    if (!loot || !data || this.interaction.get(lootId)) return;
    this.interaction.register({
      id: lootId,
      kind: 'collect',
      label: data.label,
      x: loot.x,
      y: 0.2,
      z: loot.z,
      radius: 2.8,
      aimY: 0.9,
      enabled: () => this.mode === 'playing' && !this.inInterior,
      onInteract: () => {
        if (data.money) {
          this.economy.earn(data.money, 'Found cash', 'pickup');
          this.notify(`+${formatMoney(data.money)}`, 'money');
        }
        if (data.item) {
          this.economy.addItem(data.item, 1);
          this.notify(`Picked up: ${ITEMS[data.item].name}`, 'success');
        }
        this.audio.pickup();
        this.memory.record(`discovery:${lootId}`, 'discovery', data.summary);
        this.interaction.unregister(lootId);
      },
    });
  }

  private registerStalledEncounter(): void {
    if (this.interaction.get('stalled-car')) return;
    this.interaction.register({
      id: 'stalled-car',
      kind: 'examine',
      label: 'Help the stranded driver',
      x: 78.5,
      y: 0.2,
      z: 114,
      radius: 3.8,
      aimY: 1.2,
      enabled: () => !this.stalledHelped,
      onInteract: () => {
        this.stalledHelped = true;
        this.interaction.unregister('stalled-car');
        this.economy.earn(140, 'Helped a stranded driver', 'pickup');
        this.memory.adjustFaction('outlanders', 4);
        this.memory.record('encounter:stranded-driver', 'story', "Fixed a stranded driver's relay coil on Rowan Street.", { value: true });
        this.notify('+A$140 · Helped a stranded driver', 'success');
      },
    });
  }

  // ======================= Host getters =======================
  get currentVehicle(): Vehicle | null {
    return this.currentVehicleRef;
  }

  get vehicles(): Vehicle[] {
    return this.fleet;
  }

  get environment(): Environment {
    return this.world.environment;
  }

  get npcs() {
    return this.world.npcs;
  }
}
