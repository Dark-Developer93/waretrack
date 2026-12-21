// The shape of everything the simulation holds. A world is plain data all the way down (see engine.ts),
// so these are interfaces over plain objects: nothing here has methods of its own, except the layout,
// which is derived from a site's definition and re-attached whenever a world is copied or loaded.

import type { EFFECTS } from './upgrades';
import type { PalletKind, SiteDef } from './data';
import type { SeasonId } from './calendar';

export type { PalletKind, SiteDef };

/* ---------- reference data ---------- */

/** Goods that need special handling (goods.ts). */
export type GoodsClass = 'chilled' | 'fragile' | 'hazmat';

/** An upgrade that changes a number the yard reads. */
export type EffectKey = keyof typeof EFFECTS;
/** An upgrade that adds something to the yard. */
export type BuildKey = 'forklift' | 'bay' | 'extend' | 'racking';
export type UpgradeKey = EffectKey | BuildKey;
/** The tier owned of every upgrade (0: not bought). */
export type Tiers = Record<UpgradeKey, number>;

/* ---------- the yard's geometry ---------- */

export interface Xz { x: number; z: number }
/** Somewhere a forklift stops: its parking place, a storage area, a staging slot, a truck's rear. */
export interface Stop extends Xz { kind: 'lane' | 'park'; end: number }
/** A point on a path. `end`/`face`: the heading to take there; `slow`: a truck backs up to it. */
export interface Waypoint extends Xz { kind?: 'lane' | 'park'; end?: number; face?: number; slow?: boolean }

export interface SlotGeo extends Xz { at: Stop }
export interface BayGeo { x: number; slots: SlotGeo[]; rear: Stop }
interface StoreBase { cls?: GoodsClass; label: string; x: number; cap: number; at: (i: number) => Stop }
/** A rack starts at z0 and runs back from there, facing one way. */
export interface RackDef extends StoreBase { type: 'rack'; z0: number; face: number; z?: undefined }
/** A floor block is centred on z. */
export interface FloorDef extends StoreBase { type: 'floor'; z: number; z0?: undefined }
export type StoreDef = RackDef | FloorDef;
export interface HeatGrid { x0: number; z0: number; cell: number; cols: number; rows: number }
export interface Layout {
  W: number; hw: number; zLane: number; zRear: number; zRoad: number;
  bays: BayGeo[]; stores: StoreDef[];
  aisle: number; depth: number; zPark: number; entryX: number; exitX: number;
  holds: Xz[];
  span: number;
  park: (i: number) => Stop;
  heat: HeatGrid;
  heatIndex: (x: number, z: number) => number;
  route: (a: Stop, b: Stop, idx: number) => Waypoint[];
}

/* ---------- stock ---------- */

export interface Sku {
  id: string; name: string; kind: PalletKind; icon: string; unitsPer: number;
  cls?: GoodsClass;
  /** index into the layout's storage areas */
  store: number;
  location: string;
  base: number; capacity: number; pallets: number; low: number;
  /** promised to outbound shipments, not yet picked */
  reserved: number;
  /** on inbound shipments, not yet put away */
  inbound: number;
  /** how much of the site's trade is in this product */
  pace: number;
  /** pallets picked and put away so far */
  flow: number;
  /** out of reach until then, while it is moved to another storage area */
  moveUntil: number;
}

/* ---------- forklifts and the people who drive them ---------- */

export interface Operator {
  name: string; skill: number; moved: number; tired: number;
  awayUntil: number; course: boolean;
  /** the player sent them, not the yard */
  asked: boolean;
}
export type Shift = 0 | 1;
export type ForkliftMode = 'parked' | 'toPick' | 'picking' | 'toDrop' | 'dropping' | 'idle' | 'toPark';
export type TaskType = 'load' | 'putaway' | 'pick' | 'unload';
export interface Task { type: TaskType; bayId: string; shipmentId: string; skuId: string; slots: number[]; n: number; to: Stop }
export interface Forklift extends Xz {
  id: string; idx: number; park: Stop;
  th: number; at: Stop; dest: Stop | null;
  state: ForkliftMode;
  charging: boolean; battery: number; downUntil: number;
  /** the bay it was told to work first */
  pin: string | null;
  /** stood down (a what-if with fewer forklifts) */
  off: boolean;
  wear: number; serviceWanted: boolean; serviceUntil: number;
  /** the service under way was booked by the player, not by the yard itself */
  asked: boolean;
  /** [day operator, night operator] */
  crew: [Operator, Operator];
  /** the operator who was on duty when it was booked goes once the forklift is parked */
  leave: 'break' | 'course' | null;
  leaveShift: number; leaveAsked: boolean;
  load: PalletKind | null; loadN: number;
  task: Task | null; path: Waypoint[] | null; pi: number; timer: number;
  trips: number; moved: number; dist: number;
  /** seconds spent in each state */
  time: { idle: number; empty: number; loaded: number; handle: number; charge: number; down: number };
}

