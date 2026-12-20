# Architecture

The browser edition is a classical layered game loop built on three.js and Vite. Simulation is
separated from presentation so the narrative and economy can be tested without a DOM.

```
main.ts
  └─ Game (src/game/Game.ts)            ← orchestration, input routing, UI host
       ├─ World                         ← static city, collision, environment, NPCs, interior
       ├─ Player + CameraRig            ← movement, camera collision, first/third person
       ├─ Vehicle[] + Traffic + Pedestrians
       ├─ MissionManager, DialogueSystem, WorldMemory, Economy, SaveSystem, InteractionSystem
       ├─ AudioSystem                   ← WebAudio synthesis
       └─ UIRoot                        ← HUD, map, dialogue, screens, settings panel
```

## Frame loop

`Game.loop` runs on `requestAnimationFrame` with the delta clamped to 50 ms:

1. Mode dispatch — `menu` runs a cinematic camera orbit; `playing` and `paused` share the game
   update.
2. Input is routed first: global keys (map, pause, F5/F9/F1) then either gameplay input or
   overlay input (map, dialogue, choice).
3. Physics: either the on-foot controller (optionally with mouse look applied through
   `Player.applyLook`) or the vehicle controller, followed by the camera rig.
4. Traffic and pedestrians update, then `World.update` advances the environment, street lights,
   landmark animation and NPC idling.
5. Missions evaluate the current objective against a world snapshot; interactions refresh the
   prompt; waypoint, lights, time-of-day, landmark discovery and death checks run.
6. `renderer.render(scene, camera)` then `UIRoot.update(dt, fps)` and `input.endFrame()`.

When paused, simulation is skipped but the scene continues to render; when dialogue or the map
is open, the player controller is frozen while the world keeps living.

## Coordinate convention

- Grid of 80 m cells centred on multiples of 80 from −240 to 240; roads 14 m wide, 4.5 m
  sidewalks, building envelopes inset 27 m from cell centres.
- Y is up. The city sits near y = 0.18; the water surface is at y = −0.9 east of x ≈ 302.
- The safehouse interior is an isolated shell at `(420, −80, 420)` so it never collides with
  the street grid. Entry/exit teleports the player and toggles interior ambience.
- Canonical anchors: spawn `(200, 168)`, safehouse door `(−108, 106.4)`, relay cabinets
  `(−152, 80)`, `(122, 152)`, `(44, −75.5)`, Cross Motors forecourt around `(186, 186)`.

## Collision

`CollisionWorld` is an axis-aligned box world with:

- `addSolid`, `addPlatform`, `addTrigger` for static geometry;
- `resolveCircle` for the player/vehicle capsule approximation;
- `groundHeight` for step-up and spawning on surfaces;
- `raycast` and `lineOfSight` for camera collision and interaction visibility.

Vehicles additionally test against a dynamic obstacle list built from the other player cars and
the ambient traffic each frame.

## Rendering budget

- Geometry is merged with `MeshBuilder` (a last-write-wins quad emitter) and shared materials;
  there is no CSG, so overlapping details are offset rather than subtracted.
- Pedestrians and traffic are instanced (`MAX_PEDS` 54; traffic density scales with quality).
- One shadow-casting sun, two interior point lights, one flashlight spotlight and one vehicle
  headlight spotlight. Shadows can be disabled in settings.
- Quality (`low`/`medium`/`high`) controls antialiasing, pixel-ratio cap, pedestrian density,
  traffic count and shadow enablement.
- Textures are generated on canvases at load; the environment map comes from three.js
  `RoomEnvironment` run through `PMREMGenerator`.

## Narrative pipeline

Missions and dialogue never mutate the world directly. They emit `Effect[]`:

```
MissionManager ──onEffects──▶ Game.applyEffects ──▶ Economy / WorldMemory / Player / UI
DialogueSystem ─onEffect───▶ (same path)
```

Effects include money, faction reputation, relations, memory records, flags, items, heat,
chapter changes, mission starts, purchases, property acquisition and repairs. This keeps mission
data unit-testable and makes new content purely declarative.

`MissionManager` evaluates objective types (`reach`, `talk`, `examine`, `vehicle_enter`,
`drive_to`, `deliver`, `choice`, `wait`) against a snapshot supplied by `Game`, and supports
timed failures, optional objectives, item requirements and branching choices with per-option
effects. `DialogueSystem` supports condition-gated entry nodes, pages, flag/relation-gated
options and one-time choices.

## World Memory

`WorldMemory` is the save-relevant narrative state: an append-only event log (capped at 400),
flags, per-character relations (−100…100), faction reputation and district heat. The pause menu
renders it directly; mission and dialogue conditions query it.

## Save schema (`SAVE_VERSION 3`)

```jsonc
{
  "version": 3,
  "slot": "auto",
  "createdAt": 0, "updatedAt": 0,
  "playtime": 0, "chapter": 0, "chapterTitle": "…",
  "player": { "x": 0, "y": 0, "z": 0, "yaw": 0, "pitch": 0, "health": 100, "stamina": 100, "cameraMode": "third" },
  "outfit": { "jacket": "#…", "shirt": "#…", "trousers": "#…", "shoes": "#…", "hair": "#…", "skin": "#…" },
  "world": { "hour": 8.4, "weather": "clear", "day": 1 },
  "memory": { "events": [], "flags": {}, "relations": {}, "factionRep": {}, "districtHeat": {}, "endingsSeen": [] },
  "economy": { "money": 0, "ledger": [], "inventory": [], "properties": [], "businesses": [] },
  "missions": { "active": null, "completed": [], "failed": [], "started": [], "optional": [], "choices": {} },
  "vehicles": [{ "id": "veh_kestrel", "spec": "kestrel-gt", "x": 0, "y": 0, "z": 0, "heading": 0, "condition": 100, "color": "#…" }],
  "location": { "mode": "foot", "vehicleId": null },
  "stats": { "distanceWalked": 0, "distanceDriven": 0, "missionsCompleted": 0, "crashes": 0, "peopleMet": 0, "savedAtSafehouse": 0 },
  "discovered": []
}
```

Writes validate the existing payload before rotating it into a backup slot. Loads validate and
migrate, recover from the backup when the primary is corrupt, and report the recovery to the UI.

## UI host contract

`src/ui/types.ts` defines `GameUIHost`. `Game` implements it exactly, so every screen is wired
to a real action rather than a placeholder. The UI modules (`UIRoot`, `HUD`, `MapView`,
`DialogueUI`, `SettingsPanel`) know nothing about three.js: they read host state and call host
commands. This is also why the interface can be reviewed in isolation.

## Audio

`AudioSystem` synthesises everything with WebAudio:

- a slow A-minor / F / C / G / Am-add9 progression for exploration, filtered variants for
  tension and the menu;
- a city noise bed, rain high-passed at ~1.8 kHz, wind, and a distant siren at night;
- engine oscillators (saw + square, 42–152 Hz) driven by speed and RPM, tyre and impact noise;
- UI clicks, confirmations, doors, footsteps, pickups and mission stings.

Audio is created lazily on the first user gesture and respects master/music/SFX/ambience
sliders.

## Determinism and tests

The city generator is seeded (`Rng`), so layout tests can assert exact results. Narrative
systems are pure TypeScript with no DOM access and are covered by Vitest. WebGL rendering and
DOM wiring are exercised by the dev server; the build is type-checked with strict TypeScript.
