// Read-only views over the simulation state. The 3D yard and every card in the HUD read these.

import { CARRIERS } from './data';
import { free } from './engine';
import { cordoned, isCold, coldLeft, COLD_LIMIT } from './goods';
import { serviceDue, onDuty, manned, WORN_DOWN, SERVICE_DUE, BREAKS_FROM } from './fleet';
import { ltr, t as tx } from '@/i18n';
import type { Carrier } from './data';
import type { Bay, Forklift, Incident, IncidentChoice, IncidentKind, Sel, Shipment, ShipmentStatus, Site, Sku, Tone, Truck, World } from './types';

/** One line of status: a word, how it reads, and what is behind it. */
export interface Status { label: string; tone: Tone; note?: string; progress?: number }
/** A bay's status, with how far along its shipment is (`k` of `n` pallets). */
export interface BayStatus { label: string; tone: Tone; k?: number; n?: number }
export interface Step { icon: string; label: string; sub: string; state: 'done' | 'now' | 'todo' }
export interface Kpis {
  pallets: number; cap: number; fill: number; net: number;
  trucks: number; arriving: number; docked: number;
  baysBusy: number; bays: number; baysClosed: number; staged: number;
  otd: number; otdDelta: number; outTrucks: number; putaways: number;
  flWorking: number; forklifts: number; low: number;
}
export interface IncidentOption { key: IncidentChoice; label: string; cost: number }
export interface IncidentView {
  id: string; kind: IncidentKind; left: number; span: number; state: Incident['state']; choice: IncidentChoice | null;
  icon: string; sel: Sel | null; title: string; text: string; options: IncidentOption[];
}
/** A condition in force right now. */
export interface Effect { key: string; tone: Tone; label: string; sel?: Sel }
export interface Alert { key: string; tone: Tone; title: string; text: string; sel: Sel | null }
export interface Hit { kind: 'Site' | 'Truck' | 'Shipment' | 'Forklift' | 'Pallets' | 'Bay'; title: string; sub: string; siteIdx: number; sel: Sel | null }

