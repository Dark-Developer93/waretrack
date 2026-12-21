// Customers and hauliers. Every morning a site has a few customers offering work: so many loads a day
// for so many days, at a price for each load delivered on time and a penalty for each late one. The
// player signs the ones the yard can carry. A signed customer is an account: its loads are booked at
// set times of day (the appointments), which makes them the one part of tomorrow that is known today.
//
// Hauliers remember how their trucks are treated. A haulier whose trucks are turned round fast sends
// them more punctually and its customers offer better terms; one whose trucks stand about does the opposite.

import { MIN, HOUR, DAY } from './units';
import { GOODS_CLASSES, canTake } from './goods';
import { CARRIERS } from './data';
import { msg } from '@/i18n';
import type { Account, GoodsClass, LoadPay, Offer, Reason, Shipment, SimEvent, Site } from './types';

export const MAX_ACCOUNTS = 2;     // customers a site can serve at once
export const LEAD = 45 * MIN;      // a load is booked this long before its truck is due
export const SLOT = 30 * MIN;      // appointments are on the half hour
export const DAY_OPENS = 1 * HOUR, DAY_CLOSES = 15 * HOUR; // the dock takes appointments from 07:00 to 21:00 (offsets from 06:00)...
export const LAST_SLOT = DAY_CLOSES - SLOT;                // ...so the last one starts at 20:30
const FEWEST = 3;                  // an offer that has fewer loads than this left in it is not worth signing any more
const KEPT = 0.9, BROKEN = 0.7;    // share of loads on time that earns the bonus, and below which the haulier takes offence

export interface Customer { id: string; name: string; cls: GoodsClass | null }
export const CUSTOMERS: Customer[] = [
  { id: 'bolt', name: 'Bolt & Nut Hardware', cls: null }, { id: 'parcel', name: 'Parcel Point', cls: null },
  { id: 'atlas', name: 'Atlas Tools', cls: null }, { id: 'morrow', name: 'Morrow Home', cls: null }, { id: 'kite', name: 'Kite Outdoor', cls: null },
  { id: 'green', name: 'Greenleaf Grocers', cls: 'chilled' }, { id: 'polar', name: 'Polar Dairy', cls: 'chilled' },
  { id: 'lumen', name: 'Lumen Lighting', cls: 'fragile' }, { id: 'vitro', name: 'Vitro Glass', cls: 'fragile' },
  { id: 'bright', name: 'Brightside Paints', cls: 'hazmat' }, { id: 'kemco', name: 'Kemco Supply', cls: 'hazmat' },
];
export const customerName = (id: string): string => CUSTOMERS.find((c) => c.id === id)?.name ?? id;

/* ---------- hauliers ---------- */

const clamp = (v: number): number => Math.max(0, Math.min(100, v));
// A truck has left. A haulier's standing follows how its last few dozen trucks were treated: it drifts
// towards 100 with three-star turnarounds, towards the middle with two stars and down with one, and a
// long wait for a bay costs a little extra.
const PLEASED: Record<1 | 2 | 3, number> = { 3: 100, 2: 55, 1: 10 };
export function standing(site: Site, carrier: number, stars: 1 | 2 | 3, waited: number): void {
  const rep = site.rep[carrier];
  site.rep[carrier] = clamp(rep + (PLEASED[stars] - rep) * 0.04 - (waited > 10 * MIN ? 1.5 : 0));
}
// How the haulier's standing bends its trucks' lateness: 1 at 50, half at 100, half as much again at 0.
export const lateness = (site: Site, carrier: number): number => 1.5 - site.rep[carrier] / 100;
export const REP_WORDS: [from: number, word: string][] = [[80, msg('Preferred partner')], [60, msg('On good terms')], [40, msg('Neutral')], [20, msg('Strained')], [0, msg('Last on their list')]];
export const repWord = (rep: number): string => (REP_WORDS.find(([from]) => rep >= from) ?? REP_WORDS[REP_WORDS.length - 1])[1];

