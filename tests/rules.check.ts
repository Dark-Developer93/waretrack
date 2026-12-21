// The rules of the yard that the player is told about, held to what the text on screen says.
import { createWorld, run, act, needsBay, bestBay, free, shared, cannotTransfer, STEP_IN_AFTER, HEAD_START, INCIDENT_OPTIONS, RESLOT_TIME, TRANSFER_TRAVEL } from '@/sim/engine';
import { slotting, storeRuns } from '@/sim/insights';
import { forecast } from '@/sim/calendar';
import { isCold } from '@/sim/goods';
import { MAX_ACCOUNTS, SLOT, DAY_OPENS, DAY_CLOSES, LAST_SLOT, cannotSign, termsNow } from '@/sim/accounts';
import { onDuty, shiftAt, shiftEnds, paceOf, carrying, cannotService, cannotRest, cannotTrain, BREAK_TIME, COURSE_TIME, MAX_SKILL, SERVICE_FROM } from '@/sim/fleet';
import { DAY } from '@/sim/units';
import { simulate } from '@/sim/bots';
import { MIN } from '@/sim/units';
import { applyChange, NO_CHANGE } from '@/sim/whatif';
import { cloneWorld } from '@/sim/snapshot';
import type { Action, Forklift, IncidentChoice, IncidentKind, SimEvent, Site, UpgradeKey, World, WorldOptions } from '@/sim/types';

let bad = 0;
const fail = (msg: string): void => { bad++; console.log('  FAIL', msg); };
const yard = (opts: WorldOptions, present = true, auto = true): { world: World; site: Site } => {
  const world = createWorld({ sites: [0], ...opts }), site = world.sites[0];
  act(world, { kind: 'present', site: site.id, value: present });
  act(world, { kind: 'auto', site: site.id, value: auto });
  site.events.length = 0;
  return { world, site };
};
// run second by second, handing each event to `on`
const watch = (world: World, site: Site, seconds: number, on?: ((ev: SimEvent) => void) | null, each?: () => void): void => {
  for (let i = 0; i < seconds; i++) { run(world, 1); for (const ev of site.events) on?.(ev); site.events.length = 0; each?.(); }
};

console.log('manual dispatch: autopilot steps in for a truck that has stood 25 minutes, not sooner');
{
  if (STEP_IN_AFTER !== 25 * MIN) fail('the hints and the toast say 25 minutes; the engine says otherwise');
  const { world, site } = yard({}, true, false);
  const stood: number[] = [];
  watch(world, site, 8 * 3600, (ev) => { if (ev.type === 'stepIn') stood.push((world.t - site.shipById.get(ev.id)!.ev.arrived!) / MIN); });
  if (!stood.length) fail('no step-in in eight hours of doing nothing');
  if (Math.min(...stood) < 25) fail(`a truck was taken after ${Math.min(...stood).toFixed(1)} min on site`);
  console.log(`  ${stood.length} step-ins, after ${Math.min(...stood).toFixed(1)}–${Math.max(...stood).toFixed(1)} min on site`);
}

console.log('autopilot on, player watching: every shipment can be given a bay by hand first');
{
  const { world, site } = yard({});
  const open = new Map<string, number>(); // shipment -> seconds it stood in the list with a free bay to click
  let moved = 0, refused = 0;
  watch(world, site, 10 * 3600, null, () => {
    if (!site.bays.some((b) => !b.locked && !b.shipmentId && !(b.closedUntil > world.t))) return;
    for (const sh of needsBay(site, world.t)) open.set(sh.id, (open.get(sh.id) ?? 0) + 1);
    // every half hour the player picks one: it has to work without switching autopilot off
    if (world.t % 1800 === 0) {
      const sh = needsBay(site, world.t)[0], bay = site.bays.find((b) => !b.locked && !b.shipmentId && !(b.closedUntil > world.t));
      if (sh && bay) { if (act(world, { kind: 'assign', site: site.id, shipment: sh.id, bay: bay.id })) moved++; else refused++; }
    }
  });
  const out = [...open.values()];
  const short = out.filter((s) => s < 60).length;
  if (!out.length) fail('nothing ever waited for a bay');
  if (short > out.length * 0.25) fail(`${short} of ${out.length} shipments could be picked for under a minute`);
  if (refused) fail(`${refused} manual moves were refused with autopilot on`);
  if (!site.auto) fail('a manual move switched autopilot off');
  console.log(`  ${out.length} shipments stood in the list, ${short} for under a minute · ${moved} picked by hand, autopilot still on`);

  // the head start costs the yard nothing worth mentioning: same day, watched and not watched
  const result = (present: boolean): { turned: number; waited: number } => { const y = yard({ seed: 77 }, present); run(y.world, 12 * 3600); return { turned: y.site.an.turns.length, waited: y.site.an.turns.reduce((n, x) => n + x.waited, 0) / Math.max(1, y.site.an.turns.length) / MIN }; };
  const a = result(false), b = result(true);
  console.log(`  not watched: avg wait ${a.waited.toFixed(1)} min · watched (head start ${HEAD_START / MIN} min): avg wait ${b.waited.toFixed(1)} min`);
  if (b.waited > a.waited + 2) fail('trucks wait over two minutes longer at the site the player watches');
}

