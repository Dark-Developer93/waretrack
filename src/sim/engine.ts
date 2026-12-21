// The simulation. Plain data: sites → bays, trucks, forklifts, products, shipments, incidents.
// Nothing in here knows about React or three.js; the views only read this state.
//
// Outbound: order confirmed → pallets picked from storage into the bay's staging zone →
//           truck arrives and is loaded → in transit → delivered (on time or not).
// Inbound:  truck arrives → unloaded into the staging zone → put away to storage.
//
// Everything a site holds is plain data (even the random-number state), and time moves in fixed
// one-second ticks. Together that makes a world copyable and repeatable: snapshot it, restore it,
// run a copy ahead for a what-if, or replay a moment of the day (see snapshot.ts).

import { SITES, STARTING, CARRIERS, CATALOG } from './data';
import { buildLayout, PITCH, SLOTS } from './layout';
import { MIN, DAY } from './units';
import { UPGRADE_MAX, effect, storageFactor, normalizeTiers, isUpgrade } from './upgrades';
import {
  AUTO_SERVICE, SERVICE_TIME, fit, wear, patchUp, cannotService, breakdownRisk, carrying,
  AUTO_BREAK, newOperator, onDuty, shiftAt, manned, paceOf, driveOf, tire, practise, sendOnCourse, sendOnBreak, cannotRest, cannotTrain,
} from './fleet';
import { draw, localRandom } from './random';
import { SPECIALS, GOODS_CLASSES, COLD_LIMIT, canTake, isCold, cordoned, carryOf, handlingOf, mayStage } from './goods';
import { dayPlan, lateFactor } from './calendar';
import { makeOffers, signOffer, loadsDue, loadMade, loadDelivered, rollAccounts, closeAccounts, standing, lateness, moveAppointment, LEAD } from './accounts';
import { starsFor } from './score';
import type {
  Action, Bay, Booking, Dir, Forklift, ForkliftMode, GoodsClass, Incident, IncidentChoice, IncidentKind, MarkKind, Operator, PalletKind, Reason, Shipment,
  SimEvent, Site, SiteConfig, SiteStats, Sku, SlotState, Stop, TaskType, Truck, UpgradeKey, Waypoint, World, WorldOptions, Xz,
} from './types';

export const RATE = 30;              // simulated seconds per real second at 1× speed
export const TICK = 1;               // simulated seconds per engine step
export const DAY_START = 6 * 3600;
const FL_SPEED = 9.5 / RATE;         // forklift, metres per simulated second
const TRUCK_SPEED = 11 / RATE;
const HANDLE = 26;                   // seconds to pick up or set down a pallet
// A site's trade is not spread evenly over its products. Each site gets these shares in a different
// order, so the busy product starts out in a different storage area everywhere.
const PACES = [2.2, 0.6, 1.0, 1.0];
export const RESLOT_TIME = 20 * MIN; // two products swapping places are out of reach this long

// Site-local random numbers. The generator's state lives on the site so it is copied with it.
// There are four streams: `rs` for setting the site up, `rsO` for orders, `rsI` for incidents and `rsC`
// for customers (offers and their loads). Every order and every incident takes exactly one number from
// its stream and derives the rest of its details from that. So two copies of a site that are run
// differently still get the same orders at the same times, which is what lets a what-if comparison be
// about the change and not about luck.
const rnd = (site: Site): number => draw(site, 'rs');

/* ---------- worlds ---------- */

// opts: { seed, sites: [index into SITES], opened: [ids of sites the player has opened], openAt, settle,
//         upgrades: { siteId: {...} }, mods: { gapMul, delayP, incidentGap, forklifts, firstIncident } }  (gapMul applies from openAt on)
export function createWorld(opts: WorldOptions = {}): World {
  const seed = opts.seed ?? 20261084;
  const picks = opts.sites ?? [...STARTING, ...SITES.map((s, i) => (s.opens && opts.opened?.includes(s.id) ? i : -1)).filter((i) => i >= 0)];
  const world: World = { t: DAY_START, acc: 0, seed, log: [], logN: 0, sites: picks.map((i) => createSite(i, seed + i * 977, opts)) };
  // Run the morning so the app opens mid-shift...
  const openAt = opts.openAt ?? 9 * 3600 + 30 * MIN;
  run(world, openAt - world.t);
  if (opts.settle === false) return world;
  // ...then wait for a calm, busy moment at the first site: a truck mid-load and nothing on fire.
  const first = world.sites[0];
  const lively = () => first.shipments.some((s) => s.dir === 'OUT' && s.status === 'loading' && s.loaded >= 1 && s.loaded <= 3)
    && first.trucks.length >= 2 && !first.trucks.some((tr) => tr.state === 'holding' || tr.state === 'toHold');
  const limit = openAt + 22 * MIN;
  while (!lively() && world.t < limit) tick(world);
  return world;
}

function tick(world: World): void {
  world.t += TICK;
  for (const site of world.sites) stepSite(site, world.t, TICK);
  for (const site of world.sites) if (site.outbox.length) forward(world, site);
}
// Run a world ahead by a number of simulated seconds, as fast as the machine allows.
export function run(world: World, seconds: number): void {
  for (let n = Math.round(seconds / TICK); n > 0; n--) tick(world);
}
// Feed real time in; the world moves in whole ticks.
export function advance(world: World, dt: number): void {
  world.acc += dt;
  while (world.acc >= TICK) { world.acc -= TICK; tick(world); }
}

const freshStats = (): SiteStats => ({ outTrucks: 0, inTrucks: 0, putaways: 0, picks: 0, net: 0, delivered: 0, onTime: 0, stepIns: 0, written: 0 });

// How busy the booking desk is at each hour: full through the day, thin overnight.
export function dayFactor(t: number): number {
  const h = ((t % DAY) + DAY) % DAY / 3600;
  if (h >= 6 && h < 20) return 1;
  if (h >= 20 && h < 22) return 0.6;
  if (h >= 5 && h < 6) return 0.7;
  return 0.35;
}

// 06:00: yesterday's figures are filed and the counters marked "today" start again.
function newDay(site: Site, t: number): void {
  const st = site.stats;
  site.carry.done += st.delivered; site.carry.onTime += st.onTime;
  emit(site, { type: 'newDay', day: site.day + 1, trucks: st.outTrucks + st.inTrucks, delivered: st.delivered, onTime: st.onTime, season: dayPlan(site.calendar, site.day + 1).id, was: dayPlan(site.calendar, site.day).id });
  mark(site, t, 'day', String(site.day + 1));
  site.day++; site.dayEnd += DAY;
  site.stats = freshStats();
  for (const b of site.bays) b.served = 0;
  for (const f of site.forklifts) { f.trips = 0; f.moved = 0; f.dist = 0; }
  site.an.heat.fill(0);
  rollAccounts(site, t);
  site.offers = makeOffers(site, localRandom(site, 'rsC'));
}

function newForklift(i: number, park: Stop, battery: number, worn: number, crew: [Operator, Operator]): Forklift {
  return {
    id: `FL-${String(i + 1).padStart(2, '0')}`, idx: i, park,
    x: park.x, z: park.z, th: 0, at: park, dest: null,
    state: 'parked', // parked | toPick | picking | toDrop | dropping | idle | toPark
    charging: false, battery, downUntil: 0, pin: null, off: false,
    wear: worn, serviceWanted: false, serviceUntil: 0, // see fleet.ts
    asked: false, // the service under way was booked by the player, not by the yard itself
    crew,         // [day operator, night operator]
    leave: null,  // 'break' | 'course': the operator who was on duty when it was booked goes once the forklift is parked
    leaveShift: 0, leaveAsked: false, // which of the two that is, and whether the player sent them
    load: null, loadN: 0, task: null, path: null, pi: 0, timer: 0, trips: 0, moved: 0, dist: 0,
    time: { idle: 0, empty: 0, loaded: 0, handle: 0, charge: 0, down: 0 }, // seconds spent in each state
  };
}

// `geo` is not set here: link() attaches it, as it does for every bay whenever a world is built, copied or loaded.
const newBay = (i: number, x: number, locked: boolean) => ({
  id: `B${i + 1}`, n: i + 1, x,
  locked,                             // a pegged-out plot, until a bay is built on it
  closedUntil: 0,                     // a jammed door closes a bay for a while
  shipmentId: null, truckId: null, docked: false, crew: 0, served: 0, rush: false, busy: 0,
  slots: Array.from({ length: SLOTS }, () => ({ state: 'empty', kind: null })), // empty | reserved | full | claimed | damaged
} as Bay);

