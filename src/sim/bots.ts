// Stand-in players, used to work out what a good score is before a challenge starts
// and to compare options in the what-if lab. They only use the same moves a player has.

import { run, act, needsBay, bestBay } from './engine';
import { cloneWorld } from './snapshot';
import { eventScore, starsFor, INCIDENT_COSTS } from './score';
import type { IncidentChoice, IncidentKind, Site, World } from './types';

/** How a stand-in plays: 'auto' leaves the yard to its autopilot, 'pro' dispatches by hand and pays to fix things. */
export type Policy = 'auto' | 'pro';
/** How one site did over a run. */
export interface Outcome {
  score: number; trucks: number; stars: number; onTime: number; late: number;
  turnSum: number; waitSum: number; stepIns: number; moved: number;
  flUse: number; avgTurn: number; avgWait: number; otd: number;
}

const PAID: Partial<Record<IncidentKind, keyof typeof INCIDENT_COSTS>> = { breakdown: 'tech', rain: 'covers', jam: 'fix' };
const FREE: Record<IncidentKind, IncidentChoice> = { breakdown: 'wait', rain: 'ride', damaged: 'repack', jam: 'wait', rush: 'accept' };

// A careful dispatcher: best bay straight away, pays to fix things while the budget lasts.
function proMove(world: World, site: Site, wallet: { coins: number }): void {
  for (const sh of needsBay(site, world.t)) {
    const bay = bestBay(site, sh, world.t);
    if (bay) act(world, { kind: 'assign', site: site.id, shipment: sh.id, bay: bay.id });
  }
  for (const inc of site.incidents) {
    if (inc.state !== 'open') continue;
    const paid = PAID[inc.kind];
    const pays = !!paid && wallet.coins >= INCIDENT_COSTS[paid];
    const choice = pays ? paid : FREE[inc.kind];
    if (act(world, { kind: 'resolve', site: site.id, incident: inc.id, choice }) && pays) wallet.coins -= INCIDENT_COSTS[paid];
  }
}

// Run a copy of `world` ahead and report how one site did. policy: 'auto' (autopilot) or 'pro'.
export function simulate(world: World, siteId: string, seconds: number, policy: Policy = 'auto', budget = 0, prepare: ((world: World, site: Site) => void) | null = null): Outcome {
  const w = cloneWorld(world);
  const site = w.sites.find((s) => s.id === siteId);
  if (!site) throw new Error(`simulate: no site "${siteId}" in this world`);
  w.sites = [site]; // only this one has to run: what the others send it will not come, so the room held for it is let go
  for (const sku of site.skus) sku.inbound = site.shipments.reduce((n, sh) => n + (sh.dir === 'IN' && sh.skuId === sku.id ? sh.pallets - sh.stored : 0), 0);
  site.events.length = 0;
  if (prepare) prepare(w, site);
  site.present = false; // nobody is watching this copy: autopilot settles its incidents at once, as it does at any unattended site
  const wallet = { coins: budget };
  act(w, { kind: 'auto', site: site.id, value: policy !== 'pro' });
  const out = { score: 0, trucks: 0, stars: 0, onTime: 0, late: 0, turnSum: 0, waitSum: 0, stepIns: 0, moved: 0 };
  const busy0 = site.forklifts.reduce((n, f) => n + f.time.loaded + f.time.empty + f.time.handle, 0);
  for (let i = 0; i < seconds; i++) {
    run(w, 1);
    if (policy === 'pro') proMove(w, site, wallet);
    for (const ev of site.events) {
      out.score += eventScore(ev);
      if (ev.type === 'truckOut') { out.trucks++; out.stars += starsFor(ev.dir, ev.turn); out.turnSum += ev.turn; out.waitSum += ev.waited; }
      if (ev.type === 'delivered') { if (ev.onTime) out.onTime++; else out.late++; }
      if (ev.type === 'stepIn') out.stepIns++;
      if (ev.type === 'move') out.moved += ev.n;
    }
    for (const s of w.sites) s.events.length = 0;
  }
  const busy1 = site.forklifts.reduce((n, f) => n + f.time.loaded + f.time.empty + f.time.handle, 0);
  return {
    ...out,
    flUse: (busy1 - busy0) / (seconds * Math.max(1, site.forklifts.filter((f) => !f.off).length)),
    avgTurn: out.trucks ? out.turnSum / out.trucks : 0,
    avgWait: out.trucks ? out.waitSum / out.trucks : 0,
    otd: out.onTime + out.late ? out.onTime / (out.onTime + out.late) : 1,
  };
}
