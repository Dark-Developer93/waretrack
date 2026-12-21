// Where the yard's time goes, and what is holding it back. Everything here is read from the site;
// `before` is the same site a couple of hours earlier (raw snapshot data), so the numbers describe
// the recent past rather than the whole day.

import { DAY_START } from './engine';
import { UPGRADE_MAX } from './upgrades';
import { MIN } from './units';
import { starsFor } from './score';
import { serviceDue, AUTO_SERVICE } from './fleet';
import { t as tx, msg } from '@/i18n';
import type { Vars } from '@/i18n';
import type { StoredSite } from './snapshot';
import type { Change } from './whatif';
import type { Dir, Forklift, Site, Sku, Stop, Tone, Turn, Xz } from './types';

/** What a forklift's time is spent on. */
export type TimeKey = keyof Forklift['time'];
const KEYS: TimeKey[] = ['loaded', 'empty', 'handle', 'idle', 'charge', 'down'];

/** A product, how far it is from the bays, and how much of the yard's work it is. */
export interface SlotRow { sku: Sku; run: number; share: number }
export interface Swap { a: SlotRow; b: SlotRow; gain: number }
export interface Slotting { rows: SlotRow[]; trip: number; best: Swap | null }
/** Something the numbers say about the yard. `text` is translated where it is shown: [text, its variables]. */
export interface Finding {
  tone: Tone; icon: string; title: string; text: [text: string, vars: Vars];
  /** the change to try in the what-if lab; null when there is nothing left to try */
  lab?: Partial<Change> | null;
  forklift?: string; sku?: string;
}
/** The same site a while ago, as the recorder kept it (see siteBefore in history.ts). */
export type Before = { t: number; site: StoredSite | undefined } | null;
export interface Insights {
  hours: number; sinceStart: boolean;
  fls: { id: string; share: Record<TimeKey, number>; busy: number }[]; flBusy: number;
  bays: { id: string; n: number; occ: number; served: number }[]; bayOcc: number;
  turns: { n: number; avg: number; wait: number; three: number; worst: number; list: { min: number; wait: number; stars: 1 | 2 | 3; dir: Dir }[] };
  findings: Finding[];
}

// How far a forklift drives between the bays in use and each storage area, in metres, on average.
export function storeRuns(site: Site): number[] {
  const { L } = site, bays = site.bays.filter((b) => !b.locked);
  const length = (a: Stop, b: Stop): number => { let d = 0, at: Xz = a; for (const p of L.route(a, b, 0)) { d += Math.hypot(p.x - at.x, p.z - at.z); at = p; } return d; };
  return L.stores.map((store) => bays.reduce((n, b) => n + length(b.geo.slots[2].at, store.at(0)), 0) / bays.length);
}

// Where each product is kept, how much of the yard's work it is, and the one swap that would save most driving.
export function slotting(site: Site): Slotting {
  const runs = storeRuns(site);
  const all = site.skus.reduce((n, k) => n + k.flow, 0);
  const rows: SlotRow[] = site.skus.map((k) => ({ sku: k, run: runs[k.store], share: all ? k.flow / all : 0 }));
  const trip = (list: SlotRow[]): number => list.reduce((n, r) => n + r.share * r.run, 0);
  let best = null as Swap | null;
  for (const a of rows) for (const b of rows) {
    if (a.sku.store >= b.sku.store || a.sku.cls || b.sku.cls) continue; // special goods stay where they are
    const gain = (a.share - b.share) * (a.run - b.run); // metres off the average trip if these two swap
    if (gain > (best?.gain ?? 0)) best = { a: a.share > b.share ? a : b, b: a.share > b.share ? b : a, gain };
  }
  return { rows, trip: trip(rows), best: all >= 40 && best && best.gain >= 1.5 ? best : null };
}