// The product a site keeps once it can take goods of a class, in the storage area set aside for them.
function specialSku(site: Site, cls: GoodsClass): Sku {
  const spec = SPECIALS[cls], base = Math.round(site.def.capacity * 0.12);
  return {
    id: `SKU-${900 + site.defIdx * 10 + spec.store}`, name: spec.name, kind: spec.kind, icon: spec.icon, unitsPer: spec.unitsPer, cls,
    store: spec.store, location: site.L.stores[spec.store].label,
    base, capacity: Math.round(base * storageFactor(site.up)), pallets: Math.round(base * 0.55), low: Math.round(base * 0.2),
    reserved: 0, inbound: 0, pace: 0.8, flow: 0, moveUntil: 0,
  };
}

// `at`: { t, day, dayEnd } for a site that opens while the world is running; without it the site starts the first morning.
function createSite(defIdx: number, seed: number, opts: WorldOptions, at: { t: number; day: number; dayEnd: number } | null = null): Site {
  const def = SITES[defIdx];
  const mods = opts.mods ?? {};
  const up = normalizeTiers(opts.upgrades?.[def.id]);
  const cfg: SiteConfig = {
    maxBays: def.bays + 1 + up.extend,           // one plot is kept for expansion, and each extension adds another
    gapMul: mods.gapMul ?? 1,                    // > 1 means more trucks...
    gapFrom: (opts.openAt ?? 0) - 55 * MIN,      // ...booked from an hour before opening, so they are arriving by then
    delayP: mods.delayP ?? def.delayP,
    incidentGap: mods.incidentGap ?? 42,         // mean minutes between incidents; 0 switches them off
  };
  // Built in stages: what is set here first, then the stock, the bays and the fleet (which draw on it),
  // and last what link() derives. Until then it is a Site in the making.
  const site = {
    id: def.id, name: def.name, address: def.address, defIdx, cfg, up,
    rs: (seed * 31 + 7) | 0, rsO: (seed * 131 + 0x51ed27) | 0, rsI: (seed * 57 + 0x2545f4) | 0, rsC: (seed * 211 + 0x9e3779) | 0,
    calendar: opts.seed ?? 20261084,           // the seed the trading calendar is worked out from: the same for every site
    rep: CARRIERS.map(() => 50),               // standing with each haulier, 0 to 100
    offers: [], accounts: [], aseq: 0,         // customers: what is on offer today, and what has been signed (accounts.js)
    trucks: [], shipments: [], history: [], incidents: [],
    holds: [null, null, null],
    auto: true,       // false while the player is dispatching this site by hand
    present: false,   // true for the site the player is looking at: incidents there wait for the player's call
    events: [],       // things that just happened, for the game layer to score
    nextOrderAt: (at?.t ?? DAY_START) + 3 * MIN, nextIncidentAt: 0,
    outbox: [],       // stock that has left for another site and has to be booked in there
    now: at?.t ?? DAY_START, // the site's own clock: the world's time as of its last step
    since: at?.t ?? DAY_START, // when the site opened: there is no past to look back at before that
    seq: 78000 + defIdx * 900, tseq: 2000 + defIdx * 300, iseq: 0, lastIncident: null,
    rainUntil: 0, covered: false,
    stats: freshStats(),
    day: at?.day ?? 1, dayEnd: at?.dayEnd ?? DAY_START + DAY, // the working day runs 06:00 to 06:00
    carry: { done: 0, onTime: 0 },            // deliveries from earlier days of this run
  } as unknown as Site;
  const L = buildLayout({ ...def, bays: cfg.maxBays });
  site.def = def; site.L = L;
  const shelves = L.stores.filter((st) => !st.cls);
  const per = Math.round(def.capacity / shelves.length);
  site.skus = shelves.map((store, i): Sku => {
    const [name, kind, icon, unitsPer] = CATALOG[def.stock?.[i] ?? (defIdx * 4 + i) % CATALOG.length];
    const fill = i === 2 ? 0.24 + rnd(site) * 0.05 : 0.84 + rnd(site) * 0.12;
    return {
      id: `SKU-${String(100 + defIdx * 40 + i * 7)}`, name, kind, icon, unitsPer, store: i, location: store.label,
      base: per, capacity: Math.round(per * storageFactor(up)), pallets: Math.round(per * fill), low: Math.round(per * 0.3),
      reserved: 0,   // promised to outbound shipments, not yet picked
      inbound: 0,    // on inbound shipments, not yet put away
      pace: PACES[(i + PACES.length - defIdx % PACES.length) % PACES.length], // how much of the site's trade is in this product
      flow: 0,       // pallets picked and put away so far
      moveUntil: 0,  // out of reach until then, while it is moved to another storage area
    };
  });
  for (const cls of GOODS_CLASSES) if (canTake(site, cls)) site.skus.push(specialSku(site, cls));
  site.bays = L.bays.map((g, i) => newBay(i, g.x, i >= def.bays + up.bay)); // the plots stay locked until a bay is built on them
  // The fleet. The random numbers are drawn in this order (every battery, the first incident, every
  // forklift's wear, then the people), which is part of what makes a yard the same yard every time.
  const batteries = Array.from({ length: (mods.forklifts ?? def.forklifts) + up.forklift }, () => 58 + Math.round(rnd(site) * 40));
  // the morning is left in peace; the first incident lands a little after the app opens
  site.nextIncidentAt = (at?.t ?? opts.openAt ?? 9 * 3600 + 30 * MIN) + (mods.firstIncident ?? 26 + rnd(site) * 20) * MIN;
  const wears = batteries.map(() => 5 + Math.round(rnd(site) * 50)); // a fleet that has seen some use
  const crews = batteries.map((): [Operator, Operator] => [newOperator(() => rnd(site), rnd(site) < 0.4 ? 3 : 2), newOperator(() => rnd(site), 2)]);
  site.forklifts = batteries.map((battery, i) => newForklift(i, L.park(i), battery, wears[i], crews[i]));
  site.offers = makeOffers(site, localRandom(site, 'rsC'));
  site.an = {
    heat: new Float32Array(L.heat.cols * L.heat.rows), // seconds of forklift traffic per grid cell
    turns: [],   // recent truck turnarounds: { t, dir, turn, waited }
    marks: [],   // moments worth finding on the timeline: { t, kind, text }
  };
  return link(site);
}

// Attach everything that is derived rather than stored: the layout and the lookup tables.
export function link(site: Site): Site {
  site.def = SITES[site.defIdx];
  site.L = buildLayout({ ...site.def, bays: site.cfg.maxBays });
  site.bays.forEach((b, i) => { b.geo = site.L.bays[i]; });
  const byId = <T extends { id: string }>(list: T[]): Record<string, T> => Object.fromEntries(list.map((o) => [o.id, o]));
  site.skuById = byId(site.skus);
  site.bayById = byId(site.bays);
  site.shipById = new Map([...site.shipments, ...site.history].map((s) => [s.id, s]));
  return site;
}

// A bay, a truck and a forklift's task each hold the id of the shipment they are busy with, and the site
// keeps that shipment for as long as they do. These look up what such an id names.
const shipOf = (site: Site, id: string): Shipment => site.shipById.get(id)!;
const truckOf = (site: Site, id: string | null): Truck => site.trucks.find((x) => x.id === id)!;
const forkliftOf = (site: Site, id: string | undefined): Forklift => site.forklifts.find((f) => f.id === id)!;

function emit(site: Site, e: SimEvent): void {
  site.events.push(e);
  if (site.events.length > 300) site.events.splice(0, 100); // nobody listening: don't grow forever
}
function mark(site: Site, t: number, kind: MarkKind, text: string): void {
  site.an.marks.push({ t, kind, text });
  if (site.an.marks.length > 160) site.an.marks.shift();
}

export const raining = (site: Site, t: number): boolean => site.rainUntil > t;
const wet = (site: Site, t: number): boolean => site.rainUntil > t && !site.covered;
export const usable = (bay: Bay, t: number): boolean => !bay.locked && !(bay.closedUntil > t);

/* ---------- orders ---------- */

function addShipment(site: Site, sh: Shipment): Shipment {
  site.shipments.push(sh);
  site.shipById.set(sh.id, sh);
  return sh;
}

