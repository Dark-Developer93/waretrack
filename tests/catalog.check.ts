// The game's catalogues (levels, upgrades, badges, chapters) are data, so their wording never passes
// through a literal t('…') call. This checks that every such string has an Arabic entry, that the entry
// accepts the same variables, and that the catalogues agree with each other and with the engine.
import { LEVELS, UPGRADES, UPGRADE_GROUPS, UPGRADE_TOTAL, BADGES, BADGE_GROUPS, CHAPTERS, SCENARIOS, PERKS } from '@/game';
import { UPGRADE_MAX } from '@/sim/upgrades';
import { ar } from '@/i18n/ar';
import type { Vars } from '@/i18n';

let bad = 0;
const fail = (m: string): void => { bad++; console.log('  FAIL', m); };
const vars = (s: string): string => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join();
function has(text: string | undefined, sample: Vars = {}): void {
  const e = text === undefined ? undefined : ar[text];
  if (text === undefined || e === undefined) { fail(`no Arabic for: ${text}`); return; }
  if (typeof e === 'function') { const out = e(sample); if (/undefined|NaN|\{\w+\}/.test(out)) fail(`Arabic for "${text}" gives "${out}"`); }
  else if (vars(e) !== vars(text)) fail(`placeholders differ: "${text}" → "${e}"`);
}
for (const lv of LEVELS) has(lv.title);
for (const [, label] of [...UPGRADE_GROUPS, ...BADGE_GROUPS]) has(label);
for (const u of UPGRADES) { has(u.name); u.tiers.forEach((tier, i) => has(tier.text ?? u.text, u.value ? { n: u.value(i + 1), base: u.value(0) } : {})); }
for (const b of BADGES) { has(b.name); has(b.how); }
for (const ch of CHAPTERS) { has(ch.title); has(ch.text); for (const [, n, text] of ch.goals) has(text, { n }); }
for (const sc of SCENARIOS) { has(sc.name); has(sc.text); }

// the shop against the tables that say what a tier does: the yard's (simulation) and the office's (game)
const TIERS: Record<string, number> = { ...UPGRADE_MAX, ...Object.fromEntries(Object.entries(PERKS).map(([k, table]) => [k, table.length - 1])) };
for (const u of UPGRADES) if (TIERS[u.key] !== u.tiers.length) fail(`${u.key}: ${u.tiers.length} tiers in the shop, ${TIERS[u.key]} in its table`);
for (const key of Object.keys(TIERS)) if (!UPGRADES.some((u) => u.key === key)) fail(`${key}: has a table, is not in the shop`);
for (const u of UPGRADES) {
  if (!u.text && !u.tiers.every((x) => x.text)) fail(`${u.key}: a tier has nothing to say for itself`);
  if (/\{n\}/.test(u.text ?? '') !== !!u.value) fail(`${u.key}: text and value() do not go together`);
  const value = u.value;
  if (value) { const shown = u.tiers.map((_, i) => value(i + 1)); if (shown.some((v) => !Number.isFinite(v) || v <= 0)) fail(`${u.key}: tiers would read ${shown.join(', ')}`); }
}
for (const u of UPGRADES) u.tiers.forEach((tier, i) => { if (i && (tier.level < u.tiers[i - 1].level || tier.cost <= u.tiers[i - 1].cost)) fail(`${u.key} tier ${i + 1} is not dearer or later than tier ${i}`); if (tier.needs && !TIERS[tier.needs[0]]) fail(`${u.key} needs unknown ${tier.needs[0]}`); });
if (BADGES.find((b) => b.id === 'maxed')?.n !== UPGRADE_TOTAL) fail(`"maxed" badge asks for ${BADGES.find((b) => b.id === 'maxed')?.n}, a site has ${UPGRADE_TOTAL}`);
if (BADGES.find((b) => b.id === 'storyEnd')?.n !== CHAPTERS.length) fail('"storyEnd" badge does not match the number of chapters');
if (new Set(BADGES.map((b) => b.id)).size !== BADGES.length) fail('duplicate badge id');
for (const b of BADGES) if (!BADGE_GROUPS.some(([id]) => id === b.group)) fail(`badge ${b.id} has no group`);
if (LEVELS.length !== 100 || LEVELS.some((l, i) => i && l.xp <= LEVELS[i - 1].xp)) fail('levels are not 100 rising thresholds');

const cost = UPGRADES.reduce((n, u) => n + u.tiers.reduce((m, x) => m + x.cost, 0), 0);
console.log(`levels ${LEVELS.length} (level 100 at ${LEVELS[99].xp.toLocaleString('en-US')} XP) · upgrades ${UPGRADES.length} with ${UPGRADE_TOTAL} tiers (${cost.toLocaleString('en-US')} coins a site, highest level asked ${Math.max(...UPGRADES.flatMap((u) => u.tiers.map((x) => x.level)))}) · badges ${BADGES.length} · chapters ${CHAPTERS.length}`);
console.log(bad ? `${bad} problem(s)` : 'all good');
process.exit(bad ? 1 : 0);
