// Looking after the forklifts. A forklift wears as it works: the more worn, the likelier it is the one
// that breaks down, and one that is worn out stops by itself. A service puts it right, at a time of the
// player's choosing instead of the machine's.

import { MIN, HOUR, DAY } from './units';
import { effect } from './upgrades';
import type { Forklift, Operator, Reason, Site } from './types';

export const BREAKS_FROM = 35;        // a forklift fresher than this never breaks down
export const SERVICE_DUE = 70;        // wear from which a forklift is shown as due for a service
export const AUTO_SERVICE = 75;       // where a yard nobody is watching books the service itself
export const SERVICE_FROM = 10;       // a forklift fresher than this has nothing to service
export const SERVICE_TIME = 12 * MIN; // against 18 minutes for a breakdown, and at a moment that suits
const PATCHED_UP = 55;                // wear left after a breakdown is repaired: mended, not serviced
const WEAR_PER_M = 1 / 300;           // about 37 points for a day's driving...
const WEAR_PER_TRIP = 0.13;           // ...and 17 for a day's lifting: due after a day and a bit

// How likely a breakdown is to happen when one is on the cards: never below BREAKS_FROM, certain when worn out.
export const breakdownRisk = (fl: Forklift): number => Math.max(0, Math.min(1, (fl.wear - BREAKS_FROM) / (100 - BREAKS_FROM)));
export const condition = (fl: Forklift): number => Math.max(0, Math.round(100 - fl.wear));
// Able to take work right now.
export const fit = (fl: Forklift): boolean => !fl.downUntil && !fl.serviceUntil && !fl.off;
export const serviceDue = (fl: Forklift): boolean => fl.wear >= SERVICE_DUE && fit(fl) && !fl.serviceWanted;

export function wear(site: Site, fl: Forklift, metres: number, trips = 0): void {
  fl.wear = Math.min(100, fl.wear + (metres * WEAR_PER_M + trips * WEAR_PER_TRIP) * effect(site, 'workshop'));
}
export const patchUp = (fl: Forklift): void => { fl.wear = Math.min(fl.wear, PATCHED_UP); };

// The yard is never left with nobody driving. A forklift carries the yard if it can take work now and is
// not about to stop: fit, off the charger, somebody at the wheel, not booked in, its operator not leaving.
// Before one goes for a service, a break or a course, another has to be carrying it.
// (`manned` is declared further down, with the people.)
export const carrying = (fl: Forklift, t: number): boolean => fit(fl) && !fl.charging && manned(fl, t) && !fl.leave && !fl.serviceWanted;
export const covered = (site: Site, fl: Forklift, t: number): boolean => site.forklifts.some((f) => f !== fl && carrying(f, t));

// Why a forklift cannot go in for a service, or null: 'busy' (broken down, being serviced, or booked in
// already) | 'fresh' (nothing to service yet) | 'last' (nobody else would be driving).
export function cannotService(site: Site, fl: Forklift, t: number): Reason<'busy' | 'fresh' | 'last'> {
  if (!fit(fl) || fl.serviceWanted) return 'busy';
  if (fl.wear < SERVICE_FROM) return 'fresh';
  return covered(site, fl, t) ? null : 'last';
}

/* ---------- the people who drive them ---------- */

// Every forklift has two operators, one for the day shift (06:00 to 18:00) and one for the night. Whoever
// is on duty gets better with every pallet moved and more tired with every minute worked without a pause:
// an ordinary day leaves time to recover between jobs, a peak day does not. A tired operator is slower.
// A break puts that right in ten minutes; a course lifts their skill a step, and takes them off the floor
// only if they are on duty when they go.

export const SHIFT_STARTS = [6, 18];                 // hours
export const BREAK_TIME = 10 * MIN, COURSE_TIME = 40 * MIN;
export const TIRED = 60, WORN_DOWN = 85;            // from here slower, and from here much slower
export const BREAK_FROM = 15;                        // an operator fresher than this has no use for a break
export const AUTO_BREAK = 85;                        // where a yard nobody is watching sends them off itself
export const MAX_SKILL = 5;
const SKILL_AT = [0, 0, 150, 700, 2000, 4500];       // pallets moved to reach each skill (index = skill)
const SKILL_PACE = [0, 1.08, 1, 0.93, 0.87, 0.8];    // time to handle a pallet, against skill 2
const TIRE = 0.0079, REST = 4 * TIRE;                // per second worked, per second not: level at four fifths busy
const NAMES = ['Sam', 'Layla', 'Omar', 'Nina', 'Jon', 'Mona', 'Idris', 'Kate', 'Yusuf', 'Rosa', 'Tariq', 'Elif', 'Ben', 'Hana', 'Marco', 'Salma',
  'Dan', 'Aya', 'Luis', 'Noor', 'Pete', 'Zara', 'Karim', 'Ines', 'Tom', 'Rana', 'Viktor', 'Dina', 'Ali', 'Mia', 'Hassan', 'Lena'];