export function insights(site: Site, t: number, before: Before = null): Insights {
  const t0 = before?.t ?? DAY_START;
  const span = Math.max(1, t - t0);
  const was = before?.site;

  const fls = site.forklifts.filter((f) => !f.off).map((f) => {
    const p = was?.forklifts.find((x) => x.id === f.id)?.time;
    const d = { loaded: 0, empty: 0, handle: 0, idle: 0, charge: 0, down: 0 };
    let total = 0;
    for (const k of KEYS) { d[k] = Math.max(0, f.time[k] - (p?.[k] ?? 0)); total += d[k]; }
    total ||= 1;
    const share = { ...d };
    for (const k of KEYS) share[k] = d[k] / total;
    return { id: f.id, share, busy: share.loaded + share.empty + share.handle };
  });
  const mean = <T,>(list: T[], fn: (x: T) => number): number => (list.length ? list.reduce((n, x) => n + fn(x), 0) / list.length : 0);
  const flBusy = mean(fls, (f) => f.busy), charge = mean(fls, (f) => f.share.charge), down = mean(fls, (f) => f.share.down);

  const bays = site.bays.filter((b) => !b.locked).map((b) => {
    const p = was?.bays.find((x) => x.id === b.id);
    return { id: b.id, n: b.n, occ: Math.min(1, Math.max(0, b.busy - (p?.busy ?? 0)) / span), served: b.served - (p?.served ?? 0) };
  });
  const bayOcc = mean(bays, (b) => b.occ);

  const turns = site.an.turns.filter((x) => x.t > t0);
  const avgTurn = mean(turns, (x) => x.turn) / MIN, avgWait = mean(turns, (x) => x.waited) / MIN;
  const worst = turns.reduce<Turn | null>((m, x) => (!m || x.turn > m.turn ? x : m), null);
  const late = site.an.marks.filter((m) => m.t > t0 && m.kind === 'late').length;
  const low = site.skus.filter((s) => s.pallets <= s.low);
  const pct = (v: number): number => Math.round(v * 100);
  const hours = Math.max(1, Math.round(span / 3600));

  const findings: Finding[] = [];
  if (flBusy >= 0.8) {
    findings.push({ tone: 'warn', icon: 'forklift', title: 'Forklifts are the limit',
      text: ['They were busy {p}% of the time. Trucks sit on the bays waiting for pallets.', { p: pct(flBusy) }],
      lab: site.up.forklift < UPGRADE_MAX.forklift ? { forklifts: 1 } : null });
  }
  if (avgWait >= 4 || bayOcc >= 0.85) {
    findings.push({ tone: 'warn', icon: 'layers', title: 'Bays are the limit',
      text: ['Trucks waited {n} min for a bay on average, and the bays were taken {p}% of the time.', { n: avgWait.toFixed(0), p: pct(bayOcc) }],
      lab: site.bays.some((b) => b.locked) ? { bays: 1 } : null });
  }
  if (charge >= 0.12) {
    findings.push({ tone: 'info', icon: 'bolt', title: 'Charging eats into the shift',
      text: ['Forklifts spent {p}% of their time on the charger.', { p: pct(charge) }],
      lab: site.up.charger < UPGRADE_MAX.charger ? { upgrades: ['charger'] } : null });
  }
  if (down >= 0.05) {
    findings.push({ tone: 'info', icon: 'alert', title: 'Breakdowns cost time',
      text: ['Forklifts were out of service {p}% of the time.', { p: pct(down) }],
      lab: site.up.tech < UPGRADE_MAX.tech ? { upgrades: ['tech'] } : null });
  }
  const worn = site.forklifts.filter((f) => f.wear >= AUTO_SERVICE && serviceDue(f));
  if (worn.length) {
    findings.push({ tone: 'warn', icon: 'wrench', title: msg('Forklifts overdue for a service'),
      text: [msg('{list}: the more worn a forklift is, the likelier it breaks down, and a worn-out one stops by itself.'), { list: worn.map((f) => f.id).join(tx(', ')) }], forklift: worn[0].id });
  }
  const swap = slotting(site).best;
  if (swap) {
    findings.push({ tone: 'info', icon: 'route', title: msg('A long run for a busy product'),
      text: [msg('{a} is {p}% of the pallets moved and is kept at {from}. Swapping it with {b} would take {m} m off the average trip.'),
        { a: tx(swap.a.sku.name), p: pct(swap.a.share), from: tx(swap.a.sku.location), b: tx(swap.b.sku.name), m: swap.gain.toFixed(0) }], sku: swap.a.sku.id });
  }
  if (late > 0) findings.push({ tone: 'crit', icon: 'clock', title: 'Late deliveries', text: ['{n} shipments reached the customer late.', { n: late }] });
  for (const s of low.slice(0, 2)) {
    findings.push({ tone: 'warn', icon: 'box', title: 'Low stock', text: ['{name} is down to {n} pallets, with {m} on the way in.', { name: tx(s.name), n: s.pallets, m: s.inbound }], sku: s.id });
  }
  if (!findings.some((f) => f.lab !== undefined || f.tone === 'crit')) {
    findings.unshift({ tone: 'ok', icon: 'check', title: 'No bottleneck',
      text: ['Forklifts were busy {p}% of the time and bays taken {q}%. The yard has room for more trucks.', { p: pct(flBusy), q: pct(bayOcc) }] });
  }

  return {
    hours, sinceStart: !before, fls, flBusy, bays, bayOcc,
    turns: { n: turns.length, avg: avgTurn, wait: avgWait, three: turns.filter((x) => starsFor(x.dir, x.turn) === 3).length, worst: worst ? worst.turn / MIN : 0,
      list: turns.slice(-14).map((x) => ({ min: x.turn / MIN, wait: x.waited / MIN, stars: starsFor(x.dir, x.turn), dir: x.dir })) },
    findings,
  };
}