/* ---------- bays and trucks ---------- */

export type SlotState = 'empty' | 'reserved' | 'full' | 'claimed' | 'damaged';
export interface Slot { state: SlotState; kind: PalletKind | null; fixAt?: number }
export interface Bay {
  id: string; n: number; x: number;
  /** a pegged-out plot, until a bay is built on it */
  locked: boolean;
  /** a jammed door closes a bay for a while */
  closedUntil: number;
  shipmentId: string | null; truckId: string | null; docked: boolean;
  crew: number; served: number; rush: boolean; busy: number;
  slots: Slot[];
  /** derived: attached by link() */
  geo: BayGeo;
}

export type TruckMode = '' | 'toBay' | 'toHold' | 'holding' | 'docked' | 'leaving';
export interface Truck extends Xz {
  id: string; shipmentId: string; carrier: number;
  th: number; state: TruckMode;
  path: Waypoint[] | null; pi: number;
  bayId: string | null; hold: number; age: number;
}

/* ---------- shipments ---------- */

export type Dir = 'IN' | 'OUT';
/** OUT: confirmed → picking → picked → loading → transit → delivered. IN: scheduled → enroute → waiting → docking → unloading → putaway → stocked. */
export type ShipmentStatus =
  | 'confirmed' | 'picking' | 'picked' | 'loading' | 'transit' | 'delivered'
  | 'scheduled' | 'enroute' | 'waiting' | 'docking' | 'unloading' | 'putaway' | 'stocked';
/** When each thing happened to a shipment. */
export interface ShipmentTimes {
  arrived?: number; queued?: number; bay?: number; docked?: number;
  pickStart?: number; picked?: number; loadStart?: number; loaded?: number; unloaded?: number;
  departed?: number; delivered?: number; stocked?: number;
}
export type Luck = [number, number, number];
/** What a booking decides about a shipment; the rest is filled in by newShipment(). */
export interface Booking {
  dir: Dir; carrier: number; place: string; skuId: string; pallets: number;
  slot: number; arriveAt: number; travel: number; luck: Luck;
  late?: boolean; vip?: boolean;
  account?: string; customer?: string;
  transferTo?: string; transferFrom?: string;
}
export interface Shipment extends Booking {
  id: string; truck: string; created: number;
  late: boolean; vip: boolean;
  promised: number | null;
  status: ShipmentStatus;
  bayId: string | null; truckId: string | null;
  ev: ShipmentTimes;
  pickClaimed: number; staged: number; loaded: number;
  unloadClaimed: number; taken: number; unloaded: number; stored: number;
  deliverAt: number | null; onTime: boolean | null;
  cls: GoodsClass | null;
  /** the player put it on its bay */
  manual?: boolean;
  /** when it first needed a bay */
  needAt?: number;
  /** seconds a chilled load has stood in the open */
  warm?: number;
  spoiled?: boolean;
}

/* ---------- incidents ---------- */

export type IncidentKind = 'breakdown' | 'rain' | 'damaged' | 'jam' | 'rush';
export type IncidentChoice = 'tech' | 'wait' | 'covers' | 'ride' | 'writeoff' | 'repack' | 'fix' | 'accept' | 'decline' | 'canopy';
export interface IncidentRef {
  forklift?: string; worn?: boolean;
  bay?: string; slot?: number; shipment?: string;
  skuId?: string; pallets?: number; place?: string; travel?: number; luck?: Luck;
}
export interface Incident {
  id: string; kind: IncidentKind; t0: number; deadline: number;
  state: 'open' | 'active' | 'done';
  choice: IncidentChoice | null; auto: boolean;
  ref: IncidentRef; until: number;
}

