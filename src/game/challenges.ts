import { getLang } from '@/i18n';
import type { SiteMods } from '@/sim/types';

/** The scores that earn one, two and three stars. */
export type Par = [one: number, two: number, three: number];
export interface Scenario {
  id: string; icon: string; name: string;
  /** index into SITES */
  site: number;
  minutes: number; budget: number; seed: number; text: string; mods: SiteMods;
  /** the daily challenge: its date as it reads, and the challenge whose rules it borrows */
  daily?: boolean; label?: string; base?: string;
}

// Challenges: a fixed site, a fixed length, standard equipment, a small budget for incidents.
export const SCENARIOS: Scenario[] = [
  { id: 'rush', icon: 'truck', name: 'Friday Rush', site: 0, minutes: 150, budget: 150, seed: 4101,
    text: 'Twice the usual trucks at Riverside for two and a half hours.', mods: { gapMul: 2, incidentGap: 30, firstIncident: 10 } },
  { id: 'storm', icon: 'rain', name: 'Storm Front', site: 1, minutes: 150, budget: 220, seed: 4202,
    text: 'Northgate has two bays, and today everything that can go wrong does.', mods: { gapMul: 1.7, incidentGap: 12, firstIncident: 5 } },
  { id: 'lean', icon: 'forklift', name: 'Skeleton Crew', site: 2, minutes: 150, budget: 120, seed: 4303,
    text: 'Harbor Point with half its forklifts off sick.', mods: { gapMul: 1.1, forklifts: 2, incidentGap: 26, firstIncident: 12 } },
];
// Today's challenge: the same for everyone on the same date.
export function dailyScenario(date = new Date()): Scenario {
  const key = date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
  const base = SCENARIOS[key % SCENARIOS.length];
  const label = date.toLocaleDateString(getLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short' });
  return { ...base, id: `daily:${key}`, daily: true, seed: key, site: ((Math.imul(key, 2654435761) >>> 0) >>> 16) % 3, name: 'Daily challenge', label, base: base.name,
    text: '{name} rules on a site picked by the date. Same yard for everyone today.',
    mods: { ...base.mods, forklifts: undefined, gapMul: (base.mods.gapMul ?? 1) + ((key % 5) - 2) * 0.1 } };
}
// 0–3 stars for a challenge score against its par scores.
export const runStars = (run: { par: Par; score: number }, score = run.score): 0 | 1 | 2 | 3 => (score >= run.par[2] ? 3 : score >= run.par[1] ? 2 : score >= run.par[0] ? 1 : 0);
