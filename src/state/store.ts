import { create } from 'zustand';
import { createWorld, advance, act, raining, RATE } from '@/sim/engine';
import { isUpgrade } from '@/sim/upgrades';
import { createRecorder, record, worldAt, playOn, span, siteBefore } from '@/sim/history';
import { loadYard, saveYard, dropYard } from '@/game/yard';
import { readCode, replaceCareer } from '@/game/state';
import { simulate } from '@/sim/bots';
import { play, setScene } from '@/audio/sound';
import { fold, usePrefs } from './prefs';
import {
  game, loadCareer, resetCareer, initGame, consume, prune, progress, visit, announceManual, spend, refund, blocked, recordUpgrade,
  beginRun, finishRun, clearRun, costOf, careCost, lockedUntil, nextTier, upgradeByKey, recordTransfer, recordPlanned, recordSite,
} from '@/game';
import { courseCost, shiftAt } from '@/sim/fleet';
import { SITES } from '@/sim/data';
import type { Recorder, Replay } from '@/sim/history';
import type { Before } from '@/sim/insights';
import type { IncidentChoice, Move, Sel, Site, SiteDef, World } from '@/sim/types';
import type { Scenario, ShopKey } from '@/game';

/** Which panel the left rail shows. */
export type Tool = 'play' | 'challenges' | 'career' | 'shop' | 'plan' | 'crew' | 'insights' | 'lab' | 'ask' | 'settings';
/** Something being dragged in the yard. */
export interface Drag { type: 'truck' | 'forklift'; id: string }
export interface UIState {
  /** bumped four times a second: the simulation has moved on */
  tick: number;
  /** bumped when `world` itself is replaced, so views let go of the old one */
  epoch: number;
  siteIdx: number;
  sel: Sel | null; selKey: string | null;
  /** the key of what the pointer is over in the yard ("bay:B2") */
  hover: string | null;
  /** 0 = paused */
  speed: number;
  /** true while the player dispatches the site on screen by hand */
  manual: boolean;
  tool: Tool;
  /** step of the guided tour that is showing */
  tour: number | null;
  /** the time being looked back at on the timeline, or null when live */
  replay: number | null;
  /** whether Insights draws the forklift traffic map */
  heat: boolean;
  /** roof off: looking into the hall */
  inside: boolean;
  /** whether the tour is being offered */
  invite: boolean;
  drag: Drag | null;
  /** the bay the drag would land on, if any */
  dropBay: string | null;
  setInside: (inside: boolean) => void;
  setTool: (tool: Tool) => void;
  setSite: (siteIdx: number) => void;
  select: (sel: Sel | null) => void;
  setHover: (hover: string | null) => void;
  setSpeed: (speed: number) => void;
  setManual: (manual: boolean) => void;
}
/** What the HUD can ask of the 3D view. */
export interface CameraApi {
  zoom: (dir: number) => void;
  rotate: (dir: number) => void;
  home: () => void;
  focus: (x: number, z: number) => void;
  inside: (on: boolean) => void;
  /** where a point of the yard is on the page */
  project: (x: number, y: number, z: number) => { x: number; y: number } | null;
}

// The simulation lives outside React and is mutated in place every frame.
// React only hears about it four times a second, through `tick`.
// `world` is whichever world is on screen; it can be swapped for another one (a challenge, a replay).
loadCareer(); // first, so upgrades bought earlier are built into the yard
// The yard as it was left on the last visit if there is one, else a fresh day in a yard built from the upgrades.
const opened = (): string[] => Object.keys(game.sites);
const kept = loadYard(game.upgrades, opened());
export let world: World = kept?.world ?? createWorld({ upgrades: game.upgrades, opened: opened() });
syncSites(world, kept?.siteIdx ?? 0, kept?.manual ?? false);
initGame(world);
visit(world, kept?.siteIdx ?? 0);