function newShipment(site: Site, t: number, f: Booking): Shipment {
  const out = f.dir === 'OUT';
  return {
    id: `SHP-${++site.seq}`, truck: `TRK-${++site.tseq}`,
    created: t, late: false, vip: false,
    promised: out ? f.slot + 52 * MIN + f.travel : null,
    // OUT: confirmed | picking | picked | loading | transit | delivered
    // IN:  scheduled | enroute | waiting | docking | unloading | putaway | stocked
    status: out ? 'confirmed' : 'scheduled',
    bayId: null, truckId: null, ev: {},
    pickClaimed: 0, staged: 0, loaded: 0,                // outbound counters
    unloadClaimed: 0, taken: 0, unloaded: 0, stored: 0,  // inbound counters
    deliverAt: null, onTime: null,
    cls: site.skuById[f.skuId].cls ?? null, // chilled | fragile | hazmat | null (goods.js)
    ...f,
  };
}

function createShipment(site: Site, t: number): void {
  const r = localRandom(site, 'rsO');
  const cap = site.skus.reduce((n, s) => n + s.capacity, 0);
  const pos = site.skus.reduce((n, s) => n + s.pallets + s.inbound - s.reserved, 0);
  const fill = pos / cap;
  const season = dayPlan(site.calendar, site.day);
  let dir: Dir = r() < (fill > 0.8 ? 0.3 : fill < 0.74 ? 0.62 : 0.45) - season.out ? 'IN' : 'OUT';
  const want = 4 + Math.floor(r() * 3); // 4–6 pallets
  const pickSku = (d: Dir): Sku | null => {
    // Busier products are ordered more often, and so are the ones with most to ship or most room to
    // fill: one draw picks among them by that weight.
    const list = site.skus
      .map((s) => ({ s, v: d === 'IN' ? s.capacity - s.pallets - s.inbound : s.pallets - s.reserved }))
      .filter((o) => o.v >= want + 4)
      .map((o) => ({ ...o, w: o.s.pace * (0.35 + o.v / o.s.capacity) }));
    let at = r() * list.reduce((n, o) => n + o.w, 0);
    for (const o of list) { at -= o.w; if (at <= 0) return o.s; }
    return list.length ? list[list.length - 1].s : null;
  };
  let sku = pickSku(dir);
  if (!sku) { dir = dir === 'IN' ? 'OUT' : 'IN'; sku = pickSku(dir); }
  if (!sku) return;

  const out = dir === 'OUT';
  if (out) sku.reserved += want; else sku.inbound += want;
  const carrier = out && r() < 0.8 ? 0 : 1 + Math.floor(r() * (CARRIERS.length - 1));
  const slot = t + (out ? 34 + r() * 30 : 38 + r() * 40) * MIN; // when the truck is due on site
  let dev = (r() * 10 - 6) * MIN;
  if (r() < site.cfg.delayP * lateness(site, carrier)) dev += (10 + r() * 24) * MIN;
  const travel = (18 + r() * 24) * MIN;
  const place = site.def.places[Math.floor(r() * site.def.places.length)];
  addShipment(site, newShipment(site, t, { dir, carrier, place, skuId: sku.id, pallets: want, slot, arriveAt: slot + dev, late: dev > 8 * MIN, travel, luck: [r(), r(), r()] }));
}

function finish(site: Site, sh: Shipment): void {
  site.shipments.splice(site.shipments.indexOf(sh), 1);
  site.history.unshift(sh);
  if (site.history.length > 40) site.shipById.delete(site.history.pop()!.id);
}

function freeBay(site: Site, bay: Bay): void {
  bay.shipmentId = null; bay.truckId = null; bay.docked = false; bay.rush = false; bay.served++;
  for (const fl of site.forklifts) if (fl.pin === bay.id) fl.pin = null; // a pin lasts for that truck only
}

// The free bay with the shortest forklift run to the shipment's product.
// A bay a truck can be sent to right now.
export const free = (site: Site, bay: Bay, t: number): boolean => !bay.shipmentId && usable(bay, t) && !cordoned(site, bay);

// The free bay with the shortest forklift run to the shipment's product. Goods with a rule of their own
// weigh that in: a chilled load wants a refrigerated bay, a hazardous one an end bay where it cordons
// off one neighbour instead of two, and an ordinary load leaves the refrigerated bays to those who need them.
export function bestBay(site: Site, sh: Shipment, t: number): Bay | null {
  const store = site.L.stores[site.skuById[sh.skuId].store];
  const cost = (b: Bay): number => {
    const cold = isCold(site, b), i = site.bays.indexOf(b);
    const beside = [site.bays[i - 1], site.bays[i + 1]].filter((x) => x && !x.locked).length;
    return Math.abs(b.x - store.x) + (sh.cls === 'chilled' ? (cold ? 0 : 400) : cold ? 30 : 0) + (sh.cls === 'hazmat' ? beside * 120 : 0);
  };
  let best: Bay | null = null, least = Infinity;
  for (const b of site.bays) {
    if (!free(site, b, t)) continue;
    const c = cost(b);
    if (c < least) { best = b; least = c; }
  }
  return best;
}

function assignBay(site: Site, sh: Shipment, t: number, bay: Bay | null = bestBay(site, sh, t)): Bay | null {
  if (!bay || !free(site, bay, t)) return null;
  bay.shipmentId = sh.id; sh.bayId = bay.id; sh.ev.bay = t;
  if (sh.dir === 'OUT' && sh.status === 'confirmed') { sh.status = 'picking'; sh.ev.pickStart = t; }
  return bay;
}

// Shipments that need someone to pick a bay: trucks waiting on site, outbound orders whose truck
// is nearly here, and inbound trucks a few minutes out.
export function needsBay(site: Site, t: number): Shipment[] {
  return site.shipments.filter((s) => {
    if (s.bayId || s.ev.departed || s.status === 'transit') return false;
    if (s.truckId) return true;
    return s.dir === 'OUT' ? t >= s.arriveAt - 18 * MIN : t >= s.arriveAt - 10 * MIN;
  }).sort((a, b) => (a.needAt ?? a.arriveAt) - (b.needAt ?? b.arriveAt));
}
// How long a truck has stood on site without a bay (0 while it is still on the road).
export const waitOnSite = (sh: Shipment, t: number): number => (sh.truckId && !sh.bayId ? Math.max(0, t - (sh.ev.arrived ?? t)) : 0);
export const STEP_IN_AFTER = 25 * MIN; // in manual mode autopilot takes a truck that has stood this long
// With the player watching, autopilot leaves each shipment this long before giving it a bay, so there
// is time to pick one first. A truck that has already waited longer than this is never held back by it.
export const HEAD_START = 4 * MIN;

/* ---------- the player's moves (always applied through act(), which also logs them) ---------- */

function assignManual(site: Site, shipmentId: string, bayId: string, t: number): boolean {
  const sh = site.shipById.get(shipmentId), bay = site.bayById[bayId];
  if (!sh || !bay || sh.bayId || !free(site, bay, t)) return false;
  const smart = bestBay(site, sh, t) === bay;
  assignBay(site, sh, t, bay);
  sh.manual = true;
  emit(site, { type: 'assigned', id: sh.id, bay: bay.id, smart, wait: t - (sh.needAt ?? t), x: bay.x, z: 7 });
  return true;
}

// Rush one bay: forklifts go there first and a third one may join the crew.
function setRush(site: Site, bayId: string, on: boolean): boolean {
  const sh = site.shipById.get(site.bayById[bayId]?.shipmentId ?? '');
  if (on && (!sh || sh.cls === 'fragile')) return false; // nothing there to rush, or goods that will not be hurried
  for (const b of site.bays) b.rush = on && b.id === bayId;
  if (on) emit(site, { type: 'rush', bay: bayId });
  return true;
}

// Tell one forklift to work a particular bay (null lets it choose again).
function pinForklift(site: Site, forkliftId: string, bayId: string | null): boolean {
  const fl = site.forklifts.find((f) => f.id === forkliftId);
  if (!fl || (bayId && !site.bayById[bayId]?.shipmentId)) return false;
  fl.pin = bayId;
  if (bayId) emit(site, { type: 'pinned', forklift: fl.id, bay: bayId, x: fl.x, z: fl.z });
  return true;
}