console.log('incidents: the time to answer never outlasts the fault, and a fix cannot be bought for one that is over');
for (const [kind, key, paid] of [['breakdown', 'tech', 'tech'], ['jam', 'doors', 'fix']] as [IncidentKind, UpgradeKey, IncidentChoice][]) for (const tier of [0, 1, 2]) {
  let seen = 0;
  for (let seed = 1; seed < 40 && seen < 3; seed++) {
    const { world, site } = yard({ seed: 300 + seed, upgrades: { 'WH-01': { [key]: tier } }, mods: { incidentGap: 15, firstIncident: 2 } });
    for (let i = 0; i < 3 * 3600; i++) {
      run(world, 1);
      const inc = site.incidents.find((x) => x.kind === kind && x.state === 'open');
      if (!inc) continue;
      seen++;
      if (inc.deadline > inc.until) fail(`${kind}, ${key} tier ${tier}: card open until ${inc.deadline}, fault over at ${inc.until}`);
      run(world, inc.until - world.t + 5);
      if (act(world, { kind: 'resolve', site: site.id, incident: inc.id, choice: paid })) fail(`${kind}, ${key} tier ${tier}: a paid answer was taken after the fault ended`);
      break;
    }
  }
  if (!seen) fail(`no ${kind} turned up to test with ${key} tier ${tier}`);
}

console.log('rain over a yard with a canopy asks nothing of the player');
{
  let rains = 0;
  for (let seed = 1; seed < 30 && rains < 3; seed++) {
    const { world, site } = yard({ seed: 500 + seed, upgrades: { 'WH-01': { canopy: 1 } }, mods: { incidentGap: 12, firstIncident: 2 } });
    watch(world, site, 4 * 3600, (ev) => {
      if (ev.type !== 'incident' || ev.kind !== 'rain') return;
      rains++;
      if (ev.open) fail('a rain incident under a canopy says it needs a call');
      if (!site.covered) fail('rain under a canopy, and the bays are not covered');
    });
  }
  if (!rains) fail('it never rained');
}

console.log('a pin lasts for one truck; rush needs a bay that is being worked');
{
  const { world, site } = yard({});
  let pins = 0, kept = 0;
  let pinFor: string | null = null; // the shipment that was on the bay when the pin went in
  watch(world, site, 6 * 3600, null, () => {
    const fl = site.forklifts[0];
    if (!fl.pin && world.t % 900 === 0) {
      const bay = site.bays.find((b) => b.shipmentId);
      if (bay && act(world, { kind: 'pin', site: site.id, forklift: fl.id, bay: bay.id })) { pins++; pinFor = bay.shipmentId; }
    }
    if (fl.pin && site.bayById[fl.pin].shipmentId !== pinFor) kept++;
  });
  if (!pins) fail('no pin was ever accepted');
  if (kept) fail(`a pin stayed on its bay for ${kept} s after that bay's truck was done`);
  const locked = site.bays.find((b) => b.locked), empty = site.bays.find((b) => !b.locked && !b.shipmentId);
  const before = world.log.length;
  for (const [what, bay] of [['a locked plot', locked?.id], ['a bay that does not exist', 'B99'], ['an empty bay', empty?.id]]) {
    if (bay && act(world, { kind: 'rush', site: site.id, bay, on: true })) fail(`rush was accepted for ${what}`);
  }
  if (world.log.length !== before) fail('a refused move was written to the log');
  console.log(`  ${pins} pins, none outlived its truck`);
}

console.log('what-if "an hour of rain" keeps the covers that are already up');
{
  const { world, site } = yard({ seed: 9 });
  run(world, 3600);
  site.rainUntil = world.t + 20 * MIN; site.covered = true; // raining, and the player paid for covers
  const copy = cloneWorld(world), there = copy.sites[0];
  applyChange(copy, there, { ...NO_CHANGE, rain: true }, 2 * 3600);
  if (!there.covered) fail('the what-if copy lost its covers');
  if (there.rainUntil < copy.t + 60 * MIN) fail('the what-if copy did not get its hour of rain');
}

console.log('servicing: the player picks the moment; neglect picks it for them');
{
  // three ways to run the same three days at the site on screen
  const days = (policy: 'never' | 'diligent'): { breakdowns: number; worn: number; services: number; down: number } => {
    const { world, site } = yard({ seed: 41 });
    let breakdowns = 0, worn = 0, services = 0;
    watch(world, site, 3 * 86400, (ev) => {
      if (ev.type === 'incident' && ev.kind === 'breakdown') { breakdowns++; if (ev.worn) worn++; }
      if (ev.type === 'serviced') services++;
    }, () => {
      for (const inc of site.incidents) if (inc.state === 'open') act(world, { kind: 'resolve', site: site.id, incident: inc.id, choice: INCIDENT_OPTIONS[inc.kind][1] });
      if (policy === 'diligent' && world.t % 600 === 0) for (const fl of site.forklifts) if (fl.wear >= 45) act(world, { kind: 'service', site: site.id, forklift: fl.id });
    });
    return { breakdowns, worn, services, down: site.forklifts.reduce((n, f) => n + f.time.down, 0) / 60 };
  };
  const never = days('never'), diligent = days('diligent');
  console.log(`  never serviced: ${never.breakdowns} breakdowns (${never.worn} from wear alone), ${never.down.toFixed(0)} forklift-min lost`);
  console.log(`  serviced at 45% wear: ${diligent.breakdowns} breakdowns, ${diligent.services} services, ${diligent.down.toFixed(0)} forklift-min lost`);
  if (never.services) fail('a forklift was serviced at the site on screen without the player asking');
  if (!diligent.services) fail('no service was ever carried out');
  if (diligent.breakdowns * 2 > never.breakdowns) fail('servicing does not even halve the breakdowns');
  if (diligent.down >= never.down) fail('a serviced fleet lost as much time as a neglected one');

  // a yard nobody watches books its own services
  const far = yard({ seed: 41 }, false);
  let own = 0;
  watch(far.world, far.site, 3 * 86400, (ev) => { if (ev.type === 'serviced') own++; });
  if (!own) fail('an unattended yard never serviced a forklift');

  // the last forklift standing cannot be booked in, and one being serviced does no work
  const { world, site } = yard({ seed: 5 });
  const [first, ...rest] = site.forklifts;
  for (const fl of rest) if (!act(world, { kind: 'service', site: site.id, forklift: fl.id })) fail(`${fl.id} could not be booked in`);
  if (act(world, { kind: 'service', site: site.id, forklift: first.id })) fail('the last working forklift was booked in for a service');
  const reached = new Set(), worked = new Set();
  for (let i = 0; i < 40 * MIN; i++) {
    run(world, 1);
    for (const fl of rest) { if (fl.serviceUntil) { reached.add(fl.id); if (fl.task || fl.path) worked.add(fl.id); } }
  }
  if (reached.size !== rest.length) fail('a forklift that was booked in never reached its service');
  if (worked.size) fail('a forklift worked while it was being serviced');
  if (!rest.every((fl) => fl.wear < 8 && !fl.serviceUntil)) fail('a serviced forklift did not come back as good as new');
  first.wear = 99.99; run(world, 30 * MIN);
  if (!site.incidents.some((i) => i.kind === 'breakdown' && i.ref.worn && i.ref.forklift === first.id)) fail('a worn-out forklift carried on as if nothing was wrong');
}