export const shiftAt = (t: number): 0 | 1 => { const h = (((t % DAY) + DAY) % DAY) / 3600; return h >= SHIFT_STARTS[0] && h < SHIFT_STARTS[1] ? 0 : 1; };
export const onDuty = (fl: Forklift, t: number): Operator => fl.crew[shiftAt(t)];
export const offDuty = (fl: Forklift, t: number): Operator => fl.crew[1 - shiftAt(t)];
// r: a function giving the next random number. A new hire starts as a rookie.
export function newOperator(r: () => number, skill = 2): Operator {
  // no full stop after the initial: in a right-to-left sentence it would jump to the wrong side of the name
  const name = `${NAMES[Math.floor(r() * NAMES.length)]} ${String.fromCharCode(65 + Math.floor(r() * 26))}`;
  return { name, skill, moved: SKILL_AT[skill], tired: 0, awayUntil: 0, course: false, asked: false }; // asked: the player sent them, not the yard
}
// Whether the operator on duty is at the wheel: not on a break, not on a course.
export const manned = (fl: Forklift, t: number): boolean => !(onDuty(fl, t).awayUntil > t);
// How long this operator takes to handle a pallet, and how fast they drive, against a rested operator of skill 2.
export const paceOf = (op: Operator): number => SKILL_PACE[op.skill] * (op.tired >= WORN_DOWN ? 1.35 : op.tired >= TIRED ? 1.15 : 1);
export const driveOf = (op: Operator): number => (op.tired >= WORN_DOWN ? 0.9 : 1);

// One second on the floor (working or not) for the operator on duty; the one off duty rests completely.
export function tire(fl: Forklift, t: number, dt: number, working: boolean): void {
  const op = onDuty(fl, t), off = offDuty(fl, t);
  op.tired = Math.max(0, Math.min(100, op.tired + (working ? TIRE : -REST) * dt));
  if (off.tired) off.tired = Math.max(0, off.tired - REST * dt * 4);
}
// Pallets handled count towards the next skill. Returns true when the operator has just stepped up.
export function practise(op: Operator, pallets: number): boolean {
  op.moved += pallets;
  if (op.skill < MAX_SKILL && op.moved >= SKILL_AT[op.skill + 1]) { op.skill++; return true; }
  return false;
}
export const skillProgress = (op: Operator): number => (op.skill >= MAX_SKILL ? 1 : (op.moved - SKILL_AT[op.skill]) / (SKILL_AT[op.skill + 1] - SKILL_AT[op.skill]));
export const courseCost = (op: Operator): number => 100 + 60 * op.skill;
// When the shift that is running at `t` ends, which is when the operators off duty come on.
export const shiftEnds = (t: number): number => { const s = ((t % DAY) + DAY) % DAY; return t - s + [...SHIFT_STARTS, SHIFT_STARTS[0] + 24].find((h) => h * HOUR > s)! * HOUR; };
// A course puts the operator a step up at once and keeps them away while it lasts. False if there is no step left.
export function sendOnCourse(op: Operator, t: number): boolean {
  if (op.skill >= MAX_SKILL || op.awayUntil > t) return false;
  op.skill++; op.moved = Math.max(op.moved, SKILL_AT[op.skill]); op.awayUntil = t + COURSE_TIME; op.course = true; op.asked = true;
  return true;
}
export function sendOnBreak(op: Operator, t: number, asked: boolean): void { op.awayUntil = t + BREAK_TIME; op.tired = Math.max(0, op.tired - 60); op.course = false; op.asked = asked; }

// Why the operator on duty cannot leave the floor, or null: 'away' (not at the wheel, already going, or
// the forklift is not working) | 'last' (nobody else would be driving).
function cannotLeave(site: Site, fl: Forklift, t: number): Reason<'away' | 'last'> {
  if (!fit(fl) || !manned(fl, t) || fl.leave || fl.serviceWanted) return 'away';
  return covered(site, fl, t) ? null : 'last';
}
// Why the operator on duty cannot take a break, or null: 'away' | 'fresh' (not tired) | 'last'.
export function cannotRest(site: Site, fl: Forklift, t: number): Reason<'away' | 'fresh' | 'last'> {
  const why = cannotLeave(site, fl, t);
  return why === 'away' ? why : onDuty(fl, t).tired < BREAK_FROM ? 'fresh' : why;
}
// Why one of a forklift's two operators (0: day, 1: night) cannot go on a course, or null:
// 'top' (nothing left to learn) | 'away' | 'last' | 'soon' (off duty, but their shift starts before the course ends).
export function cannotTrain(site: Site, fl: Forklift, shift: number, t: number): Reason<'top' | 'away' | 'last' | 'soon'> {
  const op = fl.crew[shift];
  if (!op) return 'away';
  if (op.skill >= MAX_SKILL) return 'top';
  if (op.awayUntil > t) return 'away';
  if (shift === shiftAt(t)) return cannotLeave(site, fl, t);
  return t + COURSE_TIME > shiftEnds(t) ? 'soon' : null;
}
