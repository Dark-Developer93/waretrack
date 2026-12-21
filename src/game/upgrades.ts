// What coins buy. Upgrades belong to one site and stay bought across reloads. Most come in tiers: each
// tier has its own price and asks for a level, and a few also need something else to be in place first.
//
// What a tier does is not written here. The yard's numbers live in sim/upgrades.ts and the office's
// in PERKS below; `value(tier)` reads them, so the description in the shop can never drift from what
// the upgrade really does.

import { EFFECTS, STORAGE } from '@/sim/upgrades';
import type { UpgradeKey } from '@/sim/types';

// Office upgrades change what the game pays and charges, not the yard. Indexed by tier.
export const PERKS = {
  supervisor: [0.4, 0.5, 0.6, 0.7, 0.8],   // what autopilot-handled work pays, against 1 for hands-on work
  broker: [1, 0.75, 0.5, 0.25],            // what a paid answer to an incident costs
  bonus: [1, 1.25, 1.5, 2, 2.5, 3],        // coins for an on-time delivery
};

export type PerkKey = keyof typeof PERKS;
/** Everything the shop sells: the yard's upgrades and the office's. */
export type ShopKey = UpgradeKey | PerkKey;
export type UpgradeGroup = 'fleet' | 'building' | 'yard' | 'special' | 'office';
/** What a tier's number is, for its description. */
type Reading = (tier: number) => number;
export interface Tier {
  cost: number; level: number;
  /** another upgrade that has to be at this tier first */
  needs?: [key: ShopKey, tier: number];
  /** what this tier does, where each tier does something of its own */
  text?: string;
}
export interface Upgrade { key: ShopKey; group: UpgradeGroup; icon: string; name: string; text?: string; value?: Reading; tiers: Tier[] }

// How a table entry reads in a sentence: "25% faster", "40% less", "3 times".
const more = (table: number[]): Reading => (tier) => Math.round((table[tier] - 1) * 100);
const less = (table: number[]): Reading => (tier) => Math.round((1 - table[tier]) * 100);
const whole = (table: number[]): Reading => (tier) => Math.round(table[tier] * 100);
const plain = (table: number[]): Reading => (tier) => table[tier];
const saved = (table: number[]): Reading => (tier) => table[0] - table[tier];
const share = (step: number): Reading => () => Math.round(step * 100);

