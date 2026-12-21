// The yard between visits. The world on screen is written to the browser's storage every so often and
// read back on the next visit, so the day carries on where it stopped. A yard that cannot be read, was
// saved by an older version, or does not match what the career owns is dropped: the player then gets a
// fresh day in a yard built from their upgrades, which is what every visit used to be.

import { run } from '@/sim/engine';
import { SITES, STARTING } from '@/sim/data';
import { UPGRADE_MAX, normalizeTiers } from '@/sim/upgrades';
import { WORLD_VERSION, worldToText, worldFromText, cloneWorld } from '@/sim/snapshot';
import type { UpgradeKey, World } from '@/sim/types';
import type { Owned } from './state';

/** A yard as it comes back from storage. */
export interface SavedYard { world: World; siteIdx: number; manual: boolean }

const KEY = 'waretrack.yard.v1';

export function saveYard(world: World, view: { siteIdx: number; manual: boolean }): void {
  try { localStorage.setItem(KEY, JSON.stringify({ v: WORLD_VERSION, siteIdx: view.siteIdx, manual: !!view.manual, world: worldToText(world) })); } catch { /* no storage, or no room: the yard is simply not kept */ }
}
export function dropYard(): void {
  try { localStorage.removeItem(KEY); } catch { /* nothing to drop */ }
}

// Does this world hold together, and is it the yard this career has paid for?
function sound(world: World, upgrades: Record<string, Owned>, opened: string[]): boolean {
  if (!Number.isFinite(world.t) || !Array.isArray(world.sites)) return false;
  if (world.sites.length !== STARTING.length + opened.length) return false; // a site more or less than the career has
  for (const [i, site] of world.sites.entries()) {
    if (site.id !== SITES[i]?.id) return false;
    const owned = normalizeTiers(upgrades[site.id]);
    if ((Object.keys(UPGRADE_MAX) as UpgradeKey[]).some((key) => site.up[key] !== owned[key])) return false;
  }
  run(cloneWorld(world), 30); // anything broken inside shows itself here, on a copy
  return true;
}

export function loadYard(upgrades: Record<string, Owned>, opened: string[] = []): SavedYard | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null') as { v?: unknown; siteIdx?: unknown; manual?: unknown; world?: unknown } | null;
    if (!saved || saved.v !== WORLD_VERSION) return null;
    const world = worldFromText(String(saved.world));
    if (!sound(world, upgrades, opened)) return null;
    const siteIdx = typeof saved.siteIdx === 'number' && Number.isInteger(saved.siteIdx) && world.sites[saved.siteIdx] ? saved.siteIdx : 0;
    return { world, siteIdx, manual: !!saved.manual };
  } catch { return null; }
}
