# ECLIPSE: THE LAST HORIZON — browser edition

A playable, self-contained browser prototype of **ECLIPSE: THE LAST HORIZON**, an original
near-future open-world story set in the fictional country of Aurelia.

You are Alex Carter, back in the Harborline district of Nova City after five years that nobody
can account for. The prologue and Chapter 1 are playable end to end, together with three side
contracts, a drivable city, a safehouse, a working economy and a persistent World Memory.

Everything you see and hear is generated at runtime: the district, the cars, the crowds, the
textures and the soundtrack are procedural. There are no downloaded models, image files or
audio files, and the game works offline once built.

**Play it in the browser:** <https://the-last-horizon-ashen.vercel.app>

> This repository is the **browser edition**. The Unreal Engine 5 PC production is a separate
> target and is not included here. See [Scope](#scope-and-honest-limitations).

![The Harborline forecourt at the start of a run](docs/screenshots/gameplay.jpg)

![Walking the Harborline pavement](docs/screenshots/motion.jpg)

![Main menu over the city](docs/screenshots/menu.png)

---

## Quick start

Requirements: Node.js 20+ and a browser with WebGL 2 (Chrome, Edge, Firefox or Safari 16+).

```bash
npm install
npm run dev          # http://localhost:5173
```

Production build and local preview:

```bash
npm run build        # tsc --noEmit && vite build  →  dist/
npm run preview      # serves dist/ on http://localhost:4173
```

Quality of life scripts:

```bash
npm run typecheck    # strict TypeScript, no emit
npm test             # Vitest: systems + layout regression tests
```

Click the game once to capture the mouse. `Esc` releases it and opens the pause menu.

---

## Controls

| Action | Default key |
| --- | --- |
| Move | `W` `A` `S` `D` |
| Sprint / throttle | `Shift` |
| Jump | `Space` |
| Handbrake (in a vehicle) | `Space` |
| Crouch (toggle) | `C` |
| Interact / advance dialogue | `E` |
| Enter / exit vehicle | `F` |
| Switch camera (on foot: first/third · driving: chase/far/bonnet) | `V` |
| World map | `M` |
| Phone / contacts | `P` |
| Flashlight | `L` |
| Horn | `H` |
| Pause menu | `Esc` |
| Quick save / quick load | `F5` / `F9` |
| Show control hints | `F1` |

Dialogue options can be chosen by clicking or with the number keys. All bindings are
rebindable in **Settings → Controls**, and the game also accepts a gamepad for movement,
looking and driving.

---

## What is playable

**Story**

- **Prologue — Five Years Missing.** Walk into Cross Motors, take back the Kestrel GT, drive
  to Central Plaza, meet Maya Reed at the Blackout memorial and decide how much of the missing
  five years you admit to.
- **Chapter 1 — The Return.** Follow Maya's lead to the decommissioned Relay Station 14, break
  into the shed, pull the ORION logs and decide who receives them: the Free Circuit, the NSD —
  or nobody.
- **Three side contracts**
  - *Hot Cargo* — a timed parcel run from Pier Nine to the Lumen Arcade (Joss).
  - *Static* — sweep three rogue relay cabinets for Maya after Chapter 1.
  - *Streetline* — a five-checkpoint circuit against a 2:40 clock.
- Seven speaking characters (Daniel, Maya, Elena, Victor, Joss, Nia, Kai), plus the ORION
  terminal and voicemail lines. Dialogues gate on flags, mission progress, chapter and trust.

**The city**

- Harborline district: 84 generated buildings across nine named landmarks, a road grid with
  lane markings, sidewalks, kerbs, street furniture, a park, a plaza and a waterfront
  promenade.
- Time of day with a moving sun, lit windows and street lamps; weather cycles through clear,
  overcast, rain, storm and fog, with rain puddles, lightning and wet-road handling.
- Ambient traffic that obeys traffic lights, brakes for the player and turns at junctions, and
  an instanced pedestrian crowd whose density follows the hour and the weather.
- Drivable vehicles with arcade-sim handling, damage, headlights and three camera views.
  The Kestrel GT, a Meridian sedan, a Haul-150 van and parked street cars are all enterable.

**Living in the city**

- A safehouse interior (Rowan Street) with a bed that advances time and saves, a wardrobe with
  outfit presets, and an ORION terminal that re-reads the case file.
- Economy with a wallet, a transactional ledger, an inventory, item use, property purchase and
  daily business income.
- World Memory journal: choices, discoveries, relationships, faction reputation and district
  heat. Decisions surface later in dialogue and in the pause menu.
- Versioned saves in three slots plus autosave, with backup recovery and corruption reporting.

**Interface**

- Menu, continue/new game, settings, extras (codex, controls, build notes, credits) and an
  explicitly *not operational* multiplayer screen.
- Full pause menu: interactive map, missions, inventory, character/outfit, contacts,
  properties, vehicles, World Memory journal, settings and save management.
- Diegetic HUD: vitals, compass, minimap, clock/weather, money, objective card, vehicle
  telemetry, interaction prompts, notifications and subtitles.

---

## Scope and honest limitations

These are deliberate boundaries of this build, and the in-game **Extras → Build** tab states
the same list:

- Multiplayer is **not** implemented. There is no networking, no server and no lobby. The
  planned architecture is documented in [docs/ROADMAP.md](docs/ROADMAP.md).
- Chapters 2–6 and the four endings are **not** playable. They are labelled *in production* /
  *locked* in the chapter and ending lists.
- Only the safehouse has an interior. The Lumen Arcade and Cross Motors are exterior venues
  with counters and NPCs; additional interiors are out of scope for this build.
- No combat, weapons, stealth detection or health-damage combat loop. "Health" reacts to
  traffic and falls, not to enemies.
- No boats, aircraft or helicopters. Vehicles are ground cars and a van.
- One district. Greenvale, Solara Coast, Frostpeak and Redhaven exist only as map labels.
- All art is procedural geometry and generated textures — no photogrammetry, character rigs or
  motion capture. Characters are stylised low-poly figures.
- The Unreal Engine 5 PC build and its tooling are not part of this repository.

---

## Saving

- Slots: `auto`, `1`, `2`, `3` in `localStorage` (`eclipse.save.v3.*`).
- Autosave runs every three minutes during play and after objectives, mission completion,
  property purchases, sleep and quick travel to the menu.
- Sleeping at the safehouse bed advances to the next morning and writes slot 1.
- The previous good save is kept as a backup; loading a corrupt primary slot recovers the
  backup and reports it in the UI.
- Settings and keybinds persist separately (`eclipse.settings.v1`).

## Project layout

```
index.html              app shell, HUD markup, screens and overlays
src/main.ts             bootstrap + loading + fatal-error overlay
src/game/Game.ts        orchestrator: loop, input routing, missions, saves, UI host
src/core/               utilities, event bus, settings, input
src/physics/            collision world, rays, line of sight
src/world/              layout, geometry, textures, environment, traffic, pedestrians
src/entities/           player, player model, camera rig, vehicles
src/systems/            missions, dialogue, economy, memory, factions, saves, interaction
src/data/               missions, dialogues, characters, vehicles, economy
src/audio/              synthesized WebAudio score, ambience, engine and effects
src/ui/                 HUD, map, dialogue, settings, screens (UIRoot)
tests/                  Vitest suites (systems, layout)
docs/                   architecture and roadmap
```

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Tests

```bash
npm test
```

- `tests/systems.test.ts` — save round-trips, backup recovery, slot listing, mission
  progression/choices/timers/persistence, dialogue gating and one-time options, economy and
  World Memory bounds.
- `tests/layout.test.ts` — every hand-placed interaction point, vehicle, character and loot
  spot is outside generated building footprints and inside the playable bounds; the city
  generator is deterministic; the landmarks referenced by missions exist.

Tests run in Node and do not require WebGL or a browser.