// The engine keeps two flags per site that follow what is on screen: `present` (the player is looking at
// this site, so its incidents wait for their call) and `auto` (autopilot gives the trucks their bays).
// This is the one place that sets them, so the yard can never disagree with the switch in the top bar.
function syncSites(w: World, siteIdx: number, manual: boolean): void {
  w.sites.forEach((s, i) => {
    const present = i === siteIdx, auto = !(manual && present);
    if (s.present !== present) act(w, { kind: 'present', site: s.id, value: present });
    if (s.auto !== auto) act(w, { kind: 'auto', site: s.id, value: auto });
  });
}

export const useUI = create<UIState>()((set, get) => ({
  tick: 0, epoch: 0,
  siteIdx: kept?.siteIdx ?? 0,
  sel: null, selKey: null, hover: null,
  speed: 1,
  manual: kept?.manual ?? false,
  tool: 'play',
  tour: null, replay: null,
  heat: true, inside: false, invite: false,
  drag: null, dropBay: null,
  setInside: (inside) => { set({ inside }); cameraApi.inside(inside); play('switch'); },
  setTool: (tool) => { if (tool !== 'insights') goLive(); if (tool !== get().tool) play('tick'); set({ tool }); },
  setSite: (siteIdx) => {
    if (get().siteIdx === siteIdx || !world.sites[siteIdx]) return;
    // The player takes the calls, and may dispatch by hand, at the site on screen only. While the past
    // is on screen it is still the live yard that has to follow.
    syncSites(liveWorld(), siteIdx, get().manual);
    visit(world, siteIdx);
    set({ siteIdx, sel: null, selKey: null, hover: null, drag: null, dropBay: null });
  },
  select: (sel) => { if (sel) play('tick'); set({ sel, selKey: sel ? `${sel.type}:${sel.id}` : null }); },
  setHover: (hover) => set({ hover }),
  setSpeed: (speed) => set({ speed }),
  setManual: (manual) => {
    if (get().replay) return; // the past cannot be dispatched
    syncSites(world, get().siteIdx, manual);
    announceManual(manual, world.sites[get().siteIdx].id);
    play('switch');
    set((s) => ({ manual, tick: s.tick + 1 }));
  },
}));

// Subscribe to one live value. The component re-renders only when that value changes.
export const useLive = <T,>(fn: () => T): T => useUI((s) => { void s.tick; return fn(); });
export const useTick = (): number => useUI((s) => s.tick);
export const currentSite = (): Site => world.sites[useUI.getState().siteIdx] ?? world.sites[0];

let parked: { world: World; siteIdx: number; manual: boolean; speed: number } | null = null; // free play as it was left while a challenge is on screen

// Put another world on screen (a fresh start, a challenge, the yard a challenge was started from).
function replaceWorld(next: World, siteIdx = 0, manual = false): void {
  live = null;
  world = next;
  syncSites(world, siteIdx, manual);
  useUI.setState((s) => ({ epoch: s.epoch + 1, tick: s.tick + 1, siteIdx, sel: null, selKey: null, hover: null, manual, drag: null, dropBay: null, replay: null }));
}
// A new day in a yard built from what the career owns. A challenge under way ends with it.
function freshYard(): void {
  clearRun();
  parked = null;
  replaceWorld(createWorld({ upgrades: game.upgrades, opened: opened() }));
  initGame(world);
  visit(world, 0);
  useUI.setState({ speed: 1 });
  keepYard();
}
// Back to level 1 with nothing bought.
export function resetEverything(): void {
  resetCareer();
  freshYard();
}
// Take up the career a code holds, in place of the one in this browser. False if the code is not one.
export function importCareer(code: string): boolean {
  const career = readCode(code);
  if (!career) return false;
  replaceCareer(career);
  freshYard();
  return true;
}

// Write the free-play yard down for the next visit (a challenge and the past are never what is kept).
export function keepYard(): void {
  const { siteIdx, manual } = useUI.getState();
  if (parked) saveYard(parked.world, parked); else saveYard(liveWorld(), { siteIdx, manual });
}
export { dropYard };