// Book a forklift in for a service: it finishes what it is carrying, parks, and is worked on.
function bookService(site: Site, forkliftId: string, t: number): boolean {
  const fl = site.forklifts.find((f) => f.id === forkliftId);
  if (!fl || cannotService(site, fl, t)) return false;
  fl.serviceWanted = true; fl.asked = true; fl.pin = null;
  return true;
}

// Send the operator on duty for a break: the forklift finishes what it carries and parks first.
function takeBreak(site: Site, forkliftId: string, t: number): boolean {
  const fl = site.forklifts.find((f) => f.id === forkliftId);
  if (!fl || cannotRest(site, fl, t)) return false;
  fl.leave = 'break'; fl.leaveShift = shiftAt(t); fl.leaveAsked = true; fl.pin = null;
  return true;
}
// Send one of a forklift's two operators on a course. The one off duty goes at once, in their own time, and
// has to be back before their shift; the one on duty leaves the forklift standing once it is parked.
function train(site: Site, forkliftId: string, shift: number, t: number): boolean {
  const fl = site.forklifts.find((f) => f.id === forkliftId);
  if (!fl || (shift !== 0 && shift !== 1) || cannotTrain(site, fl, shift, t)) return false;
  if (shift !== shiftAt(t)) return sendOnCourse(fl.crew[shift], t);
  fl.leave = 'course'; fl.leaveShift = shift; fl.leaveAsked = true; fl.pin = null;
  return true;
}

// Swap a product with the one kept in another storage area. Both are out of reach while they are moved;
// jobs already under way finish where they were going.
function reslot(site: Site, skuId: string, store: number, t: number): boolean {
  const a = site.skuById[skuId], b = site.skus.find((s) => s.store === store);
  if (!a || !b || a === b || a.cls || b.cls || a.moveUntil > t || b.moveUntil > t) return false; // special goods stay in the place built for them
  [a.store, b.store] = [b.store, a.store];
  [a.location, b.location] = [b.location, a.location];
  a.moveUntil = b.moveUntil = t + RESLOT_TIME;
  emit(site, { type: 'reslotted', a: a.id, b: b.id });
  return true;
}

// Take one upgrade a tier further. Most only change a number the yard reads; four change the yard itself.
function applyUpgrade(site: Site, key: UpgradeKey): boolean {
  if (!isUpgrade(key) || site.up[key] >= UPGRADE_MAX[key]) return false;
  if (key === 'forklift') {
    const i = site.forklifts.length;
    site.forklifts.push(newForklift(i, site.L.park(i), 100, 0, [newOperator(() => rnd(site), 1), newOperator(() => rnd(site), 1)])); // new hires, both of them
  } else if (key === 'bay') {
    const plot = site.bays.find((b) => b.locked);
    if (!plot) return false;
    plot.locked = false;
  } else if (key === 'extend') extendSite(site);
  site.up[key]++;
  const opened = GOODS_CLASSES.find((cls) => SPECIALS[cls].upgrade === key && site.up[key] === 1);
  if (opened) { site.skus.push(specialSku(site, opened)); link(site); }
  if (key === 'racking' || key === 'extend') for (const sku of site.skus) sku.capacity = Math.round(sku.base * storageFactor(site.up));
  if (key === 'canopy' && site.rainUntil) site.covered = true;
  return true;
}

// Widen the hall by one bay pitch: a new plot at the east end, and the racks, the waiting bays and
// the gate beyond it move out to make room. Everything that already stands or drives in the yard keeps
// its place relative to its own side, so nothing that is under way is interrupted.
function extendSite(site: Site): void {
  const old = site.L, n = site.cfg.maxBays, half = PITCH / 2;
  const edge = old.hw + 3.5; // between the last bay's lane and the first rack
  const seen = new Set<Xz>();
  const shift = (p: Xz | null | undefined): void => { if (!p || seen.has(p)) return; seen.add(p); p.x += p.x >= edge ? half : -half; };
  for (const fl of site.forklifts) { shift(fl); shift(fl.at); shift(fl.dest); shift(fl.park); shift(fl.task?.to); fl.path?.forEach(shift); }
  for (const tr of site.trucks) { shift(tr); tr.path?.forEach(shift); }
  site.cfg.maxBays = n + 1;
  site.bays.push(newBay(n, 0, true));
  const heat = site.an.heat;
  link(site);
  for (const b of site.bays) b.x = b.geo.x;
  // the traffic map is split at the same line
  const { cols, rows, cell } = site.L.heat, was = old.heat.cols, cut = Math.floor((edge - old.heat.x0) / cell);
  const next = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) for (let c = 0; c < was; c++) next[r * cols + (c >= cut ? c + cols - was : c)] = heat[r * was + c];
  site.an.heat = next;
}

// One door for every change the player makes, so a replay can make the same changes again.
export function act(world: World, a: Action): boolean {
  if (a.kind === 'open') return logged(world, a, openSite(world, a.site));
  const site = world.sites.find((s) => s.id === a.site);
  if (!site) return false;
  let ok = true;
  switch (a.kind) {
    case 'transfer': ok = transfer(world, site, a.to, a.product, a.pallets); break;
    case 'auto': site.auto = a.value; break;
    case 'present': site.present = a.value; break;
    case 'assign': ok = assignManual(site, a.shipment, a.bay, world.t); break;
    case 'rush': ok = setRush(site, a.bay, a.on); break;
    case 'pin': ok = pinForklift(site, a.forklift, a.bay); break;
    case 'resolve': ok = resolveIncident(site, a.incident, a.choice, world.t, false); break;
    case 'upgrade': ok = applyUpgrade(site, a.key); break;
    case 'service': ok = bookService(site, a.forklift, world.t); break;
    case 'reslot': ok = reslot(site, a.sku, a.store, world.t); break;
    case 'rest': ok = takeBreak(site, a.forklift, world.t); break;
    case 'train': ok = train(site, a.forklift, a.shift, world.t); break;
    case 'appoint': ok = moveAppointment(site, a.account, a.i, a.at); break;
    case 'account': ok = !!signOffer(site, a.offer, world.t); if (ok) emit(site, { type: 'accountSigned', customer: site.accounts[site.accounts.length - 1].customer }); break;
    default: ok = false;
  }
  return logged(world, a, ok);
}
function logged(world: World, a: Action, ok: boolean): boolean {
  if (ok) { world.log.push({ ...a, t: world.t }); world.logN++; if (world.log.length > 600) world.log.shift(); }
  return ok;
}

/* ---------- the network: a site that opens later, and stock moved between sites ---------- */

// Open a site the world did not start with. It joins the others' day and calendar, and starts from now.
function openSite(world: World, id: string): boolean {
  const defIdx = SITES.findIndex((s) => s.id === id);
  if (defIdx < 0 || !SITES[defIdx].opens || world.sites.some((s) => s.id === id)) return false;
  const first = world.sites[0];
  world.sites.push(createSite(defIdx, world.seed + defIdx * 977, { seed: world.seed }, { t: world.t, day: first.day, dayEnd: first.dayEnd }));
  return true;
}

export const TRANSFER_TRAVEL = 60 * MIN; // road time between two sites
export const TRANSFER_SIZES = [4, 6, 8];
// The product two sites both keep, by name, or null: [here, there].
export const shared = (site: Site, dest: Site, product: string): [here: Sku, there: Sku] | null => {
  const a = site.skus.find((k) => k.name === product), b = dest.skus.find((k) => k.name === product);
  return a && b ? [a, b] : null;
};
// Why stock cannot be sent, or null: 'same' | 'none' (not kept at both) | 'stock' | 'room'.
export function cannotTransfer(site: Site, dest: Site | undefined, product: string, pallets: number): Reason<'same' | 'none' | 'stock' | 'room'> {
  if (!dest || dest === site) return 'same';
  const pair = shared(site, dest, product);
  if (!pair || !TRANSFER_SIZES.includes(pallets)) return 'none';
  if (pair[0].pallets - pair[0].reserved < pallets + pair[0].low) return 'stock'; // never below the sender's own reorder point
  return pair[1].capacity - pair[1].pallets - pair[1].inbound < pallets ? 'room' : null;
}
// Send pallets of a product to another site: an outbound load here, with the site's own fleet, that turns
// into an inbound one there when the truck has made the trip.
function transfer(world: World, site: Site, to: string, product: string, pallets: number): boolean {
  const dest = world.sites.find((s) => s.id === to), pair = dest && shared(site, dest, product);
  if (!dest || !pair || cannotTransfer(site, dest, product, pallets)) return false;
  const [from, into] = pair, slot = world.t + 35 * MIN;
  from.reserved += pallets; into.inbound += pallets; // the room there is taken from now on
  addShipment(site, newShipment(site, world.t, { dir: 'OUT', carrier: 0, place: dest.name, skuId: from.id, pallets, slot, arriveAt: slot, late: false, travel: TRANSFER_TRAVEL, luck: [1, 0, 0.625], transferTo: dest.id }));
  return true;
}
// Stock that has just left for another site is booked in there, to arrive when the truck does.
function forward(world: World, site: Site): void {
  for (const item of site.outbox) {
    const dest = world.sites.find((s) => s.id === item.to), sku = dest?.skus.find((k) => k.name === item.product);
    if (!dest || !sku) continue; // a copy of the world with only this site in it: nowhere to send it
    addShipment(dest, newShipment(dest, world.t, { dir: 'IN', carrier: 0, place: site.name, skuId: sku.id, pallets: item.pallets, slot: item.at, arriveAt: item.at, late: false, travel: 0, luck: [1, 0, 0.5], transferFrom: site.id }));
  }
  site.outbox.length = 0;
}

