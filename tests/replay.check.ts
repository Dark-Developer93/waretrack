// The past shown on the timeline must be the past that happened: play a session with a manual
// dispatcher and incidents, then rebuild earlier moments from the recording and compare.
import { createWorld, run, act, needsBay, bestBay } from '@/sim/engine';
import { createRecorder, record, worldAt, playOn } from '@/sim/history';
import { snapshot } from '@/sim/snapshot';
import type { World } from '@/sim/types';

const digest = (w: World): string => JSON.stringify(snapshot({ ...w, log: [], logN: 0, acc: 0 }), (_k: string, v: unknown) => (ArrayBuffer.isView(v) ? Array.from(v as Float32Array).map((x) => Math.round(x)) : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
const world = createWorld();
const rec = createRecorder(world);
const site = world.sites[0];
act(world, { kind: 'auto', site: site.id, value: false });
const kept = new Map<number, string>();
record(rec, world);
for (let i = 0; i < 5 * 3600; i++) {
  run(world, 1);
  record(rec, world);
  if (i % 37 === 0) for (const sh of needsBay(site, world.t)) { const bay = bestBay(site, sh, world.t); if (bay) act(world, { kind: 'assign', site: site.id, shipment: sh.id, bay: bay.id }); }
  if (i % 53 === 0) for (const inc of site.incidents) if (inc.state === 'open') act(world, { kind: 'resolve', site: site.id, incident: inc.id, choice: i % 2 ? 'wait' : ({ breakdown: 'tech', rain: 'covers', damaged: 'repack', jam: 'fix', rush: 'accept' } as const)[inc.kind] });
  if (i === 4000) act(world, { kind: 'upgrade', site: site.id, key: 'forklift' });
  if (i === 600) act(world, { kind: 'account', site: site.id, offer: site.offers[0].id });
  if (i === 3000) act(world, { kind: 'upgrade', site: site.id, key: 'cold' });
  if (i === 3100) act(world, { kind: 'upgrade', site: site.id, key: 'hazmat' });
  if (i === 900) act(world, { kind: 'open', site: 'WH-04' });
  if (i === 2500) act(world, { kind: 'transfer', site: site.id, to: 'WH-04', product: site.skus[0].name, pallets: 6 });
  if (i === 4400) act(world, { kind: 'rest', site: site.id, forklift: site.forklifts[2].id });
  if (i === 4500) act(world, { kind: 'train', site: site.id, forklift: site.forklifts[0].id, shift: 1 });
  if (i === 4600 && site.accounts[0]) act(world, { kind: 'appoint', site: site.id, account: site.accounts[0].id, i: 0, at: 9 * 3600 });
  if (i === 5200) act(world, { kind: 'service', site: site.id, forklift: site.forklifts[1].id });
  if (i === 8200) act(world, { kind: 'reslot', site: site.id, sku: site.skus[0].id, store: 3 });
  if (i === 7000) act(world, { kind: 'pin', site: site.id, forklift: site.forklifts[0].id, bay: site.bays.find((b) => b.shipmentId)?.id ?? null });
  if ([1234, 5000, 9999, 12001, 17990].includes(i)) kept.set(world.t, digest(world));
}
console.log('actions', rec.actions.length, 'snapshots', rec.snaps.length);
let ok = true;
for (const [t, d] of kept) { const same = digest(worldAt(rec, t).world) === d; ok &&= same; console.log('rebuilt', t, same ? 'identical' : 'DIFFERENT'); }
// playing on from a rebuilt moment reaches the same present
const r = worldAt(rec, [...kept.keys()][1]);
playOn(rec, r, world.t);
const same = digest(r.world) === digest(world);
console.log('played on to now', same ? 'identical' : 'DIFFERENT');
const t0 = Date.now(); for (let k = 0; k < 20; k++) worldAt(rec, world.t - 300 - k * 400); console.log('seek ms', (Date.now() - t0) / 20);

// A long session: once the oldest snapshots are dropped, the moves before them go too, and what is
// left must still rebuild exactly.
let longOk = true;
{
  const w = createWorld(), s = w.sites[0], r2 = createRecorder(w), marks = new Map<number, string>();
  act(w, { kind: 'auto', site: s.id, value: false });
  record(r2, w);
  let most = 0;
  for (let i = 0; i < 22 * 3600; i++) {
    run(w, 1); record(r2, w);
    if (i % 41 === 0) for (const sh of needsBay(s, w.t)) { const bay = bestBay(s, sh, w.t); if (bay) act(w, { kind: 'assign', site: s.id, shipment: sh.id, bay: bay.id }); }
    most = Math.max(most, r2.actions.length);
    if (i > 20 * 3600 && i % 1777 === 0) marks.set(w.t, digest(w));
  }
  console.log('long run: moves made', w.logN, '| kept', r2.actions.length, '| snapshots', r2.snaps.length);
  if (r2.actions.length >= w.logN) { longOk = false; console.log('  old moves were never dropped'); }
  for (const [t, d] of marks) { const same2 = digest(worldAt(r2, t).world) === d; longOk &&= same2; if (!same2) console.log('  rebuilt', t, 'DIFFERENT'); }
  console.log('long run rebuilds', longOk ? 'identical' : 'DIFFERENT');
}
process.exit(ok && same && longOk ? 0 : 1);
