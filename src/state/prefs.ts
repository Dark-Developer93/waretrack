// Preferences that belong to this browser: language, sound, how the page and the yard look, what is shown
// over the yard, and which cards are put away.

import { create } from 'zustand';
import { setLang, LANGS } from '@/i18n';

export interface Prefs {
  sound: boolean; sfx: number; ambience: number;
  theme: 'auto' | 'light' | 'dark';
  light: 'clock' | 'day' | 'night';
  quality: 'auto' | 'low' | 'high';
  motion: 'auto' | 'less';
  bars: boolean; pops: boolean;
  toasts: 'all' | 'key';
  lang: string | null;
  folded: Record<string, true>;
}

const KEY = 'waretrack.prefs.v1';
export const DEFAULTS: Prefs = {
  sound: true,      // everything that makes a noise
  sfx: 80,          // how loud the effects are, 0 to 100
  ambience: 70,     // how loud the yard itself is in the background, 0 to 100
  theme: 'auto',    // the page: 'auto' follows the device, or 'light' | 'dark'
  light: 'clock',   // the yard: lit by its own clock, or always 'day' | 'night'
  quality: 'auto',  // the 3D picture: 'auto' steps down by itself if it stutters, or 'low' | 'high'
  motion: 'auto',   // 'less': no confetti, bobbing pins or gliding camera ('auto' follows the device)
  bars: true,       // a condition bar over every forklift
  pops: true,       // XP floating up from the yard where it was earned
  toasts: 'all',    // notices: 'all', or 'key' for only the ones that want something from the player
  lang: null,       // null follows the address or the browser
  folded: {},       // { cardId: true } for every card that is put away
};
const CHOICES: Record<'theme' | 'light' | 'quality' | 'motion' | 'toasts', string[]> = { theme: ['auto', 'light', 'dark'], light: ['clock', 'day', 'night'], quality: ['auto', 'low', 'high'], motion: ['auto', 'less'], toasts: ['all', 'key'] };
const CHOSEN = Object.keys(CHOICES) as (keyof typeof CHOICES)[];
// Whatever was saved, by whatever version: every preference comes back as a value this version understands.
export function tidy(saved: unknown): Prefs {
  const p: Record<string, unknown> = { ...DEFAULTS, ...(saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : {}) };
  for (const k of ['sound', 'bars', 'pops'] as const) if (typeof p[k] !== 'boolean') p[k] = DEFAULTS[k];
  for (const k of ['sfx', 'ambience'] as const) { const v = p[k]; p[k] = typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : DEFAULTS[k]; }
  for (const k of CHOSEN) if (!CHOICES[k].includes(p[k] as string)) p[k] = DEFAULTS[k];
  if (typeof p.lang !== 'string') p.lang = null;
  if (!p.folded || typeof p.folded !== 'object' || Array.isArray(p.folded)) p.folded = {};
  return p as unknown as Prefs; // every field has just been checked
}
function load(): Prefs {
  try { return tidy(JSON.parse(localStorage.getItem(KEY) ?? '{}')); } catch { return tidy(null); }
}

export const usePrefs = create<Prefs>(() => load());
export function setPref(patch: Partial<Prefs>): void {
  usePrefs.setState(patch);
  try { localStorage.setItem(KEY, JSON.stringify(usePrefs.getState())); } catch { /* not saved in private mode */ }
}

// Everything as it was on the first visit, except the language and the cards that are put away.
export const restoreDefaults = (): void => setPref({ ...DEFAULTS, lang: usePrefs.getState().lang, folded: usePrefs.getState().folded });
export const isDefault = (): boolean => (Object.keys(DEFAULTS) as (keyof Prefs)[]).every((k) => k === 'lang' || k === 'folded' || usePrefs.getState()[k] === DEFAULTS[k]);

// Less motion: asked for here, or on the device.
const deviceCalm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'); // asked once: this is read every frame
export const calm = (): boolean => usePrefs.getState().motion === 'less' || !!deviceCalm?.matches;

// The page's look is set on <html>: data-theme for light or dark, data-motion for less motion. The page
// may be shown inside another that sets data-theme itself; 'auto' hands the attribute back to it.
let hostTheme: string | null | undefined, setting = false;
function applyLook(): void {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (hostTheme === undefined) {
    hostTheme = root.getAttribute('data-theme');
    // if the host changes its mind later, that becomes what 'auto' means, and a choice made here is put back on top
    new MutationObserver(() => { if (setting) return; hostTheme = root.getAttribute('data-theme'); applyLook(); }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }
  const { theme, motion } = usePrefs.getState();
  const want = theme === 'auto' ? hostTheme : theme;
  if (root.getAttribute('data-theme') !== want) {
    setting = true;
    if (want) root.setAttribute('data-theme', want); else root.removeAttribute('data-theme');
    queueMicrotask(() => { setting = false; }); // the observer hears about the change in a microtask of its own, queued before this one
  }
  if (motion === 'less') root.setAttribute('data-motion', 'less'); else root.removeAttribute('data-motion');
}
usePrefs.subscribe(applyLook);
applyLook();

// Cards can be put away one by one, down to their icon, to clear the view of the yard (see ui/Fold.tsx).
export function fold(id: string, on: boolean): void {
  const folded = { ...usePrefs.getState().folded };
  if (on) folded[id] = true; else delete folded[id];
  setPref({ folded });
}
export const unfoldAll = (): void => { if (Object.keys(usePrefs.getState().folded).length) setPref({ folded: {} }); };
// Every card on screen at once: put them all away, or, if they all are already, bring them all back.
export function foldAll(ids: string[]): void {
  const { folded } = usePrefs.getState();
  if (ids.every((id) => folded[id])) setPref({ folded: {} });
  else setPref({ folded: { ...folded, ...Object.fromEntries(ids.map((id) => [id, true as const])) } });
}

// The language in use: the visitor's choice, else "#ar" / "#en" on the address, else the browser's.
export function language(): string {
  const chosen = usePrefs.getState().lang;
  if (chosen) return chosen;
  const codes = LANGS.map(([code]) => code);
  const hash = typeof location !== 'undefined' ? location.hash.slice(1).toLowerCase() : '';
  if (codes.includes(hash)) return hash;
  const browser = typeof navigator !== 'undefined' ? (navigator.language ?? '').slice(0, 2).toLowerCase() : '';
  return codes.includes(browser) ? browser : 'en';
}
export function setLanguage(code: string): void {
  setLang(code);          // first, so the re-render that the next line triggers already reads the new language
  setPref({ lang: code });
}
setLang(language());