console.log('storage: a busy product kept closer to the bays means shorter trips');
{
  const trip = (swap: boolean): { perPallet: number } => {
    const { world, site } = yard({ seed: 12, sites: [2] }, false);
    const s = slotting(site);
    if (swap) {
      const busiest = [...site.skus].sort((a, b) => b.pace - a.pace)[0], runs = storeRuns(site), near = runs.indexOf(Math.min(...runs));
      if (!act(world, { kind: 'reslot', site: site.id, sku: busiest.id, store: near })) fail('the swap was refused');
      if (busiest.store !== near || site.skus.filter((k) => k.store === near).length !== 1) fail('after the swap two products share a storage area, or none moved');
      if (act(world, { kind: 'reslot', site: site.id, sku: busiest.id, store: (near + 1) % 4 })) fail('a product was moved again while it was still being moved');
      // nothing is picked from or put away to an area that is being rearranged
      const before = busiest.flow; run(world, RESLOT_TIME - 60);
      const during = site.forklifts.filter((f) => f.task && f.task.skuId === busiest.id && (f.task.type === 'pick' || f.task.type === 'putaway') && f.state === 'toPick').length;
      if (during) fail('a forklift set off for a product that is being moved');
      void before;
    }
    run(world, 2 * 86400);
    const dist = site.forklifts.reduce((n, f) => n + f.time.loaded + f.time.empty, 0), moved = site.skus.reduce((n, k) => n + k.flow, 0);
    void s;
    return { perPallet: dist / moved };
  };
  const a = trip(false), b = trip(true);
  console.log(`  driving time per pallet: ${a.perPallet.toFixed(1)} s as built, ${b.perPallet.toFixed(1)} s with the busiest product nearest`);
  if (b.perPallet > a.perPallet * 0.97) fail('moving the busiest product closer saved under 3% of the driving');
}

console.log('seasons: the same calendar everywhere, and the forecast is what happens');
{
  const world = createWorld({ seed: 4101 });
  const first = forecast(world.sites[0].calendar, 1, 12);
  if (world.sites.some((s) => JSON.stringify(forecast(s.calendar, 1, 12)) !== JSON.stringify(first))) fail('two sites of one world have different calendars');
  if (first[0].id || first[1].id) fail('the first two days are not ordinary');
  if (!first.some((d) => d.id)) fail('no season in the first twelve days');
  const booked = [];
  for (let d = 0; d < 10; d++) { const s = world.sites[0], before = s.seq; run(world, s.dayEnd - world.t); booked.push({ day: s.day - 1, n: s.seq - before, plan: first[s.day - 2] }); }
  const per = (list: { n: number }[]): number => list.reduce((n, x) => n + x.n, 0) / Math.max(1, list.length);
  const plain = per(booked.filter((x) => !x.plan.id && x.day > 1)), peak = per(booked.filter((x) => x.plan.mul > 1.25)), quiet = per(booked.filter((x) => x.plan.mul < 1));
  console.log(`  orders a day at ${world.sites[0].id}: ${plain.toFixed(0)} ordinary, ${peak ? peak.toFixed(0) : '-'} in a peak, ${quiet ? quiet.toFixed(0) : '-'} in a quiet spell · ${booked.map((x) => x.plan.id ?? '·').join(' ')}`);
  if (peak && peak < plain * 1.12) fail('a peak day brought barely more orders than an ordinary one');
  if (quiet && quiet > plain * 0.9) fail('a quiet day was not quiet');
}

