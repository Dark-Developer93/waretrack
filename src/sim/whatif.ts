// What-if: run the same yard forward twice, as it is and with a change, and compare.
// Each side is run several times with different luck so one odd afternoon does not decide the answer.

import { act } from './engine';
import { simulate } from './bots';
import { cloneWorld } from './snapshot';
import { MIN } from './units';
import type { Outcome } from './bots';
import type { Site, UpgradeKey, World } from './types';

/** What to try: forklifts and bays added or taken away, arrivals up or down (0.25: a quarter more), rain, upgrades bought. */
export interface Change { forklifts: number; bays: number; arrivals: number; rain: boolean; upgrades: UpgradeKey[] }
/** How one side of a comparison did, on average over its runs. */
export interface Average { trucks: number; turn: number; wait: number; otd: number; flUse: number; moved: number; score: number }
export interface Comparison { hours: number; base: Average; alt: Average }

export const RUNS = 5;
export const NO_CHANGE: Change = { forklifts: 0, bays: 0, arrivals: 0, rain: false, upgrades: [] };
export const isChange = (c: Change): boolean => c.forklifts !== 0 || c.bays !== 0 || c.arrivals !== 0 || c.rain || c.upgrades.length > 0;

// Make the change on a copy of the site. `seconds` is how long the copy will run.
export function applyChange(world: World, site: Site, change: Change, seconds: number): void {
  const t = world.t;
  const up = (key: UpgradeKey): boolean => act(world, { kind: 'upgrade', site: site.id, key });
  for (const key of change.upgrades) up(key);
  for (let i = 0; i < change.forklifts; i++) up('forklift');
  if (change.forklifts < 0) {
    // stand down the ones doing least right now
    const order = [...site.forklifts].filter((f) => !f.off).sort((a, b) => (a.task ? 1 : 0) - (b.task ? 1 : 0) || b.idx - a.idx);
    order.slice(0, Math.min(-change.forklifts, order.length - 1)).forEach((f) => { f.off = true; f.pin = null; });
  }
  if (change.bays > 0) up('bay');
  if (change.bays < 0) {
    // close empty bays first; a bay with a truck closes once that truck has left
    const open = site.bays.filter((b) => !b.locked && !(b.closedUntil > t)).sort((a, b) => (a.shipmentId ? 1 : 0) - (b.shipmentId ? 1 : 0) || b.n - a.n);
    open.slice(0, Math.min(-change.bays, open.length - 1)).forEach((b) => { b.closedUntil = t + seconds + 1; });
  }
  if (change.arrivals) { site.cfg.gapMul *= 1 + change.arrivals; site.cfg.gapFrom = 0; }
  if (change.rain) { site.rainUntil = Math.max(site.rainUntil, t + 60 * MIN); site.covered ||= !!site.up.canopy; }
}

// Different luck for run k: other orders, other incidents. Run 0 is the future as it stands.
const reseed = (site: Site, k: number): void => { if (k) for (const key of ['rs', 'rsO', 'rsI'] as const) site[key] = (site[key] ^ Math.imul(k, 0x9e3779b1)) | 0; };

// The work to do, as a list of small jobs so the page can stay responsive between them.
export function planComparison(world: World, siteId: string, change: Change, hours: number): { jobs: (() => void)[]; result: () => Comparison } {
  const frozen = cloneWorld(world);
  const seconds = hours * 3600;
  const sides: { base: Outcome[]; alt: Outcome[] } = { base: [], alt: [] };
  const jobs: (() => void)[] = [];
  for (let k = 0; k < RUNS; k++) {
    jobs.push(() => { sides.base.push(simulate(frozen, siteId, seconds, 'auto', 0, (_w, s) => reseed(s, k))); });
    jobs.push(() => { sides.alt.push(simulate(frozen, siteId, seconds, 'auto', 0, (w, s) => { reseed(s, k); applyChange(w, s, change, seconds); })); });
  }
  return { jobs, result: () => ({ hours, base: average(sides.base), alt: average(sides.alt) }) };
}

function average(runs: Outcome[]): Average {
  const n = runs.length;
  const sum = (key: keyof Outcome): number => runs.reduce((a, r) => a + r[key], 0);
  const trucks = sum('trucks'), done = sum('onTime') + sum('late');
  return {
    trucks: trucks / n,
    turn: trucks ? sum('turnSum') / trucks / MIN : 0,
    wait: trucks ? sum('waitSum') / trucks / MIN : 0,
    otd: done ? sum('onTime') / done : 1,
    flUse: sum('flUse') / n,
    moved: sum('moved') / n,
    score: sum('score') / n,
  };
}
