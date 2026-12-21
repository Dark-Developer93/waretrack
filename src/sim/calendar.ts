// The trading calendar. Most days are ordinary; now and then a season comes round and changes how many
// trucks are booked, which way the goods flow and at what hours. The calendar is worked out from the
// world's seed alone, so every site sees the same seasons and the days ahead can be forecast exactly.

import { hashed } from './random';
import { msg } from '@/i18n';

export type SeasonId = 'sale' | 'eid' | 'ramadan' | 'school' | 'quiet';
export interface Season { name: string; days: number; mul: number; out: number; late?: boolean; tip: string }
/** What kind of day it is: an ordinary one (id null), or one of a season. */
export interface DayPlan { id: SeasonId | null; mul: number; out: number; late?: boolean; name?: string; tip?: string; days?: number; first?: boolean; last?: boolean }

// mul: bookings against an ordinary day. out: how far the mix leans outbound (+) or inbound (−).
// late: bookings follow the evening instead of the working day.
export const SEASONS: Record<SeasonId, Season> = {
  sale: { name: msg('Weekend sale'), days: 2, mul: 1.35, out: 0.12, tip: msg('More trucks than usual, most of them outbound.') },
  eid: { name: msg('Eid rush'), days: 2, mul: 1.6, out: 0.15, tip: msg('The busiest days of the year. Everything goes out at once.') },
  ramadan: { name: msg('Ramadan nights'), days: 3, mul: 1.15, out: 0, late: true, tip: msg('Quiet days, then busy evenings and nights.') },
  school: { name: msg('Back to school'), days: 2, mul: 1.3, out: -0.15, tip: msg('Stock arrives in bulk: mostly inbound, and storage fills up.') },
  quiet: { name: msg('Quiet spell'), days: 1, mul: 0.7, out: 0, tip: msg('Few trucks. A day for servicing forklifts and rearranging storage.') },
};
const ORDER = Object.keys(SEASONS) as SeasonId[];
const ORDINARY: DayPlan = { id: null, mul: 1, out: 0, late: false };
export const isSeason = (id: string | null | undefined): id is SeasonId => !!id && id in SEASONS;

// day number (from 1) -> season id or null, worked out by walking forward from day 1 and kept per seed.
interface Calendar { days: (SeasonId | null)[]; block: number; last: SeasonId | null }
const cache = new Map<number, Calendar>();
function schedule(seed: number, upTo: number): (SeasonId | null)[] {
  let cal = cache.get(seed);
  if (!cal) { cal = { days: [null, null, null], block: 0, last: null }; cache.set(seed, cal); } // day 0 is unused; the first two days are ordinary
  while (cal.days.length <= upTo) {
    const gap = 1 + Math.floor(hashed(seed, cal.block * 2) * 2); // one or two ordinary days between seasons
    for (let i = 0; i < gap; i++) cal.days.push(null);
    let id = ORDER[Math.floor(hashed(seed, cal.block * 2 + 1) * ORDER.length)];
    if (id === cal.last) id = ORDER[(ORDER.indexOf(id) + 1) % ORDER.length]; // never the same season twice running
    for (let i = 0; i < SEASONS[id].days; i++) cal.days.push(id);
    cal.last = id; cal.block++;
  }
  return cal.days;
}

// What kind of day `day` is: { id, name, mul, out, late, tip, first, last }.
export function dayPlan(seed: number, day: number): DayPlan {
  const days = schedule(seed, day + 1), id = days[day];
  if (!id) return ORDINARY;
  return { id, ...SEASONS[id], first: days[day - 1] !== id, last: days[day + 1] !== id };
}
// The days from `day` on, for a forecast: [{ day, id, name, mul, ... }].
export const forecast = (seed: number, day: number, n: number): (DayPlan & { day: number })[] => Array.from({ length: n }, (_, i) => ({ day: day + i, ...dayPlan(seed, day + i) }));

// How busy the booking desk is at each hour when bookings follow the evening.
export function lateFactor(hour: number): number {
  if (hour >= 19 || hour < 2) return 1.5;
  if (hour >= 6 && hour < 17) return 0.6;
  return 0.9;
}