console.log('special goods: one rule each');
{
  // chilled: the clock runs in the open, not on a refrigerated bay; and nothing is staged early in the open
  const chilled = (tier: number): { spoiled: number; loads: number; early: number; warmCold: number } => {
    const warmWas = new Map<string, number>(); // how warm each load was when it reached a refrigerated bay
    const { world, site } = yard({ seed: 77, upgrades: { 'WH-01': { cold: tier } } }, false);
    let spoiled = 0, loads = 0, early = 0, warmCold = 0;
    watch(world, site, 2 * 86400, (ev) => { if (ev.type === 'spoiled') spoiled++; if ((ev.type === 'truckOut' || ev.type === 'stocked') && ev.cls === 'chilled') loads++; }, () => {
      for (const bay of site.bays) {
        const sh = bay.shipmentId && site.shipById.get(bay.shipmentId);
        if (!sh || sh.cls !== 'chilled') continue;
        const warm = sh.warm ?? 0;
        if (isCold(site, bay)) { if (warm > 0 && !warmWas.has(sh.id)) warmWas.set(sh.id, warm); if (warm > (warmWas.get(sh.id) ?? 0)) warmCold++; }
        else if (sh.dir === 'OUT' && !bay.docked && sh.staged + sh.pickClaimed > 0) early++;
      }
    });
    return { spoiled, loads, early, warmCold };
  };
  const open = chilled(1), cold = chilled(3);
  console.log(`  chilled, two days unattended: ${open.spoiled} of ${open.loads} loads spoiled with no refrigerated bay, ${cold.spoiled} of ${cold.loads} with two`);
  if (!open.loads) fail('no chilled load in two days');
  if (open.early || cold.early) fail('a chilled order was staged in the open before its truck was there');
  if (cold.warmCold) fail('a chilled load warmed up on a refrigerated bay');
  if (cold.spoiled > open.spoiled || (open.spoiled && cold.spoiled * 2 > open.spoiled)) fail('refrigerated bays did not cut the spoilage');
  // a spoiled load is never an on-time delivery
  {
    const { world, site } = yard({ seed: 77, upgrades: { 'WH-01': { cold: 1 } } }, false);
    let wrong = 0;
    watch(world, site, 2 * 86400, (ev) => { if (ev.type === 'delivered' && ev.spoiled && ev.onTime) wrong++; });
    if (wrong) fail('a spoiled load was counted as delivered on time');
  }

  // fragile: one pallet to a trip, and no rushing
  for (const tier of [1, 2]) {
    const { world, site } = yard({ seed: 31, upgrades: { 'WH-01': { fragile: tier } } }, false);
    let most = 0, rushed = 0, tried = 0;
    watch(world, site, 86400, null, () => {
      for (const fl of site.forklifts) if (fl.load === 'glass') most = Math.max(most, fl.loadN);
      const bay = site.bays.find((b) => b.shipmentId && site.shipById.get(b.shipmentId)?.cls === 'fragile');
      if (bay && world.t % 300 === 0) { tried++; if (act(world, { kind: 'rush', site: site.id, bay: bay.id, on: true })) rushed++; }
    });
    if (!most) fail(`fragile tier ${tier}: no fragile pallet was ever carried`);
    if (tier === 1 && most > 1) fail(`fragile goods went ${most} to a trip`);
    if (tier === 2 && most < 2) fail('padded clamps did not let fragile goods go two to a trip');
    if (!tried || rushed) fail(`a bay with fragile goods was rushed (${rushed} of ${tried} tries)`);
  }

  // hazmat: the bays beside it take no new truck, unless the site has kerbs; an end bay is the smart pick
  for (const tier of [1, 2]) {
    const { world, site } = yard({ seed: 9, sites: [2], upgrades: { 'WH-03': { hazmat: tier } } }, false);
    let beside = 0, hazmat = 0, ends = 0, choices = 0;
    const had = new Map<string, string | null>();
    watch(world, site, 2 * 86400, null, () => {
      // whenever a hazardous load is waiting and an end bay is free, an end bay is the best bay
      const built = site.bays.filter((b) => !b.locked), freeEnds = [built[0], built[built.length - 1]].filter((b) => free(site, b, world.t));
      if (freeEnds.length) for (const sh of needsBay(site, world.t)) if (sh.cls === 'hazmat') { choices++; const best = bestBay(site, sh, world.t); if (best && freeEnds.includes(best)) ends++; }
      site.bays.forEach((bay, i) => {
        const was = had.get(bay.id); had.set(bay.id, bay.shipmentId);
        if (!bay.shipmentId || bay.shipmentId === was) return;
        const sh = site.shipById.get(bay.shipmentId);
        if (sh?.cls === 'hazmat') hazmat++;
        if ([site.bays[i - 1], site.bays[i + 1]].some((b) => b && b.shipmentId && b.shipmentId !== bay.shipmentId && had.get(b.id) === b.shipmentId && site.shipById.get(b.shipmentId)?.cls === 'hazmat')) beside++;
      });
    });
    console.log(`  hazmat tier ${tier}: ${hazmat} loads, an end bay was the best bay ${ends} of ${choices} times one was free, ${beside} trucks sent in beside one`);
    if (!hazmat) fail('no hazardous load in two days');
    if (tier === 1 && beside) fail(`${beside} trucks were sent to a bay beside hazardous goods`);
    if (tier === 2 && !beside) fail('with kerbs no truck ever took the bay beside hazardous goods');
    if (ends < choices) fail('a middle bay was called the best bay for hazardous goods while an end bay was free');
  }
}