/* ---------- customers ---------- */

export interface Offer {
  id: string; customer: string; cls: GoodsClass | null; carrier: number;
  perDay: number; days: number; pay: number; penalty: number; bonus: number; xp: number;
}
export interface Account extends Offer {
  /** how much of the offer was left when it was signed */
  share: number;
  from: number; until: number;
  /** appointments, as seconds after 06:00; `made` counts along `today` */
  today: number[]; tomorrow: number[]; made: number;
  /** whether tomorrow's appointments have been moved today */
  planned: boolean;
  loads: number; onTime: number; late: number; missed: number; open: number;
}
/** What a delivered load of an account pays (or costs). */
export interface LoadPay { account: string; customer: string; coins: number }

/* ---------- what just happened, for the game layer to score ---------- */

export type SimEvent =
  | { type: 'newDay'; day: number; trucks: number; delivered: number; onTime: number; season: SeasonId | null; was: SeasonId | null }
  | { type: 'assigned'; id: string; bay: string; smart: boolean; wait: number; x: number; z: number }
  | { type: 'rush'; bay: string }
  | { type: 'pinned'; forklift: string; bay: string; x: number; z: number }
  | { type: 'reslotted'; a: string; b: string }
  | { type: 'accountSigned'; customer: string }
  | { type: 'loadMissed'; customer: string }
  | { type: 'accountDone'; account: string; customer: string; carrier: number; onTime: number; total: number; kept: boolean; coins: number; xp: number }
  | { type: 'incident'; id: string; kind: IncidentKind; open: boolean; worn: boolean }
  | { type: 'incidentChoice'; id: string; kind: IncidentKind; choice: IncidentChoice; auto: boolean; quick: boolean; ref: IncidentRef }
  | { type: 'incidentOver'; id: string; kind: IncidentKind }
  | { type: 'arrived'; id: string; dir: Dir }
  | { type: 'docked'; id: string; bay: string }
  | { type: 'repaired'; forklift: string }
  | { type: 'serviced'; forklift: string; asked: boolean; x: number; z: number }
  | { type: 'trained' | 'rested'; forklift: string; name: string; skill: number; asked: boolean; x: number; z: number }
  | { type: 'skillUp'; forklift: string; name: string; skill: number; x: number; z: number }
  | { type: 'restocked'; sku: string }
  | { type: 'move'; kind: TaskType; n: number }
  | { type: 'stepIn'; id: string; truck: string }
  | { type: 'delivered'; id: string; onTime: boolean; manual: boolean; vip: boolean; place: string; cls: GoodsClass | null; spoiled: boolean; account: LoadPay | null }
  | { type: 'truckOut'; id: string; truck: string; dir: Dir; manual: boolean; vip: boolean; cls: GoodsClass | null; own: boolean; x: number; z: number; turn: number; waited: number }
  | { type: 'spoiled'; id: string; truck: string; bay: string; x: number; z: number }
  | { type: 'stocked'; id: string; pallets: number; manual: boolean; cls: GoodsClass | null; spoiled: boolean; own: boolean; x: number; z: number };
export type SimEventType = SimEvent['type'];

/* ---------- the player's moves ---------- */

/** Everything the player can do to a yard. Each goes through act(), which logs it for replay. */
export type Action =
  | { kind: 'open'; site: string }
  | { kind: 'auto' | 'present'; site: string; value: boolean }
  | { kind: 'assign'; site: string; shipment: string; bay: string }
  | { kind: 'rush'; site: string; bay: string; on: boolean }
  | { kind: 'pin'; site: string; forklift: string; bay: string | null }
  | { kind: 'resolve'; site: string; incident: string; choice: IncidentChoice }
  | { kind: 'upgrade'; site: string; key: UpgradeKey }
  | { kind: 'service' | 'rest'; site: string; forklift: string }
  | { kind: 'train'; site: string; forklift: string; shift: number }
  | { kind: 'reslot'; site: string; sku: string; store: number }
  | { kind: 'appoint'; site: string; account: string; i: number; at: number }
  | { kind: 'account'; site: string; offer: string }
  | { kind: 'transfer'; site: string; to: string; product: string; pallets: number };
