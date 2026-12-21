// The game layer. It never changes the simulation; it only listens to what happened
// (site.events) and turns that into XP, coins, stars, streaks, goals, badges, a story and a site league.
//
// The catalogues (what exists) live in game/: levels, upgrades, badges, story, challenges.
// The career (what the player has) lives in game/state.ts. This file is the rules that join them.

import { play } from '@/audio/sound';
import { usePrefs } from '@/state/prefs';
import { ltr, t } from '@/i18n';
import { starsFor, eventScore, INCIDENT_COSTS, CARE_COSTS } from '@/sim/score';
import { MIN } from '@/sim/units';
import { INCIDENT_NAMES, bayNo } from '@/sim/select';
import { CLASS_PAY, CLASS_NAMES } from '@/sim/goods';
import { customerName } from '@/sim/accounts';
import { SEASONS, dayPlan } from '@/sim/calendar';
import { levelOf, rankText, roman, levelBonus } from './levels';
import { upgradeByKey, PERKS } from './upgrades';
import { BADGES } from './badges';
import { CHAPTERS } from './story';
import { runStars } from './challenges';
import { FEATURES } from './features';
import { game, save, wipeCareer } from './state';
import type { SoundName } from '@/audio/sound';
import type { GoodsClass, IncidentChoice, Site, SimEvent, World } from '@/sim/types';
import type { Standing } from './levels';
import type { PerkKey, ShopKey, Tier, Upgrade } from './upgrades';
import type { Badge } from './badges';
import type { Chapter } from './story';
import type { Par, Scenario } from './challenges';
import type { Feature } from './features';
import type { CounterKey, Goal, LeagueRow, Owned, ToastTone } from './state';

export { starsFor };
export type { Standing };
export type * from './state';
export * from './levels';
export * from './upgrades';
export * from './badges';
export * from './story';
export * from './challenges';
export * from './features';
export { game, loadCareer, careerCode } from './state';

/* ---------- upgrades: what a site owns and what can be bought next ---------- */

// The tier of an upgrade a site owns (0: not bought).
export const tierOf = (siteId: string, key: ShopKey): number => game.upgrades[siteId]?.[key] ?? 0;
export const ownedAt = (siteId: string): number => total(game.upgrades[siteId] ?? {});
// The tier that can be bought next, or null when the upgrade is complete.
export const nextTier = (siteId: string, u: Upgrade): Tier | null => u.tiers[tierOf(siteId, u.key)] ?? null;
// The office upgrades as they apply right now. A challenge is played on standard terms.
const perk = (siteId: string, key: PerkKey): number => (game.run ? 0 : tierOf(siteId, key));
// A season busier than an ordinary day pays more for every delivery made on time.
const peakPay = (site: Site): number => (dayPlan(site.calendar, site.day).mul > 1 ? 1.5 : 1);
const SPOIL_FINE = 40; // coins a spoiled chilled load costs
// What autopilot-handled work pays, against 1 for hands-on work.
export const autoRate = (siteId: string): number => PERKS.supervisor[perk(siteId, 'supervisor')];
// What a paid answer to an incident costs at this site.
const PAID: Partial<Record<IncidentChoice, number>> = INCIDENT_COSTS;
export const costOf = (siteId: string, choice: IncidentChoice): number => Math.round(((PAID[choice] ?? 0) * PERKS.broker[perk(siteId, 'broker')]) / 5) * 5;
const coinBonus = (siteId: string): number => PERKS.bonus[perk(siteId, 'bonus')];
// What a service or a storage swap costs.
// Goods that need special handling pay more.
const premiumOf = (cls: GoodsClass | null): number => (cls ? CLASS_PAY[cls] : 1);
export const careCost = (what: keyof typeof CARE_COSTS): number => CARE_COSTS[what];
// A stock transfer between two sites, and the fourth site, are things the player did rather than the yard.
export function recordTransfer(): void { game.counters.transfers++; save(); }
export function recordPlanned(): void { game.counters.planned++; save(); }
export function recordSite(id: string, name: string): void {
  game.sites[id] = true;
  game.league[id] = { score: 0, stars: 0, trucks: 0 };
  toast('goal', 'warehouse', t('{name} is open', { name }), t('A fourth site, with a product of each of the others. Stock can now be moved between them.'));
  game.burst++;
  unlock('hub');
  save();
}
// The level a part of the game opens at, or 0 if it is open to this player already.
export const lockedUntil = (feature: Feature): number => (levelOf(game.xp).level >= FEATURES[feature] ? 0 : FEATURES[feature]);
// What tier `tier` of an upgrade does, in words.
export const describeUpgrade = (u: Upgrade, tier: number): string => t(u.tiers[tier - 1]?.text ?? u.text ?? '', u.value ? { n: u.value(tier), base: u.value(0) } : undefined);