console.log('customers: signed loads come when they are booked, and pay what was agreed');
{
  const { world, site } = yard({ seed: 20261084, upgrades: { 'WH-01': { cold: 3 } } }, false);
  const offers = [...site.offers];
  if (offers.length < 2) fail(`only ${offers.length} offers on the first morning`);
  const cannot = offers.find((o) => o.cls && o.cls !== 'chilled');
  if (cannot && act(world, { kind: 'account', site: site.id, offer: cannot.id })) fail('signed a customer whose goods the site cannot take');
  const can = offers.filter((o) => o !== cannot).slice(0, 2);
  for (const o of can) if (!act(world, { kind: 'account', site: site.id, offer: o.id })) fail(`could not sign ${o.customer}`);
  if (site.accounts.length !== can.length || site.offers.some((o) => can.includes(o))) fail('a signed offer is still on the board, or is not an account');
  if (act(world, { kind: 'account', site: site.id, offer: 'OF-0-0' })) fail('signed an offer that does not exist');
  const terms = Object.fromEntries(site.accounts.map((a) => [a.id, { ...a }]));
  const paid: Record<string, number> = {}, seen: string[] = [], done: Extract<SimEvent, { type: 'accountDone' }>[] = [];
  let wrongSlot = 0, extra = 0;
  watch(world, site, 4 * 86400, (ev) => {
    if (ev.type === 'delivered' && ev.account) {
      const tm = terms[ev.account.account];
      if (ev.account.coins !== (ev.onTime ? tm.pay : -tm.penalty)) fail(`a load for ${tm.customer} paid ${ev.account.coins}, the terms say ${ev.onTime ? tm.pay : -tm.penalty}`);
      paid[ev.account.account] = (paid[ev.account.account] ?? 0) + 1;
    }
    if (ev.type === 'accountDone') done.push(ev);
    if (ev.type === 'newDay' && site.accounts.length < MAX_ACCOUNTS) { const o = site.offers.find((x) => !cannotSign(site, x.id, world.t)); if (o && act(world, { kind: 'account', site: site.id, offer: o.id })) { terms[site.accounts[site.accounts.length - 1].id] = { ...site.accounts[site.accounts.length - 1] }; } }
  }, () => {
    for (const sh of site.shipments) if (sh.account && !seen.includes(sh.id)) {
      seen.push(sh.id);
      if (sh.slot % SLOT || Math.abs(sh.arriveAt - sh.slot) > 8 * MIN) wrongSlot++;
      if (sh.cls !== terms[sh.account].cls) fail('a customer was sent goods of another class');
    }
    if (site.accounts.length > MAX_ACCOUNTS) extra++;
  });
  console.log(`  ${seen.length} booked loads over four days, ${done.length} accounts settled (${done.filter((d) => d.kept).length} kept), standing ${site.rep.map((r) => r.toFixed(0)).join(' ')}`);
  if (!seen.length) fail('no load was ever booked for a signed customer');
  if (wrongSlot) fail(`${wrongSlot} booked trucks did not keep their appointment`);
  if (extra) fail('more customers at once than a site may serve');
  if (!done.length) fail('no account was ever settled');
  for (const d of done) {
    if (d.total !== terms[d.account].perDay * terms[d.account].days && d.total > terms[d.account].perDay * terms[d.account].days) fail('an account ran for more loads than were agreed');
    if (d.kept !== (d.total > 0 && d.onTime / d.total >= 0.9)) fail('an account was settled against its own numbers');
    if (d.coins !== (d.kept ? terms[d.account].bonus : 0)) fail('a settled account paid the wrong bonus');
  }
  if (site.rep.some((r) => r < 0 || r > 100 || !Number.isFinite(r))) fail('a haulier\'s standing left the scale');
  // An offer signed late in the day has fewer loads in it, and a bonus that is smaller by the same share;
  // once too little is left it cannot be signed at all.
  const late = yard({ seed: 11 }, false), day0 = late.site.dayEnd - DAY;
  run(late.world, day0 + 7 * 3600 + 40 * MIN - late.world.t); // 13:40
  const o = late.site.offers.find((x) => termsNow(late.site, x, late.world.t).loads >= 3) ?? late.site.offers[0];
  const whole = o.perDay * o.days, now = termsNow(late.site, o, late.world.t);
  if (now.loads >= whole || now.bonus >= o.bonus) fail(`an offer signed at 13:40 still comes to ${now.loads} of ${whole} loads and a bonus of ${now.bonus} of ${o.bonus}`);
  if (Math.abs(now.bonus / o.bonus - now.loads / whole) > 0.2) fail('the bonus of an offer signed late is not in step with its loads');
  if (!act(late.world, { kind: 'account', site: late.site.id, offer: o.id })) fail('an offer with most of a day left could not be signed');
  else if (late.site.accounts[0].bonus !== now.bonus || late.site.accounts[0].today.length !== now.today.length) fail('the account does not hold the terms it was shown with');
  run(late.world, day0 + 15 * 3600 - late.world.t); // 21:00: nothing left of today
  const single = late.site.offers.find((x) => x.days === 1), any = late.site.offers[0];
  const dead = single ?? (any && termsNow(late.site, any, late.world.t).loads < 3 ? any : null);
  if (dead && (cannotSign(late.site, dead.id, late.world.t) !== 'late' || act(late.world, { kind: 'account', site: late.site.id, offer: dead.id }))) fail('an offer with nothing left in it was signed');
  console.log(`  signed at 13:40: ${now.loads} of ${whole} loads, bonus ${now.bonus} of ${o.bonus}`);
}