/* ---------- offers ---------- */

const round = (v: number, to: number): number => Math.max(to, Math.round(v / to) * to);
// The times of day a customer's loads are booked for, spread evenly, as seconds after 06:00.
export function evenPlan(perDay: number): number[] {
  const room = DAY_CLOSES - DAY_OPENS - 2 * HOUR;
  return Array.from({ length: perDay }, (_, i) => Math.round((DAY_OPENS + HOUR + ((i + 0.5) * room) / perDay) / SLOT) * SLOT);
}

// Today's offers: usually work the site can take, sometimes one that shows what a new capability would bring.
export function makeOffers(site: Site, r: () => number): Offer[] {
  const pick = <T>(list: T[]): T => list[Math.floor(r() * list.length)];
  const busy = new Set(site.accounts.map((a) => a.customer));
  const able = GOODS_CLASSES.filter((cls) => canTake(site, cls)), unable = GOODS_CLASSES.filter((cls) => !canTake(site, cls));
  const classes: (GoodsClass | null)[] = [null, able.length && r() < 0.75 ? pick(able) : null, unable.length && r() < 0.5 ? pick(unable) : able.length && r() < 0.5 ? pick(able) : null];
  const offers: Offer[] = [];
  for (const [i, cls] of classes.entries()) {
    const free = CUSTOMERS.filter((c) => c.cls === cls && !busy.has(c.id));
    if (!free.length) continue;
    const customer = pick(free); busy.add(customer.id);
    const carrier = r() < 0.3 ? 0 : 1 + Math.floor(r() * (CARRIERS.length - 1));
    const rep = site.rep[carrier];
    const perDay = 3 + Math.floor(r() * 4) + (rep >= 70 ? 1 : 0), days = 1 + Math.floor(r() * 3);
    const pay = round((14 + r() * 10) * (cls ? 1.6 : 1) * (0.8 + rep / 250), 5);
    const penalty = round(pay * (0.7 + r() * 0.7), 5);
    const bonus = round(pay * perDay * days * 0.5, 10);
    offers.push({ id: `OF-${site.day}-${i}`, customer: customer.id, cls, carrier, perDay, days, pay, penalty, bonus, xp: bonus * 2 });
  }
  return offers;
}

// What an offer comes to if it is signed at `t`. Its first day is whatever is left of today, so an offer
// signed in the afternoon has fewer loads in it, and its bonus is smaller by the same share.
export function termsNow(site: Site, offer: Offer, t: number): { plan: number[]; today: number[]; loads: number; share: number; bonus: number; xp: number } {
  const plan = evenPlan(offer.perDay), day0 = site.dayEnd - DAY;
  const today = plan.filter((at) => day0 + at >= t + LEAD + 5 * MIN);
  const loads = today.length + offer.perDay * (offer.days - 1), share = loads / (offer.perDay * offer.days);
  return { plan, today, loads, share, bonus: round(offer.bonus * share, 10), xp: round(offer.xp * share, 10) };
}

// Why an offer cannot be signed, or null: 'gone' | 'full' | 'needs' (the site cannot take goods of that
// class) | 'late' (too little of it is left today).
export function cannotSign(site: Site, offerId: string, t: number): Reason<'gone' | 'full' | 'needs' | 'late'> {
  const offer = site.offers.find((o) => o.id === offerId);
  if (!offer) return 'gone';
  if (site.accounts.length >= MAX_ACCOUNTS) return 'full';
  if (!canTake(site, offer.cls)) return 'needs';
  return termsNow(site, offer, t).loads < FEWEST ? 'late' : null;
}