/** Why the next tier of an upgrade cannot be bought right now. */
export type Block = { why: 'owned' } | { why: 'level'; level: number } | { why: 'needs'; key: ShopKey; tier: number } | { why: 'coins'; short: number };
// Why the next tier cannot be bought right now, or null if it can.
export function blocked(site: Site, u: Upgrade): Block | null {
  const tier = nextTier(site.id, u);
  if (!tier) return { why: 'owned' };
  if (u.key === 'bay' && !site.bays.some((b) => b.locked)) {
    return tierOf(site.id, 'extend') >= upgradeByKey.extend.tiers.length ? { why: 'owned' } : { why: 'needs', key: 'extend', tier: tierOf(site.id, 'extend') + 1 };
  }
  if (levelOf(game.xp).level < tier.level) return { why: 'level', level: tier.level };
  if (tier.needs && tierOf(site.id, tier.needs[0]) < tier.needs[1]) return { why: 'needs', key: tier.needs[0], tier: tier.needs[1] };
  if (game.coins < tier.cost) return { why: 'coins', short: tier.cost - game.coins };
  return null;
}
export function recordUpgrade(site: Site, u: Upgrade): void {
  const up = (game.upgrades[site.id] ??= {});
  const tier = (up[u.key] ?? 0) + 1;
  up[u.key] = tier;
  game.counters.upgrades++;
  toast('goal', u.icon, t('Upgrade installed'), `${t(u.name)}${u.tiers.length > 1 ? ` ${ltr(roman(tier))}` : ''} · ${site.name}`);
  play('build');
  game.burst++;
  unlock('investor');
  save();
}

// Shift goals. `key` is a counter, or 'streak' for the current on-time streak.
interface GoalDef { id: string; key: CounterKey | 'streak'; n: number; step: number; xp: number; text: string; manual?: boolean }
const GOALS: GoalDef[] = [
  { id: 'stars', key: 'threeStars', n: 3, step: 1, xp: 120, text: 'Turn {n} trucks with 3 stars' },
  { id: 'ontime', key: 'onTime', n: 3, step: 1, xp: 100, text: 'Deliver {n} shipments on time' },
  { id: 'streak', key: 'streak', n: 4, step: 1, xp: 150, text: 'Reach an on-time streak of {n}' },
  { id: 'putaway', key: 'putaways', n: 15, step: 5, xp: 80, text: 'Put away {n} pallets' },
  { id: 'load', key: 'loads', n: 15, step: 5, xp: 80, text: 'Load {n} pallets onto trucks' },
  { id: 'nowait', key: 'noWait', n: 4, step: 1, xp: 100, text: 'Turn {n} trucks that never waited for a bay' },
  { id: 'manual', key: 'manual', n: 3, step: 1, xp: 120, text: 'Assign {n} trucks to bays yourself', manual: true },
  { id: 'smart', key: 'smart', n: 3, step: 1, xp: 120, text: 'Make {n} smart bay picks', manual: true },
  { id: 'incidents', key: 'incidents', n: 2, step: 1, xp: 110, text: 'Deal with {n} incidents yourself' },
];

/* ---------- helpers ---------- */

const now = (): number => (typeof performance !== 'undefined' ? performance.now() : 0);
const TOAST_SOUND: Record<ToastTone, SoundName> = { ok: 'good', crit: 'bad', warn: 'alert', info: 'soft', badge: 'fanfare', goal: 'fanfare', level: 'level' };
// Routine notices (a delivery on time, a note in passing) can be switched off in Settings; the ones
// that want something from the player, or reward them, always show.
const ROUTINE = new Set<ToastTone>(['ok', 'info']);
export function toast(tone: ToastTone, icon: string, title: string, text: string): void {
  if (usePrefs.getState().toasts === 'key' && ROUTINE.has(tone)) return;
  play(TOAST_SOUND[tone] ?? 'soft');
  game.toasts.push({ id: ++game.seq, tone, icon, title, text, at: now() });
  if (game.toasts.length > 4) game.toasts.shift();
}
function pop(site: string, x: number, z: number, text: string, stars: 0 | 1 | 2 | 3 = 0): void {
  if (stars) play(`star${stars}`);
  if (!usePrefs.getState().pops) return; // the XP is earned all the same; it is only not written over the yard
  game.pops.push({ id: ++game.seq, site, x, z, text, stars, at: now() });
}