console.log('crew: people tire and learn, and a break or a course is booked like a service');
{
  const { world, site } = yard({ seed: 5 });
  const [fl, other] = site.forklifts, t0 = world.t;
  const op = onDuty(fl, t0), relief = fl.crew[1 - shiftAt(t0)];
  if (paceOf({ ...op, tired: 90 }) <= paceOf({ ...op, tired: 0 }) || paceOf({ ...op, skill: 5, tired: 0 }) >= paceOf({ ...op, skill: 1, tired: 0 })) fail('a worn-down or unskilled operator is no slower');
  // a break: the forklift parks, the operator is away ten minutes and comes back fresher
  op.tired = 80;
  if (!act(world, { kind: 'rest', site: site.id, forklift: fl.id })) fail('a tired operator could not be given a break');
  let away = 0, worked = 0, back = null;
  watch(world, site, 40 * MIN, (ev) => { if (ev.type === 'rested' && ev.forklift === fl.id) back = world.t; }, () => { if (op.awayUntil > world.t) { away++; if (fl.task || fl.path) worked++; } });
  if (Math.abs(away - BREAK_TIME) > 5) fail(`the break lasted ${away} s`);
  if (worked) fail('the forklift worked while its operator was on a break');
  if (!back || op.tired > 40) fail(`after the break the operator is ${op.tired.toFixed(0)}% tired`);
  // a course for the one off duty: a step up at once, and the forklift never stops for it
  const skill = relief.skill;
  if (!act(world, { kind: 'train', site: site.id, forklift: fl.id, shift: 1 - shiftAt(world.t) })) fail('the operator off duty could not be sent on a course');
  if (relief.skill !== skill + 1 || !relief.course) fail('the course did not lift the skill');
  if (fl.leave) fail('sending the off-duty operator on a course took the forklift off the floor');
  if (act(world, { kind: 'train', site: site.id, forklift: fl.id, shift: 1 - shiftAt(world.t) })) fail('an operator already on a course was sent on another');
  // a course for the one on duty: the forklift stands for it
  const before = op.skill;
  if (!act(world, { kind: 'train', site: site.id, forklift: fl.id, shift: shiftAt(world.t) })) fail('the operator on duty could not be sent on a course');
  let stood = 0, trained = false;
  watch(world, site, COURSE_TIME + 30 * MIN, (ev) => { if (ev.type === 'trained' && ev.name === op.name) trained = true; }, () => { if (op.awayUntil > world.t && op.course) stood++; });
  if (op.skill !== before + 1 || !trained || Math.abs(stood - COURSE_TIME) > 5) fail(`the on-duty course: skill ${before} → ${op.skill}, away ${stood} s`);
  // the last operator at the wheel stays there
  for (const f of site.forklifts) if (f !== other) { f.downUntil = world.t + 3600; }
  onDuty(other, world.t).tired = 90;
  if (act(world, { kind: 'rest', site: site.id, forklift: other.id })) fail('the only operator still driving was sent on a break');
  // Nobody driving is never something the player can order. Every way two forklifts can both be taken off
  // the floor is tried at a site with two, and the yard is watched for a second with no one able to work.
  {
const order: Record<'service' | 'rest' | 'train', (w: World, s: Site, f: Forklift) => boolean> = { service: (w, s, f) => act(w, { kind: 'service', site: s.id, forklift: f.id }), rest: (w, s, f) => act(w, { kind: 'rest', site: s.id, forklift: f.id }), train: (w, s, f) => act(w, { kind: 'train', site: s.id, forklift: f.id, shift: shiftAt(w.t) }) };
    const orders = Object.keys(order) as (keyof typeof order)[];
    let tried = 0, empty = 0;
    for (const a of orders) for (const b of orders) {
      const y = yard({ seed: 21, mods: { forklifts: 2, incidentGap: 0 } });
      for (const f of y.site.forklifts) { f.wear = 60; f.battery = 100; onDuty(f, y.world.t).tired = 70; }
      const [one, two] = y.site.forklifts;
      const first = order[a](y.world, y.site, one), second = order[b](y.world, y.site, two);
      if (!first) fail(`with two forklifts fit and manned, the first could not be sent for a ${a}`);
      if (second) fail(`both forklifts were taken off the floor: ${a}, then ${b}`);
      tried++;
      watch(y.world, y.site, 50 * MIN, null, () => { if (!y.site.forklifts.some((f) => carrying(f, y.world.t) || f.charging)) empty++; });
    }
    if (empty) fail(`${empty} seconds with nobody able to drive across ${tried} combinations`);
    // the operators off duty cannot all be sent on a course that runs into their shift
    const eve = yard({ seed: 22, mods: { incidentGap: 0 } });
    run(eve.world, shiftEnds(eve.world.t) - 20 * MIN - eve.world.t);
    const off = 1 - shiftAt(eve.world.t);
    if (cannotTrain(eve.site, eve.site.forklifts[0], off, eve.world.t) !== 'soon' || act(eve.world, { kind: 'train', site: eve.site.id, forklift: eve.site.forklifts[0].id, shift: off })) fail('an operator was sent on a course that ends after their shift starts');
    // a course booked for the operator on duty goes to that operator, even if the shift ends before the forklift parks
    const dusk = yard({ seed: 23, mods: { incidentGap: 0 } });
    run(dusk.world, shiftEnds(dusk.world.t) - 75 - dusk.world.t);
    const f = dusk.site.forklifts.find((x) => x.task || x.path) ?? dusk.site.forklifts[0], on = shiftAt(dusk.world.t);
    const [day, night] = [f.crew[on], f.crew[1 - on]];
    night.skill = MAX_SKILL; const was = day.skill;
    if (!act(dusk.world, { kind: 'train', site: dusk.site.id, forklift: f.id, shift: on })) fail('a course could not be booked just before the shift ends');
    run(dusk.world, 30 * MIN);
    if (night.skill !== MAX_SKILL || !Number.isFinite(paceOf(night))) fail(`the operator who was not sent came back with skill ${night.skill}`);
    if (day.skill !== was + 1) fail(`the operator the course was booked for has skill ${day.skill}, not ${was + 1}`);
    if (JSON.stringify(dusk.site.forklifts).includes('null,"timer"') || dusk.site.forklifts.some((x) => !Number.isFinite(x.timer))) fail('a forklift timer is not a number');
    // a service is not sold for a forklift that needs none, and a break not to someone who is not tired
    const fresh = yard({ seed: 24 });
    fresh.site.forklifts[0].wear = SERVICE_FROM - 1; onDuty(fresh.site.forklifts[1], fresh.world.t).tired = 3;
    if (cannotService(fresh.site, fresh.site.forklifts[0], fresh.world.t) !== 'fresh' || act(fresh.world, { kind: 'service', site: fresh.site.id, forklift: fresh.site.forklifts[0].id })) fail('a service was booked for a forklift as good as new');
    if (cannotRest(fresh.site, fresh.site.forklifts[1], fresh.world.t) !== 'fresh' || act(fresh.world, { kind: 'rest', site: fresh.site.id, forklift: fresh.site.forklifts[1].id })) fail('a break was given to an operator who is not tired');
    console.log(`  ${tried} ways to take both of two forklifts off the floor, none accepted`);
  }
  // shifts: someone else is at the wheel in the evening; and a yard nobody watches gives its own breaks
  const far = yard({ seed: 7, sites: [2] }, false);
  const names = new Set(), rests = [];
  watch(far.world, far.site, 2 * 86400, (ev) => { if (ev.type === 'rested') rests.push(ev.name); }, () => { if (far.world.t % 3600 === 0) names.add(onDuty(far.site.forklifts[0], far.world.t).name); });
  if (names.size !== 2) fail(`${names.size} different operators drove FL-01 over two days`);
  if (!rests.length) fail('an unattended yard never gave an operator a break');
  const moved = far.site.forklifts[0].crew.map((o) => o.moved);
  console.log(`  break ${away / 60} min, course ${stood / 60} min, ${rests.length} breaks given by an unattended yard in two days, pallets to their names ${moved.join(' / ')}`);
  if (moved.some((m) => m <= 150)) fail('an operator moved pallets for two days and none were counted towards their skill');
}

