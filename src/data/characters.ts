/**
 * Original cast of ECLIPSE. Each character is a positioned, interactive NPC
 * with an outfit, a personality note and a dialogue tree id.
 */
import type { Outfit } from '../entities/PlayerModel';
import type { FactionId } from '../systems/Factions';

export interface CharacterDef {
  id: string;
  name: string;
  role: string;
  faction: FactionId | null;
  bio: string;
  outfit: Outfit;
  x: number;
  z: number;
  /** Model facing (radians, +Z forward). */
  yaw: number;
  treeId: string;
  /** Shown in the contacts screen. */
  phone: string;
  intro?: string;
}

export const CHARACTERS: CharacterDef[] = [
  {
    id: 'daniel',
    name: 'Daniel Cross',
    role: 'Mechanic · former ORION engineer',
    faction: 'freeCircuit',
    bio:
      'Ran ORION grid integration until 2041. Walked out three weeks before the Blackout and never explained why. Now he builds fast cars and asks fewer questions than he used to.',
    outfit: {
      jacket: '#5f5a48',
      trousers: '#2f3336',
      shoes: '#1b1c1a',
      hair: '#4a4038',
      skin: '#8d6a4e',
      shirt: '#8e9184',
    },
    x: 196,
    z: 184,
    yaw: Math.PI,
    treeId: 'daniel',
    phone: 'Aurelia 0441-CROSS',
    intro: 'Kept your car for five years. Never moved it. Never sold it.',
  },
  {
    id: 'maya',
    name: 'Maya Reed',
    role: 'Investigative journalist',
    faction: 'freeCircuit',
    bio:
      'Writes for an outlet that no longer prints. Broke the Rowan Street tenancy scandal in 2043 and has been followed home ever since. She keeps every source, including the ones she does not trust.',
    outfit: {
      jacket: '#3a4a52',
      trousers: '#26282c',
      shoes: '#191a1b',
      hair: '#2b1f19',
      skin: '#a87d5c',
      shirt: '#c7cdc9',
    },
    x: -64,
    z: 48,
    yaw: 0.9,
    treeId: 'maya',
    phone: 'Aurelia 0922-REED',
    intro: 'The only journalist still asking what happened at 04:12 on the night of the Blackout.',
  },
  {
    id: 'elena',
    name: 'Elena Voss',
    role: 'Director, National Security Division',
    faction: 'nsd',
    bio:
      'Led the NSD response to the Blackout at thirty-one. Kept the country running on emergency authority that was never lifted. Believes the truth is a controlled substance.',
    outfit: {
      jacket: '#2c3540',
      trousers: '#1e232a',
      shoes: '#111315',
      hair: '#5b4a3a',
      skin: '#c09a7c',
      shirt: '#dbe0e2',
    },
    x: 49,
    z: -30.5,
    yaw: Math.PI,
    treeId: 'elena',
    phone: 'NSD · extension 1',
    intro: 'Answers to a cabinet that no longer trusts the grid it is protecting.',
  },
  {
    id: 'victor',
    name: 'Victor Hale',
    role: 'CEO, Vantage Systems',
    faction: 'vantage',
    bio:
      'Built Vantage from a grid consultancy into the company that owns Aurelia\'s infrastructure. Charming in person, which is the most dangerous thing about him.',
    outfit: {
      jacket: '#23282c',
      trousers: '#191c1f',
      shoes: '#0d0e0f',
      hair: '#b9b3a8',
      skin: '#d3ab88',
      shirt: '#e8e4d8',
    },
    x: 33,
    z: 19.5,
    yaw: Math.PI,
    treeId: 'victor',
    phone: 'Vantage · office of the CEO',
    intro: 'Owns the switches, the wires and most of the people who maintain them.',
  },
  {
    id: 'joss',
    name: 'Joss',
    role: 'Courier · Lumen regular',
    faction: 'ironVeil',
    bio:
      'Runs packages across Harborline and never asks what is inside. Cheerful, fast, and one bad week away from leaving the city for good.',
    outfit: {
      jacket: '#6a4d3a',
      trousers: '#2b2f33',
      shoes: '#1d1c19',
      hair: '#1d1a17',
      skin: '#8a6647',
      shirt: '#a9b1a6',
    },
    x: 113,
    z: -27.5,
    yaw: Math.PI,
    treeId: 'joss',
    phone: 'Aurelia 0770-JOSS',
  },
  {
    id: 'nia',
    name: 'Nia Okafor',
    role: 'Owner, Lumen Arcade & Café',
    faction: null,
    bio:
      'Inherited the arcade from her brother and turned the back room into the only place in Harborline where people talk without checking the door.',
    outfit: {
      jacket: '#4a3c33',
      trousers: '#2a2724',
      shoes: '#191614',
      hair: '#1a1613',
      skin: '#6d4c33',
      shirt: '#c9bda6',
    },
    x: 124,
    z: -28,
    yaw: Math.PI,
    treeId: 'nia',
    phone: 'Lumen Arcade · counter',
  },
  {
    id: 'kai',
    name: 'Kai',
    role: 'Harbour kiosk vendor',
    faction: 'outlanders',
    bio:
      'Sells coffee, tickets and rumours at the harbour kiosk. Grew up off-grid in Greenvale and still calls the city "the wiring".',
    outfit: {
      jacket: '#4f5a41',
      trousers: '#32352c',
      shoes: '#1c1d17',
      hair: '#221c16',
      skin: '#b08a66',
      shirt: '#9aa08c',
    },
    x: 289,
    z: 22,
    yaw: Math.PI,
    treeId: 'kai',
    phone: 'Harbour kiosk',
  },
];

export const CHARACTERS_BY_ID: Record<string, CharacterDef> = Object.fromEntries(
  CHARACTERS.map((c) => [c.id, c]),
);

/** People who matter to the story but are not physically in this build. */
export const OFFSTAGE_CHARACTERS = [
  {
    id: 'lena',
    name: 'Lena Carter',
    role: "Alex's sister · ORION systems analyst",
    status: 'Unknown — missing since the Blackout',
    bio:
      "Alex's younger sister. Worked on ORION's relay layer. Her personnel file was deleted, her apartment re-let, and the only surviving record is a voicemail dated three hours before the Blackout.",
  },
];