function gain(amount: number, rate = 1): number {
  const got = Math.max(1, Math.round(amount * rate));
  const before = levelOf(game.xp).level;
  game.xp += got;
  const after = levelOf(game.xp);
  if (after.level > before) {
    let coins = 0;
    for (let n = before + 1; n <= after.level; n++) coins += levelBonus(n);
    game.coins += coins; game.counters.coinsEarned += coins;
    toast('level', 'star', t('Level {n}: {title}', { n: after.level, title: rankText(after) }), t('+{c} coins', { c: coins }));
    game.burst++;
  }
  return got;
}
function earn(amount: number, rate = 1): number {
  const got = Math.round(amount * rate);
  game.coins = Math.max(0, game.coins + got);
  if (got > 0) game.counters.coinsEarned += got;
  return got;
}
// Pay from the challenge budget while a challenge runs, from the career purse otherwise.
export function spend(amount: number): boolean {
  if (!Number.isFinite(amount) || amount < 0) return false;
  const run = game.run && !game.run.done ? game.run : null;
  if ((run ? run.budget : game.coins) < amount) return false;
  if (run) run.budget -= amount; else game.coins -= amount;
  if (amount > 0) play('coin');
  save();
  return true;
}
export function refund(amount: number): void {
  if (game.run && !game.run.done) game.run.budget += amount; else game.coins += amount;
  save();
}

function unlock(id: string): void {
  if (game.badges[id]) return;
  const b = BADGES.find((x) => x.id === id);
  if (!b) return;
  game.badges[id] = true;
  toast('badge', b.icon, t('Badge: {name}', { name: t(b.name) }), t('{a} · +{xp} XP', { a: t(b.how), xp: b.xp }));
  game.burst++;
  gain(b.xp); earn(20); // badges pay in full, whatever the mode
  save();
}

/* ---------- career numbers, counted badges and the story ---------- */

let openedAt = -1e9; // when the current chapter opened

const sitesUp = (): Owned[] => Object.values(game.upgrades);
const total = (up: Owned): number => Object.values(up).reduce((n, v) => n + v, 0);
const SPECIAL: ShopKey[] = ['cold', 'fragile', 'hazmat'];
// A number about the player's whole career. 'up:x' is the highest tier of upgrade x at any site,
// 'sum:x' is how many tiers of it have been bought across all sites.
export function metric(key: string): number {
  if (key.startsWith('up:')) return Math.max(0, ...sitesUp().map((up) => up[key.slice(3) as ShopKey] ?? 0));
  if (key.startsWith('sum:')) return sitesUp().reduce((n, up) => n + (up[key.slice(4) as ShopKey] ?? 0), 0);
  const c = game.counters, standing = Object.entries(game.records);
  switch (key) {
    case 'level': return levelOf(game.xp).level;
    case 'best': return game.best;
    case 'pallets': return c.putaways + c.loads;
    case 'chapters': return storyAt();
    case 'sitesUpgraded': return sitesUp().filter((up) => total(up) > 0).length;
    case 'sites': return 3 + Object.keys(game.sites).length;
    case 'specialOpen': return Math.max(0, ...sitesUp().map((up) => SPECIAL.filter((k) => (up[k] ?? 0) > 0).length));
    case 'maxAtSite': return Math.max(0, ...sitesUp().map(total));
    case 'challengeStars': return standing.filter(([id]) => !id.startsWith('daily:')).reduce((n, [, r]) => n + r.stars, 0);
    case 'bestStars': return Math.max(0, ...standing.map(([, r]) => r.stars));
    case 'dailies': return standing.filter(([id]) => id.startsWith('daily:')).length;
    default: return (c as unknown as Record<string, number>)[key] ?? 0;
  }
}
export const badgeProgress = (b: Badge): number => (b.key ? Math.min(b.n, metric(b.key)) : game.badges[b.id] ? 1 : 0);