console.log('appointments: tomorrow\'s booked loads can be moved, and the trucks come when they were moved to');
{
  const { world, site } = yard({ seed: 20261084 }, false);
  const offer = site.offers.find((o) => o.days >= 2 && !o.cls) ?? site.offers.find((o) => o.days >= 2);
  if (!offer) fail('no offer of two days or more to test with');
  else {
    act(world, { kind: 'account', site: site.id, offer: offer.id });
    const a = site.accounts[0], was = [...a.tomorrow];
    // some of the moves tried below are not moves at all (a load that is not a number, a time that is a word): they have to be refused too
    const move = (i: unknown, at: unknown): boolean => act(world, { kind: 'appoint', site: site.id, account: a.id, i, at } as Action);
    if (move(0, was[0] + 17 * MIN)) fail('an appointment was moved off the half hour');
    if (move(0, DAY_OPENS - SLOT) || move(0, DAY_CLOSES) || move(0, DAY_CLOSES + SLOT)) fail('an appointment was moved outside opening hours');
    if (move(9, DAY_OPENS) || move(0, was[0]) || move(-1, DAY_OPENS) || move(0.5, DAY_OPENS) || move(null, DAY_OPENS)) fail('a move that changes nothing, or of a load that does not exist, was accepted');
    if (move(0, NaN) || move(0, '3600') || move(0, undefined)) fail('an appointment was moved to a time that is not a number');
    if (move(0, was[1])) fail('two trucks of one customer were booked for the same half hour');
    if (JSON.stringify(a.tomorrow) !== JSON.stringify(was)) fail('a refused move changed the appointments');
    // the load that is moved stays the same load, however far it goes: past its neighbours, to the last slot and back to the first
    if (!move(0, was[1] + SLOT) || a.tomorrow[0] !== was[1] + SLOT || a.tomorrow[1] !== was[1]) fail('a load moved past its neighbour did not keep its place in the list');
    if (!move(0, LAST_SLOT) || !move(0, DAY_OPENS) || a.tomorrow[0] !== DAY_OPENS) fail('an appointment could not be moved');
    const plan = [...a.tomorrow].sort((x, y) => x - y);
    const id = a.id, slots: number[] = [];
    run(world, site.dayEnd - world.t + 60); const day0 = site.dayEnd - DAY;
    watch(world, site, DAY - 120, null, () => { for (const sh of site.shipments) if (sh.account === id && !slots.includes(sh.slot) && sh.slot >= day0) slots.push(sh.slot); });
    const got = slots.map((x) => x - day0).sort((x, y) => x - y);
    console.log(`  planned ${plan.map((x) => 6 + x / 3600).join(', ')} · trucks booked for ${got.map((x) => 6 + x / 3600).join(', ')}`);
    if (JSON.stringify(got) !== JSON.stringify(plan)) fail('the trucks were not booked for the times the appointments were moved to');
    const days = site.accounts.find((x) => x.id === id);
    if (days && site.dayEnd >= days.until && move(0, DAY_OPENS + SLOT)) fail('an appointment was moved on an account that has no tomorrow');
  }
}