export const hhmm = (t: number): string => {
  const m = Math.floor(t / 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const mins = (s: number): number => Math.max(1, Math.round(s / 60));
export const num = (n: number): string => { const s = Math.round(n).toLocaleString('en-US'); return n < 0 ? ltr(s) : s; };
export const carrierOf = (sh: Pick<Shipment, 'carrier'>): Carrier => CARRIERS[sh.carrier];
export const bayNo = (id: string): string => id.slice(1);
export const openBays = (site: Site): Bay[] => site.bays.filter((b) => !b.locked);
// "to Philadelphia, PA" / "from Albany, NY"
export const routeText = (sh: Pick<Shipment, 'dir' | 'place'>): string => (sh.dir === 'OUT' ? tx('to {place}', { place: sh.place }) : tx('from {place}', { place: sh.place }));
export const batteryTone = (fl: Pick<Forklift, 'battery'>): Tone => (fl.battery < 25 ? 'crit' : fl.battery < 45 ? 'warn' : 'ok');
// A forklift's condition: fine while it cannot break down, amber once it can, red when it is due for a service.
export const conditionTone = (fl: Pick<Forklift, 'wear'>): Tone => (fl.wear >= SERVICE_DUE ? 'crit' : fl.wear >= BREAKS_FROM ? 'warn' : 'ok');
// What each kind of incident is called (an English key: translate where it is shown).
export const INCIDENT_NAMES: Record<IncidentKind, string> = { breakdown: 'Forklift breakdown', rain: 'Rain shower', damaged: 'Damaged pallet', jam: 'Bay door jammed', rush: 'Rush order' };
export const bayFree = (site: Site, bay: Bay, t: number): boolean => free(site, bay, t);

const onSite = (tr: Truck): boolean => tr.state !== 'leaving';

export function siteKpis(site: Site, t: number): Kpis {
  const st = site.stats, base = site.def.base;
  const pallets = site.skus.reduce((n, s) => n + s.pallets, 0);
  const cap = site.skus.reduce((n, s) => n + s.capacity, 0);
  const done = base.done + site.carry.done + st.delivered, ok = base.onTime + site.carry.onTime + st.onTime;
  const arriving = site.shipments.filter((s) => !s.truckId && !s.ev.departed && s.arriveAt - t < 30 * 60).length;
  return {
    pallets, cap, fill: pallets / cap, net: st.net,
    trucks: site.trucks.filter(onSite).length, arriving,
    docked: site.bays.filter((b) => b.docked).length,
    baysBusy: site.bays.filter((b) => b.shipmentId).length, bays: site.bays.filter((b) => !b.locked).length,
    baysClosed: site.bays.filter((b) => b.closedUntil > t).length,
    staged: site.bays.reduce((n, b) => n + b.slots.filter((s) => s.state === 'full' || s.state === 'claimed').length, 0),
    otd: ok / done, otdDelta: ok / done - base.prev,
    outTrucks: st.outTrucks, putaways: st.putaways,
    flWorking: site.forklifts.filter((f) => f.task).length, forklifts: site.forklifts.length,
    low: site.skus.filter((s) => s.pallets <= s.low).length,
  };
}

export const stockState = (sku: Sku): Status => (sku.pallets <= sku.low ? { label: tx('Low Stock'), tone: 'warn' } : { label: tx('In Stock'), tone: 'ok' });

// One line of status for a shipment. Tones: ok | warn | crit | info | idle
export function shipState(site: Site, sh: Shipment, t: number): Status {
  const n = sh.pallets;
  switch (sh.status) {
    case 'confirmed': return { label: tx('Confirmed'), tone: 'idle', note: tx('truck due {a}', { a: hhmm(sh.slot) }) };
    case 'picking': return { label: tx('Picking'), tone: 'info', note: tx('{staged}/{n} staged', { staged: sh.staged, n }), progress: sh.staged / n };
    case 'picked': return { label: tx('Staged'), tone: 'info', note: sh.truckId ? tx('truck arriving') : tx('truck due {a}', { a: hhmm(Math.max(sh.arriveAt, t)) }), progress: 1 };
    case 'loading': return sh.loaded === n
      ? { label: tx('Loaded'), tone: 'ok', note: tx('leaving shortly'), progress: 1 }
      : { label: tx('Loading'), tone: 'ok', note: tx('{a} min left', { a: mins((n - sh.loaded) * 85) }), progress: sh.loaded / n };
    case 'transit': return { label: tx('In Transit'), tone: 'info', note: tx('{a} min to delivery', { a: mins((sh.deliverAt ?? t) - t) }) };
    case 'delivered': return sh.onTime
      ? { label: tx('Delivered'), tone: 'ok', note: tx('on time at {a}', { a: hhmm(sh.ev.delivered ?? t) }) }
      : { label: tx('Delivered late'), tone: 'crit', note: tx('{a} min late', { a: mins((sh.ev.delivered ?? t) - (sh.promised ?? t)) }) };
    case 'scheduled': return { label: tx('Scheduled'), tone: 'idle', note: tx('due {a}', { a: hhmm(sh.arriveAt) }) };
    case 'enroute': return t > sh.arriveAt
      ? { label: tx('At gate'), tone: 'warn', note: tx('yard is full') }
      : { label: sh.late ? tx('Running late') : tx('En route'), tone: sh.late ? 'warn' : 'info', note: tx('{a} min', { a: mins(sh.arriveAt - t) }) };
    case 'waiting': return { label: tx('Waiting'), tone: 'warn', note: tx('for a free bay') };
    case 'docking': return { label: tx('Docking'), tone: 'info', note: tx('bay {a}', { a: bayNo(sh.bayId ?? '') }) };
    case 'unloading': return sh.unloaded === n
      ? { label: tx('Unloaded'), tone: 'ok', note: tx('leaving shortly'), progress: 1 }
      : { label: tx('Unloading'), tone: 'ok', note: tx('{a} min left', { a: mins((n - sh.unloaded) * 85) }), progress: sh.unloaded / n };
    case 'putaway': return { label: tx('Put-away'), tone: 'info', note: tx('{stored}/{n} stored', { stored: sh.stored, n }), progress: sh.stored / n };
    default: return { label: tx('Stocked'), tone: 'ok', note: tx('at {a}', { a: hhmm(sh.ev.stocked ?? t) }) };
  }
}

// The five milestones shown in the tracking card. state: done | now | todo
export function shipSteps(site: Site, sh: Shipment, t: number): Step[] {
  const n = sh.pallets, ev = sh.ev;
  // how far along it is: -1 for a status that is not on this side's list
  const rankIn = (order: Partial<Record<ShipmentStatus, number>>): number => order[sh.status] ?? -1;
  const at = (x: number | undefined): string => hhmm(x ?? t), eta = (x: number): string => tx('ETA {a}', { a: hhmm(Math.max(x, t)) });
  if (sh.dir === 'OUT') {
    const rank = rankIn({ confirmed: 0, picking: 1, picked: 1, loading: 2, transit: 3, delivered: 4 });
    const pickedAt = ev.picked ?? (sh.status === 'picking' ? t + (n - sh.staged) * 130 : sh.slot - 8 * 60);
    const loadedAt = ev.loaded ?? Math.max(pickedAt, ev.docked ?? Math.max(sh.arriveAt, t)) + (n - sh.loaded) * 85 + 60;
    const leftAt = ev.departed ?? loadedAt + 90;
    const dropAt = ev.delivered ?? sh.deliverAt ?? leftAt + sh.travel;
    return [
      { icon: 'doc', label: tx('Order Confirmed'), sub: at(sh.created), state: 'done' },
      { icon: 'box', label: sh.status === 'picking' ? tx('Picking {staged}/{n}', { staged: sh.staged, n }) : tx('Picked'),
        sub: ev.picked ? at(ev.picked) : eta(pickedAt), state: ev.picked ? 'done' : rank === 1 ? 'now' : 'todo' },
      { icon: 'load', label: rank === 2 ? tx('Loading {loaded}/{n}', { loaded: sh.loaded, n }) : tx('Loading'),
        sub: rank > 2 ? at(ev.loaded) : eta(loadedAt), state: rank > 2 ? 'done' : rank === 2 ? 'now' : 'todo' },
      { icon: 'truck', label: tx('In Transit'), sub: rank >= 3 ? at(ev.departed) : eta(leftAt), state: rank > 3 ? 'done' : rank === 3 ? 'now' : 'todo' },
      { icon: 'check', label: tx('Delivered'), sub: rank === 4 ? at(ev.delivered) : eta(dropAt), state: rank === 4 ? 'done' : 'todo' },
    ];
  }
  const rank = rankIn({ scheduled: 0, enroute: 1, waiting: 1, docking: 1, unloading: 2, putaway: 3, stocked: 4 });
  const unloadedAt = ev.unloaded ?? (ev.docked ?? Math.max(sh.arriveAt, t) + 180) + (n - sh.unloaded) * 85;
  const storedAt = ev.stocked ?? unloadedAt + (n - sh.stored) * 110;
  return [
    { icon: 'doc', label: tx('Dispatched'), sub: at(sh.created), state: 'done' },
    { icon: 'truck', label: ev.arrived ? tx('Arrived') : tx('En Route'), sub: ev.arrived ? at(ev.arrived) : eta(sh.arriveAt),
      state: rank > 1 || ev.docked ? 'done' : rank === 1 ? 'now' : 'todo' },
    { icon: 'load', label: rank === 2 ? tx('Unloading {unloaded}/{n}', { unloaded: sh.unloaded, n }) : tx('Unloading'),
      sub: ev.unloaded ? at(ev.unloaded) : eta(unloadedAt), state: rank > 2 ? 'done' : rank === 2 ? 'now' : 'todo' },
    { icon: 'box', label: rank === 3 ? tx('Put-away {stored}/{n}', { stored: sh.stored, n }) : tx('Put-away'),
      sub: ev.stocked ? at(ev.stocked) : eta(storedAt), state: rank > 3 ? 'done' : rank === 3 ? 'now' : 'todo' },
    { icon: 'check', label: tx('Stocked'), sub: ev.stocked ? at(ev.stocked) : eta(storedAt), state: rank === 4 ? 'done' : 'todo' },
  ];
}

export function bayState(site: Site, bay: Bay, t = 0): BayStatus {
  if (bay.locked) return { label: tx('Not built'), tone: 'idle' };
  if (bay.closedUntil > t) return { label: tx('Door jammed'), tone: 'crit' };
  if (!bay.shipmentId) return cordoned(site, bay) ? { label: tx('Cordoned off'), tone: 'warn' } : { label: tx('Available'), tone: 'idle' };
  const sh = site.shipById.get(bay.shipmentId);
  if (!sh) return { label: tx('Reserved'), tone: 'warn', k: 0, n: 0 };
  const n = sh.pallets;
  if (sh.dir === 'OUT') {
    if (sh.status === 'loading') return { label: tx('Loading'), tone: 'ok', k: sh.loaded, n };
    if (sh.status === 'picked') return { label: tx('Staged'), tone: 'info', k: n, n };
    return { label: tx('Staging'), tone: 'info', k: sh.staged, n };
  }
  if (sh.status === 'unloading') return { label: tx('Unloading'), tone: 'ok', k: sh.unloaded, n };
  if (sh.status === 'putaway') return { label: tx('Put-away'), tone: 'info', k: sh.stored, n };
  return { label: tx('Reserved'), tone: 'warn', k: 0, n };
}

export function forkliftState(site: Site, fl: Forklift): Status {
  const t = site.now;
  const task = fl.task;
  if (fl.downUntil) return { label: tx('Broken down'), tone: 'crit' };
  if (fl.serviceUntil) return { label: tx('In for a service'), tone: 'info' };
  if (!manned(fl, t)) return { label: onDuty(fl, t).course ? tx('Operator on a course') : tx('Operator on a break'), tone: 'info' };
  if (!task) {
    if (fl.leave) return { label: fl.leave === 'course' ? tx('Heading in: operator off to a course') : tx('Heading in for a break'), tone: 'info' };
    if (fl.serviceWanted) return { label: tx('Heading in for a service'), tone: 'info' };
    if (fl.charging) return { label: fl.state === 'parked' ? tx('Charging') : tx('Heading to charger'), tone: 'warn' };
    return { label: fl.state === 'toPark' ? tx('Returning to park') : tx('Idle'), tone: 'idle' };
  }
  const sh = site.shipById.get(task.shipmentId);
  const sku = site.skuById[task.skuId];
  const bay = tx('Bay {a}', { a: bayNo(task.bayId) });
  const label = {
    load: tx('Loading {a} at {bay}', { a: sh?.truck ?? tx('truck'), bay }),
    unload: tx('Unloading {a} at {bay}', { a: sh?.truck ?? tx('truck'), bay }),
    pick: tx('Picking {name} for {bay}', { name: tx(sku.name), bay }),
    putaway: tx('Put-away to {location}', { location: tx(sku.location) }),
  }[task.type];
  return { label, tone: 'ok' };
}

export function truckState(site: Site, tr: Truck): Status {
  const sh = site.shipById.get(tr.shipmentId);
  if (!sh) return { label: tx('Leaving'), tone: 'idle' };
  if (tr.state === 'docked') return sh.status === 'loading' && sh.loaded === sh.pallets ? { label: tx('Loaded'), tone: 'ok' } : { label: sh.dir === 'OUT' ? (sh.status === 'loading' ? tx('Loading') : tx('On bay')) : tx('Unloading'), tone: 'ok' };
  if (tr.state === 'toBay') return { label: tx('Docking'), tone: 'info' };
  if (tr.state === 'leaving') return { label: tx('Leaving'), tone: 'idle' };
  return { label: tx('Waiting'), tone: 'warn' };
}

// Trucks expected but not on site yet, soonest first.
export const arrivals = (site: Site): Shipment[] => site.shipments
  .filter((s) => !s.truckId && !s.ev.departed && !s.ev.arrived && s.status !== 'transit')
  .sort((a, b) => a.arriveAt - b.arriveAt);

// Which shipment the tracking card follows: the selection if it points at one, otherwise the busiest outbound.
export function focusShipment(site: Site, sel: Sel | null): Shipment | null {
  if (sel?.type === 'shipment') return site.shipById.get(sel.id) ?? null;
  if (sel?.type === 'bay') { const b = site.bayById[sel.id]; if (b?.shipmentId) return site.shipById.get(b.shipmentId) ?? null; }
  if (sel?.type === 'forklift') { const f = site.forklifts.find((x) => x.id === sel.id); if (f?.task) return site.shipById.get(f.task.shipmentId) ?? null; }
  const order: Partial<Record<ShipmentStatus, number>> = { loading: 0, picked: 1, picking: 2, unloading: 3, transit: 4, putaway: 5, docking: 6, waiting: 7, confirmed: 8, enroute: 9, scheduled: 10 };
  const rank = (sh: Shipment): number => order[sh.status] ?? 99;
  const live = [...site.shipments].sort((a, b) => rank(a) - rank(b) || (a.dir === 'OUT' ? -1 : 1) || a.slot - b.slot);
  return live[0] ?? site.history[0] ?? null;
}

// What the player is being asked. `priceOf(choice)` says what each answer costs.
// `ref` says what the incident is about, and each kind carries its own part of it (see openIncident in engine.ts).
export function incidentView(site: Site, inc: Incident, t: number, priceOf: (choice: IncidentChoice) => number = () => 0): IncidentView {
  const until = Math.max(0, (inc.until || 0) - t), ref = inc.ref;
  const opt = (key: IncidentChoice, label: string): IncidentOption => ({ key, label, cost: priceOf(key) });
  const base = { id: inc.id, kind: inc.kind, left: Math.max(0, inc.deadline - t), span: inc.deadline - inc.t0, state: inc.state, choice: inc.choice };
  switch (inc.kind) {
    case 'breakdown': return { ...base, icon: 'forklift', sel: { type: 'forklift', id: ref.forklift! },
      title: tx('{id} broke down', { id: ref.forklift! }),
      text: tx('Out of action for {n} more min unless a technician comes.', { n: mins(until) }),
      options: [opt('tech', tx('Call a technician')), opt('wait', tx('Wait it out'))] };
    case 'rain': return { ...base, icon: 'rain', sel: null,
      title: tx('Rain shower'),
      text: tx('Forklifts drive 30% slower for {n} min.', { n: mins(until) }),
      options: [opt('covers', tx('Put up covers')), opt('ride', tx('Carry on'))] };
    case 'damaged': return { ...base, icon: 'box', sel: { type: 'bay', id: ref.bay! },
      title: tx('Damaged pallet at bay {n}', { n: bayNo(ref.bay!) }),
      text: tx('Repacking keeps the stock but holds the pallet for 6 min. Writing it off clears the bay now.'),
      options: [opt('writeoff', tx('Write it off')), opt('repack', tx('Repack it'))] };
    case 'jam': return { ...base, icon: 'layers', sel: { type: 'bay', id: ref.bay! },
      title: tx('Bay {n} door jammed', { n: bayNo(ref.bay!) }),
      text: tx('Closed for {n} more min unless you send maintenance.', { n: mins(until) }),
      options: [opt('fix', tx('Send maintenance')), opt('wait', tx('Wait'))] };
    default: {
      const sku = site.skuById[ref.skuId!];
      return { ...base, icon: 'star', sel: ref.shipment ? { type: 'shipment', id: ref.shipment } : { type: 'sku', id: sku.id },
        title: tx('Rush order for {place}', { place: ref.place! }),
        text: tx('{n} pallets of {name}, truck here in 12 min. On time pays triple; late costs 30 coins.', { n: ref.pallets!, name: tx(sku.name) }),
        options: [opt('accept', tx('Take it')), opt('decline', tx('Turn it down'))] };
    }
  }
}

// Conditions in force right now, as short chips.
export function effects(site: Site, t: number): Effect[] {
  const list: Effect[] = [];
  if (site.rainUntil > t) list.push({ key: 'rain', tone: site.covered ? 'info' : 'warn', label: site.covered ? tx('Rain, covered · {n} min', { n: mins(site.rainUntil - t) }) : tx('Rain · {n} min', { n: mins(site.rainUntil - t) }) });
  for (const f of site.forklifts) if (f.downUntil) list.push({ key: f.id, tone: 'crit', label: tx('{id} down · {n} min', { id: f.id, n: mins(f.downUntil - t) }), sel: { type: 'forklift', id: f.id } });
  for (const f of site.forklifts) if (f.serviceUntil) list.push({ key: f.id, tone: 'info', label: tx('{id} in service · {n} min', { id: f.id, n: mins(f.serviceUntil - t) }), sel: { type: 'forklift', id: f.id } });
  for (const k of site.skus) if (k.moveUntil > t) list.push({ key: k.id, tone: 'info', label: tx('{name} being moved · {n} min', { name: tx(k.name), n: mins(k.moveUntil - t) }), sel: { type: 'sku', id: k.id } });
  for (const b of site.bays) if (b.closedUntil > t) list.push({ key: b.id, tone: 'crit', label: tx('Bay {n} jammed · {m} min', { n: b.n, m: mins(b.closedUntil - t) }), sel: { type: 'bay', id: b.id } });
  return list;
}

export function alerts(site: Site, t: number): Alert[] {
  const list: Alert[] = [];
  for (const e of effects(site, t)) if (e.tone !== 'info') list.push({ key: `fx${e.key}`, tone: e.tone, title: e.label, text: tx('In force right now'), sel: e.sel ?? null });
  for (const sh of site.shipments) if (sh.cls === 'chilled' && (sh.warm ?? 0) > 0 && !sh.spoiled && sh.bayId && !isCold(site, site.bayById[sh.bayId]) && coldLeft(sh) < 0.5) {
    list.push({ key: `cold${sh.id}`, tone: coldLeft(sh) < 0.25 ? 'crit' : 'warn', title: tx('{truck}: chilled load warming up', { truck: sh.truck }), text: tx('{n} min left in the open at bay {bay}', { n: mins(coldLeft(sh) * COLD_LIMIT), bay: bayNo(sh.bayId) }), sel: { type: 'bay', id: sh.bayId } });
  }
  for (const f of site.forklifts) { const op = onDuty(f, t); if (op.tired >= WORN_DOWN && manned(f, t) && !f.leave) list.push({ key: `tired${f.id}`, tone: 'warn', title: tx('{name} on {id} is worn down', { name: op.name, id: f.id }), text: tx('A break would bring the pace back'), sel: { type: 'forklift', id: f.id } }); }
  for (const f of site.forklifts) if (serviceDue(f)) list.push({ key: `svc${f.id}`, tone: 'warn', title: tx('{id} is due for a service', { id: f.id }), text: tx('The more worn it gets, the likelier it breaks down'), sel: { type: 'forklift', id: f.id } });
  for (const s of site.skus) if (s.pallets <= s.low) list.push({ key: s.id, tone: 'warn', title: tx('{name} is low', { name: tx(s.name) }), text: tx('{a} units left at {location}', { a: num(s.pallets * s.unitsPer), location: tx(s.location) }), sel: { type: 'sku', id: s.id } });
  for (const tr of site.trucks) if (tr.state === 'holding') list.push({ key: tr.id, tone: 'warn', title: tx('{id} is waiting for a bay', { id: tr.id }), text: tx('All truck bays are busy'), sel: { type: 'shipment', id: tr.shipmentId } });
  for (const sh of site.history.slice(0, 12)) if (sh.onTime === false) list.push({ key: sh.id, tone: 'crit', title: tx('#{id} delivered late', { id: sh.id }), text: tx('{a} min after the promised time', { a: mins((sh.ev.delivered ?? t) - (sh.promised ?? t)) }), sel: { type: 'shipment', id: sh.id } });
  return list.slice(0, 6);
}

export function search(world: World, q: string): Hit[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return [];
  const out: Hit[] = [];
  const hit = (...parts: (string | number)[]): boolean => parts.some((p) => String(p).toLowerCase().includes(needle));
  world.sites.forEach((site, siteIdx) => {
    if (hit(site.id, site.name, site.address)) out.push({ kind: 'Site', title: site.name, sub: `${site.id} · ${site.address}`, siteIdx, sel: null });
    for (const sh of site.shipments) {
      if (hit(sh.id, sh.truck, sh.place, carrierOf(sh).name)) out.push({ kind: sh.truckId ? 'Truck' : 'Shipment', title: `${sh.truck} · #${sh.id}`, sub: `${site.id} · ${routeText(sh)}`, siteIdx, sel: { type: 'shipment', id: sh.id } });
    }
    for (const fl of site.forklifts) if (hit(fl.id, 'forklift', tx('forklift'))) out.push({ kind: 'Forklift', title: fl.id, sub: `${site.id} · ${forkliftState(site, fl).label}`, siteIdx, sel: { type: 'forklift', id: fl.id } });
    for (const s of site.skus) if (hit(s.id, s.name, s.location, 'pallet', tx(s.name), tx(s.location), tx('pallet'))) out.push({ kind: 'Pallets', title: tx(s.name), sub: tx('{id} · {a} pallets at {location}', { id: site.id, a: num(s.pallets), location: tx(s.location) }), siteIdx, sel: { type: 'sku', id: s.id } });
    for (const b of site.bays) if (!b.locked && hit(`bay ${b.n}`, tx('Bay {n}', { n: b.n }))) out.push({ kind: 'Bay', title: tx('Bay {n}', { n: b.n }), sub: `${site.id} · ${bayState(site, b, world.t).label}`, siteIdx, sel: { type: 'bay', id: b.id } });
  });
  return out.slice(0, 8);
}
