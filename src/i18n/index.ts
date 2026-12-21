// Tiny translation layer. English strings are the keys, so untranslated text still reads correctly.
//   t('{n} of {m} bays free', { n: 2, m: 3 })
// A dictionary value is either a string with the same {placeholders}, or a function of the
// variables for the cases where the wording has to change with a number.

import { ar } from './ar';
import { en } from './en';
import type { Dictionary, Vars } from './types';

export type { Dictionary, Value, Vars, Wording } from './types';

const dictionaries: Record<string, Dictionary> = { en, ar };
const RTL = new Set(['ar']);
/** [code, the language's own name for itself] */
export const LANGS: [code: string, name: string][] = [['en', 'English'], ['ar', 'العربية']];

// Debug builds get a pseudo-language ("xx": every translated letter is swapped for a look-alike,
// so anything still in plain letters is text that never went through t()) and a list of the keys
// a real language is missing.
const DEBUG = !!import.meta.env?.VITE_DEBUG;
if (DEBUG) dictionaries.xx = {};
const pseudo = (s: string): string => s.replace(/\{\w+\}|[A-Za-z]/g, (c) => (c.length > 1 ? c : String.fromCharCode(c.charCodeAt(0) + 0xfee0)));

let lang = 'en';
let dict = dictionaries.en;

export const getLang = (): string => lang;
export const isRtl = (): boolean => RTL.has(lang);
export function setLang(next: string | null): void {
  lang = next && dictionaries[next] ? next : 'en';
  dict = dictionaries[lang];
  if (typeof document !== 'undefined') {
    document.documentElement.lang = lang === 'xx' ? 'en' : lang;
    document.documentElement.dir = isRtl() ? 'rtl' : 'ltr';
  }
}

// A signed number ("+40", "−3.5%"), a percentage or a "#" code inside right-to-left text: without this the sign lands on the wrong side.
const SIGNED = /[+−]?\d[\d.,]*%|[+−]\d[\d.,]*|#[A-Z]+-\d+/g;
export const ltr = (s: string): string => (isRtl() ? `\u2066${s}\u2069` : s);
const tidy = (s: string): string => (isRtl() ? s.replace(SIGNED, '\u2066$&\u2069') : s);
const fill = (s: string, vars?: Vars): string => (vars ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? `{${k}}`)) : s);

// Marks a text that is translated later, where it is shown (a finding, a table of labels), so that the
// dictionary check can see it. It gives the text back as it is.
export const msg = (text: string): string => text;

// The texts a real language has no wording for, collected by a debug build.
declare global {
  var __missing: Set<string> | undefined;
}

export function t(text: string, vars?: Vars): string {
  const entry = dict[text];
  if (entry === undefined) {
    if (DEBUG && lang === 'xx') return fill(pseudo(text), vars);
    if (DEBUG && lang !== 'en') (globalThis.__missing ??= new Set()).add(text);
    return fill(text, vars);
  }
  return tidy(typeof entry === 'function' ? entry(vars ?? {}) : fill(entry, vars));
}
