// The career: what is kept between visits, and the bits of the current session the interface shows.

import { CHAPTERS } from './story';
import { BADGES } from './badges';
import { SCENARIOS } from './challenges';
import { PERKS } from './upgrades';
import { UPGRADE_MAX, normalizeTiers } from '@/sim/upgrades';
import { SITES } from '@/sim/data';
import type { Par } from './challenges';
import type { ShopKey } from './upgrades';

/** The numbers a career counts. */
export interface Counters {
  trucks: number; threeStars: number; onTime: number; putaways: number; loads: number; noWait: number; manual: number; smart: number; incidents: number; goals: number;
  upgrades: number; vipOnTime: number; quick: number; coinsEarned: number; runs: number; services: number; reslots: number;
  special: number; spoiled: number; signed: number; kept: number; peaks: number; breaks: number; courses: number; transfers: number; planned: number;
}
export type CounterKey = keyof Counters;
/** The tier a site owns of each upgrade it has bought. */
export type Owned = Partial<Record<ShopKey, number>>;
export interface RunRecord { score: number; stars: number }
/** What is kept between visits. */
export interface Career {
  xp: number; coins: number; streak: number; best: number;
  counters: Counters;
  /** chapter id -> true once it is told; the story is at the first one that is not */
  chapters: Record<string, true>;
  /** site id -> true for the sites the player has opened beyond the three every career starts with */
  sites: Record<string, true>;
  badges: Record<string, true>;
  upgrades: Record<string, Owned>;
  /** challenge id -> the best result there */
  records: Record<string, RunRecord>;
}

/** A shift goal in hand. `key` is a counter, or 'streak' for the current on-time streak. */
export interface Goal { id: string; key: CounterKey | 'streak'; text: string; goal: number; base: number; xp: number; clean: boolean }
export type ToastTone = 'ok' | 'crit' | 'warn' | 'info' | 'badge' | 'goal' | 'level';
export interface Toast { id: number; tone: ToastTone; icon: string; title: string; text: string; at: number }
/** A few words floating up from where something was earned in the yard. */
export interface Pop { id: number; site: string; x: number; z: number; text: string; stars: 0 | 1 | 2 | 3; at: number }
export interface LeagueRow { score: number; stars: number; trucks: number }
export interface RunResult { stars: number; record: boolean; best: number; xp: number; coins: number }
/** The challenge in progress. */
export interface Run {
  id: string; name: string; label: string | null; daily: boolean; icon: string; siteId: string;
  startT: number; endT: number; budget: number; par: Par;
  score: number; trucks: number; stars: number; onTime: number; late: number; stepIns: number;
  done: boolean; result: RunResult | null;
  /** the clock waits until the briefing is closed */
  briefing: boolean;
  minutes: number; text: string; base: string | null;
}
/** The career, and the bits of the current session the interface shows. */
export interface Game extends Career {
  goals: Goal[]; toasts: Toast[]; pops: Pop[];
  league: Record<string, LeagueRow>;
  visited: Record<string, true>;
  /** bumped to fire confetti */
  burst: number;
  run: Run | null;
  seq: number;
}

const SAVE_KEY = 'waretrack.career.v2';
// Every upgrade and how far it goes: the yard's (from the simulation) and the office's.
const TIERS = { ...UPGRADE_MAX, ...Object.fromEntries(Object.entries(PERKS).map(([key, table]) => [key, table.length - 1])) } as Record<ShopKey, number>;

// Level 1, nothing bought.
const fresh = (): Career => ({
  xp: 0, coins: 100, streak: 0, best: 0,
  counters: { trucks: 0, threeStars: 0, onTime: 0, putaways: 0, loads: 0, noWait: 0, manual: 0, smart: 0, incidents: 0, goals: 0,
    upgrades: 0, vipOnTime: 0, quick: 0, coinsEarned: 0, runs: 0, services: 0, reslots: 0,
    special: 0, spoiled: 0, signed: 0, kept: 0, peaks: 0, breaks: 0, courses: 0, transfers: 0, planned: 0 },
  chapters: {}, sites: {}, badges: {}, upgrades: {}, records: {},
});

export const game: Game = { ...fresh(), goals: [], toasts: [], pops: [], league: {}, visited: {}, burst: 0, run: null, seq: 0 };

// Start the career again. What belongs to the session (toasts, the league, a challenge) is left alone.
export function wipeCareer(): void { Object.assign(game, fresh(), { visited: {} }); }

/* ---------- persistence: career progress survives a reload, per browser ---------- */

