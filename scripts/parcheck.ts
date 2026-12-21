// Par scores for every challenge: what autopilot and the stand-in dispatcher make of each shift.
import { createWorld } from '@/sim/engine';
import { simulate } from '@/sim/bots';
import { SCENARIOS, dailyScenario } from '@/game';
import type { Outcome } from '@/sim/bots';

const days = [0, 1, 2, 3, 4, 5].map((d) => dailyScenario(new Date(2026, 9, 9 + d)));
for (const def of [...SCENARIOS, ...days]) {
  const w = createWorld({ seed: def.seed, sites: [def.site], settle: false, openAt: 13 * 3600, mods: def.mods });
  for (const s of w.sites) s.events.length = 0;
  const site = w.sites[0];
  const line = (r: Outcome): string => `${String(r.score).padStart(5)} ${r.trucks} trucks ★${r.stars} otd ${Math.round(r.otd * 100)}% (${r.onTime}/${r.onTime + r.late}) wait ${Math.round(r.avgWait / 60)} turn ${Math.round(r.avgTurn / 60)} fl ${Math.round(r.flUse * 100)}%`;
  const a = simulate(w, site.id, def.minutes * 60, 'auto');
  const p = simulate(w, site.id, def.minutes * 60, 'pro', def.budget);
  console.log(def.id.padEnd(15), site.id, 'auto', line(a), '| pro', line(p));
}