/* ---------- incidents ---------- */

// What can be chosen for each kind of incident; the last option is what happens if nobody decides.
export const INCIDENT_OPTIONS: Record<IncidentKind, [paid: IncidentChoice, free: IncidentChoice]> = {
  breakdown: ['tech', 'wait'],
  rain: ['covers', 'ride'],
  damaged: ['writeoff', 'repack'],
  jam: ['fix', 'wait'],
  rush: ['accept', 'decline'],
};

function openIncident(site: Site, t: number): void {
  const r = localRandom(site, 'rsI');
  const pick = <T>(list: T[]): T => list[Math.floor(r() * list.length)];
  const working = site.forklifts.filter((f) => fit(f) && !f.charging && !f.serviceWanted);
  // The most worn forklift is the one that breaks down, and the fresher it is the less often it does.
  const worst = working.reduce<Forklift | null>((m, f) => (!m || f.wear > m.wear ? f : m), null);
  const risky = !!worst && r() < breakdownRisk(worst);
  const spare = site.forklifts.some((f) => f !== worst && carrying(f, t)); // somebody else is driving, with an operator at the wheel
  const freeBays = site.bays.filter((b) => usable(b, t) && !b.shipmentId);
  const stock = site.skus.filter((s) => s.pallets - s.reserved >= 8);
  let damage: { bay: Bay; k: number; sh: Shipment } | null = null;
  for (const bay of site.bays) {
    const sh = bay.shipmentId ? site.shipById.get(bay.shipmentId) : undefined;
    const k = sh && sh.dir === 'IN' ? bay.slots.findIndex((s) => s.state === 'full') : -1;
    if (sh && k >= 0) { damage = { bay, k, sh }; break; }
  }
  const kinds: IncidentKind[] = [];
  if (spare && risky) kinds.push('breakdown');                                       // never the last one standing
  if (!site.rainUntil) kinds.push('rain');
  if (damage) kinds.push('damaged');
  if (freeBays.length && site.bays.filter((b) => usable(b, t)).length > 1) kinds.push('jam');
  if (stock.length) kinds.push('rush');
  const fresh = kinds.filter((k) => k !== site.lastIncident);
  const kind = pick(fresh.length ? fresh : kinds);
  if (!kind) return;
  site.lastIncident = kind;

  if (kind === 'breakdown') { if (worst) breakDown(site, worst, t); return; }
  const inc = newIncident(site, kind, t);
  if (kind === 'rain') {
    site.rainUntil = t + (24 + r() * 16) * MIN; site.covered = !!site.up.canopy;
    inc.until = site.rainUntil;
    if (site.up.canopy) { inc.state = 'active'; inc.choice = 'canopy'; }             // nothing to decide
  } else if (kind === 'damaged' && damage) {
    damage.bay.slots[damage.k].state = 'damaged';
    inc.ref = { bay: damage.bay.id, slot: damage.k, shipment: damage.sh.id };
  } else if (kind === 'jam') {
    const bay = pick(freeBays);
    bay.closedUntil = t + 22 * effect(site, 'doors') * MIN;
    inc.ref = { bay: bay.id }; inc.until = bay.closedUntil;
  } else if (kind === 'rush') {
    const sku = pick(stock);
    inc.ref = { skuId: sku.id, pallets: 4 + Math.floor(r() * 2), place: pick(site.def.places), travel: (16 + r() * 14) * MIN, luck: [r(), r(), r()] };
  }
  fileIncident(site, inc, t, kind === 'rush' && freeBays.length ? 'accept' : INCIDENT_OPTIONS[kind][1]);
}

// someone to ask gets ten minutes to answer; a yard nobody is watching does not wait that long
const newIncident = (site: Site, kind: IncidentKind, t: number): Incident => ({ id: `INC-${++site.iseq}`, kind, t0: t, deadline: t + (site.present ? 10 : 4) * MIN, state: 'open', choice: null, auto: false, ref: {}, until: 0 });

function fileIncident(site: Site, inc: Incident, t: number, unattended: IncidentChoice = INCIDENT_OPTIONS[inc.kind][1]): void {
  if (inc.until) inc.deadline = Math.min(inc.deadline, inc.until); // nothing left to decide once it is over
  site.incidents.push(inc);
  if (site.incidents.length > 14) site.incidents.splice(0, site.incidents.findIndex((i) => i.state !== 'done') > 0 ? 1 : 0);
  emit(site, { type: 'incident', id: inc.id, kind: inc.kind, open: inc.state === 'open', worn: !!inc.ref.worn });
  mark(site, t, 'incident', inc.kind);
  // Autopilot gives trucks their bays; it does not take decisions. With the player on site the incident
  // waits for their call. Only a yard nobody is watching settles it at once: the free option, and a rush
  // order only if a bay is open for it.
  if (site.auto && !site.present && inc.state === 'open') resolveIncident(site, inc.id, unattended, t, true);
}

// A forklift stops where it stands. `worn`: nobody chose this one, it was simply never serviced.
function breakDown(site: Site, fl: Forklift, t: number, worn = false): void {
  const inc = newIncident(site, 'breakdown', t);
  fl.downUntil = t + 18 * effect(site, 'tech') * MIN;
  inc.ref = { forklift: fl.id, worn }; inc.until = fl.downUntil;
  fileIncident(site, inc, t);
}

function resolveIncident(site: Site, id: string, choice: IncidentChoice, t: number, auto: boolean): boolean {
  const inc = site.incidents.find((i) => i.id === id);
  if (!inc || inc.state !== 'open' || !INCIDENT_OPTIONS[inc.kind].includes(choice)) return false;
  inc.choice = choice; inc.auto = auto; inc.state = 'active';
  // `ref` says what the incident is about, and each kind fills in its own part of it when it is opened
  // (openIncident, breakDown): the `!`s below read what that kind is known to carry.
  const { ref } = inc;
  if (inc.kind === 'breakdown' && choice === 'tech') {
    const fl = forkliftOf(site, ref.forklift);
    fl.downUntil = Math.min(fl.downUntil, t + 4 * effect(site, 'tech') * MIN); inc.until = fl.downUntil;
  } else if (inc.kind === 'rain' && choice === 'covers') {
    site.covered = true;
  } else if (inc.kind === 'jam' && choice === 'fix') {
    const bay = site.bayById[ref.bay!];
    bay.closedUntil = Math.min(bay.closedUntil, t + 4 * effect(site, 'doors') * MIN); inc.until = bay.closedUntil;
  } else if (inc.kind === 'damaged') {
    const bay = site.bayById[ref.bay!], slot = bay.slots[ref.slot!], sh = shipOf(site, ref.shipment!);
    if (slot.state !== 'damaged') inc.state = 'done';
    else if (choice === 'repack') { slot.fixAt = t + 6 * MIN; inc.until = slot.fixAt; }
    else {
      // write the pallet off: it never reaches the shelf
      slot.state = 'empty'; slot.kind = null;
      sh.pallets--; sh.unloaded--; sh.unloadClaimed--; site.skuById[sh.skuId].inbound--; site.stats.written++;
      inc.state = 'done';
    }
  } else if (inc.kind === 'rush') {
    if (choice === 'accept') {
      const sku = site.skuById[ref.skuId!], travel = ref.travel!;
      const n = Math.min(ref.pallets!, sku.pallets - sku.reserved);
      if (n >= 2) {
        sku.reserved += n;
        const slot = t + 12 * MIN;
        const sh = addShipment(site, newShipment(site, t, { dir: 'OUT', carrier: 0, place: ref.place!, skuId: sku.id, pallets: n, slot, arriveAt: slot, travel, vip: true, luck: ref.luck! }));
        sh.promised = slot + 36 * MIN + travel;
        ref.shipment = sh.id;
      }
    }
    inc.state = 'done';
  }
  emit(site, { type: 'incidentChoice', id, kind: inc.kind, choice, auto, quick: t - inc.t0 < 90, ref: inc.ref });
  return true;
}

