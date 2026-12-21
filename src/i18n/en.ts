// English, for the few texts whose wording changes with a number. Everywhere else the English text is
// its own key (see index.ts), and a text with only a plural form in it reads wrongly for exactly one.

import type { Dictionary, Value } from './types';

const s = (n: Value, one: string, many: string): string => (Number(n) === 1 ? one : many);

export const en: Dictionary = {
  '{n} loads a day for {d} days, hauled by {carrier}': ({ n, d, carrier }) => `${n} loads a day for ${d} ${s(d, 'day', 'days')}, hauled by ${carrier}`,
  '{n} more days': ({ n }) => `${n} more ${s(n, 'day', 'days')}`,
  '{n} products low': ({ n }) => `${n} ${s(n, 'product', 'products')} low`,
  '{n} of them are tired. A tired operator handles pallets more slowly; a break takes {m} minutes.': ({ n, m }) => `${n} of them ${s(n, 'is', 'are')} tired. A tired operator handles pallets more slowly; a break takes ${m} minutes.`,
  'Signed now, {a} of its {b} loads are still to come.': ({ a, b }) => `Signed now, ${a} of its ${b} loads ${s(a, 'is', 'are')} still to come.`,
};