// The story is told in order, but a chapter added to the game later is still told to someone who is
// already past where it stands: the chapter in hand is the first one not yet done.
export const chapter = (): Chapter | null => CHAPTERS.find((ch) => !game.chapters[ch.id]) ?? null;
export const chapterDone = (ch: Chapter): boolean => !!game.chapters[ch.id];
// How many chapters are done.
export const storyAt = (): number => CHAPTERS.filter(chapterDone).length;
// True for a little while after a chapter opens, so its card can draw the eye.
export const chapterIsNew = (): boolean => now() - openedAt < 20000;
export interface ChapterGoal { key: string; n: number; v: number; done: boolean; text: string }
export const chapterGoals = (ch: Chapter): ChapterGoal[] => ch.goals.map(([key, n, text]) => { const v = Math.min(n, metric(key)); return { key, n, v, done: v >= n, text: t(text, { n: n >= 1000 ? n.toLocaleString('en-US') : n }) }; });

// Called a few times a second. Awards the counted badges that have been reached and closes the story's
// chapter when everything in it is done. One chapter at a time, a few seconds apart, so that a career
// that is already far along reads through the early chapters rather than swallowing them at once.
export function progress(): void {
  if (game.run && !game.run.done) return; // not in the middle of a challenge
  for (let pass = 0; pass < 4; pass++) {
    const due = BADGES.filter((b) => b.key && !game.badges[b.id] && metric(b.key) >= b.n);
    if (!due.length) break;
    due.forEach((b) => unlock(b.id));
  }
  const ch = chapter();
  if (!ch || now() - openedAt < 3500 || !chapterGoals(ch).every((g) => g.done)) return;
  openedAt = now();
  game.chapters[ch.id] = true;
  toast('badge', 'doc', t('Chapter {n} complete: {title}', { n: storyAt(), title: t(ch.title) }), t('+{coins} coins · +{xp} XP', { coins: ch.coins, xp: ch.xp }));
  play('fanfare');
  game.burst++;
  if (ch.xp) gain(ch.xp);
  earn(ch.coins);
  save();
}

export const finishTour = (): void => unlock('trained');
export const labRun = (): void => unlock('analyst');

// A streak goal is a streak built since the goal was handed out: one already running does not count.
const valueOf = (g: Goal): number => (g.key === 'streak' ? Math.min(game.streak, game.counters.onTime - g.base) : game.counters[g.key] - g.base);
export const goalText = (g: Goal): string => t(g.text, { n: g.goal });

function newGoal(manual: boolean): Goal {
  const active = new Set(game.goals.map((g) => g.id));
  const pool = GOALS.filter((g) => !active.has(g.id) && (manual || !g.manual));
  const def = pool[(game.counters.goals + game.goals.length * 3 + game.seq) % pool.length];
  const goal = def.n + Math.floor((levelOf(game.xp).level - 1) / 2) * def.step;
  return { id: def.id, key: def.key, text: def.text, goal, base: game.counters[def.key === 'streak' ? 'onTime' : def.key], xp: def.xp, clean: true };
}

/* ---------- lifecycle ---------- */

export function initGame(world: World): void {
  for (const site of world.sites) {
    game.league[site.id] = { score: 0, stars: 0, trucks: 0 };
    for (const ev of site.events) scoreLeague(site, ev); // the morning shift counts for the league, not for XP
    site.events.length = 0;
  }
  game.goals = [];
  for (let i = 0; i < 3; i++) game.goals.push(newGoal(false));
}

export function resetCareer(): void {
  wipeCareer();
  game.goals = [];
  for (let i = 0; i < 3; i++) game.goals.push(newGoal(false));
  save();
}

export function visit(world: World, siteIdx: number): void {
  game.visited[world.sites[siteIdx].id] = true;
  if (Object.keys(game.visited).length >= 3) unlock('network');
}

export function announceManual(on: boolean, siteId: string): void {
  if (on) toast('info', 'hand', t('You have the yard'), t('Pick a bay for each truck in Dispatch. Full XP while you do.'));
  else {
    toast('info', 'bolt', t('Autopilot on'), t('It gives trucks their bays at {p}% XP. Incidents stay your call.', { p: Math.round(autoRate(siteId) * 100) }));
    for (const g of game.goals) g.clean = false; // goals in progress drop to the autopilot rate
  }
}

function scoreLeague(site: Site, ev: SimEvent): void {
  const row = game.league[site.id];
  if (!row) return;
  row.score += eventScore(ev);
  if (ev.type === 'truckOut') { row.stars += starsFor(ev.dir, ev.turn); row.trucks++; }
}