function stepIncidents(site: Site, t: number): void {
  if (site.cfg.incidentGap > 0 && t >= site.nextIncidentAt) {
    openIncident(site, t);
    site.nextIncidentAt = t + Math.max(14 * MIN, -Math.log(1 - draw(site, 'rsI')) * site.cfg.incidentGap * MIN);
  }
  for (const inc of site.incidents) {
    if (inc.state === 'open' && t >= inc.deadline) resolveIncident(site, inc.id, INCIDENT_OPTIONS[inc.kind][1], t, true);
    if (inc.state === 'active' && t >= inc.until) { inc.state = 'done'; emit(site, { type: 'incidentOver', id: inc.id, kind: inc.kind }); }
  }
  for (const bay of site.bays) for (const s of bay.slots) {
    if (s.state === 'damaged' && s.fixAt && t >= s.fixAt) { s.state = 'full'; s.fixAt = 0; }
  }
  if (site.rainUntil && t >= site.rainUntil) { site.rainUntil = 0; site.covered = false; }
}

/* ---------- trucks ---------- */

function spawnTruck(site: Site, sh: Shipment, t: number): Truck {
  const L = site.L;
  const tr: Truck = {
    id: sh.truck, shipmentId: sh.id, carrier: sh.carrier,
    x: L.entryX, z: L.zRoad, th: -Math.PI / 2,
    state: '', // toBay | toHold | holding | docked | leaving
    path: null, pi: 0, bayId: null, hold: -1, age: 0,
  };
  sh.truckId = tr.id; sh.ev.arrived = t;
  site.trucks.push(tr);
  emit(site, { type: 'arrived', id: sh.id, dir: sh.dir });
  return tr;
}

function sendToBay(site: Site, tr: Truck, bay: Bay): void {
  const L = site.L;
  const path: Waypoint[] = [];
  if (tr.hold >= 0) {
    path.push({ x: L.holds[tr.hold].x, z: L.zRoad }); // pull out of the waiting bay
    site.holds[tr.hold] = null; tr.hold = -1;
  }
  path.push({ x: bay.x, z: L.zRoad }, { x: bay.x, z: L.zPark, face: 0, slow: true }); // then back onto the bay
  tr.path = path; tr.pi = 0; tr.state = 'toBay'; tr.bayId = bay.id; bay.truckId = tr.id;
}

function arrive(site: Site, sh: Shipment, t: number): void {
  const L = site.L;
  // An inbound truck takes a free bay straight away, unless others are already queuing for one.
  const queue = site.trucks.some((w) => w.state === 'holding' || w.state === 'toHold');
  const bay = sh.bayId ? site.bayById[sh.bayId] : site.auto && sh.dir === 'IN' && !queue ? assignBay(site, sh, t) : null;
  let hold = -1;
  if (!bay) {
    hold = site.holds.indexOf(null);
    if (hold < 0) return; // waiting bays full: stays en route and is tried again
  }
  const tr = spawnTruck(site, sh, t);
  if (bay) {
    sendToBay(site, tr, bay);
    if (sh.dir === 'IN') sh.status = 'docking';
    return;
  }
  site.holds[hold] = tr.id; tr.hold = hold;
  const h = L.holds[hold];
  tr.path = [{ x: h.x, z: L.zRoad }, { x: h.x, z: h.z, face: 0, slow: true }]; tr.pi = 0; tr.state = 'toHold';
  if (sh.dir === 'IN') sh.status = 'waiting';
  sh.ev.queued = t;
}

/* ---------- movement ---------- */

// Move a truck or a forklift along its path by `dist` metres. Returns true once the path is finished.
function follow(e: Xz & { th: number; pi: number }, path: Waypoint[], dist: number): boolean {
  while (dist > 0 && e.pi < path.length) {
    const p = path[e.pi];
    const dx = p.x - e.x, dz = p.z - e.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-6) e.th = p.face ?? Math.atan2(dx, dz);
    if (d <= dist) { e.x = p.x; e.z = p.z; dist -= d; e.pi++; }
    else { e.x += (dx / d) * dist; e.z += (dz / d) * dist; dist = 0; }
  }
  return e.pi >= path.length;
}

/* ---------- forklifts ---------- */

function go(site: Site, fl: Forklift, dest: Stop, state: ForkliftMode): void {
  fl.path = site.L.route(fl.at, dest, fl.idx);
  fl.pi = 0; fl.dest = dest; fl.state = state;
}

// The most useful thing to do on one bay, or null. Order of urgency: load a waiting truck, unload one,
// stage an order, put stock away.
interface Job { type: TaskType; prio: number; bay: Bay; sh: Shipment }
function jobAt(site: Site, bay: Bay, limit: number, t: number): Job | null {
  if (!bay.shipmentId || bay.crew >= limit) return null;
  const sh = shipOf(site, bay.shipmentId);
  const has = (state: SlotState): boolean => bay.slots.some((s) => s.state === state);
  const reach = !(site.skuById[sh.skuId].moveUntil > t); // its storage area is not being rearranged
  if (sh.dir === 'OUT') {
    if (bay.docked && sh.staged === sh.pallets && has('full')) return { type: 'load', prio: 0, bay, sh };
    if (reach && mayStage(site, sh, bay) && sh.pickClaimed < sh.pallets && has('empty')) return { type: 'pick', prio: 2, bay, sh };
    return null;
  }
  if (bay.docked && sh.unloadClaimed < sh.pallets && has('empty')) return { type: 'unload', prio: 1, bay, sh };
  if (reach && has('full')) return { type: 'putaway', prio: 2, bay, sh };
  return null;
}

function nextTask(site: Site, fl: Forklift, t: number): Job | null {
  if (fl.off || fl.serviceWanted || fl.leave || !manned(fl, t)) return null; // stood down, booked in, or nobody at the wheel: finishes what it carries, then parks
  if (fl.pin) {
    const bay = site.bayById[fl.pin];
    const job = bay ? jobAt(site, bay, 3, t) : null;
    if (job) return job;
    if (!bay?.shipmentId) fl.pin = null; // that bay is finished; back to choosing freely
  }
  let best: Job | null = null, bestScore = Infinity;
  for (const bay of site.bays) {
    const job = jobAt(site, bay, bay.rush ? 3 : 2, t);
    if (!job) continue;
    const score = job.prio * 1e4 + bay.crew * 1e3 + Math.abs(bay.x - fl.x) - (bay.rush ? 5e4 : 0) - (job.sh.vip ? 3e4 : 0);
    if (score < bestScore) { best = job; bestScore = score; }
  }
  return best;
}

function startTask(site: Site, fl: Forklift, { type, bay, sh }: Job): void {
  const sku = site.skuById[sh.skuId];
  const store = site.L.stores[sku.store];
  const want = type === 'load' || type === 'putaway' ? 'full' : 'empty';
  // A forklift carries up to two pallets, stacked: the two slots of one row of the staging zone.
  // A double pallet handler takes two rows at once. Load from the rows nearest the truck first;
  // fill the rows nearest storage first.
  const rows = [0, 1, 2, 3];
  if (type === 'load') rows.reverse();
  const carry = carryOf(site, sku, effect(site, 'forks'));
  let slots: number[] = [];
  for (const r of rows) {
    slots.push(...[2 * r, 2 * r + 1].filter((i) => bay.slots[i].state === want));
    if (slots.length && slots.length + 2 > carry) break;
  }
  slots = slots.slice(0, carry); // goods that go one to a trip take one slot, not the row
  if (type === 'pick') slots = slots.slice(0, sh.pallets - sh.pickClaimed);
  if (type === 'unload') slots = slots.slice(0, sh.pallets - sh.unloadClaimed);
  const n = slots.length;
  for (const i of slots) bay.slots[i].state = want === 'full' ? 'claimed' : 'reserved';
  if (type === 'pick') sh.pickClaimed += n;
  if (type === 'unload') sh.unloadClaimed += n;
  const k = slots[0];
  const atSlot = bay.geo.slots[k].at;
  const atStore = store.at(fl.trips + fl.idx);
  const from = { load: atSlot, putaway: atSlot, pick: atStore, unload: bay.geo.rear }[type];
  const to = { load: bay.geo.rear, putaway: atStore, pick: atSlot, unload: atSlot }[type];
  bay.crew++;
  fl.task = { type, bayId: bay.id, shipmentId: sh.id, skuId: sku.id, slots, n, to };
  go(site, fl, from, 'toPick');
}

