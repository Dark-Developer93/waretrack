// Static reference data. Everything here is fictional sample data for the simulation.

export interface Carrier { name: string; cab: string; ink: string; trailer: string }
export const CARRIERS: Carrier[] = [
  { name: 'WareTrack', cab: '#2f6bff', ink: '#2f6bff', trailer: '#ffffff' },   // own fleet, outbound
  { name: 'Skyline', cab: '#f4f6fb', ink: '#1f2f66', trailer: '#ffffff' },
  { name: 'Kestrel', cab: '#19a79b', ink: '#11756c', trailer: '#ffffff' },
  { name: 'Nordhaul', cab: '#f08a3c', ink: '#c45f14', trailer: '#ffffff' },
];

// How a pallet of each product looks in the 3D view (the load's highlight colour; bodies render a shade darker).
export const KINDS = {
  carton: '#efbf85',
  kraft: '#d9a064',
  white: '#fbfaf4',
  crate: '#4c7dff',
  chilled: '#c4e9f7',
  glass: '#f4c5d3',
  drum: '#f2c230',
} as const;
export type PalletKind = keyof typeof KINDS;

// name, kind, icon, units per pallet
export const CATALOG: [name: string, kind: PalletKind, icon: string, unitsPer: number][] = [
  ['Cardboard Box (M)', 'carton', 'box', 6],
  ['Plastic Container', 'crate', 'crate', 1],
  ['Safety Helmet', 'white', 'helmet', 2],
  ['Packing Tape', 'kraft', 'roll', 12],
  ['Stretch Wrap', 'white', 'roll', 4],
  ['Shipping Labels', 'kraft', 'tag', 20],
  ['Work Gloves', 'carton', 'glove', 8],
  ['Storage Bin (L)', 'crate', 'crate', 2],
  ['Bubble Mailer', 'carton', 'box', 10],
  ['Corner Protector', 'kraft', 'box', 14],
  ['Hi-Vis Vest', 'white', 'helmet', 5],
  ['Parts Tote', 'crate', 'crate', 3],
];

export interface SiteDef {
  id: string; name: string; address: string;
  bays: number; forklifts: number; capacity: number;
  /** mean minutes between two bookings */
  meanGap: number;
  /** how often a truck runs late */
  delayP: number;
  /** deliveries before this run, for the 30-day figure */
  base: { done: number; onTime: number; prev: number };
  places: string[];
  /** not there at the start: the player opens it */
  opens?: boolean;
  /** places in the catalogue it stocks, instead of the usual four */
  stock?: number[];
}
export const SITES: SiteDef[] = [
  {
    id: 'WH-01', name: 'Riverside Hub', address: '12 Riverside Dr, Newark NJ',
    bays: 3, forklifts: 3, capacity: 1800, meanGap: 17, delayP: 0.1,
    base: { done: 1176, onTime: 1134, prev: 0.962 },
    places: ['Philadelphia, PA', 'Trenton, NJ', 'Allentown, PA', 'Wilmington, DE', 'Stamford, CT', 'Albany, NY'],
  },
  {
    id: 'WH-02', name: 'Northgate Depot', address: '48 Canal St, Columbus OH',
    bays: 2, forklifts: 2, capacity: 1200, meanGap: 25, delayP: 0.14,
    base: { done: 842, onTime: 791, prev: 0.946 },
    places: ['Dayton, OH', 'Cincinnati, OH', 'Indianapolis, IN', 'Pittsburgh, PA', 'Toledo, OH'],
  },
  {
    id: 'WH-03', name: 'Harbor Point', address: '7 Pier Rd, Savannah GA',
    bays: 4, forklifts: 4, capacity: 2400, meanGap: 14, delayP: 0.2,
    base: { done: 1508, onTime: 1372, prev: 0.918 },
    places: ['Atlanta, GA', 'Charleston, SC', 'Jacksonville, FL', 'Macon, GA', 'Augusta, GA', 'Columbia, SC'],
  },
  // Not there at the start: the player opens it. It stocks one product of each of the other three sites
  // (`stock`: places in the catalogue), which is what lets stock be moved between them.
  {
    id: 'WH-04', name: 'Crossroads Hub', address: '1 Junction Way, Nashville TN', opens: true, stock: [0, 5, 10, 3],
    bays: 3, forklifts: 3, capacity: 2000, meanGap: 16, delayP: 0.12,
    base: { done: 420, onTime: 399, prev: 0.95 },
    places: ['Memphis, TN', 'Louisville, KY', 'Birmingham, AL', 'Knoxville, TN', 'Huntsville, AL'],
  },
];
// The sites every yard starts with.
export const STARTING = SITES.map((s, i) => (s.opens ? -1 : i)).filter((i) => i >= 0);
