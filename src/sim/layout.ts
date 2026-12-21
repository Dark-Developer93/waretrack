// Yard geometry derived from a site definition. Units are metres.
// x runs along the building front, z runs from the building (0) out to the road (+).

import type { BayGeo, Layout, SiteDef, SlotGeo, Stop, StoreDef, Waypoint } from './types';

export const PITCH = 9;         // distance between truck bays
export const TRUCK_L = 11.6;
export const SLOTS = 8;         // pallet positions in a bay's staging zone

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildLayout(def: Pick<SiteDef, 'bays'>): Layout {
  const n = def.bays;
  const W = n * PITCH + 6;
  const hw = W / 2;
  const zLane = 12.4;                 // cross lane between staging zones and truck rears
  const zRear = 14.6;                 // trailer rear when a truck is on the bay
  const zRoad = 34;

  const bays: BayGeo[] = Array.from({ length: n }, (_bay, i) => {
    const x = (i - (n - 1) / 2) * PITCH;
    const slots: SlotGeo[] = Array.from({ length: SLOTS }, (_slot, k) => {
      const side = k % 2 ? 1 : -1;
      const z = 4 + Math.floor(k / 2) * 2;
      return {
        x: x + side * 1.05, z,
        // a forklift serves the slot from the side lane, facing inwards
        at: { x: x + side * 3.1, z, kind: 'lane', end: side > 0 ? -Math.PI / 2 : Math.PI / 2 },
      };
    });
    return { x, slots, rear: { x, z: zRear - 1.5, kind: 'lane', end: 0 } };
  });

  // Storage areas in the yard, one per product. Forklifts pick from and put away to these.
  const aisle = hw + 7.3;
  const stores: StoreDef[] = [
    { type: 'rack', label: 'Rack A', x: hw + 5, z0: -10.5, face: 1, cap: 24,
      at: (i: number): Stop => ({ x: aisle, z: -1.4 - (i % 4) * 2.6, kind: 'lane', end: -Math.PI / 2 }) },
    { type: 'rack', label: 'Rack B', x: hw + 9.6, z0: -10.5, face: -1, cap: 24,
      at: (i: number): Stop => ({ x: aisle, z: -1.4 - (i % 4) * 2.6, kind: 'lane', end: Math.PI / 2 }) },
    { type: 'floor', label: 'Yard block C', x: hw + 15.5, z: 4, cap: 18,
      at: (i: number): Stop => ({ x: hw + 14 + (i % 3) * 1.5, z: 7.9, kind: 'lane', end: Math.PI }) },
    { type: 'floor', label: 'Yard block D', x: -hw - 14, z: 4, cap: 18,
      at: (i: number): Stop => ({ x: -hw - 15.5 + (i % 3) * 1.5, z: 7.9, kind: 'lane', end: Math.PI }) },
    // Places for goods that need special handling (see goods.js). Each is marked out and used only once
    // the site has the upgrade that opens it.
    { type: 'floor', cls: 'chilled', label: 'Cold store', x: hw + 22.5, z: 4, cap: 18,
      at: (i: number): Stop => ({ x: hw + 21 + (i % 3) * 1.5, z: 7.9, kind: 'lane', end: Math.PI }) },
    // tucked in behind block C and reached up the gap between rack B and block C: a forklift (1.6 m wide)
    // has half a metre to spare on either side there
    { type: 'floor', cls: 'fragile', label: 'Fragile cage', x: hw + 15.8, z: -7, cap: 18,
      at: (i: number): Stop => ({ x: hw + 11.5, z: -8.5 + (i % 3) * 1.5, kind: 'lane', end: Math.PI / 2 }) },
    { type: 'floor', cls: 'hazmat', label: 'Hazmat bund', x: hw + 29.5, z: 4, cap: 18,
      at: (i: number): Stop => ({ x: hw + 28 + (i % 3) * 1.5, z: 7.9, kind: 'lane', end: Math.PI }) },
  ];

  // forklift parking: a column of four, then a second column behind it for the extra ones
  const park = (i: number): Stop => ({ x: -hw - 4.6 - Math.floor(i / 4) * 3.1, z: 2.6 + (i % 4) * 2.7 + (i >= 4 ? 1.35 : 0), kind: 'park', end: 0 });
  // grid the analytics use to record where forklifts drive
  const cell = 1.5;
  const heat = { x0: -hw - 26, z0: -12, cell, cols: Math.ceil((W + 60) / cell), rows: Math.ceil(28 / cell) };
  const heatIndex = (x: number, z: number): number => {
    const c = Math.floor((x - heat.x0) / cell), r = Math.floor((z - heat.z0) / cell);
    return c < 0 || r < 0 || c >= heat.cols || r >= heat.rows ? -1 : r * heat.cols + c;
  };
  const spine = -hw - 2.1;
  // Manhattan route through the cross lane. Every stop is a parking, storage, slot or truck-rear point.
  const route = (a: Stop, b: Stop, idx: number): Waypoint[] => {
    const lz = zLane + ((idx % 3) - 1) * 0.55;
    const via = (p: Stop): Waypoint[] => (p.kind === 'park' ? [{ x: spine, z: p.z }, { x: spine, z: lz }] : [{ x: p.x, z: lz }]);
    const pts: Waypoint[] = [...via(a), ...via(b).reverse(), b];
    return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) > 0.05);
  };

  return {
    W, hw, zLane, zRear, zRoad, bays, stores, aisle,
    depth: 15,
    zPark: zRear + TRUCK_L / 2,
    entryX: hw + 85,
    exitX: -hw - 85,
    holds: [0, 1, 2].map((j) => ({ x: hw + 6.6 + j * 4.8, z: zRear + TRUCK_L / 2 })), // waiting bays beside the truck bays
    span: W + 52,
    park, heat, heatIndex, route,
  };
}