function stepForklift(site: Site, fl: Forklift, t: number, dt: number): void {
  if (fl.downUntil) {
    if (t < fl.downUntil) { fl.time.down += dt; return; }
    fl.downUntil = 0; patchUp(fl);
    emit(site, { type: 'repaired', forklift: fl.id });
  }
  if (fl.serviceUntil) {
    fl.battery = Math.min(100, fl.battery + dt * 0.12 * effect(site, 'charger')); // it stands on the charger meanwhile
    if (t < fl.serviceUntil) { fl.time.down += dt; return; }
    fl.serviceUntil = 0; fl.wear = 0; fl.charging = false;
    emit(site, { type: 'serviced', forklift: fl.id, asked: fl.asked, x: fl.x, z: fl.z });
    fl.asked = false;
  }
  if (fl.wear >= 100) { breakDown(site, fl, t, true); return; } // nobody serviced it: it stops where it stands
  const op = onDuty(fl, t);
  for (const who of fl.crew) {
    if (!who.awayUntil || t < who.awayUntil) continue;
    emit(site, { type: who.course ? 'trained' : 'rested', forklift: fl.id, name: who.name, skill: who.skill, asked: who.asked, x: fl.x, z: fl.z });
    who.awayUntil = 0; who.course = false; who.asked = false;
  }
  tire(fl, t, dt, !!fl.path || fl.state === 'picking' || fl.state === 'dropping');
  if (fl.path) {
    const d = FL_SPEED * effect(site, 'speed') * driveOf(op) * (wet(site, t) ? 0.7 : 1) * dt;
    fl.dist += d; wear(site, fl, d);
    fl.battery = Math.max(3, fl.battery - d * 0.018 * effect(site, 'battery'));
    fl.time[fl.load ? 'loaded' : 'empty'] += dt;
    const cell = site.L.heatIndex(fl.x, fl.z);
    if (cell >= 0) site.an.heat[cell] += dt;
    if (!follow(fl, fl.path, d)) return;
    const dest = fl.dest ?? fl.at; // a path always has somewhere it ends: go() sets the two together
    fl.path = null; fl.at = dest; fl.th = dest.end ?? fl.th;
    const handle = HANDLE * effect(site, 'crew') * paceOf(op) * (fl.task ? handlingOf(site, site.skuById[fl.task.skuId]) : 1);
    if (fl.state === 'toPick') { fl.state = 'picking'; fl.timer = handle; }
    else if (fl.state === 'toDrop') { fl.state = 'dropping'; fl.timer = handle; }
    else if (fl.state === 'toPark') fl.state = 'parked';
    return;
  }

  const task = fl.task;
  if (task && (fl.state === 'picking' || fl.state === 'dropping')) {
    fl.time.handle += dt;
    fl.timer -= dt;
    if (fl.timer > 0) return;
    const bay = site.bayById[task.bayId], sh = shipOf(site, task.shipmentId), sku = site.skuById[task.skuId];
    const n = task.n;
    const set = (state: SlotState, kind: PalletKind | null): void => { for (const i of task.slots) { bay.slots[i].state = state; bay.slots[i].kind = kind; } };
    if (fl.state === 'picking') {
      if (task.type === 'load' || task.type === 'putaway') set('empty', null);
      if (task.type === 'pick') { sku.pallets -= n; sku.reserved -= n; sku.flow += n; site.stats.picks += n; site.stats.net -= n; }
      if (task.type === 'unload') sh.taken += n;
      fl.load = sku.kind; fl.loadN = n;
      go(site, fl, task.to, 'toDrop');
      return;
    }
    if (task.type === 'load') sh.loaded += n;
    if (task.type === 'pick') { set('full', sku.kind); sh.staged += n; }
    if (task.type === 'unload') { set('full', sku.kind); sh.unloaded += n; }
    if (task.type === 'putaway') {
      const wasLow = sku.pallets <= sku.low;
      sku.pallets += n; sku.inbound -= n; sku.flow += n; sh.stored += n; site.stats.putaways += n; site.stats.net += n;
      if (wasLow && sku.pallets > sku.low) emit(site, { type: 'restocked', sku: sku.name });
    }
    emit(site, { type: 'move', kind: task.type, n });
    fl.load = null; fl.loadN = 0; fl.task = null; fl.trips++; fl.moved = (fl.moved ?? 0) + n; bay.crew--; wear(site, fl, 0, 1);
    if (practise(op, n)) emit(site, { type: 'skillUp', forklift: fl.id, name: op.name, skill: op.skill, x: fl.x, z: fl.z });
    fl.state = 'idle';
    return;
  }

  // A yard nobody is watching books its own services; where the player is, that is the player's call.
  if (!site.present && site.auto && fl.wear >= AUTO_SERVICE && !cannotService(site, fl, t)) { fl.serviceWanted = true; fl.asked = false; }
  if (!site.present && site.auto && op.tired >= AUTO_BREAK && !cannotRest(site, fl, t)) { fl.leave = 'break'; fl.leaveShift = shiftAt(t); fl.leaveAsked = false; }
  if (fl.state === 'parked') {
    if (fl.serviceWanted) { fl.serviceWanted = false; fl.serviceUntil = t + SERVICE_TIME; return; }
    if (fl.leave) {
      // It goes to the operator it was booked for. If their shift ended before the forklift parked, a
      // break is no longer needed and a course is taken in their own time.
      const who = fl.crew[fl.leaveShift] ?? op;
      if (fl.leave === 'course') sendOnCourse(who, t); else if (who === op) sendOnBreak(who, t, fl.leaveAsked);
      fl.leave = null;
    }
    fl.battery = Math.min(100, fl.battery + dt * 0.12 * effect(site, 'charger'));
    fl.time[fl.charging ? 'charge' : 'idle'] += dt;
    if (fl.charging) { if (fl.battery >= 90) fl.charging = false; else return; }
  }
  // parked or idle: recharge if needed, otherwise take the next job
  if (fl.battery < 20) {
    fl.charging = true;
    if (fl.state === 'idle') go(site, fl, fl.park, 'toPark');
    return;
  }
  const job = nextTask(site, fl, t);
  if (job) startTask(site, fl, job);
  else if (fl.state === 'idle') go(site, fl, fl.park, 'toPark');
}

/* ---------- customers ---------- */

// Book the loads that are due for the customers the site has signed, and settle the accounts that are over.
function stepAccounts(site: Site, t: number): void {
  for (const [account, slot] of loadsDue(site, t)) {
    const r = localRandom(site, 'rsC');
    const pallets = 4 + Math.floor(r() * 3);
    const stock = site.skus.filter((k) => (k.cls ?? null) === account.cls && k.pallets - k.reserved >= pallets + 2).sort((a, b) => (b.pallets - b.reserved) / b.capacity - (a.pallets - a.reserved) / a.capacity)[0];
    loadMade(account, !!stock);
    if (!stock) { emit(site, { type: 'loadMissed', customer: account.customer }); continue; }
    stock.reserved += pallets;
    const dev = (r() * 8 - 4) * MIN * lateness(site, account.carrier); // a booked truck keeps its appointment, give or take
    const travel = (18 + r() * 24) * MIN, place = site.def.places[Math.floor(r() * site.def.places.length)];
    addShipment(site, newShipment(site, t, { dir: 'OUT', carrier: account.carrier, place, skuId: stock.id, pallets, slot, arriveAt: Math.max(t + LEAD / 2, slot + dev), late: false, travel, luck: [r(), r(), r()], account: account.id, customer: account.customer }));
  }
  for (const done of closeAccounts(site, t)) emit(site, done);
}

