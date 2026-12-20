/** The five competing organisations of Aurelia. */
export type FactionId = 'vantage' | 'nsd' | 'freeCircuit' | 'ironVeil' | 'outlanders';

export interface FactionRank {
  min: number;
  name: string;
}

export interface FactionDef {
  id: FactionId;
  name: string;
  short: string;
  color: string;
  accent: string;
  description: string;
  agenda: string;
  ranks: FactionRank[];
  /** What the player gets at high reputation — used by the dossier UI. */
  rewards: string[];
  startingRep: number;
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  vantage: {
    id: 'vantage',
    name: 'Vantage Systems',
    short: 'VANTAGE',
    color: '#d9a95c',
    accent: '#8a6a34',
    description:
      'Aurelia\'s infrastructure giant. It runs the grid, the transit network and most of the public cloud. Its CEO, Victor Hale, is the most trusted man in the country.',
    agenda: 'Stability through ownership. Everything works when Vantage owns it.',
    ranks: [
      { min: -100, name: 'Liability' },
      { min: -30, name: 'Unknown' },
      { min: 10, name: 'Consultant' },
      { min: 40, name: 'Trusted Asset' },
      { min: 75, name: 'Inner Circle' },
    ],
    rewards: ['Corporate access passes', 'Vantage coupe discount', 'Private security response'],
    startingRep: 0,
  },
  nsd: {
    id: 'nsd',
    name: 'National Security Division',
    short: 'NSD',
    color: '#7fa6c8',
    accent: '#415f78',
    description:
      'The government\'s internal security service, rebuilt after the Blackout. Director Elena Voss answers to a cabinet that no longer trusts its own grid.',
    agenda: 'Contain the truth. Protect the country from what it cannot explain.',
    ranks: [
      { min: -100, name: 'Flagged' },
      { min: -30, name: 'Observed' },
      { min: 10, name: 'Cooperative' },
      { min: 40, name: 'Cleared' },
      { min: 75, name: 'Asset of Record' },
    ],
    rewards: ['Reduced district heat', 'Case file access', 'Checkpoint clearance'],
    startingRep: 0,
  },
  freeCircuit: {
    id: 'freeCircuit',
    name: 'The Free Circuit',
    short: 'FREE CIRCUIT',
    color: '#7fd0d8',
    accent: '#366a70',
    description:
      'Independent engineers, splicers and information activists keeping the old open network alive under the city. Daniel Cross used to run with them.',
    agenda: 'No one should own the switch. Keep the grid open.',
    ranks: [
      { min: -100, name: 'Blacklisted' },
      { min: -30, name: 'Unknown' },
      { min: 10, name: 'Known Hand' },
      { min: 40, name: 'Circuit Runner' },
      { min: 75, name: 'Ghost Line' },
    ],
    rewards: ['Free repairs', 'Relay maps', 'Backdoor access to ORION nodes'],
    startingRep: 0,
  },
  ironVeil: {
    id: 'ironVeil',
    name: 'Iron Veil',
    short: 'IRON VEIL',
    color: '#b45a4e',
    accent: '#6d2f28',
    description:
      'The port syndicate. Smuggling, protection and a great deal of freight that never appears on manifests. They respect usefulness, not loyalty.',
    agenda: 'Everything has a price, including the truth.',
    ranks: [
      { min: -100, name: 'Marked' },
      { min: -30, name: 'Debt' },
      { min: 10, name: 'Useful' },
      { min: 40, name: 'Trusted' },
      { min: 75, name: 'Veilbound' },
    ],
    rewards: ['Black-market purchases', 'Freight contracts', 'Quiet passage through the docks'],
    startingRep: -10,
  },
  outlanders: {
    id: 'outlanders',
    name: 'The Outlanders',
    short: 'OUTLANDERS',
    color: '#9fbe7a',
    accent: '#4f6238',
    description:
      'Communities living off-grid beyond the city limits. They trade, they keep records the government deleted, and they remember who helped them.',
    agenda: 'The grid failed once. Do not let it own what comes next.',
    ranks: [
      { min: -100, name: 'Intruder' },
      { min: -30, name: 'Stranger' },
      { min: 10, name: 'Friend of the Road' },
      { min: 40, name: 'Longroad Ally' },
      { min: 75, name: 'Kin' },
    ],
    rewards: ['Off-grid caches', 'Safe passage to Greenvale (future region)', 'Archive fragments'],
    startingRep: 0,
  },
};

export const FACTION_ORDER: FactionId[] = ['vantage', 'nsd', 'freeCircuit', 'ironVeil', 'outlanders'];

export function factionRank(def: FactionDef, rep: number): string {
  let name = def.ranks[0].name;
  for (const rank of def.ranks) {
    if (rep >= rank.min) name = rank.name;
  }
  return name;
}

export function factionColor(id: FactionId): string {
  return FACTIONS[id].color;
}