// The camera buttons in the HUD talk to the 3D view through this.
export const cameraApi: CameraApi = { zoom: () => {}, rotate: () => {}, home: () => {}, focus: () => {}, inside: () => {}, project: () => null };

/* ---------- the player's moves: all of them go through the engine's act(), which logs them ---------- */

const bump = (): void => useUI.setState((s) => ({ tick: s.tick + 1 }));
// Nothing can be changed in the past, nor in a challenge that is over and only waiting to be closed.
export const frozen = (): boolean => !!live || !!game.run?.done;
const move = (a: Move): boolean => {
  if (frozen()) return false;
  const ok = act(world, { ...a, site: currentSite().id });
  if (ok) bump();
  return ok;
};
// A move that costs coins: they go first and come back if the yard says no.
function pay(cost: number, action: Move): boolean {
  const ok = !frozen() && spend(cost) && (move(action) || (refund(cost), false));
  if (!ok) play('deny');
  return ok;
}
export const sendToBay = (shipment: string, bay: string): boolean => move({ kind: 'assign', shipment, bay });
export const rushBay = (bay: string, on: boolean): boolean => move({ kind: 'rush', bay, on });
// Tell a forklift to work one bay first (bay null: back to choosing for itself).
export const pinForklift = (forklift: string, bay: string | null): boolean => move({ kind: 'pin', forklift, bay });
// Where the pointer is on the ground during a drag. Read every frame, so it is not in the store.
export const dragPos = { x: 0, z: 0 };
// Answer an incident (some answers cost coins).
export const answer = (incident: string, choice: IncidentChoice): boolean => pay(costOf(currentSite().id, choice), { kind: 'resolve', incident, choice });
// Book a forklift in for a service.
export const service = (forklift: string): boolean => pay(careCost('service'), { kind: 'service', forklift });
// Swap a product with the one in another storage area (free play only, once the player has the rank for it).
export const reslot = (sku: string, store: number): boolean => !game.run && !lockedUntil('slotting') && pay(careCost('reslot'), { kind: 'reslot', sku, store });

// The operator on duty takes a break, or one of a forklift's two operators (0: day, 1: night) goes on a course.
export const rest = (forklift: string): boolean => move({ kind: 'rest', forklift });
export function train(forklift: string, shift: number): boolean {
  const op = shift === 0 || shift === 1 ? currentSite().forklifts.find((f) => f.id === forklift)?.crew[shift] : null;
  return !!op && pay(courseCost(op), { kind: 'train', forklift, shift });
}
// Move one of tomorrow's appointments of a signed customer to another half hour. Planning a customer's
// day counts once, however many of its trucks are moved and moved back.
export function appoint(account: string, i: number, at: number): boolean {
  if (game.run || frozen()) return false;
  const first = !currentSite().accounts.find((a) => a.id === account)?.planned;
  const ok = move({ kind: 'appoint', account, i, at });
  if (ok && first) recordPlanned();
  return ok;
}

/* ---------- the network: the fourth site, and stock moved between sites ---------- */

export const hubSite = (): SiteDef | undefined => SITES.find((s) => s.opens);
// Open the fourth site (free play, once the player has the rank and the coins).
export function openHub(): boolean {
  const def = hubSite();
  if (!def || game.run || frozen() || lockedUntil('hub') || game.sites[def.id] || !spend(careCost('hub'))) return false;
  if (!act(world, { kind: 'open', site: def.id })) { refund(careCost('hub')); return false; }
  syncSites(world, useUI.getState().siteIdx, useUI.getState().manual);
  recordSite(def.id, def.name);
  bump(); keepYard();
  return true;
}
// Send pallets of a product from one site to another that keeps it too.
export function transfer(from: string, to: string, product: string, pallets: number): boolean {
  if (game.run || frozen() || lockedUntil('transfers')) return false;
  const ok = act(world, { kind: 'transfer', site: from, to, product, pallets });
  if (ok) { recordTransfer(); bump(); }
  return ok;
}