/** A move as the store makes it: the site on screen is filled in for it. */
export type Move = Action extends infer A ? (A extends Action ? Omit<A, 'site'> : never) : never;
export type LoggedAction = Action & { t: number };

/* ---------- a site, and the world ---------- */

export interface SiteConfig {
  /** one plot is kept for expansion, and each extension adds another */
  maxBays: number;
  /** > 1 means more trucks, booked from `gapFrom` on */
  gapMul: number; gapFrom: number;
  delayP: number;
  /** mean minutes between incidents; 0 switches them off */
  incidentGap: number;
}
export interface SiteStats { outTrucks: number; inTrucks: number; putaways: number; picks: number; net: number; delivered: number; onTime: number; stepIns: number; written: number }
export interface Turn { t: number; dir: Dir; turn: number; waited: number }
export type MarkKind = 'incident' | 'late' | 'stepIn' | 'day' | 'spoiled';
/** A moment worth finding on the timeline. */
export interface Mark { t: number; kind: MarkKind; text: string }
export interface Analytics {
  /** seconds of forklift traffic per grid cell */
  heat: Float32Array;
  turns: Turn[];
  marks: Mark[];
}
/** Stock that has left for another site and has to be booked in there. */
export interface Outbound { to: string; product: string; pallets: number; at: number }

export interface Site {
  id: string; name: string; address: string; defIdx: number;
  cfg: SiteConfig; up: Tiers;
  /** the four random streams: setting up, orders, incidents, customers */
  rs: number; rsO: number; rsI: number; rsC: number;
  /** the seed the trading calendar is worked out from: the same for every site */
  calendar: number;
  /** standing with each haulier, 0 to 100 */
  rep: number[];
  offers: Offer[]; accounts: Account[]; aseq: number;
  trucks: Truck[]; shipments: Shipment[]; history: Shipment[]; incidents: Incident[];
  holds: (string | null)[];
  /** false while the player is dispatching this site by hand */
  auto: boolean;
  /** true for the site the player is looking at: incidents there wait for the player's call */
  present: boolean;
  events: SimEvent[];
  nextOrderAt: number; nextIncidentAt: number;
  outbox: Outbound[];
  /** the site's own clock: the world's time as of its last step */
  now: number;
  /** when the site opened */
  since: number;
  seq: number; tseq: number; iseq: number;
  lastIncident: IncidentKind | null;
  rainUntil: number; covered: boolean;
  stats: SiteStats;
  day: number; dayEnd: number;
  carry: { done: number; onTime: number };
  skus: Sku[]; bays: Bay[]; forklifts: Forklift[];
  an: Analytics;
  /* derived by link(): the definition, the layout and the lookup tables */
  def: SiteDef; L: Layout;
  skuById: Record<string, Sku>; bayById: Record<string, Bay>; shipById: Map<string, Shipment>;
}

export interface World {
  /** simulated seconds; the first day starts at 06:00 */
  t: number;
  /** real time fed in and not yet turned into a tick */
  acc: number;
  seed: number;
  log: LoggedAction[]; logN: number;
  sites: Site[];
}

/** How a yard is set up differently from its definition (a challenge, a what-if). */
export interface SiteMods { gapMul?: number; delayP?: number; incidentGap?: number; forklifts?: number; firstIncident?: number }
export interface WorldOptions {
  seed?: number;
  /** indexes into SITES */
  sites?: number[];
  /** ids of the sites the player has opened */
  opened?: string[];
  openAt?: number;
  settle?: boolean;
  upgrades?: Record<string, Partial<Record<string, number | boolean>>>;
  mods?: SiteMods;
}

/* ---------- what the screens are told ---------- */

/** How a status reads at a glance. */
export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'idle';
/** What the player is pointing at in a yard. */
export interface Sel { type: 'shipment' | 'bay' | 'forklift' | 'sku'; id: string }

/** Why something cannot be done, or null if it can. */
export type Reason<T extends string> = T | null;
