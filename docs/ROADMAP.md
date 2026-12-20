# Roadmap and production notes

This document is deliberately honest about what exists. The browser edition ships the
prologue, Chapter 1 and three side contracts. Everything else is planned work, not hidden
content.

## Content status

| Chapter | Title | Status |
| --- | --- | --- |
| 0 | Five Years Missing (prologue) | Playable |
| 1 | The Return | Playable |
| 2 | Broken Alliances | Not in this build |
| 3 | Silent Networks | Not in this build |
| 4 | The False Horizon | Not in this build |
| 5 | City of Betrayal | Not in this build |
| 6 | Last Horizon | Not in this build |

Side contracts in this build: **Hot Cargo**, **Static**, **Streetline**.

Endings are authored as four authored outcomes (*The Open Horizon*, *The Controlled Future*,
*The Independent Aurelia*, *The Silent Truth*) and are shown as **locked** in the UI. None is
implemented; the story stops after the chapter 1 decision.

## Planned content work

1. **Chapters 2–3.** Expand the ORION conspiracy beyond Relay Station 14, introduce the Iron
   Veil and NSD as playable factions, and add two more interiors (Lumen Arcade back room,
   Cross Motors bay) using the existing interior shell pattern.
2. **Chapter 4–6 and endings.** Convert the four endings from data stubs into finale missions
   that read faction reputation, Maya/Daniel trust and which logs decision the player made.
3. **More districts.** Greenvale, Solara Coast, Frostpeak and Redhaven exist as labels; each
   needs layout, landmarks, ambient density and a travel link before it can be claimed.
4. **Side content.** Repeatable courier and circuit contracts already fit the mission schema;
   they need givers, markers and reward tuning.
5. **Combat and stealth.** Explicitly out of scope for this build. If added, it should reuse
   the effect bus for consequences (heat, faction standing, injuries) rather than bolt a
   separate damage model onto the narrative.

## Multiplayer architecture (not implemented)

There is no networking code, no server and no lobby in this repository. The In-Game
**Multiplayer** screen states this. The intended architecture, if it is built, is:

- **Authority:** a dedicated authoritative server owns player positions, vehicle state, mission
  progress and economy transactions. The browser is a prediction client.
- **Tick:** 20 Hz simulation snapshots, client-side interpolation, rewind-based hit validation
  if combat exists.
- **Transport:** WebSocket or WebTransport with a compact binary snapshot format; HTTP only for
  account/session setup.
- **Sessions:** 2–4 player co-op in the open district plus instanced mission interiors.
  Single-player saves and multiplayer characters are separate to avoid economy exploits.
- **Narrative:** missions remain host-authoritative; choices are recorded once and broadcast as
  events. World Memory is per-player, faction reputation is per-session.
- **Anti-cheat:** server-side validation of purchases, mission rewards and vehicle state;
  never trust client currency mutations.

## Technical debt / next engineering tasks

- Headless browser testing is not set up in this environment (Chromium download is blocked).
  The build is covered by strict type-checking, Vitest suites and manual/dev-server checks;
  Playwright is the obvious next step in CI.
- `Vehicle.ts` derives pitch acceleration from a temporary vector; replace with an explicit
  `prevForwardSpeed` field.
- Replace remaining numeric `DynamicDrawUsage` magic values in the instanced traffic and
  pedestrian meshes with the three.js constant.
- Consider splitting the 845 kB single bundle (three.js dominates) with dynamic imports if
  load time becomes a concern. It is currently cached and gzips to ~229 kB.
- Additional interiors beyond the safehouse, and route-following NPC schedules, are the
  largest remaining atmosphere wins.