// A save is text from outside the program: an older version wrote it, or someone edited it. Every field
// is read as what it has to be, and anything else falls back to a fresh career's value.
const count = (v: unknown, max = 1e12): number => { const n = Number(v); return Number.isFinite(n) && v !== null && typeof v !== 'boolean' ? Math.max(0, Math.min(max, Math.floor(n))) : 0; };
const table = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const known = (list: { id: string }[]): Set<string> => new Set(list.map((x) => x.id));
const yes = (ids: string[]): Record<string, true> => Object.fromEntries(ids.map((id) => [id, true as const]));
// Saves used to say only how many chapters were done. These were the chapters, in the order they had then.
const OLD_STORY = ['day1', 'hands', 'kit', 'promise', 'friday', 'door', 'storm', 'network', 'grow', 'deal', 'night', 'metal', 'stars', 'region', 'full', 'legend', 'titan'];

export function readCareer(from: unknown): Career {
  const base = fresh();
  if (!from || typeof from !== 'object' || Array.isArray(from)) return base;
  const saved = from as Record<string, unknown>;
  const badges = known(BADGES), runs = known(SCENARIOS), chapters = known(CHAPTERS);
  const isRun = (id: string): boolean => runs.has(id) || id.startsWith('daily');
  return {
    ...base,
    xp: count(saved.xp), best: count(saved.best), coins: saved.coins == null ? base.coins : count(saved.coins),
    counters: Object.fromEntries(Object.keys(base.counters).map((key) => [key, count(table(saved.counters)[key])])) as unknown as Counters,
    sites: yes(SITES.filter((s) => s.opens && table(saved.sites)[s.id]).map((s) => s.id)),
    chapters: yes((saved.chapters ? Object.keys(table(saved.chapters)).filter((id) => table(saved.chapters)[id])
      : OLD_STORY.slice(0, count(saved.story, OLD_STORY.length))).filter((id) => chapters.has(id))),
    badges: yes(Object.entries(table(saved.badges)).filter(([id, at]) => badges.has(id) && at).map(([id]) => id)),
    upgrades: Object.fromEntries(Object.entries(table(saved.upgrades)).map(([id, raw]) => [id, normalizeTiers(table(raw), TIERS)])),
    records: Object.fromEntries(Object.entries(table(saved.records)).filter(([id, r]) => isRun(id) && r && typeof r === 'object')
      .map(([id, r]) => [id, { score: count(table(r).score), stars: count(table(r).stars, 3) }])),
  };
}

export function loadCareer(): void {
  let text: string | null = null;
  try { text = localStorage.getItem(SAVE_KEY); } catch { /* private window or blocked storage: play without saving */ }
  if (!text) return;
  let saved: unknown = null;
  try { saved = JSON.parse(text); } catch { /* not a save: start again */ }
  Object.assign(game, readCareer(saved));
}
// The career as it is written down: in the browser's storage, and in a code the player can carry elsewhere.
export const careerData = (): Omit<Career, 'streak'> => ({ xp: game.xp, coins: game.coins, best: game.best, badges: game.badges, upgrades: game.upgrades, records: game.records, counters: game.counters, chapters: game.chapters, sites: game.sites });
export function save(): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(careerData()));
  } catch { /* ignore */ }
}

/* ---------- a career as a code, to carry it to another browser or device ---------- */

const CODE = 'WT1'; // what a code starts with; the number is the format
const toB64 = (text: string): string => { let bin = ''; for (const b of new TextEncoder().encode(text)) bin += String.fromCharCode(b); return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const fromB64 = (code: string): string => new TextDecoder().decode(Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
// A few characters that change if any part of the code does, so a code cut short in copying is refused.
const checksum = (text: string): string => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36).padStart(7, '0'); };

export function careerCode(): string {
  const body = toB64(JSON.stringify(careerData()));
  return `${CODE}.${body}.${checksum(body)}`;
}
// The career a code holds, read as carefully as a saved one, or null if this is not a whole code.
export function readCode(text: unknown): Career | null {
  const [tag, body, sum, ...rest] = String(text ?? '').replace(/\s+/g, '').split('.');
  if (tag !== CODE || !body || rest.length || checksum(body) !== sum) return null;
  try {
    const saved: unknown = JSON.parse(fromB64(body));
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? readCareer(saved) : null;
  } catch { return null; }
}
// Put a career in place of the one being played.
export function replaceCareer(career: Career): void { Object.assign(game, fresh(), { visited: {} }, career); save(); }
