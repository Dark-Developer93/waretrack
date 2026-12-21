// Upgrades and extensions: a yard that is upgraded while it runs must end up exactly where a yard built
// with those upgrades stands, keep working afterwards, and replay the same way on the timeline.
import { createWorld, run, act } from '@/sim/engine';
import { UPGRADE_MAX } from '@/sim/upgrades';
import { buildLayout } from '@/sim/layout';
import { createRecorder, record, worldAt } from '@/sim/history';
import { snapshot } from '@/sim/snapshot';
import { SITES } from '@/sim/data';
import type { Site, UpgradeKey, World, Xz } from '@/sim/types';

let bad = 0;
const fail = (msg: string): void => { bad++; console.log('  FAIL', msg); };
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6;
const up = (w: World, s: Site, key: UpgradeKey): boolean => act(w, { kind: 'upgrade', site: s.id, key });

// everything in the yard must sit on the current layout
function onLayout(site: Site, label: string): void {
  const L = buildLayout({ ...site.def, bays: site.cfg.maxBays });
  if (site.bays.length !== site.cfg.maxBays) fail(`${label}: ${site.bays.length} bays for ${site.cfg.maxBays} plots`);
  site.bays.forEach((b, i) => { if (!near(b.x, L.bays[i].x)) fail(`${label}: bay ${b.id} at ${b.x}, layout says ${L.bays[i].x}`); });
  const stops = new Set<string>();
  const add = (p: Xz): Set<string> => stops.add(`${p.x.toFixed(3)}`);
  L.bays.forEach((b) => { add(b.rear); b.slots.forEach((s) => add(s.at)); });
  L.stores.forEach((st) => { for (let i = 0; i < 12; i++) add(st.at(i)); });
  for (const f of site.forklifts) {
    const park = L.park(f.idx);
    if (!near(f.park.x, park.x) || !near(f.park.z, park.z)) fail(`${label}: ${f.id} parks at ${f.park.x}, layout says ${park.x}`);
    for (const p of [f.at, f.dest, f.task?.to]) if (p && p.kind !== 'park' && !stops.has(p.x.toFixed(3))) fail(`${label}: ${f.id} heads for x=${p.x.toFixed(2)}, which is no stop of this layout`);
    if (!Number.isFinite(f.x) || f.x < -L.hw - 30 || f.x > L.hw + 30) fail(`${label}: ${f.id} is at x=${f.x}`);
  }
  for (const tr of site.trucks) {
    if (!Number.isFinite(tr.x) || tr.x > L.entryX + 1 || tr.x < L.exitX - 1) fail(`${label}: ${tr.id} is at x=${tr.x}`);
    if (tr.state === 'docked' && tr.bayId && !near(tr.x, site.bayById[tr.bayId].x)) fail(`${label}: ${tr.id} docked at ${tr.x}, bay is at ${site.bayById[tr.bayId].x}`);
    if (tr.state === 'holding' && !near(tr.x, L.holds[tr.hold].x)) fail(`${label}: ${tr.id} waits at ${tr.x}, waiting bay is at ${L.holds[tr.hold].x}`);
  }
  if (site.an.heat.length !== L.heat.cols * L.heat.rows) fail(`${label}: traffic map is ${site.an.heat.length} cells, layout has ${L.heat.cols * L.heat.rows}`);
}
function healthy(site: Site, label: string, hours: number): void {
  for (const k of site.skus) if (k.pallets < 0 || k.pallets > k.capacity || k.reserved < 0 || k.inbound < 0) fail(`${label}: stock of ${k.id} is ${k.pallets}/${k.capacity}`);
  for (const b of site.bays) if (b.crew < 0 || b.crew > 3) fail(`${label}: crew ${b.crew} on ${b.id}`);
  const st = site.stats;
  if (st.outTrucks + st.inTrucks < hours * 1.2) fail(`${label}: only ${st.outTrucks + st.inTrucks} trucks in ${hours} h`);
}

