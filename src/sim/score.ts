// How a yard's work is scored. Shared by the game layer, the challenge par scores and the what-if lab.

import { MIN } from './units';
import type { Dir, SimEvent } from './types';

// What the paid answers to an incident cost, in coins, before any discount.
export const INCIDENT_COSTS: Record<'tech' | 'covers' | 'fix', number> = { tech: 60, covers: 40, fix: 50 };

// What looking after the yard costs, in coins: a forklift service, and swapping two products' storage areas.
export const CARE_COSTS = { service: 30, reslot: 60, hub: 6000 };

// Stars for how fast a truck was turned around, gate in to gate out.
export function starsFor(dir: Dir, turn: number): 1 | 2 | 3 {
  const [three, two] = dir === 'OUT' ? [18, 26] : [16, 22];
  return turn <= three * MIN ? 3 : turn <= two * MIN ? 2 : 1;
}

// Points one engine event is worth.
export function eventScore(ev: SimEvent): number {
  if ('own' in ev && ev.own) return 0; // a site's own stock on its way to another site: work, but nobody's order
  if (ev.type === 'truckOut') return 100 * starsFor(ev.dir, ev.turn);
  if (ev.type === 'delivered') return ev.onTime ? (ev.vip ? 300 : 150) : -50;
  if (ev.type === 'stocked') return 10 * ev.pallets;
  if (ev.type === 'incidentChoice' && ev.choice === 'writeoff') return -40;
  if (ev.type === 'stepIn') return -60;
  return 0;
}
