/**
 * THE BLACKOUT FILES — mission data.
 *
 * This build ships the prologue, Chapter 1 and three side contracts. Chapters
 * 2–6 are authored as roadmap entries in docs/ROADMAP.md, not as playable
 * content, and the UI labels them accordingly.
 */
import type { MissionDef } from '../systems/Missions';

export const MISSIONS: MissionDef[] = [
  {
    id: 'five-years-missing',
    title: 'Five Years Missing',
    chapter: 0,
    chapterTitle: 'PROLOGUE — FIVE YEARS MISSING',
    giver: 'Daniel Cross',
    summary: 'You came back to Aurelia with nothing but a borrowed coat and a name nobody remembers.',
    description:
      'Daniel Cross kept your car and your silence. Five years after the Blackout, you step back into Harborline and the first thing you need is a reason to stay.',
    autoStart: true,
    marker: { x: 200, z: 186 },
    markerColor: '#d9a95c',
    objectives: [
      {
        id: 'forecourt',
        type: 'reach',
        title: 'Walk to the workshop forecourt',
        hint: 'WASD to move · Shift to sprint · V to switch camera',
        target: { x: 198, z: 181, radius: 5 },
      },
      {
        id: 'meet-daniel',
        type: 'talk',
        title: 'Talk to Daniel Cross',
        hint: 'Press E when the prompt appears',
        target: { npcId: 'daniel' },
      },
      {
        id: 'take-car',
        type: 'vehicle_enter',
        title: 'Get into the Kestrel GT',
        hint: 'Press F beside the car',
        target: { vehicleId: 'veh_kestrel', x: 186, z: 186 },
      },
      {
        id: 'drive-plaza',
        type: 'drive_to',
        title: 'Drive to Central Plaza',
        hint: 'W / S accelerate & brake · A / D steer · Space handbrake',
        target: { x: -40, z: 40, radius: 16 },
      },
      {
        id: 'find-maya',
        type: 'talk',
        title: 'Find Maya Reed at the memorial',
        hint: 'She is waiting by the Blackout memorial',
        target: { npcId: 'maya' },
      },
      {
        id: 'read-memorial',
        type: 'examine',
        title: 'Examine the Blackout memorial',
        hint: 'Press E at the obelisk',
        target: { x: -58, z: 55, radius: 3, interactableId: 'memorial-plaque' },
      },
      {
        id: 'decide-maya',
        type: 'choice',
        title: 'Decide how much to tell Maya',
        target: { x: -58, z: 55, radius: 12 },
      },
    ],
    choice: {
      id: 'tell-maya',
      prompt: 'Maya asks where you have been for five years. What do you tell her?',
      options: [
        {
          id: 'truth',
          label: 'Tell her the truth — the erased records, the missing weeks.',
          detail: 'Maya trusts people who give her something real. The Free Circuit will hear about it.',
          effects: [
            { type: 'relation', npcId: 'maya', amount: 16 },
            { type: 'faction', faction: 'freeCircuit', amount: 6, reason: 'Shared the erased-records story with Maya' },
            { type: 'memory', id: 'choice:told-maya', category: 'choice', summary: 'Told Maya Reed the truth about the missing five years.', value: 'truth' },
            { type: 'flag', key: 'mayaTrustsAlex', value: true },
            { type: 'notify', text: 'Maya will remember that you trusted her.', kind: 'info' },
          ],
        },
        {
          id: 'vague',
          label: 'Keep it vague. You do not know her yet.',
          detail: 'Safer — but Maya reads people for a living.',
          effects: [
            { type: 'relation', npcId: 'maya', amount: -7 },
            { type: 'memory', id: 'choice:withheld-maya', category: 'choice', summary: 'Refused to explain the missing five years to Maya Reed.', value: 'vague' },
            { type: 'flag', key: 'mayaSuspicious', value: true },
            { type: 'notify', text: 'Maya noticed what you left out.', kind: 'warn' },
          ],
        },
      ],
    },
    onComplete: [
      { type: 'money', amount: 800, reason: 'Prologue completed — Five Years Missing' },
      { type: 'item', id: 'relay-map', count: 1 },
      { type: 'memory', id: 'story:prologue-complete', category: 'story', summary: 'Returned to Aurelia and reconnected with Maya Reed at the Blackout memorial.', value: true },
      { type: 'chapter', chapter: 1, title: 'CHAPTER 1 — THE RETURN' },
      { type: 'notify', text: 'Chapter 1 unlocked: The Return', kind: 'success' },
    ],
  },
  {
    id: 'the-return',
    title: 'The Return',
    chapter: 1,
    chapterTitle: 'CHAPTER 1 — THE RETURN',
    giver: 'Maya Reed',
    summary: 'Relay Station 14 was decommissioned in 2041. It has been drawing power ever since.',
    description:
      'Maya has a lead: an abandoned ORION relay on the industrial fringe that never stopped pulling current. Get inside before Vantage notices.',
    requires: { mission: 'five-years-missing' },
    marker: { x: -200, z: -200 },
    markerColor: '#7fd0d8',
    objectives: [
      {
        id: 'drive-substation',
        type: 'drive_to',
        title: 'Drive to Relay Station 14',
        hint: 'Industrial fringe, south-west of the district',
        target: { x: -177, z: -200, radius: 15 },
      },
      {
        id: 'open-shed',
        type: 'examine',
        title: 'Break into the relay shed',
        hint: 'Press E at the shed door',
        target: { x: -186, z: -202.2, radius: 3.4, interactableId: 'relay-shed-door' },
      },
      {
        id: 'read-console',
        type: 'examine',
        title: 'Pull the relay logs',
        hint: 'The console is on the east wall of the shed',
        target: { x: -181.4, z: -206, radius: 3.2, interactableId: 'relay-console' },
        onComplete: [
          { type: 'item', id: 'intel-chip', count: 1 },
          { type: 'memory', id: 'discovery:relay-14', category: 'discovery', summary: 'Recovered ORION relay logs from Relay Station 14.', value: true },
          { type: 'notify', text: 'Recovered: ORION Intel Chip', kind: 'success' },
        ],
      },
      {
        id: 'yard-sweep',
        type: 'reach',
        title: 'Search the transformer yard',
        hint: 'Something is still warm in the yard',
        target: { x: -206, z: -190, radius: 6 },
        onComplete: [
          { type: 'money', amount: 240, reason: 'Salvaged components from the transformer yard' },
          { type: 'notify', text: 'Salvaged a control module (A$240 value).', kind: 'info' },
        ],
        optional: true,
      },
      {
        id: 'decide-logs',
        type: 'choice',
        title: 'Decide who gets the relay logs',
        target: { x: -190, z: -196, radius: 14 },
      },
      {
        id: 'report-daniel',
        type: 'talk',
        title: 'Bring the logs to Daniel Cross',
        hint: 'Cross Motors, east side',
        target: { npcId: 'daniel' },
      },
    ],
    choice: {
      id: 'relay-logs',
      prompt: 'The relay logs prove the Blackout was engineered. Who do you send them to?',
      options: [
        {
          id: 'maya',
          label: 'Send them to Maya Reed. Publish it.',
          detail: 'The Free Circuit will protect the leak. Vantage will not forgive it.',
          effects: [
            { type: 'faction', faction: 'freeCircuit', amount: 12, reason: 'Leaked relay logs to the Free Circuit' },
            { type: 'faction', faction: 'vantage', amount: -10, reason: 'Leaked relay logs to the Free Circuit' },
            { type: 'relation', npcId: 'maya', amount: 12 },
            { type: 'memory', id: 'choice:logs-to-maya', category: 'choice', summary: 'Sent the ORION relay logs to Maya Reed instead of the authorities.', value: 'maya' },
            { type: 'heat', district: 'Harborline', amount: 12 },
          ],
        },
        {
          id: 'elena',
          label: 'Send them to Director Elena Voss. Go through channels.',
          detail: 'The NSD may bury it — or may act. Vantage stays calm.',
          effects: [
            { type: 'faction', faction: 'nsd', amount: 12, reason: 'Handed relay logs to the NSD' },
            { type: 'faction', faction: 'freeCircuit', amount: -6, reason: 'Handed relay logs to the NSD' },
            { type: 'relation', npcId: 'elena', amount: 10 },
            { type: 'memory', id: 'choice:logs-to-nsd', category: 'choice', summary: 'Handed the ORION relay logs to Director Elena Voss.', value: 'nsd' },
            { type: 'flag', key: 'elenaHasLogs', value: true },
          ],
        },
        {
          id: 'keep',
          label: 'Keep them. Nobody gets this until you understand it.',
          detail: 'Nobody trusts you more. Nobody owes you anything either.',
          effects: [
            { type: 'faction', faction: 'ironVeil', amount: 6, reason: 'Kept the logs — the Veil respects leverage' },
            { type: 'faction', faction: 'freeCircuit', amount: -4, reason: 'Withheld the logs' },
            { type: 'memory', id: 'choice:logs-kept', category: 'choice', summary: 'Kept the ORION relay logs and told nobody.', value: 'keep' },
            { type: 'flag', key: 'alexHoldsLogs', value: true },
          ],
        },
      ],
    },
    onComplete: [
      { type: 'money', amount: 1400, reason: 'Chapter 1 completed — The Return' },
      { type: 'relation', npcId: 'daniel', amount: 10 },
      { type: 'memory', id: 'story:chapter1-complete', category: 'story', summary: 'Chapter 1 complete: the return to Relay Station 14 and the ORION logs.', value: true },
      { type: 'chapter', chapter: 2, title: 'CHAPTER 2 — BROKEN ALLIANCES (in production)' },
    ],
  },
  {
    id: 'hot-cargo',
    title: 'Hot Cargo',
    chapter: 1,
    chapterTitle: 'SIDE CONTRACT',
    giver: 'Joss (courier)',
    summary: 'A parcel is late, the recipient is impatient, and Joss cannot leave her post.',
    description: 'Collect a sealed parcel from the harbour depot and run it to the Lumen Arcade kiosk. Do not open it.',
    requires: { mission: 'five-years-missing' },
    side: true,
    marker: { x: 114, z: -29 },
    markerColor: '#b45a4e',
    objectives: [
      { id: 'talk-joss', type: 'talk', title: 'Talk to Joss at the Lumen terrace', target: { npcId: 'joss' } },
      {
        id: 'collect-parcel',
        type: 'reach',
        title: 'Collect the parcel from the harbour depot',
        hint: 'Pier Nine, south-east waterfront',
        target: { x: 244, z: -148, radius: 6 },
        onComplete: [
          { type: 'item', id: 'parcel', count: 1 },
          { type: 'notify', text: 'Parcel collected — deliver it to the Lumen kiosk', kind: 'info' },
        ],
      },
      {
        id: 'deliver-parcel',
        type: 'deliver',
        title: 'Deliver the parcel to the Lumen Arcade',
        hint: 'Time limit: 4 minutes',
        target: { x: 120, z: -28, radius: 7 },
        timeLimit: 240,
        requireItem: 'parcel',
        consumeItem: true,
      },
      { id: 'talk-back', type: 'talk', title: 'Check back with Joss', target: { npcId: 'joss' } },
    ],
    onComplete: [
      { type: 'money', amount: 450, reason: 'Courier contract — Hot Cargo' },
      { type: 'faction', faction: 'ironVeil', amount: 6, reason: 'Completed a Veil-adjacent courier run' },
      { type: 'relation', npcId: 'joss', amount: 10 },
      { type: 'memory', id: 'story:hot-cargo', category: 'story', summary: 'Ran a sealed parcel for Joss without opening it.', value: true },
    ],
  },
  {
    id: 'static',
    title: 'Static',
    chapter: 1,
    chapterTitle: 'SIDE INVESTIGATION',
    giver: 'Maya Reed',
    summary: 'Three neighbourhood relays under the city are broadcasting a signal that should not exist.',
    description: 'Find the three relay cabinets Maya flagged, read them, then report back.',
    requires: { mission: 'the-return' },
    side: true,
    marker: { x: -152, z: 80 },
    markerColor: '#7fd0d8',
    objectives: [
      {
        id: 'node-1',
        type: 'examine',
        title: 'Scan relay node — Rowan Street',
        target: { x: -152, z: 80, radius: 3.2, interactableId: 'relay-node-1' },
      },
      {
        id: 'node-2',
        type: 'examine',
        title: 'Scan relay node — Lantern Row',
        target: { x: 122, z: 152, radius: 3.2, interactableId: 'relay-node-2' },
      },
      {
        id: 'node-3',
        type: 'examine',
        title: 'Scan relay node — Transit Central',
        target: { x: 44, z: -75.5, radius: 3.2, interactableId: 'relay-node-3' },
        onComplete: [
          { type: 'memory', id: 'discovery:relay-sweep', category: 'discovery', summary: 'Swept three neighbourhood relays broadcasting an unknown ORION signal.', value: true },
          { type: 'notify', text: 'Signal triangulated — report to Maya', kind: 'info' },
        ],
      },
      { id: 'report-maya', type: 'talk', title: 'Report to Maya Reed', target: { npcId: 'maya' } },
    ],
    onComplete: [
      { type: 'money', amount: 700, reason: 'Investigation — Static' },
      { type: 'faction', faction: 'freeCircuit', amount: 9, reason: 'Mapped rogue ORION relays for the Circuit' },
      { type: 'relation', npcId: 'maya', amount: 10 },
      { type: 'item', id: 'intel-chip', count: 1 },
    ],
  },
  {
    id: 'streetline',
    title: 'Streetline',
    chapter: 1,
    chapterTitle: 'SIDE RACE',
    giver: 'Cross Motors',
    summary: 'Five checkpoints across Harborline. The circuit does not wait.',
    description: 'Drive through all five checkpoints before the clock runs out. Two minutes, forty seconds.',
    requires: { mission: 'five-years-missing' },
    side: true,
    marker: { x: 186, z: 186 },
    markerColor: '#d9a95c',
    failure: { type: 'timer', seconds: 160, message: 'You ran out of time on the Streetline circuit.' },
    objectives: [
      { id: 'cp-1', type: 'drive_to', title: 'Checkpoint 1 — Transit underpass', target: { x: 0, z: -252, radius: 14 } },
      { id: 'cp-2', type: 'drive_to', title: 'Checkpoint 2 — South harbour', target: { x: 252, z: -140, radius: 14 } },
      { id: 'cp-3', type: 'drive_to', title: 'Checkpoint 3 — Foundry Row', target: { x: 252, z: 200, radius: 14 } },
      { id: 'cp-4', type: 'drive_to', title: 'Checkpoint 4 — West industrial', target: { x: -252, z: 160, radius: 14 } },
      { id: 'cp-5', type: 'drive_to', title: 'Finish — Cross Motors', target: { x: 186, z: 186, radius: 16 } },
    ],
    onComplete: [
      { type: 'money', amount: 1100, reason: 'Streetline circuit winnings' },
      { type: 'faction', faction: 'freeCircuit', amount: 5, reason: 'Beat the Streetline circuit' },
      { type: 'memory', id: 'story:streetline', category: 'story', summary: 'Won the Streetline circuit through Harborline.', value: true },
    ],
  },
];

export const CAMPAIGN_CHAPTERS = [
  { number: 0, title: 'Five Years Missing', status: 'Playable' },
  { number: 1, title: 'The Return', status: 'Playable' },
  { number: 2, title: 'Broken Alliances', status: 'In production — not in this build' },
  { number: 3, title: 'Silent Networks', status: 'In production — not in this build' },
  { number: 4, title: 'The False Horizon', status: 'In production — not in this build' },
  { number: 5, title: 'City of Betrayal', status: 'In production — not in this build' },
  { number: 6, title: 'Last Horizon', status: 'In production — not in this build' },
];

export const ENDINGS = [
  { id: 'open-horizon', name: 'THE OPEN HORIZON', description: 'The grid is released to the public.', implemented: false },
  { id: 'controlled-future', name: 'THE CONTROLLED FUTURE', description: 'Vantage keeps the infrastructure — and the country.', implemented: false },
  { id: 'independent-aurelia', name: 'THE INDEPENDENT AURELIA', description: 'Regions go off-grid and self-govern.', implemented: false },
  { id: 'silent-truth', name: 'THE SILENT TRUTH', description: 'The truth is buried, and so is everyone who found it.', implemented: false },
];
