/** Items, properties and businesses available in Harborline. */
export type ItemId =
  | 'medkit'
  | 'intel-chip'
  | 'relay-map'
  | 'parcel'
  | 'evidence-drive'
  | 'vehicle-part'
  | 'coffee'
  | 'ticket'
  | 'access-pass';

export interface ItemDef {
  id: ItemId;
  name: string;
  description: string;
  /** Non-stackable story items keep a single entry. */
  stack: number;
  value: number;
  usable: boolean;
  consumable?: boolean;
  heal?: number;
}

export const ITEMS: Record<ItemId, ItemDef> = {
  medkit: {
    id: 'medkit',
    name: 'Field Medkit',
    description: 'A compact trauma kit. Restores 45 health.',
    stack: 5,
    value: 90,
    usable: true,
    consumable: true,
    heal: 45,
  },
  'intel-chip': {
    id: 'intel-chip',
    name: 'ORION Intel Chip',
    description: 'Recovered from Relay Station 14. Encrypted, warm to the touch.',
    stack: 1,
    value: 0,
    usable: false,
  },
  'relay-map': {
    id: 'relay-map',
    name: 'Relay Overlay Map',
    description: 'A Free Circuit map of the old grid nodes under Harborline.',
    stack: 1,
    value: 0,
    usable: false,
  },
  parcel: {
    id: 'parcel',
    name: 'Sealed Parcel',
    description: 'Courier cargo for the Lumen Arcade. Do not open. Probably.',
    stack: 1,
    value: 0,
    usable: false,
  },
  'evidence-drive': {
    id: 'evidence-drive',
    name: 'Blackout Evidence Drive',
    description: 'Five years of logs proving the Blackout was triggered, not accidental.',
    stack: 1,
    value: 0,
    usable: false,
  },
  'vehicle-part': {
    id: 'vehicle-part',
    name: 'Salvaged Control Module',
    description: 'A rare drive-by-wire module. Can be sold or fitted at Cross Motors.',
    stack: 3,
    value: 320,
    usable: false,
  },
  coffee: {
    id: 'coffee',
    name: 'Harbour Coffee',
    description: 'Hot, bitter and keeping the city upright. Restores 10 health.',
    stack: 5,
    value: 12,
    usable: true,
    consumable: true,
    heal: 10,
  },
  ticket: {
    id: 'ticket',
    name: 'Transit Ticket',
    description: 'A single ride on the Aurelia Transit network.',
    stack: 5,
    value: 5,
    usable: false,
  },
  'access-pass': {
    id: 'access-pass',
    name: 'Vantage Access Pass',
    description: 'Contractor credentials. Opens Vantage service doors.',
    stack: 1,
    value: 0,
    usable: false,
  },
};

export interface PropertyDef {
  id: string;
  name: string;
  district: string;
  kind: 'home' | 'business';
  price: number;
  incomePerDay: number;
  description: string;
  /** Marker position on the map. */
  x: number;
  z: number;
  /** Requirement shown in the UI before purchase is allowed. */
  requirement?: string;
}

export const PROPERTIES: Record<string, PropertyDef> = {
  safehouse: {
    id: 'safehouse',
    name: 'Carter Safehouse',
    district: 'Rowan Street',
    kind: 'home',
    price: 0,
    incomePerDay: 0,
    description: 'A fourth-floor walk-up leased under an alias. Bed, wardrobe, terminal and parking.',
    x: -108,
    z: 106.4,
  },
  lumen: {
    id: 'lumen',
    name: 'Lumen Arcade — Partner Stake',
    district: 'Lumen Row',
    kind: 'business',
    price: 18000,
    incomePerDay: 340,
    description: 'A 30% stake in the arcade and café. Nia keeps the books honest, mostly.',
    x: 120,
    z: -30,
  },
  workshop: {
    id: 'workshop',
    name: 'Cross Motors — Service Contract',
    district: 'Foundry Row',
    kind: 'business',
    price: 26000,
    incomePerDay: 480,
    description: 'A revenue share on mechanical work. Unlocks free repairs when the bay is staffed.',
    x: 206,
    z: 190,
  },
};