/* ---------- one site, one tick ---------- */

function stepSite(site: Site, t: number, dt: number): void {
  const { L, def, cfg } = site;
  site.now = t;

  if (t >= site.dayEnd) newDay(site, t);
  while (site.nextOrderAt <= t) {
    createShipment(site, site.nextOrderAt);
    // customer contracts bring more trucks; a night shift keeps the booking desk busy round the clock;
    // a season moves the whole day up or down, and some move it into the evening
    const season = dayPlan(site.calendar, site.day);
    const hours = season.late ? lateFactor((((site.nextOrderAt % DAY) + DAY) % DAY) / 3600) : dayFactor(site.nextOrderAt);
    const mul = (t >= cfg.gapFrom ? cfg.gapMul : 1) * effect(site, 'contracts') * season.mul * Math.max(hours, effect(site, 'night'));
    site.nextOrderAt += Math.max((5 * MIN) / mul, (-Math.log(1 - draw(site, 'rsO')) * def.meanGap * MIN) / mul);
  }
  stepIncidents(site, t);
  if (site.accounts.length) stepAccounts(site, t);

  // Who gets the free bays? On autopilot: trucks already waiting first, then outbound orders that need
  // staging. In manual mode the player decides; autopilot only steps in for a truck left waiting too long.
  const waitingForBay = needsBay(site, t);
  for (const sh of waitingForBay) sh.needAt ??= t;
  if (waitingForBay.length && site.bays.some((b) => free(site, b, t))) {
    for (const sh of waitingForBay) {
      if (!site.auto && waitOnSite(sh, t) <= STEP_IN_AFTER) continue;
      if (site.auto && !sh.truckId && sh.dir === 'IN') continue; // inbound trucks get their bay on arrival
      if (site.auto && site.present && t - (sh.needAt ?? t) < HEAD_START) continue;
      if (!assignBay(site, sh, t)) break;
      if (!site.auto) { site.stats.stepIns++; emit(site, { type: 'stepIn', id: sh.id, truck: sh.truck }); mark(site, t, 'stepIn', sh.truck); }
    }
  }
  // a waiting truck whose shipment has a bay now drives onto it
  for (const tr of site.trucks) {
    if (tr.state !== 'holding') continue;
    const sh = shipOf(site, tr.shipmentId);
    if (!sh.bayId) continue;
    sendToBay(site, tr, site.bayById[sh.bayId]);
    if (sh.dir === 'IN') sh.status = 'docking';
  }

  for (const sh of [...site.shipments]) {
    if (sh.status === 'scheduled' && t >= sh.arriveAt - 30 * MIN) sh.status = 'enroute';
    const due = !sh.truckId && !sh.ev.departed && t >= sh.arriveAt;
    if (due && (sh.dir === 'OUT' ? sh.status !== 'transit' : sh.status === 'enroute')) arrive(site, sh, t);
    if (sh.status === 'transit' && sh.deliverAt != null && t >= sh.deliverAt) {
      sh.status = 'delivered'; sh.ev.delivered = t;
      if (sh.transferTo) sh.onTime = true; // stock moved between the player's own sites: no customer, nothing to be late for
      else {
        sh.onTime = t <= (sh.promised ?? Infinity) && !sh.spoiled; // a spoiled load is no delivery at all
        site.stats.delivered++; if (sh.onTime) site.stats.onTime++;
        const paid = sh.account ? loadDelivered(site, sh) : null;
        emit(site, { type: 'delivered', id: sh.id, onTime: sh.onTime, manual: !!sh.manual, vip: sh.vip, place: sh.place, cls: sh.cls, spoiled: !!sh.spoiled, account: paid });
        if (!sh.onTime) mark(site, t, 'late', sh.id);
      }
      finish(site, sh);
    }
  }

  for (let i = site.trucks.length - 1; i >= 0; i--) {
    const tr = site.trucks[i];
    tr.age += dt;
    if (!tr.path) continue;
    const slow = tr.path[tr.pi]?.slow;
    if (!follow(tr, tr.path, TRUCK_SPEED * (slow ? 0.45 : 1) * dt)) continue;
    tr.path = null;
    const sh = shipOf(site, tr.shipmentId);
    if (tr.state === 'toBay' && tr.bayId) {
      const bay = site.bayById[tr.bayId];
      tr.state = 'docked'; bay.docked = true; sh.ev.docked = t;
      emit(site, { type: 'docked', id: sh.id, bay: bay.id });
      if (sh.dir === 'IN') sh.status = 'unloading';
    } else if (tr.state === 'toHold') {
      tr.state = 'holding';
    } else if (tr.state === 'leaving') {
      site.trucks.splice(i, 1);
    }
  }

  for (const bay of site.bays) {
    if (!bay.shipmentId) continue;
    bay.busy += dt;
    const sh = shipOf(site, bay.shipmentId);
    const depart = (): void => {
      const tr = truckOf(site, bay.truckId);
      tr.path = [{ x: bay.x, z: L.zRoad }, { x: L.exitX, z: L.zRoad }]; tr.pi = 0; tr.state = 'leaving'; tr.bayId = null;
      bay.truckId = null; bay.docked = false; sh.truckId = null; sh.ev.departed = t;
      const turn = t - (sh.ev.arrived ?? t), waited = sh.ev.queued ? Math.max(0, (sh.ev.bay ?? t) - sh.ev.queued) : 0;
      site.an.turns.push({ t, dir: sh.dir, turn, waited });
      if (site.an.turns.length > 120) site.an.turns.shift();
      standing(site, sh.carrier, starsFor(sh.dir, turn), waited);
      emit(site, { type: 'truckOut', id: sh.id, truck: sh.truck, dir: sh.dir, manual: !!sh.manual, vip: sh.vip, cls: sh.cls, own: !!(sh.transferTo || sh.transferFrom), x: bay.x, z: L.zPark, turn, waited });
    };
    // a chilled load warms up for as long as any of it stands in the open
    if (sh.cls === 'chilled' && !sh.spoiled && !isCold(site, bay) && bay.slots.some((s) => s.state === 'full' || s.state === 'claimed' || s.state === 'damaged')) {
      sh.warm = (sh.warm ?? 0) + dt;
      if (sh.warm >= COLD_LIMIT) { sh.spoiled = true; emit(site, { type: 'spoiled', id: sh.id, truck: sh.truck, bay: bay.id, x: bay.x, z: 7 }); mark(site, t, 'spoiled', sh.id); }
    }
    if (sh.dir === 'OUT') {
      if (sh.status === 'picking' && sh.staged === sh.pallets) { sh.status = 'picked'; sh.ev.picked = t; }
      if (sh.status === 'picked' && bay.docked) { sh.status = 'loading'; sh.ev.loadStart = t; }
      if (sh.status === 'loading' && sh.loaded === sh.pallets) {
        sh.ev.loaded ??= t;
        if (t >= sh.ev.loaded + effect(site, 'gate')) {
          depart();
          sh.status = 'transit';
          const [a, b, c] = sh.luck; // how the road treats this shipment was settled when it was booked
          const slip = a < 0.05 ? (6 + b * 16) * MIN : 0;
          sh.deliverAt = t + sh.travel * (0.9 + c * 0.16) + slip;
          if (sh.transferTo) site.outbox.push({ to: sh.transferTo, product: site.skuById[sh.skuId].name, pallets: sh.pallets, at: sh.deliverAt });
          site.stats.outTrucks++;
          freeBay(site, bay);
        }
      }
    } else {
      if (sh.status === 'unloading' && sh.unloaded === sh.pallets) {
        sh.ev.unloaded ??= t;
        if (t >= sh.ev.unloaded + effect(site, 'gate')) { depart(); sh.status = 'putaway'; site.stats.inTrucks++; }
      }
      if (sh.status === 'putaway' && sh.stored === sh.pallets) {
        sh.status = 'stocked'; sh.ev.stocked = t;
        emit(site, { type: 'stocked', id: sh.id, pallets: sh.pallets, manual: !!sh.manual, cls: sh.cls, spoiled: !!sh.spoiled, own: !!sh.transferFrom, x: bay.x, z: 7 });
        freeBay(site, bay);
        finish(site, sh);
      }
    }
  }

  for (const fl of site.forklifts) stepForklift(site, fl, t, dt);
}