// Sign one of today's customers at the site on screen (free play only, once the player has the rank for it).
export const signOffer = (offer: string): boolean => !game.run && !lockedUntil('accounts') && move({ kind: 'account', offer });

// Buy an upgrade for the site on screen (not during a challenge: those are played with standard kit).
export function buy(key: ShopKey): boolean {
  if (game.run || frozen()) return false;
  const site = currentSite();
  const u = upgradeByKey[key], tier = u ? nextTier(site.id, u) : null;
  if (!u || !tier || blocked(site, u)) return false;
  const { cost } = tier, shelves = site.skus.length;
  if (!spend(cost)) return false;
  // an upgrade to the yard is made in the yard; an office upgrade only changes what the game pays and charges
  if (isUpgrade(key) && !move({ kind: 'upgrade', key })) { refund(cost); return false; }
  recordUpgrade(site, u);
  if (key === 'extend' || site.skus.length !== shelves) {
    // the yard has a new shape (wider, or with a new storage area): rebuild the 3D view around it and pull the camera back to take it in
    useUI.setState((s) => ({ epoch: s.epoch + 1, sel: null, selKey: null, hover: null, drag: null, dropBay: null }));
    cameraApi.home();
  }
  return true;
}

/* ---------- challenges: a separate world, with the free-play one set aside until it ends ---------- */

export function startScenario(def: Scenario): void {
  goLive();
  if (!parked) { const { siteIdx, manual, speed } = useUI.getState(); parked = { world, siteIdx, manual, speed }; }
  const next = createWorld({ seed: def.seed, sites: [def.site], settle: false, openAt: 13 * 3600, mods: def.mods });
  const site = next.sites[0];
  for (const s of next.sites) s.events.length = 0; // the morning before the challenge does not count
  // Par scores come from this exact shift: the better of autopilot and a careful stand-in dispatcher
  // sets three stars, and the lower stars are fractions of it.
  const seconds = def.minutes * 60;
  const auto = simulate(next, site.id, seconds, 'auto').score;
  const pro = simulate(next, site.id, seconds, 'pro', def.budget).score;
  const top = Math.max(auto, pro, 600);
  const par = (k: number): number => Math.round((top * k) / 10) * 10;
  beginRun(def, site, next.t, [par(0.6), par(0.85), par(1)]);
  replaceWorld(next, 0, true); // a challenge is dispatched by hand
  useUI.setState({ speed: 0, tool: 'play' }); // paused behind the briefing
  fold('run', false); // the challenge's own card is on show, whatever was put away before
}
// Close the briefing and start the clock.
export function beginShift(): void {
  if (!game.run || !game.run.briefing) return;
  game.run.briefing = false;
  play('switch');
  useUI.setState((s) => ({ speed: 1, tick: s.tick + 1 }));
}

// Leave the challenge and go back to the yard that was running before it.
export function leaveScenario(): void {
  clearRun();
  if (!parked) return;
  const back = parked; parked = null;
  replaceWorld(back.world, back.siteIdx, back.manual);
  useUI.setState({ speed: back.speed, tool: 'challenges' });
}

/* ---------- the timeline: every world is recorded, and its past can be put back on screen ---------- */

const recorders = new WeakMap<World, Recorder>();
function recorderOf(w: World): Recorder {
  let rec = recorders.get(w);
  if (!rec) { rec = createRecorder(w); recorders.set(w, rec); }
  return rec;
}

let live: World | null = null;       // the real world, set aside while a moment of its past is on screen
let replaying: Replay | null = null; // the past on screen
let resume = 1;    // the speed the yard had when the past was put on screen (0 if it was paused)
let replayAcc = 0;

export const liveWorld = (): World => live ?? world;
// How far back the timeline goes: as far as was recorded, but never to before the site on screen opened.
export function timeSpan(): [from: number, to: number] {
  const now = liveWorld(), [from, to] = span(recorderOf(now), now);
  return [Math.min(to, Math.max(from, (now.sites[useUI.getState().siteIdx]?.since ?? from) + 1)), to]; // the second after: by then the site is there
}
// The site on screen as it stood `ago` seconds before the moment on screen (raw snapshot data).
export const siteAgo = (ago: number): Before => siteBefore(recorderOf(liveWorld()), currentSite().id, world.t, ago);