// 1. extend and build while the yard is busy, at awkward moments
console.log('extend while running');
for (const defIdx of [0, 1, 2]) {
  const w = createWorld({ sites: [defIdx] }), s = w.sites[0];
  const plan: [at: number, key: UpgradeKey][] = [[900, 'extend'], [2300, 'bay'], [5100, 'extend'], [5101, 'bay'], [9000, 'forklift'], [9500, 'forklift'], [11000, 'extend'], [11017, 'bay'], [11500, 'bay'], [12000, 'forklift'], [12001, 'forklift'], [13000, 'forks']];
  for (let i = 0; i < 9 * 3600; i++) {
    for (const [at, key] of plan) if (at === i) { if (!up(w, s, key)) fail(`${s.id}: ${key} refused at ${i}`); onLayout(s, `${s.id} after ${key}@${i}`); }
    run(w, 1);
    if (i % 600 === 0) onLayout(s, `${s.id} t+${i}`);
  }
  healthy(s, s.id, 9);
  const built = createWorld({ sites: [defIdx], upgrades: { [s.id]: { ...s.up } } }).sites[0];
  if (built.bays.length !== s.bays.length || built.bays.map((b) => +b.locked).join('') !== s.bays.map((b) => +b.locked).join('')) fail(`${s.id}: built ${built.bays.map((b) => +b.locked).join('')}, grown ${s.bays.map((b) => +b.locked).join('')}`);
  built.bays.forEach((b, i) => { if (!near(b.x, s.bays[i].x)) fail(`${s.id}: bay ${i} built at ${b.x}, grown at ${s.bays[i].x}`); });
  if (built.forklifts.length !== s.forklifts.length) fail(`${s.id}: fleet ${built.forklifts.length} vs ${s.forklifts.length}`);
  built.skus.forEach((k, i) => { if (k.capacity !== s.skus[i].capacity) fail(`${s.id}: capacity ${k.capacity} vs ${s.skus[i].capacity}`); });
  console.log(' ', s.id, `${s.bays.filter((b) => !b.locked).length}/${s.bays.length} bays, ${s.forklifts.length} forklifts, hall ${s.L.W} m, storage ${s.skus.reduce((n, k) => n + k.capacity, 0)} (was ${SITES[defIdx].capacity}) · ${s.stats.outTrucks + s.stats.inTrucks} trucks today, ${s.stats.delivered ? Math.round(100 * s.stats.onTime / s.stats.delivered) : '-'}% on time`);
}

// 2. every upgrade to its last tier, then a full day
console.log('everything bought');
for (const defIdx of [0, 1, 2]) {
  const base = createWorld({ sites: [defIdx] }), b = base.sites[0];
  const w = createWorld({ sites: [defIdx] }), s = w.sites[0];
  for (const key of ['extend', 'extend', 'extend'] as const) up(w, s, key);
  for (const key of Object.keys(UPGRADE_MAX) as UpgradeKey[]) while (s.up[key] < UPGRADE_MAX[key]) if (!up(w, s, key)) { fail(`${s.id}: ${key} stuck at ${s.up[key]}`); break; }
  if (up(w, s, 'speed')) fail(`${s.id}: bought a tier past the last one`);
  run(base, 24 * 3600); run(w, 24 * 3600);
  onLayout(s, `${s.id} maxed`); healthy(s, `${s.id} maxed`, 10);
  const turns = (x: Site): string => { const a = x.an.turns; return a.length ? (a.reduce((m, r) => m + r.turn, 0) / a.length / 60).toFixed(1) : '-'; };
  console.log(' ', s.id, `standard: ${b.an.turns.length} recent turns averaging ${turns(b)} min · maxed: ${turns(s)} min, ${s.bays.length} bays, ${s.forklifts.length} forklifts, deliveries ${s.carry.done + s.stats.delivered} vs ${b.carry.done + b.stats.delivered}`);
  if (Number(turns(s)) >= Number(turns(b))) fail(`${s.id}: a fully upgraded yard is no faster (${turns(s)} vs ${turns(b)} min)`);
  if (s.carry.done + s.stats.delivered <= b.carry.done + b.stats.delivered) fail(`${s.id}: contracts brought no extra deliveries`);
}

// 3. the timeline rebuilds a past that has an extension in it
console.log('replay across an extension');
{
  const digest = (world: World): string => JSON.stringify(snapshot({ ...world, log: [], logN: 0, acc: 0 }), (_k: string, v: unknown) => (ArrayBuffer.isView(v) ? Array.from(v as Float32Array).map((x) => Math.round(x)) : typeof v === 'number' ? Math.round(v * 1000) / 1000 : v));
  const w = createWorld(), s = w.sites[0], rec = createRecorder(w), kept = new Map<number, string>();
  record(rec, w);
  for (let i = 0; i < 3 * 3600; i++) {
    run(w, 1); record(rec, w);
    if (i === 1500) up(w, s, 'extend');
    if (i === 1501) up(w, s, 'bay');
    if (i === 4000) up(w, s, 'racking');
    if (i === 4200) up(w, s, 'forks');
    if ([1400, 1600, 3000, 6000, 10000].includes(i)) kept.set(w.t, digest(w));
  }
  for (const [t, d] of kept) { const same = digest(worldAt(rec, t).world) === d; if (!same) fail(`moment ${t} rebuilt differently`); console.log('  rebuilt', t, same ? 'identical' : 'DIFFERENT'); }
}
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
