/** Original fictional vehicle catalogue for Aurelia. */
export type VehicleCategory = 'sedan' | 'sports' | 'van' | 'utility' | 'bus';

export interface VehicleSpec {
  id: string;
  name: string;
  brand: string;
  category: VehicleCategory;
  /** metres */
  length: number;
  width: number;
  height: number;
  wheelbase: number;
  wheelRadius: number;
  mass: number;
  /** m/s */
  maxSpeed: number;
  reverseSpeed: number;
  /** m/s² */
  accel: number;
  brake: number;
  /** radians */
  steerMax: number;
  /** lateral grip constant (higher = less slide) */
  grip: number;
  colors: string[];
  price: number;
  seats: number;
  description: string;
}

export const VEHICLE_SPECS: Record<string, VehicleSpec> = {
  'kestrel-gt': {
    id: 'kestrel-gt',
    name: 'Kestrel GT',
    brand: 'Kestrel',
    category: 'sports',
    length: 4.42,
    width: 1.91,
    height: 1.24,
    wheelbase: 2.62,
    wheelRadius: 0.34,
    mass: 1460,
    maxSpeed: 71,
    reverseSpeed: 12,
    accel: 8.2,
    brake: 16,
    steerMax: 0.56,
    grip: 7.4,
    colors: ['#8c1f22', '#1b2530', '#c9c5bb', '#2f4a3c'],
    price: 148000,
    seats: 2,
    description: 'Rear-drive coupe tuned by Cross Motors. Sharp turn-in, loose tail when provoked.',
  },
  'meridian-s': {
    id: 'meridian-s',
    name: 'Meridian S',
    brand: 'Meridian',
    category: 'sedan',
    length: 4.78,
    width: 1.86,
    height: 1.44,
    wheelbase: 2.82,
    wheelRadius: 0.35,
    mass: 1610,
    maxSpeed: 57,
    reverseSpeed: 11,
    accel: 5.4,
    brake: 14,
    steerMax: 0.52,
    grip: 8.2,
    colors: ['#4b5057', '#1b1e22', '#a8aaa4', '#394c5c'],
    price: 62000,
    seats: 4,
    description: 'Executive sedan. Quiet, stable and forgiving in traffic.',
  },
  'haul-150': {
    id: 'haul-150',
    name: 'Haul 150',
    brand: 'Ridgeway',
    category: 'van',
    length: 5.35,
    width: 2.02,
    height: 2.28,
    wheelbase: 3.2,
    wheelRadius: 0.37,
    mass: 2380,
    maxSpeed: 39,
    reverseSpeed: 8,
    accel: 3.1,
    brake: 9.5,
    steerMax: 0.48,
    grip: 6.6,
    colors: ['#b6b2a6', '#38414a', '#6a4f3a'],
    price: 41000,
    seats: 3,
    description: 'Panel van. Slow, but it carries anything you can load into it.',
  },
  'corvid-coupe': {
    id: 'corvid-coupe',
    name: 'Corvid Coupe',
    brand: 'Vantage',
    category: 'sports',
    length: 4.6,
    width: 1.98,
    height: 1.2,
    wheelbase: 2.7,
    wheelRadius: 0.34,
    mass: 1520,
    maxSpeed: 74,
    reverseSpeed: 12,
    accel: 8.8,
    brake: 16.5,
    steerMax: 0.55,
    grip: 7.6,
    colors: ['#232a2f', '#8f9096'],
    price: 210000,
    seats: 2,
    description: 'Vantage Systems executive coupe. Corporate black with a lot of torque.',
  },
  'civic-shuttle': {
    id: 'civic-shuttle',
    name: 'Shuttle 12',
    brand: 'Aurelia Transit',
    category: 'bus',
    length: 10.8,
    width: 2.5,
    height: 3.15,
    wheelbase: 5.4,
    wheelRadius: 0.48,
    mass: 11800,
    maxSpeed: 24,
    reverseSpeed: 6,
    accel: 1.6,
    brake: 6.5,
    steerMax: 0.42,
    grip: 7.8,
    colors: ['#c8cdc9', '#2c4f60'],
    price: 0,
    seats: 30,
    description: 'City bus operated by Aurelia Transit. Not player-drivable in this build.',
  },
};

export const PLAYER_VEHICLE_IDS = ['kestrel-gt', 'meridian-s', 'haul-150'] as const;

export function specFor(id: string): VehicleSpec {
  return VEHICLE_SPECS[id] ?? VEHICLE_SPECS['kestrel-gt'];
}

/** Traffic palette: subdued, believable near-future vehicles. */
export const TRAFFIC_COLORS = [
  '#8d9096', '#1e2226', '#5d6268', '#a9a49a', '#3b4a54', '#6b6f73', '#7d2b28', '#2e4a3d', '#c3bfb4', '#2b3242',
];