// Show the yard as it was at time T. The live world waits, untouched, until goLive().
export function seek(T: number): void {
  const now = liveWorld();
  const [from, to] = timeSpan();
  T = Math.round(Math.min(to, Math.max(from, T)));
  if (T >= to) { goLive(); return; }
  const past = worldAt(recorderOf(now), T);
  if (!past.world.sites[useUI.getState().siteIdx]) return; // the site on screen was not there yet
  if (!live) { live = world; resume = useUI.getState().speed; }
  replaying = past;
  world = replaying.world;
  replayAcc = 0;
  useUI.setState((s) => ({ epoch: s.epoch + 1, tick: s.tick + 1, replay: T, speed: 0, hover: null, drag: null, dropBay: null }));
}
export function goLive(): void {
  if (!live) return;
  world = live; live = null; replaying = null;
  useUI.setState((s) => ({ epoch: s.epoch + 1, tick: s.tick + 1, replay: null, speed: resume, hover: null }));
}
// Let the past on screen run forward, making the recorded moves again, until it catches up with now.
function stepReplay(seconds: number): void {
  if (seconds <= 0 || !live || !replaying) return;
  replayAcc += seconds;
  const whole = Math.floor(replayAcc);
  if (!whole) return;
  replayAcc -= whole;
  const T = Math.min(live.t, world.t + whole);
  playOn(recorderOf(live), replaying, T);
  for (const s of world.sites) s.events.length = 0; // nothing in a replay is scored
  if (T >= live.t) goLive(); else useUI.setState({ replay: T });
}

// What the yard on screen sounds like right now (see audio/sound.ts): the background follows this, and the
// whistle blows when the shift changes.
let shift: { world: World; n: number } | null = null; // the shift the world on screen was last heard in
function listen(): void {
  const { siteIdx, speed, inside } = useUI.getState(), site = world.sites[siteIdx] ?? world.sites[0];
  const light = usePrefs.getState().light, h = (((world.t / 3600) % 24) + 24) % 24;
  setScene({
    live: speed > 0, inside, rain: raining(site, world.t),
    night: light === 'night' || (light === 'clock' && (h < 5.5 || h >= 20)),
    forklifts: site.forklifts.filter((f) => f.path).length,
    trucks: site.trucks.filter((tr) => tr.path).length,
    reversing: site.trucks.filter((tr) => tr.state === 'toBay' && tr.path?.[tr.pi]?.slow).length,
  });
  const n = shiftAt(world.t);
  if (shift?.world === world && shift.n !== n && !live) play('whistle');
  shift = { world, n };
}

const KEEP_EVERY = 20; // real seconds between two writes of the yard
let started = false;
export function startLoop(): void {
  if (started) return;
  started = true;
  let last = performance.now();
  let acc = 0, sinceKept = 0;
  // the yard is also written down when the page is put away, which is the moment that matters most
  if (typeof document !== 'undefined') document.addEventListener?.('visibilitychange', () => { if (document.hidden) keepYard(); });
  if (typeof window !== 'undefined') window.addEventListener?.('pagehide', keepYard);
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const { speed, siteIdx, manual } = useUI.getState();
    if (live) stepReplay(dt * RATE * speed);
    else {
      if (speed > 0) advance(world, dt * RATE * speed);
      consume(world, siteIdx, manual);
      record(recorderOf(world), world);
      if (game.run && !game.run.done && world.t >= game.run.endT) { finishRun(); useUI.setState({ speed: 0 }); }
    }
    prune();
    acc += dt; sinceKept += dt;
    if (acc >= 0.25) { acc = 0; if (!live) progress(); listen(); bump(); }
    if (sinceKept >= KEEP_EVERY) { sinceKept = 0; keepYard(); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export { game };
