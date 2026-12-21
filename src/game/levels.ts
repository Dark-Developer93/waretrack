// Levels and ranks.

import { t } from '@/i18n';

// A hundred levels. The first ten each have their own title; after that a rank lasts ten levels (I to X),
// and every level costs 200 XP more than the one before it. Level 100 is 1,083,000 XP.
export interface Level { xp: number; title: string; grade: number }
/** Where an amount of XP stands: the level, its title, and how far along it is to the next. */
export interface Standing { level: number; title: string; grade: number; cur: number; next: number | null; pct: number }

const FIRST: [xp: number, title: string][] = [
  [0, 'Yard Rookie'], [200, 'Dock Hand'], [550, 'Bay Runner'], [1100, 'Shift Lead'], [1900, 'Dispatcher'],
  [3000, 'Senior Dispatcher'], [4500, 'Yard Master'], [6500, 'Flow Architect'], [9000, 'Depot Chief'], [12000, 'Logistics Legend'],
];
const RANKS = ['Site Manager', 'Operations Manager', 'Regional Manager', 'Network Planner', 'Supply Chain Director',
  'Vice President', 'Chief Operating Officer', 'Industry Icon', 'Logistics Titan'];
export const MAX_LEVEL = 100;
export const LEVELS: Level[] = (() => {
  const out: Level[] = FIRST.map(([xp, title]) => ({ xp, title, grade: 0 }));
  let xp = FIRST[FIRST.length - 1][0];
  for (let n = FIRST.length + 1; n <= MAX_LEVEL; n++) {
    xp += 3000 + 200 * (n - FIRST.length - 1);
    const k = n - FIRST.length - 1;
    out.push(n === MAX_LEVEL ? { xp, title: 'WareTrack Legend', grade: 0 } : { xp, title: RANKS[Math.floor(k / 10)], grade: (k % 10) + 1 });
  }
  return out;
})();
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export const roman = (n: number): string => ROMAN[n] ?? String(n);

export function levelOf(xp: number): Standing {
  let i = 0;
  while (i + 1 < LEVELS.length && xp >= LEVELS[i + 1].xp) i++;
  const cur = LEVELS[i].xp, next = LEVELS[i + 1]?.xp ?? null;
  return { level: i + 1, title: LEVELS[i].title, grade: LEVELS[i].grade, cur, next, pct: next ? (xp - cur) / (next - cur) : 1 };
}
// "Site Manager IV": the rank as shown.
export const rankText = (lv: Pick<Standing, 'title' | 'grade'>): string => (lv.grade ? `${t(lv.title)} ${roman(lv.grade)}` : t(lv.title));
// Coins paid on reaching a level.
export const levelBonus = (level: number): number => 40 + 10 * level;