// Score the player's own site. A shipment the player put on its bay pays in full; one autopilot
// handled (including the ones it had to rescue) pays 40%.
function scorePlayer(site: Site, ev: SimEvent): void {
  const c = game.counters;
  const rate = 'manual' in ev && ev.manual ? 1 : autoRate(site.id);
  switch (ev.type) {
    case 'arrived': play('horn'); break;
    case 'docked': play('hiss'); break;
    case 'truckOut': {
      play('rumble');
      if (ev.own) break; // the site's own stock leaving for, or arriving from, another site: nobody pays for that
      const s = starsFor(ev.dir, ev.turn), premium = premiumOf(ev.cls);
      c.trucks++; if (s === 3) c.threeStars++; if (ev.waited < 60) c.noWait++; if (ev.cls) c.special++;
      earn(6 * s * premium, rate);
      pop(site.id, ev.x, ev.z, ev.cls ? t('+{a} XP · {cls}', { a: gain(20 * s * premium, rate), cls: t(CLASS_NAMES[ev.cls]) }) : t('+{a} XP', { a: gain(20 * s, rate) }), s);
      unlock('first_truck');
      if (ev.turn < 13 * MIN) unlock('pit_stop');
      break;
    }
    case 'delivered':
      if (ev.onTime) {
        game.streak++; game.best = Math.max(game.best, game.streak); c.onTime++;
        const got = gain((ev.vip ? 85 : 25) * (1 + Math.min(game.streak, 10) * 0.1), ev.vip ? 1 : rate);
        // a customer's own price for the load comes on top, in full; a peak season pays half as much again
        const coins = earn((ev.vip ? 80 : 10) * coinBonus(site.id) * peakPay(site), ev.vip ? 1 : rate) + (ev.account ? ev.account.coins : 0);
        toast('ok', 'check', ev.vip ? t('Rush order delivered on time') : ev.account ? t('Delivered on time for {name}', { name: customerName(ev.account.customer) }) : t('Delivered on time'),
          t('#{id} · {place} · +{got} XP · +{coins} {a}{b}', { id: ev.id, place: ev.place, got, coins, a: t('coins'), b: game.streak > 1 ? ` · ${t('streak {n}', { n: game.streak })}` : '' }));
        unlock('first_delivery');
        if (ev.vip) { c.vipOnTime++; unlock('vip'); }
      } else {
        const fine = (ev.vip ? 30 : 0) + (ev.account ? -ev.account.coins : 0);
        if (ev.vip) earn(-30);
        toast('crit', 'clock', ev.spoiled ? t('Delivered spoiled') : ev.vip ? t('Rush order delivered late') : ev.account ? t('Delivered late for {name}', { name: customerName(ev.account.customer) }) : t('Delivered late'),
          `${ltr(`#${ev.id}`)} · ${ev.place}${game.streak > 1 ? ` · ${t('streak of {n} lost', { n: game.streak })}` : ''}${fine ? ` · ${ltr(`−${fine}`)} ${t('coins')}` : ''}`);
        game.streak = 0;
      }
      break;
    case 'stocked':
      if (!ev.spoiled && !ev.own) pop(site.id, ev.x, ev.z, t('+{a} XP', { a: gain(3 * ev.pallets * premiumOf(ev.cls), rate) }));
      break;
    case 'spoiled':
      c.spoiled++;
      earn(-SPOIL_FINE);
      toast('crit', 'snow', t('Chilled load spoiled'), t('{truck} at bay {n} stood in the open too long · {fine} coins', { truck: ev.truck, n: bayNo(ev.bay), fine: ltr(`−${SPOIL_FINE}`) }));
      break;
    case 'accountSigned':
      c.signed++;
      toast('goal', 'doc', t('Customer signed'), t('{name}: their loads are booked from now on. See Plan.', { name: customerName(ev.customer) }));
      break;
    case 'move':
      play('thud');
      if (ev.kind === 'putaway') c.putaways += ev.n;
      if (ev.kind === 'load') c.loads += ev.n;
      break;
    case 'assigned': {
      play('assign');
      c.manual++; if (ev.smart) c.smart++;
      const quick = ev.wait < 3 * MIN;
      const got = gain(10 + (ev.smart ? 10 : 0) + (quick ? 5 : 0), 1);
      pop(site.id, ev.x, ev.z, t('+{got} XP{a}', { got, a: ev.smart ? ` · ${t('smart pick')}` : '' }));
      break;
    }
    case 'stepIn':
      toast('warn', 'bolt', t('Autopilot stepped in'), t('{truck} had waited 25 minutes for a bay', { truck: ev.truck }));
      for (const g of game.goals) g.clean = false; // goals in progress drop to the autopilot rate
      break;
    case 'incident':
      if (ev.kind === 'breakdown') play('clank');
      if (ev.worn) toast('crit', 'wrench', t('Worn out'), t('A forklift that was never serviced has stopped. See the Incidents card.'));
      else if (ev.open) toast('warn', 'alert', t(INCIDENT_NAMES[ev.kind]), t('Your call. See the Incidents card.'));
      break;
    case 'repaired': play('ratchet'); break;
    case 'serviced':
      play('ratchet');
      // a service the yard booked for itself while nobody was looking is not the player's doing
      if (!ev.asked) { pop(site.id, ev.x, ev.z, t('serviced')); break; }
      c.services++;
      pop(site.id, ev.x, ev.z, t('+{a} XP · serviced', { a: gain(12) }));
      unlock('mechanic');
      break;
    case 'rested':
      if (ev.asked) c.breaks++;
      pop(site.id, ev.x, ev.z, t('{name} is back, rested', { name: ev.name }));
      break;
    case 'trained':
      c.courses++;
      toast('ok', 'star', t('Back from the course'), t('{name} on {id} now has skill {n}.', { name: ev.name, id: ev.forklift, n: ev.skill }));
      unlock('trainer');
      break;
    case 'skillUp':
      toast('info', 'star', t('Getting the hang of it'), t('{name} on {id} has reached skill {n}.', { name: ev.name, id: ev.forklift, n: ev.skill }));
      break;
    case 'reslotted':
      c.reslots++;
      gain(20);
      unlock('slotter');
      break;
    case 'incidentChoice':
      if (ev.auto) {
        toast('warn', 'alert', t(INCIDENT_NAMES[ev.kind]), t('No call made in time. The default was taken.'));
      } else {
        c.incidents++; if (ev.quick) c.quick++;
        gain(15 + (ev.quick ? 10 : 0), 1);
      }
      break;
    case 'restocked': unlock('restocked'); break;
    case 'rush': unlock('rush'); break;
    case 'newDay':
      toast('info', 'clock', ev.season ? t('Day {n}: {season}', { n: ev.day, season: t(SEASONS[ev.season].name) }) : t('Day {n} begins', { n: ev.day }),
        t('Yesterday: {a} trucks turned, {b} of {c} deliveries on time.', { a: ev.trucks, b: ev.onTime, c: ev.delivered }));
      play('day');
      // a peak day that went well: busier than usual, and still nineteen deliveries in twenty on time
      if (ev.was && SEASONS[ev.was].mul > 1 && ev.delivered >= 10 && ev.onTime >= ev.delivered * 0.95) { c.peaks++; unlock('peak'); }
      if (ev.day >= 3) unlock('days3');
      break;
    case 'pinned':
      play('drop');
      pop(site.id, ev.x, ev.z, t('to bay {n}', { n: bayNo(ev.bay) }));
      unlock('foreman');
      break;
    default:
  }
}

// A customer's account is the player's wherever they happen to be looking: its money is settled at every
// site, on screen or not. `here`: the site is the one on screen (which says so in its own toasts).
function scoreAccount(site: Site, ev: SimEvent, here: boolean): void {
  const c = game.counters, at = here ? '' : `${site.name} · `;
  switch (ev.type) {
    case 'delivered':
      if (!ev.account) break;
      earn(ev.account.coins); // what the customer pays for the load, or the penalty for a late one, in full
      if (!here && !ev.onTime) toast('crit', 'clock', t('Delivered late for {name}', { name: customerName(ev.account.customer) }), `${at}${ltr(`#${ev.id}`)} · ${ltr(`−${-ev.account.coins}`)} ${t('coins')}`);
      break;
    case 'loadMissed':
      toast('warn', 'box', t('No stock for {name}', { name: customerName(ev.customer) }), at + t('A booked load could not be filled and counts against the account.'));
      break;
    case 'accountDone': {
      const name = customerName(ev.customer);
      if (ev.kept) {
        c.kept++;
        const got = gain(ev.xp), coins = earn(ev.coins);
        toast('goal', 'doc', t('Account kept: {name}', { name }), at + t('{a} of {b} loads on time · +{got} XP · +{coins} {c}', { a: ev.onTime, b: ev.total, got, coins, c: t('coins') }));
        game.burst++;
      } else toast('warn', 'doc', t('Account ended: {name}', { name }), at + t('{a} of {b} loads on time. No bonus this time.', { a: ev.onTime, b: ev.total }));
      break;
    }
    default:
  }
}

/* ---------- challenges ---------- */

export function beginRun(def: Scenario, site: Site, t0: number, par: Par): void {
  game.run = {
    id: def.id, name: def.name, label: def.label ?? null, daily: !!def.daily, icon: def.icon, siteId: site.id,
    startT: t0, endT: t0 + def.minutes * MIN, budget: def.budget, par,
    score: 0, trucks: 0, stars: 0, onTime: 0, late: 0, stepIns: 0, done: false, result: null,
    briefing: true, minutes: def.minutes, text: def.text, base: def.base ?? null, // the clock waits until the briefing is closed
  };
}
function scoreRun(ev: SimEvent): void {
  const run = game.run;
  if (!run) return;
  run.score += eventScore(ev);
  if (ev.type === 'truckOut') { run.trucks++; run.stars += starsFor(ev.dir, ev.turn); }
  if (ev.type === 'delivered') { if (ev.onTime) run.onTime++; else run.late++; }
  if (ev.type === 'stepIn') run.stepIns++;
}
// Close the challenge: stars against par, a record if it is one, and a reward that is bigger the first time.
export function finishRun(): void {
  const run = game.run;
  if (!run || run.done) return;
  run.done = true;
  game.counters.runs++;
  const stars = runStars(run);
  const before = game.records[run.id];
  const record = !before || run.score > before.score;
  const firstStars = Math.max(0, stars - (before?.stars ?? 0));
  const xp = gain(40 + 60 * stars + 80 * firstStars);
  const coins = earn(20 * stars + 60 * firstStars);
  if (record) game.records[run.id] = { score: run.score, stars: Math.max(stars, before?.stars ?? 0) };
  run.result = { stars, record, best: Math.max(run.score, before?.score ?? 0), xp, coins };
  if (stars >= 1) unlock('challenger');
  if (stars === 3) { unlock('ace'); game.burst++; }
  save();
}
export function clearRun(): void { game.run = null; }
// Coins available for incident calls: the challenge budget while one runs, the career purse otherwise.
export const purse = (): number => (game.run ? game.run.budget : game.coins);

// Called every frame after the simulation advanced. Only the site on screen earns XP; customers' accounts
// are settled wherever they are.
export function consume(world: World, siteIdx: number, manual: boolean): void {
  let changed = false;
  world.sites.forEach((site, i) => {
    if (!site.events.length) return;
    for (const ev of site.events) {
      if (!game.run) scoreLeague(site, ev); // a challenge is its own yard: it does not move the league
      if (!game.run) scoreAccount(site, ev, i === siteIdx);
      if (i === siteIdx) scorePlayer(site, ev);
      if (game.run && !game.run.done && site.id === game.run.siteId) scoreRun(ev);
    }
    site.events.length = 0;
    changed = true;
  });
  const mine = world.sites[siteIdx];
  if (mine.bays.every((b) => b.locked || b.shipmentId)) unlock('full_house');

  for (let i = 0; i < game.goals.length; i++) {
    const g = game.goals[i];
    if (valueOf(g) < g.goal) continue;
    const rate = manual && g.clean ? 1 : autoRate(mine.id);
    const got = gain(g.xp, rate);
    const coins = earn(30, rate);
    game.counters.goals++;
    toast('goal', 'target', t('Goal complete'), t('{a} · +{got} XP · +{coins} {b}', { a: goalText(g), got, coins, b: t('coins') }));
    game.goals[i] = newGoal(manual);
    changed = true;
  }
  if (changed) save();
}

export function prune(): void {
  const at = now();
  if (game.toasts.length && at - game.toasts[0].at > 4600) game.toasts.shift();
  if (game.pops.length && at - game.pops[0].at > 2300) game.pops.shift();
}

export const goalProgress = (g: Goal): number => Math.max(0, Math.min(g.goal, valueOf(g)));
export const leagueTable = (world: World): ({ id: string; name: string } & LeagueRow)[] => world.sites
  .map((s) => ({ id: s.id, name: s.name, ...game.league[s.id] }))
  .sort((a, b) => b.score - a.score);
