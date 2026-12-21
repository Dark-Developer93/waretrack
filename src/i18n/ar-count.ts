// Counting in Arabic. The noun changes with the number:
//   1 → singular, 2 → dual, 3–10 → plural, 11 and up → singular again (the last two digits decide).
// Each entry: [one, two (subject), two (object, after a preposition), plural, singular after 11+].

import type { Value } from './types';

const FORMS = {
  pallet: ['منصّة واحدة', 'منصّتان', 'منصّتين', 'منصّات', 'منصّة'],
  truck: ['شاحنة واحدة', 'شاحنتان', 'شاحنتين', 'شاحنات', 'شاحنة'],
  forklift: ['رافعة واحدة', 'رافعتان', 'رافعتين', 'رافعات', 'رافعة'],
  bay: ['رصيف واحد', 'رصيفان', 'رصيفين', 'أرصفة', 'رصيفًا'],
  shipment: ['شحنة واحدة', 'شحنتان', 'شحنتين', 'شحنات', 'شحنة'],
  delivery: ['عملية تسليم واحدة', 'عمليتا تسليم', 'عمليتَي تسليم', 'عمليات تسليم', 'عملية تسليم'],
  incident: ['حالة طارئة واحدة', 'حالتان طارئتان', 'حالتين طارئتين', 'حالات طارئة', 'حالة طارئة'],
  minute: ['دقيقة واحدة', 'دقيقتان', 'دقيقتين', 'دقائق', 'دقيقة'],
  hour: ['ساعة واحدة', 'ساعتان', 'ساعتين', 'ساعات', 'ساعة'],
  coin: ['عملة واحدة', 'عملتان', 'عملتين', 'عملات', 'عملة'],
  star: ['نجمة واحدة', 'نجمتان', 'نجمتين', 'نجوم', 'نجمة'],
  unit: ['وحدة واحدة', 'وحدتان', 'وحدتين', 'وحدات', 'وحدة'],
  run: ['تشغيل واحد', 'تشغيلان', 'تشغيلين', 'تشغيلات', 'تشغيلًا'],
  upgrade: ['ترقية واحدة', 'ترقيتان', 'ترقيتين', 'ترقيات', 'ترقية'],
  load: ['حمولة واحدة', 'حمولتان', 'حمولتين', 'حمولات', 'حمولة'],
  day: ['يوم واحد', 'يومان', 'يومين', 'أيام', 'يومًا'],
  customer: ['عميل واحد', 'عميلان', 'عميلين', 'عملاء', 'عميلًا'],
  pick: ['اختيار ذكي واحد', 'اختياران ذكيان', 'اختيارين ذكيين', 'اختيارات ذكية', 'اختيارًا ذكيًا'],
};

/** A thing that is counted. */
export type Noun = keyof typeof FORMS;

const value = (n: Value): number => Number(String(n).replace(/,/g, ''));

// "3 منصّات", "منصّتين", "25 منصّة". `subject` picks the form a dual takes as the subject of a sentence.
export function count(n: Value, noun: Noun, subject = false): string {
  const f = FORMS[noun], v = value(n);
  if (!Number.isFinite(v) || v % 1 || v < 0) return `${n} ${f[4]}`;
  if (v === 0) return `0 ${f[3]}`;
  if (v === 1) return f[0];
  if (v === 2) return subject ? f[1] : f[2];
  const m = v % 100;
  return m >= 3 && m <= 10 ? `${n} ${f[3]}` : `${n} ${f[4]}`;
}

// The noun on its own, for a caption that sits under a number shown separately ("5" over "شاحنات").
export function caption(n: Value, noun: Noun): string {
  const f = FORMS[noun], v = value(n);
  if (!Number.isFinite(v)) return f[3];
  const m = v % 100;
  return (v >= 3 && v <= 10) || (v > 100 && m >= 3 && m <= 10) || v === 0 ? f[3] : f[4].replace(/ًا$/, '');
}
