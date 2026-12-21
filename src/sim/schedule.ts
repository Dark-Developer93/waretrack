// Tomorrow at a site, hour by hour: how many trucks the passing trade is expected to bring, how many the
// bays can turn, and where the signed customers' appointments stand. The appointments are the part of
// tomorrow the player can move.

import { dayFactor } from './engine';
import { effect } from './upgrades';
import { dayPlan, lateFactor } from './calendar';
import { DAY_OPENS, DAY_CLOSES, hasTomorrow } from './accounts';
import { HOUR } from './units';
import type { DayPlan } from './calendar';
import type { Account, Site } from './types';

export interface HourLoad { hour: number; trade: number; booked: number }
export interface Tomorrow { hours: HourLoad[]; accounts: Account[]; season: DayPlan; capacity: number }

const TURN = 32; // minutes a bay is taken per truck: an outbound order holds its bay from staging to departure, an inbound one until it is put away

// The hours appointments can be booked in, as clock hours: 7, 8, ... 20 (the last one starts at 20:30).
export const HOURS = Array.from({ length: (DAY_CLOSES - DAY_OPENS) / HOUR }, (_, i) => 6 + DAY_OPENS / HOUR + i);

// { hours: [{ hour, trade, booked }], capacity, season } for the day after today.
export function tomorrow(site: Site): Tomorrow {
  const season = dayPlan(site.calendar, site.day + 1);
  const accounts = site.accounts.filter((a) => hasTomorrow(site, a));
  const perHour = (60 / site.def.meanGap) * effect(site, 'contracts') * season.mul;
  const hours = HOURS.map((hour) => {
    // a truck is booked about an hour before it arrives, so an hour's arrivals follow the hour before's bookings
    const shape = season.late ? lateFactor(hour - 1) : dayFactor((hour - 1) * HOUR);
    const from = (hour - 6) * HOUR;
    return { hour, trade: perHour * Math.max(shape, effect(site, 'night')), booked: accounts.reduce((n, a) => n + a.tomorrow.filter((at) => at >= from && at < from + HOUR).length, 0) };
  });
  return { hours, accounts, season, capacity: site.bays.filter((b) => !b.locked).length * (60 / TURN) };
}
