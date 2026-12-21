// Headless checks: the simulation runs a day without breaking its own invariants, and a copied
// world replays exactly like the original.
import { createWorld, run, act, needsBay, bestBay } from '@/sim/engine';
import { snapshot, restore, cloneWorld } from '@/sim/snapshot';
import type { World } from '@/sim/types';

const t0 = Date.now();
const w = createWorld();
console.log('prewarm ms', Date.now() - t0, 'opens at', (w.t / 3600).toFixed(2));
const digest = (world: World): string => world.sites.map((s) => [s.stats.outTrucks, s.stats.inTrucks, s.stats.delivered, s.stats.onTime, s.stats.putaways, s.rs, s.trucks.map((t) => t.x.toFixed(2)).join(':'), s.forklifts.map((f) => f.x.toFixed(2) + f.state).join(':')].join(',')).join(' | ');
let bad = 0;
const fail = (...m: unknown[]): void => { bad++; console.log('  BAD', ...m); };
const check = (world: World): void => { for (const s of world.sites) {
  for (const k of s.skus) if (k.pallets < 0 || k.pallets > k.capacity || k.reserved < 0 || k.inbound < 0 || k.reserved > k.pallets) fail('sku', s.id, k.id, k.pallets, k.reserved, k.inbound);
  for (const b of s.bays) if (b.crew < 0 || b.crew > 3) fail('crew', s.id, b.id, b.crew);
} };
const report = (world: World): void => { for (const s of world.sites) {
  const st = s.stats;
  console.log(' ', s.id, 'out', st.outTrucks, 'in', st.inTrucks, 'deliv', st.delivered, 'otd', st.delivered ? (100 * st.onTime / st.delivered).toFixed(0) + '%' : '-', 'putaways', st.putaways,
    '| trucks', s.trucks.map((t) => t.state).join(',') || '-', '| bays', s.bays.map((b) => (b.locked ? 'x' : b.shipmentId ? s.shipById.get(b.shipmentId)?.status : '·')).join(' '),
    '| incidents', s.incidents.map((i) => i.kind[0] + (i.choice?.[0] ?? '?')).join(''), '| fl', s.forklifts.map((f) => f.state[0] + Math.round(f.battery)).join(' '));
} check(world); };
report(w);

// determinism: a restored snapshot must replay tick for tick
const snap = snapshot(w);
const a = restore(snap), b = cloneWorld(w);
run(w, 4 * 3600); run(a, 4 * 3600); run(b, 4 * 3600);
const identical = digest(w) === digest(a) && digest(w) === digest(b);
console.log('replay identical:', identical);
if (!identical) fail('a restored snapshot did not replay tick for tick');
console.log('snapshot size ~', (JSON.stringify(snap, (_k, v: unknown) => (ArrayBuffer.isView(v) ? Array.from(v as Float32Array) : v)).length / 1024).toFixed(0), 'KB');

// manual play through act(): a bot that always picks the best bay and answers every incident
const m = cloneWorld(w); const site = m.sites[0];
act(m, { kind: 'auto', site: site.id, value: false });
for (let i = 0; i < 6 * 3600; i++) {
  run(m, 1);
  for (const sh of needsBay(site, m.t)) { const bay = bestBay(site, sh, m.t); if (bay) act(m, { kind: 'assign', site: site.id, shipment: sh.id, bay: bay.id }); }
  for (const inc of site.incidents) if (inc.state === 'open') act(m, { kind: 'resolve', site: site.id, incident: inc.id, choice: ({ breakdown: 'tech', rain: 'covers', damaged: 'writeoff', jam: 'fix', rush: 'accept' } as const)[inc.kind] });
}
console.log('manual bot +6h, actions logged', m.log.length); report(m);
run(w, 8 * 3600); console.log('autopilot +12h'); report(w);
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