export function signOffer(site: Site, offerId: string, t: number): Account | null {
  const offer = site.offers.find((o) => o.id === offerId);
  if (!offer || cannotSign(site, offerId, t)) return null;
  site.offers.splice(site.offers.indexOf(offer), 1);
  const { plan, today, share, bonus, xp } = termsNow(site, offer, t);
  const account: Account = {
    ...offer, bonus, xp, share, id: `AC-${++site.aseq}`, from: t, until: site.dayEnd + (offer.days - 1) * DAY,
    today, tomorrow: plan, made: 0, // `made` counts along `today`
    planned: false,                 // whether tomorrow's appointments have been moved today
    loads: 0, onTime: 0, late: 0, missed: 0, open: 0,
  };
  site.accounts.push(account);
  return account;
}

/* ---------- an account's loads ---------- */

// The loads that have to be booked now: [account, the time its truck is due].
export function loadsDue(site: Site, t: number): [account: Account, due: number][] {
  const day0 = site.dayEnd - DAY, due: [Account, number][] = [];
  for (const a of site.accounts) if (a.made < a.today.length && t >= day0 + a.today[a.made] - LEAD) due.push([a, day0 + a.today[a.made]]);
  return due;
}
// A due load was booked (or could not be: nothing of that kind in stock).
export function loadMade(account: Account, booked: boolean): void { account.made++; if (booked) { account.loads++; account.open++; } else account.missed++; }
// One of an account's loads reached the customer. Gives back what it pays (or costs).
export function loadDelivered(site: Site, sh: Shipment): LoadPay | null {
  const a = site.accounts.find((x) => x.id === sh.account);
  if (!a) return null;
  a.open--;
  if (sh.onTime) a.onTime++; else a.late++;
  return { account: a.id, customer: a.customer, coins: sh.onTime ? a.pay : -a.penalty };
}

// 06:00: tomorrow's appointments become today's, in time order. They also stand for the days after, until
// they are moved again.
export function rollAccounts(site: Site, t: number): void {
  for (const a of site.accounts) { a.tomorrow.sort((x, y) => x - y); a.today = t < a.until ? [...a.tomorrow] : []; a.made = 0; a.planned = false; }
}
// Accounts whose days are over and whose last load has arrived are settled. Returns what to announce.
export function closeAccounts(site: Site, t: number): Extract<SimEvent, { type: 'accountDone' }>[] {
  const done: Extract<SimEvent, { type: 'accountDone' }>[] = [];
  for (const a of [...site.accounts]) {
    if (t < a.until || a.open > 0 || a.made < a.today.length) continue;
    const total = a.onTime + a.late + a.missed, rate = total ? a.onTime / total : 0;
    const kept = total > 0 && rate >= KEPT;
    site.rep[a.carrier] = clamp(site.rep[a.carrier] + (kept ? 8 : rate < BROKEN ? -10 : 0) * (a.share ?? 1)); // a short account moves the haulier less
    site.accounts.splice(site.accounts.indexOf(a), 1);
    done.push({ type: 'accountDone', account: a.id, customer: a.customer, carrier: a.carrier, onTime: a.onTime, total, kept, coins: kept ? a.bonus : 0, xp: kept ? a.xp : 0 });
  }
  return done;
}
// The appointments of an account that can still be changed: tomorrow's, if it runs that long.
export const hasTomorrow = (site: Site, a: Account): boolean => site.dayEnd < a.until;
// Move one of tomorrow's appointments to another half hour that the customer has no truck in yet. Each
// keeps its place in the list for the day (the list is put in time order when the day turns), so the one
// being moved stays the same one however far it goes.
export function moveAppointment(site: Site, accountId: string, i: number, at: number): boolean {
  const a = site.accounts.find((x) => x.id === accountId);
  if (!a || !hasTomorrow(site, a) || !Number.isInteger(i) || i < 0 || i >= a.tomorrow.length) return false;
  if (!Number.isInteger(at) || at % SLOT || at < DAY_OPENS || at > LAST_SLOT || a.tomorrow.includes(at)) return false;
  a.tomorrow[i] = at; a.planned = true;
  return true;
}
