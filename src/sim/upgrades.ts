// What a site can be upgraded with. `site.up[key]` is the tier owned (0: not bought).
// This is the one place that says what a tier does: the engine reads these numbers when it runs the
// yard, and the shop reads the same numbers to describe what is on offer.

import type { BuildKey, EffectKey, Site, Tiers, UpgradeKey } from './types';

// Indexed by tier: the number the engine works with at that tier.
export const EFFECTS = {
  speed: [1, 1.15, 1.25, 1.35, 1.45],                      // drive units: forklift speed, as a multiple
  battery: [1, 0.75, 0.6, 0.45, 0.3],                      // battery packs: charge used per metre
  charger: [1, 2, 3, 4],                                   // fast chargers: charging speed
  crew: [1, 0.8, 0.7, 0.6, 0.5],                           // crew training: time to pick up or set down a pallet
  forks: [2, 4],                                           // double pallet handlers: pallets carried per trip
  gate: [75, 45, 20],                                      // paperless gate: seconds before a finished truck leaves
  doors: [1, 0.5, 0.3],                                    // door service plan: how long a jam lasts
  tech: [1, 0.5, 0.3],                                     // technician on call: how long a breakdown lasts
  contracts: [1, 1.12, 1.24, 1.36, 1.48, 1.6, 1.75, 1.9],  // customer contracts: trucks booked
  night: [0, 0.9],                                         // night shift: the least bookings drop to overnight
  canopy: [0, 1],                                          // yard canopy: 1 keeps the rain off the yard
  workshop: [1, 0.75, 0.55, 0.4],                          // site workshop: how fast forklifts wear
  cold: [0, 0, 1, 2],                                      // cold store, then refrigerated bays: how many bays are chilled
  fragile: [0, 1, 2],                                      // fragile goods cage (1), then padded clamps (2)
  hazmat: [0, 1, 2],                                       // hazmat bund (1), then containment kerbs (2)
} satisfies Record<string, number[]>;
// Upgrades that add something to the yard instead of changing a number: how many a site can take.
const BUILDS: Record<BuildKey, number> = { forklift: 4, bay: 4, extend: 3, racking: 4 };
// Storage each tier adds, as a share of the site's standard capacity.
export const STORAGE = { racking: 0.2, extend: 0.15 };

export const UPGRADE_MAX = { ...BUILDS, ...Object.fromEntries(Object.entries(EFFECTS).map(([key, table]) => [key, table.length - 1])) } as Tiers;
export const isUpgrade = (key: string): key is UpgradeKey => key in UPGRADE_MAX;
export const effect = (site: Pick<Site, 'up'>, key: EffectKey): number => EFFECTS[key][site.up[key]];
export const storageFactor = (up: Tiers): number => 1 + STORAGE.racking * up.racking + STORAGE.extend * up.extend;

// Owned upgrades as whole tiers within `max`. Saves made before tiers stored yes/no flags and a forklift count.
// `max` may be a part of the table (the office upgrades have one of their own): the result has its keys.
export function normalizeTiers<K extends string = UpgradeKey>(raw: unknown, max: Record<K, number> = UPGRADE_MAX as Record<K, number>): Record<K, number> {
  const up = {} as Record<string, number>, limit = max as Record<string, number>;
  for (const key of Object.keys(max)) up[key] = 0;
  for (const [k, v] of Object.entries(raw && typeof raw === 'object' ? raw : {})) {
    const key = k === 'forklifts' ? 'forklift' : k;
    if (key in up) up[key] = Math.max(0, Math.min(limit[key], v === true ? 1 : Math.floor(Number(v)) || 0));
  }
  if ('bay' in up && 'extend' in up) up.bay = Math.min(up.bay, 1 + up.extend); // a bay needs a plot to stand on
  return up as Record<K, number>;
}