export const UPGRADE_GROUPS: [id: UpgradeGroup, name: string][] = [['fleet', 'Forklift fleet'], ['building', 'Building and doors'], ['yard', 'Yard and storage'], ['special', 'Special goods'], ['office', 'Office']];
export const UPGRADES: Upgrade[] = [
  { key: 'forklift', group: 'fleet', icon: 'forklift', name: 'Extra forklift', text: 'One more forklift on the yard.',
    tiers: [{ cost: 350, level: 3 }, { cost: 520, level: 8 }, { cost: 780, level: 15 }, { cost: 1150, level: 26 }] },
  { key: 'speed', group: 'fleet', icon: 'route', name: 'Drive units', text: 'Forklifts drive {n}% faster.', value: more(EFFECTS.speed),
    tiers: [{ cost: 320, level: 3 }, { cost: 640, level: 10 }, { cost: 1100, level: 21 }, { cost: 1800, level: 36 }] },
  { key: 'battery', group: 'fleet', icon: 'bolt', name: 'Battery packs', text: 'Forklifts use {n}% less charge per metre.', value: less(EFFECTS.battery),
    tiers: [{ cost: 260, level: 2 }, { cost: 520, level: 9 }, { cost: 900, level: 18 }, { cost: 1500, level: 33 }] },
  { key: 'charger', group: 'fleet', icon: 'bolt', name: 'Fast chargers', text: 'Forklifts charge {n} times as fast.', value: plain(EFFECTS.charger),
    tiers: [{ cost: 220, level: 1 }, { cost: 560, level: 12 }, { cost: 1100, level: 27 }] },
  { key: 'crew', group: 'fleet', icon: 'hand', name: 'Crew training', text: 'Pallets are picked up and set down {n}% faster.', value: less(EFFECTS.crew),
    tiers: [{ cost: 300, level: 2 }, { cost: 600, level: 11 }, { cost: 1000, level: 22 }, { cost: 1700, level: 38 }] },
  { key: 'workshop', group: 'fleet', icon: 'wrench', name: 'Site workshop', text: 'Forklifts wear {n}% slower, so they need a service less often.', value: less(EFFECTS.workshop),
    tiers: [{ cost: 380, level: 4 }, { cost: 800, level: 16 }, { cost: 1500, level: 30 }] },
  { key: 'forks', group: 'fleet', icon: 'layers', name: 'Double pallet handlers', text: 'A new type of forklift: four pallets a trip instead of two.',
    tiers: [{ cost: 1400, level: 14 }] },

  { key: 'extend', group: 'building', icon: 'warehouse', name: 'Extend the warehouse', text: 'A wider hall: a plot for one more truck bay and {n}% more storage.', value: share(STORAGE.extend),
    tiers: [{ cost: 900, level: 6 }, { cost: 1600, level: 16 }, { cost: 2600, level: 30 }] },
  { key: 'bay', group: 'building', icon: 'layers', name: 'Build a truck bay', text: 'Turns a pegged-out plot into a working truck bay.',
    tiers: [{ cost: 600, level: 4 }, { cost: 950, level: 9 }, { cost: 1400, level: 18 }, { cost: 2000, level: 32 }] },
  { key: 'gate', group: 'building', icon: 'doc', name: 'Paperless gate', text: 'A finished truck leaves {n} seconds sooner.', value: saved(EFFECTS.gate),
    tiers: [{ cost: 280, level: 5 }, { cost: 620, level: 13 }] },
  { key: 'doors', group: 'building', icon: 'alert', name: 'Door service plan', text: 'A jammed door is back in use {n}% sooner.', value: less(EFFECTS.doors),
    tiers: [{ cost: 240, level: 4 }, { cost: 600, level: 19 }] },
  { key: 'tech', group: 'building', icon: 'alert', name: 'Technician on call', text: 'A broken-down forklift is back {n}% sooner.', value: less(EFFECTS.tech),
    tiers: [{ cost: 240, level: 1 }, { cost: 600, level: 17 }] },

  { key: 'canopy', group: 'yard', icon: 'rain', name: 'Yard canopy', text: 'Shades over every bay. Rain no longer slows the yard.',
    tiers: [{ cost: 260, level: 2 }] },
  { key: 'racking', group: 'yard', icon: 'box', name: 'High-bay racking', text: 'Taller racks and higher stacks: {n}% more storage.', value: share(STORAGE.racking),
    tiers: [{ cost: 400, level: 5 }, { cost: 780, level: 12 }, { cost: 1250, level: 21 }, { cost: 1900, level: 34 }] },
  { key: 'contracts', group: 'yard', icon: 'doc', name: 'Customer contracts', text: '{n}% more trucks than a standard yard, for good.', value: more(EFFECTS.contracts),
    tiers: [{ cost: 500, level: 7 }, { cost: 850, level: 13 }, { cost: 1300, level: 20, needs: ['racking', 1] }, { cost: 1800, level: 29 },
      { cost: 2500, level: 40, needs: ['racking', 2] }, { cost: 3400, level: 52, needs: ['racking', 3] }, { cost: 4500, level: 66, needs: ['racking', 4] }] },
  { key: 'night', group: 'yard', icon: 'clock', name: 'Night shift', text: 'Bookings no longer thin out overnight.',
    tiers: [{ cost: 650, level: 10 }] },

  // Each of these opens a class of goods at its first tier (the site gets a place to keep them, and customers
  // who trade in them start to offer work) and eases that class's rule at the next. A tier says what it is itself.
  { key: 'cold', group: 'special', icon: 'snow', name: 'Cold chain',
    tiers: [{ cost: 900, level: 12, text: 'A cold store: the site can take chilled goods, which pay 60% more.' },
      { cost: 1300, level: 18, text: 'A refrigerated bay: chilled loads on it do not warm up and can be staged ahead.' },
      { cost: 1900, level: 27, text: 'A second refrigerated bay.' }] },
  { key: 'fragile', group: 'special', icon: 'glass', name: 'Fragile goods',
    tiers: [{ cost: 700, level: 10, text: 'A fragile goods cage: the site can take fragile goods, which pay 40% more.' },
      { cost: 1200, level: 20, text: 'Padded clamps: fragile pallets go on the forks like any other, and are set down faster.' }] },
  { key: 'hazmat', group: 'special', icon: 'alert', name: 'Hazardous goods',
    tiers: [{ cost: 1100, level: 15, text: 'A hazmat bund: the site can take hazardous goods, which pay 80% more.' },
      { cost: 1700, level: 24, text: 'Containment kerbs: the bays beside a hazardous load stay open.' }] },

  { key: 'supervisor', group: 'office', icon: 'target', name: 'Shift supervisor', text: 'Work autopilot handles pays {n}% XP instead of {base}%.', value: whole(PERKS.supervisor),
    tiers: [{ cost: 450, level: 6 }, { cost: 950, level: 14 }, { cost: 1600, level: 26 }, { cost: 2600, level: 44 }] },
  { key: 'broker', group: 'office', icon: 'coin', name: 'Service contracts', text: 'Paid answers to incidents cost {n}% less.', value: less(PERKS.broker),
    tiers: [{ cost: 300, level: 5 }, { cost: 750, level: 15 }, { cost: 1500, level: 31 }] },
  { key: 'bonus', group: 'office', icon: 'star', name: 'Customer bonus scheme', text: 'On-time deliveries pay {n}% more coins.', value: more(PERKS.bonus),
    tiers: [{ cost: 400, level: 8 }, { cost: 900, level: 19 }, { cost: 1700, level: 32 }, { cost: 2800, level: 48 }, { cost: 4200, level: 64 }] },
];
export const upgradeByKey = Object.fromEntries(UPGRADES.map((u) => [u.key, u])) as Record<ShopKey, Upgrade>;
export const UPGRADE_TOTAL = UPGRADES.reduce((n, u) => n + u.tiers.length, 0);
