// Arabic, part 4: what the built-in assistant says.

import { count } from './ar-count';
import type { Dictionary } from './types';

export const answers: Dictionary = {
  /* ---------- overview ---------- */
  '{site} at {time}: {a} of {b} bays busy, {n} trucks on site and {m} due within half an hour.': ({ site, time, a, b, n, m }) => `${site} عند ${time}: الأرصفة المشغولة ${a} من ${b}، وفي الموقع ${count(n, 'truck', true)}، والمتوقع وصوله خلال نصف ساعة ${m}.`,
  '{a} of {b} forklifts are working. Stock is {p} full.': 'الرافعات العاملة {a} من {b}. المخزون ممتلئ بنسبة {p}.',
  'On-time delivery over 30 days is {p}.': 'التسليم في الوقت خلال 30 يومًا: {p}.',
  'In force now: {list}.': 'سارٍ الآن: {list}.',
  '{site}: {a}/{b} bays busy, {n} trucks on site, {p} on time today.': ({ site, a, b, n, p }) => `${site}: الأرصفة المشغولة ${a}/${b}، في الموقع ${count(n, 'truck', true)}، في الوقت اليوم ${p}.`,
  'You are level {n} with {xp} XP and {c} coins. Trucks turned: {t}. Best on-time streak: {s}.': ({ n, xp, c, t, s }) => `أنت في المستوى ${n} ولديك ${xp} XP و${count(c, 'coin', true)}. شاحنات خُدمت: ${t}. أفضل سلسلة في الوقت: ${s}.`,
  'I can tell you about trucks waiting, bays, forklifts, stock, late deliveries, what is coming next, what is holding the yard back, and what to do next. You can also name a truck, shipment, forklift, bay or product.': 'أستطيع إخبارك عن الشاحنات المنتظرة، الأرصفة، الرافعات، المخزون، التسليمات المتأخرة، ما القادم، ما الذي يعطّل الساحة، وما العمل التالي. يمكنك أيضًا ذكر شاحنة أو شحنة أو رافعة أو رصيف أو صنف.',

  /* ---------- trucks waiting ---------- */
  'No truck is waiting for a bay. {n} of {m} bays are free.': 'لا شاحنة تنتظر رصيفًا. الأرصفة الشاغرة {n} من {m}.',
  '{truck} has waited longest: {n} min, {job} {p} pallets of {name}.': ({ truck, n, job, p, name }) => `${truck} انتظرت أطول مدة: ${count(n, 'minute', true)}، ${job} ${count(p, 'pallet')} من ${name}.`,
  'to load': 'لتحميل',
  'to unload': 'لتفريغ',
  'Also waiting: {list}.': 'تنتظر أيضًا: {list}.',
  '{truck} ({a} min)': '{truck} ({a} د)',
  'Needing a bay soon: {list}.': 'ستحتاج رصيفًا قريبًا: {list}.',
  'Bay {n} is the shortest run for {truck}.': 'رصيف {n} هو الأقرب لـ {truck}.',
  'Every bay is taken right now.': 'كل الأرصفة مشغولة الآن.',

  /* ---------- stock ---------- */
  '{n} of {m} pallet positions are filled ({p}).': 'أماكن المنصّات المشغولة: {n} من {m} ({p}).',
  'Nothing is below its reorder point.': 'لا صنف دون حد إعادة الطلب.',
  '{name} is low: {n} pallets against a reorder point of {r}, with {i} on the way in.': ({ name, n, r, i }) => `${name} منخفض: ${count(n, 'pallet', true)} مقابل حد إعادة طلب ${r}، وفي الطريق ${i}.`,
  '{name} will drop below its reorder point once promised orders are picked.': '{name} سينزل دون حد إعادة الطلب بعد التقاط الطلبات الموعودة.',
  '{name}: {n} pallets ({u} units) at {where}, {p} of its space.': ({ name, n, u, where, p }) => `${name}: ${count(n, 'pallet', true)} (${count(u, 'unit', true)}) في ${where}، أي ${p} من مساحته.`,
  '{r} pallets are promised to outbound orders and {i} are inbound.': 'الموعود للصادر: {r} · الوارد في الطريق: {i}.',
  'That is at or below the reorder point of {n}.': 'هذا عند حد إعادة الطلب ({n}) أو دونه.',
  'The reorder point is {n}.': 'حد إعادة الطلب {n}.',

  /* ---------- bays ---------- */
  '{n} of {m} bays are free.': 'الأرصفة الشاغرة {n} من {m}.',
  'Bay {n}: {label}{a}, {truck}.': 'رصيف {n}: {label}{a}، {truck}.',
  'Bay {n}: {label}.': 'رصيف {n}: {label}.',
  'Bay {n}: {state}. It has served {m} shipments today.': ({ n, state, m }) => `رصيف ${n}: ${state}. خدم اليوم ${count(m, 'shipment')}.`,
  'Bay {n}: {state}, {truck} with #{id} ({p} pallets of {name}).': ({ n, state, truck, id, p, name }) => `رصيف ${n}: ${state}، ${truck} مع الشحنة #${id} (${count(p, 'pallet', true)} من ${name}).`,
  'Working it: {list}.': 'تعمل عليه: {list}.',
  'No forklift is on it this minute.': 'لا رافعة تعمل عليه الآن.',

  /* ---------- forklifts ---------- */
  '{id} has the lowest battery and will go to charge below 20%.': '{id} أقلّها بطارية، وستذهب للشحن عند أقل من 20%.',
  '{id}: {state}. Battery {p}%.': '{id}: {state}. البطارية {p}%.',
  'Back in service in {n} min.': 'تعود للخدمة خلال {n} د.',
  'It has been sent to bay {n}.': 'أُرسلت إلى رصيف {n}.',
  'It has moved {n} pallets over {km} km today.': ({ n, km }) => `نقلت اليوم ${count(n, 'pallet')} على مسافة ${km} كم.`,

  /* ---------- one shipment ---------- */
  '#{id} on {truck}: {state}, {note}.': '#{id} على {truck}: {state}، {note}.',
  '{dir} {place}, {p} pallets of {name}.': ({ dir, place, p, name }) => `${dir} ${place}، ${count(p, 'pallet', true)} من ${name}.`,
  'Going to': 'متجهة إلى',
  'Coming from': 'قادمة من',
  'It is on bay {n}.': 'هي على رصيف {n}.',
  'Promised for {time}.': 'موعد التسليم الموعود {time}.',
  'I cannot find that truck or shipment at {site}. It may be at another site or too long ago.': 'لا أجد هذه الشاحنة أو الشحنة في {site}. قد تكون في موقع آخر أو قديمة جدًا.',
  '{site} has no forklift with that number.': 'لا رافعة بهذا الرقم في {site}.',
  '{site} has no working bay with that number.': 'لا رصيف عامل بهذا الرقم في {site}.',

  /* ---------- on time, arrivals ---------- */
  'Today {a} of {b} deliveries arrived on time. Over 30 days it is {p}.': 'اليوم سُلّم في الوقت {a} من {b}. وخلال 30 يومًا النسبة {p}.',
  'Delivered late: {list}.': 'سُلّمت متأخرة: {list}.',
  'Running late on the road: {list}.': 'متأخرة في الطريق: {list}.',
  'Your on-time streak is {n}.': 'سلسلتك في التسليم في الوقت {n}.',
  'No truck is booked to arrive yet.': 'لا شاحنة محجوزة للوصول بعد.',
  'Next to arrive:': 'القادمة تباعًا:',
  'in {n} min': 'خلال {n} د',
  'late': 'متأخرة',

  /* ---------- incidents and advice ---------- */
  'Nothing is wrong right now. No incident is open.': 'لا مشكلة الآن. لا طارئ مفتوح.',
  '{n} waiting for your call: {list}.': 'بانتظار قرارك {n}: {list}.',
  'Answer the open incident first ({kind}); it defaults in {n} min.': 'عالج الطارئ المفتوح أولًا ({kind})؛ يُطبَّق الخيار الافتراضي خلال {n} د.',
  'Send {truck} to bay {n}: it is the shortest run to its product.': 'أرسل {truck} إلى رصيف {n}: هو الأقرب إلى صنفها.',
  '{truck} is waiting but no bay is free; rush the bay closest to finishing.': '{truck} تنتظر ولا رصيف شاغر؛ استعجل الرصيف الأقرب إلى الانتهاء.',
  'Bay {n} has had {truck} for {m} min. Rushing it or sending a forklift there would help.': 'رصيف {n} عليه {truck} منذ {m} د. استعجاله أو إرسال رافعة إليه سيساعد.',
  'The What-if lab can test a fix.': 'مختبر «ماذا لو» يستطيع اختبار حل.',
  'The yard is running itself well. Switch autopilot off if you want to earn full XP.': 'الساحة تدير نفسها جيدًا. أوقف الطيار الآلي إن أردت XP كاملة.',
  'Nothing needs you this minute. Keep an eye on the dispatch list.': 'لا شيء يحتاجك الآن. راقب قائمة التوجيه.',
  'For the story (“{title}”): {list}.': 'للقصة («{title}»): {list}.',
  'Story: chapter {a} of {b}. Badges: {c} of {d}.': 'القصة: الفصل {a} من {b}. الأوسمة: {c} من {d}.',
};