console.log('the network: a site that opens later, and stock that moves between sites');
{
  const world = createWorld({ seed: 3 });
  for (const s of world.sites) act(world, { kind: 'present', site: s.id, value: false });
  run(world, 5 * 3600);
  if (world.sites.length !== 3) fail(`a new world has ${world.sites.length} sites`);
  if (act(world, { kind: 'open', site: 'WH-09' }) || act(world, { kind: 'open', site: 'WH-01' })) fail('opened a site that does not exist, or one that is already there');
  if (!act(world, { kind: 'open', site: 'WH-04' }) || world.sites.length !== 4) fail('the fourth site did not open');
  if (act(world, { kind: 'open', site: 'WH-04' })) fail('the fourth site opened twice');
  const hub = world.sites[3], first = world.sites[0];
  if (hub.day !== first.day || hub.dayEnd !== first.dayEnd || hub.calendar !== first.calendar) fail('the new site is on another day or another calendar');
  const twin = createWorld({ seed: 3, opened: ['WH-04'] });
  if (twin.sites.length !== 4 || twin.sites[3].skus.map((k) => k.name).join() !== hub.skus.map((k) => k.name).join()) fail('a world built with the fourth site does not match one that opened it');
  run(world, 3600);
  if (!hub.shipments.length && !hub.history.length) fail('nothing was booked at the new site in its first hour');
  // every other site shares at least one product with it
  for (const s of world.sites.slice(0, 3)) if (!s.skus.some((k) => shared(s, hub, k.name))) fail(`${s.id} shares no product with the hub`);
  const product = first.skus.find((k) => shared(first, hub, k.name))!.name;
  const [here, there] = shared(first, hub, product)!;
  if (act(world, { kind: 'transfer', site: first.id, to: first.id, product, pallets: 6 })) fail('stock was sent from a site to itself');
  if (act(world, { kind: 'transfer', site: first.id, to: hub.id, product: 'Moon Rock', pallets: 6 }) || act(world, { kind: 'transfer', site: first.id, to: hub.id, product, pallets: 5 })) fail('a transfer of a product not kept, or of an odd size, was accepted');
  const strand = world.sites[1].skus[0].name;
  if (!shared(world.sites[1], hub, strand) && act(world, { kind: 'transfer', site: world.sites[1].id, to: hub.id, product: strand, pallets: 6 })) fail('a product the hub does not keep was sent to it');
  const a0 = here.pallets, b0 = there.pallets, in0 = there.inbound;
  if (!act(world, { kind: 'transfer', site: first.id, to: hub.id, product, pallets: 6 })) fail(`could not send 6 pallets of ${product} to the hub (${cannotTransfer(first, hub, product, 6)})`);
  if (there.inbound !== in0 + 6) fail('the room at the far end was not set aside');
  let left = null as number | null, arrived = null as number | null;
  for (let i = 0; i < 6 * 3600 && arrived == null; i++) {
    run(world, 1);
    for (const sh of first.shipments) if (sh.transferTo && sh.status === 'transit' && left == null) left = world.t;
    for (const sh of [...hub.shipments, ...hub.history]) if (sh.transferFrom && sh.status === 'stocked') arrived = world.t;
    for (const s of world.sites) s.events.length = 0;
  }
  if (left == null) fail('the transfer never left');
  if (arrived == null) fail('the transfer never arrived');
  else {
    console.log(`  6 pallets of ${product}: put away at the hub ${Math.round((arrived - (left ?? 0)) / 60)} min after the truck left`);
    if (arrived - (left ?? 0) < TRANSFER_TRAVEL) fail('the transfer arrived faster than the road allows');
    if (here.pallets > a0 - 6 + 30 || there.pallets < b0 - 30) fail('the stock did not move');
  }
  // moving the player's own stock is work, but it is nobody's order: no delivery is scored for it at either end
  {
    const net = createWorld({ seed: 3, opened: ['WH-04'] });
    for (const s of net.sites) act(net, { kind: 'present', site: s.id, value: false });
    const [from, to] = [net.sites[0], net.sites[3]], name = from.skus.find((k) => shared(from, to, k.name))!.name;
    const delivered0 = () => net.sites.reduce((n, s) => n + s.stats.delivered, 0);
    let scored = 0, own = 0, base = null as number | null;
    act(net, { kind: 'transfer', site: from.id, to: to.id, product: name, pallets: 6 });
    const tracked = from.shipments.find((sh) => sh.transferTo)!.id;
    for (let i = 0; i < 5 * 3600; i++) {
      run(net, 1);
      for (const s of net.sites) { for (const ev of s.events) { if (ev.type === 'delivered' && ev.id === tracked) scored++; if ('own' in ev && ev.own) own++; } s.events.length = 0; }
      base ??= delivered0();
    }
    if (scored) fail('a transfer between the player\'s own sites was scored as a delivery');
    if (own < 3) fail(`only ${own} events of the transfer were marked as the site's own`);
    if (!from.history.some((sh) => sh.id === tracked && sh.status === 'delivered')) fail('the transfer never finished at the sending site');
  }
  // a copy with only the sending site in it (as the what-if lab makes) still runs
  act(world, { kind: 'transfer', site: first.id, to: hub.id, product, pallets: 4 });
  const alone = simulate(world, first.id, 3 * 3600);
  if (!Number.isFinite(alone.score)) fail('a copy of one site broke on a transfer to a site that is not in it');
  // ...and a copy with only the receiving site in it does not keep room for a truck that will never come
  const copy = cloneWorld(world), dest = copy.sites.find((x) => x.id === hub.id)!, sku = dest.skus.find((k) => k.name === product)!;
  const held = sku.inbound, onTrucks = dest.shipments.reduce((n, sh) => n + (sh.dir === 'IN' && sh.skuId === sku.id ? sh.pallets - sh.stored : 0), 0);
  let seen = null as number | null;
  simulate(world, hub.id, 60, 'auto', 0, (_w, s) => { seen = s.skus.find((k) => k.name === product)!.inbound; });
  if (held <= onTrucks) fail('the test did not catch a transfer on the road');
  else if (seen !== onTrucks) fail(`a copy of the receiving site holds room for ${seen} pallets, with ${onTrucks} on trucks it can see`);
}

console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
