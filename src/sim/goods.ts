// Goods that need special handling. A site can take them once it has the place to keep them (an upgrade);
// from then on they arrive and leave like any other product, with one rule each:
//
//   chilled   warms up while it stands in a staging zone. Too long and the load is spoiled. On a
//             refrigerated bay the clock does not run; on any other bay nothing is staged before
//             the truck is there.
//   fragile   is carried one pallet at a time, set down slowly, and cannot be rushed.
//   hazmat    cordons off the bays beside it: they take no new truck until it has gone.

import { MIN } from './units';
import { EFFECTS } from './upgrades';
import { msg } from '@/i18n';
import type { Bay, EffectKey, GoodsClass, PalletKind, Shipment, Site, Sku } from './types';

// class -> the upgrade that opens it, the storage area it gets, and the product itself
interface Special { upgrade: EffectKey; store: number; name: string; kind: PalletKind; icon: string; unitsPer: number }
export const SPECIALS: Record<GoodsClass, Special> = {
  chilled: { upgrade: 'cold', store: 4, name: msg('Chilled Produce'), kind: 'chilled', icon: 'cold', unitsPer: 3 },
  fragile: { upgrade: 'fragile', store: 5, name: msg('Glassware'), kind: 'glass', icon: 'glass', unitsPer: 8 },
  hazmat: { upgrade: 'hazmat', store: 6, name: msg('Solvent Drums'), kind: 'drum', icon: 'drum', unitsPer: 4 },
};
export const GOODS_CLASSES = Object.keys(SPECIALS) as GoodsClass[];
export const CLASS_NAMES: Record<GoodsClass, string> = { chilled: msg('Chilled'), fragile: msg('Fragile'), hazmat: msg('Hazardous') };
export const COLD_LIMIT = 16 * MIN;   // how long a chilled load may stand in the open
// What a special load pays, against an ordinary one.
export const CLASS_PAY: Record<GoodsClass, number> = { chilled: 1.6, fragile: 1.4, hazmat: 1.8 };

export const canTake = (site: Site, cls: GoodsClass | null | undefined): boolean => !cls || site.up[SPECIALS[cls].upgrade] > 0;
const built = (site: Site): Bay[] => site.bays.filter((b) => !b.locked);

// The refrigerated bays: the ones nearest the cold store, which stands at the east end.
export function coldBays(site: Site): Bay[] {
  const n = EFFECTS.cold[site.up.cold];
  return n ? built(site).slice(-n) : [];
}
export const isCold = (site: Site, bay: Bay): boolean => coldBays(site).includes(bay);

// Whether hazardous goods cordon off the bays beside them here (not once the site has containment kerbs),
// and whether fragile goods go one pallet to a trip (not once it has padded clamps).
export const cordons = (site: Site): boolean => site.up.hazmat > 0 && EFFECTS.hazmat[site.up.hazmat] < 2;
export const oneAtATime = (site: Site): boolean => EFFECTS.fragile[site.up.fragile] < 2;

// A bay beside one that holds hazardous goods takes no new truck.
export function cordoned(site: Site, bay: Bay): boolean {
  if (!cordons(site)) return false;
  const i = site.bays.indexOf(bay);
  return [site.bays[i - 1], site.bays[i + 1]].some((b) => !!b && !b.locked && !!b.shipmentId && site.shipById.get(b.shipmentId)?.cls === 'hazmat');
}

// How many pallets of this product go on the forks at once, given what the forklift could carry.
export const carryOf = (site: Site, sku: Sku, forks: number): number => (sku.cls === 'fragile' && oneAtATime(site) ? 1 : forks);
// How long setting a pallet of this product down takes, against an ordinary one.
export const handlingOf = (site: Site, sku: Sku): number => (sku.cls === 'fragile' ? (oneAtATime(site) ? 1.5 : 1.2) : 1);
// May forklifts start staging this outbound order on this bay yet?
export const mayStage = (site: Site, sh: Shipment, bay: Bay): boolean => sh.cls !== 'chilled' || bay.docked || isCold(site, bay);
// How much of its time in the open a chilled load has left, 0 to 1.
export const coldLeft = (sh: Shipment): number => Math.max(0, 1 - (sh.warm ?? 0) / COLD_LIMIT);
