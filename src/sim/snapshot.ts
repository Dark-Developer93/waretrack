// Copying worlds. A site's own state is plain data; only the layout and lookup tables are derived,
// so a snapshot is the state without those, and restoring is cloning it and linking them back in.

import { link } from './engine';
import type { Bay, Site, World } from './types';

/** A site as it is stored: everything but what link() derives. */
export type StoredSite = Omit<Site, 'def' | 'L' | 'skuById' | 'bayById' | 'shipById' | 'bays'> & { bays: Omit<Bay, 'geo'>[] };
export type StoredWorld = Omit<World, 'sites'> & { sites: StoredSite[] };

const strip = (world: World): StoredWorld => ({
  ...world,
  sites: world.sites.map((s) => ({
    ...s, def: undefined, L: undefined, skuById: undefined, bayById: undefined, shipById: undefined,
    bays: s.bays.map((b) => ({ ...b, geo: undefined })),
  })),
});
// The other way: a stored world becomes a world once every site has its derived parts back.
const linked = (stored: StoredWorld): World => {
  const world = stored as unknown as World;
  world.sites.forEach(link);
  return world;
};

// Bumped whenever the shape of a world changes: a yard saved by an older version is then not loaded,
// and the player starts a fresh day in a yard built from what they own.
export const WORLD_VERSION = 4;

export const snapshot = (world: World): StoredWorld => structuredClone(strip(world));
export const restore = (snap: StoredWorld): World => linked(structuredClone(snap));
// An independent copy of a running world.
export const cloneWorld = (world: World): World => restore(strip(world));

// A world as text, to keep between visits, and back. The moves made so far are not kept: they are only
// needed to replay the past, and the past does not survive a reload.
const packed = (_k: string, v: unknown): unknown => (ArrayBuffer.isView(v) ? { f32: Array.from(v as Float32Array, (x) => Math.round(x * 10) / 10) } : v);
const unpacked = (_k: string, v: unknown): unknown => (v && typeof v === 'object' && Array.isArray((v as { f32?: unknown }).f32) ? Float32Array.from((v as { f32: number[] }).f32) : v);
export const worldToText = (world: World): string => JSON.stringify(strip({ ...world, log: [], logN: 0, acc: 0 }), packed);
export const worldFromText = (text: string): World => linked(JSON.parse(text, unpacked) as StoredWorld);
