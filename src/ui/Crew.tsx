// Crew: every forklift with the two people who drive it, and the forklift's own condition. Breaks,
// courses and services are booked from here.

import { world, useUI, useTick, rest, train, service } from '@/state/store';
import { careCost, purse } from '@/game';
import {
  onDuty, shiftAt, cannotRest, cannotTrain, cannotService, courseCost, skillProgress, condition,
  MAX_SKILL, TIRED, WORN_DOWN, SHIFT_STARTS, BREAK_TIME, COURSE_TIME,
} from '@/sim/fleet';
import { forkliftState, conditionTone, mins } from '@/sim/select';
import { t, msg } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import { Bar, Chip } from './Cards';
import type { Forklift, Operator as Op, Shift, Site, Tone } from '@/sim/types';

export const Skill = ({ op }: { op: Op }) => (
  <span className="skill" role="img" aria-label={t('Skill {n} of {max}', { n: op.skill, max: MAX_SKILL })} title={t('Skill {n} of {max}', { n: op.skill, max: MAX_SKILL })}>
    {Array.from({ length: MAX_SKILL }, (_, i) => <i key={i} className={i < op.skill ? 'on' : ''} />)}
  </span>
);
export const tiredTone = (op: Op): Tone => (op.tired >= WORN_DOWN ? 'crit' : op.tired >= TIRED ? 'warn' : 'ok');

// Why a button cannot be pressed, in words. The ones in WORTH_SAYING are also written under the buttons,
// because a tooltip never shows on a touch screen and these are the ones a player would wonder about.
export const REST_WHY: Record<'away' | 'fresh' | 'last', string> = { away: msg('Not at the wheel right now'), fresh: msg('Not tired'), last: msg('Somebody has to keep driving') };
const TRAIN_WHY: Record<'top' | 'away' | 'last' | 'soon' | 'coins', string> = { top: msg('Nothing left to learn'), away: msg('Not at the wheel right now'), last: msg('Somebody has to keep driving'), soon: msg('Their shift starts before the course would end'), coins: msg('Not enough coins') };
export const SERVICE_WHY: Record<'busy' | 'fresh' | 'last' | 'coins', string> = { busy: msg('Out of work already'), fresh: msg('Nothing to service yet'), last: msg('The yard needs at least one forklift working'), coins: msg('Not enough coins') };
const WORTH_SAYING = new Set(['last', 'soon', 'coins']);
export const Why = ({ why, words }: { why: string | null; words: Record<string, string> }) => (why && WORTH_SAYING.has(why) ? <small className="why">{t(words[why])}</small> : null);

function Operator({ site, fl, shift, duty }: { site: Site; fl: Forklift; shift: Shift; duty: boolean }) {
  const op = fl.crew[shift], now = world.t;
  const away = op.awayUntil > now;
  const cost = courseCost(op);
  const noRest = duty ? cannotRest(site, fl, now) : null;
  const noCourse = cannotTrain(site, fl, shift, now) ?? (cost > purse() ? 'coins' : null);
  const going = duty && fl.leave && fl.leaveShift === shift; // booked: leaves once the forklift is parked
  return (
    <div className={`op${duty ? ' op--duty' : ''}`}>
      <span className="op__who"><b>{op.name}</b><Skill op={op} /></span>
      <small>{away ? (op.course ? t('On a course, back in {n} min', { n: mins(op.awayUntil - now) }) : t('On a break, back in {n} min', { n: mins(op.awayUntil - now) }))
        : going ? (fl.leave === 'break' ? t('Going on a break once parked') : t('Going on a course once parked')) : duty ? t('At the wheel') : shift === 0 ? t('Day shift, from {h}:00', { h: String(SHIFT_STARTS[0]).padStart(2, '0') }) : t('Night shift, from {h}:00', { h: SHIFT_STARTS[1] })}</small>
      {duty && !away && <span className="op__tired"><Bar value={op.tired} max={100} tone={tiredTone(op)} label={t('Tired {n}%', { n: Math.round(op.tired) })} /><small className="num">{t('tired {n}%', { n: Math.round(op.tired) })}</small></span>}
      {op.skill < MAX_SKILL && !away && <span className="op__next"><Bar value={skillProgress(op)} max={1} label={t('Progress to the next skill')} /></span>}
      <span className="op__do">
        {duty && <button type="button" disabled={!!noRest} onClick={() => rest(fl.id)} aria-label={t('Break for {name}', { name: op.name })}
          title={noRest ? t(REST_WHY[noRest]) : t('{n} minutes off the floor', { n: BREAK_TIME / 60 })}>{t('Break')}</button>}
        {op.skill < MAX_SKILL && <button type="button" disabled={!!noCourse} onClick={() => train(fl.id, shift)} aria-label={t('Course for {name}, {n} coins', { name: op.name, n: cost })}
          title={noCourse ? t(TRAIN_WHY[noCourse]) : duty ? t('{n} minutes away: the forklift stands meanwhile', { n: COURSE_TIME / 60 }) : t('{n} minutes, in their own time', { n: COURSE_TIME / 60 })}>
          {t('Course')}<span className="cost"><Icon name="coin" size={12} />{cost}</span></button>}
      </span>
      {!away && !going && <Why why={noRest === 'last' ? noRest : noCourse} words={TRAIN_WHY} />}
    </div>
  );
}

function Machine({ site, fl }: { site: Site; fl: Forklift }) {
  const now = world.t, shift = shiftAt(now), st = forkliftState(site, fl);
  const cost = careCost('service');
  const noService = cannotService(site, fl, now) ?? (cost > purse() ? 'coins' : null);
  return (
    <li className="crew__fl">
      <button type="button" className="crew__head" onClick={() => useUI.getState().select({ type: 'forklift', id: fl.id })}>
        <b>{fl.id}</b><span className={st.tone === 'ok' ? '' : 'muted'}>{st.label}</span>
      </button>
      <div className="crew__care">
        <span className="crew__bar"><Bar value={condition(fl)} max={100} tone={conditionTone(fl)} label={t('Condition {n}%', { n: condition(fl) })} /><small className="num">{t('condition {n}%', { n: condition(fl) })}</small></span>
        {fl.serviceUntil ? <Chip tone="info">{t('{n} min', { n: mins(fl.serviceUntil - now) })}</Chip>
          : fl.serviceWanted ? <Chip tone="info">{t('Booked in')}</Chip>
            : <button type="button" className="crew__svc" disabled={!!noService} onClick={() => service(fl.id)} aria-label={t('Service {id}, {n} coins', { id: fl.id, n: cost })}
                title={noService ? t(SERVICE_WHY[noService]) : undefined}>
                {t('Service')}<span className="cost"><Icon name="coin" size={12} />{cost}</span></button>}
      </div>
      {!fl.serviceUntil && !fl.serviceWanted && <Why why={noService} words={SERVICE_WHY} />}
      <Operator site={site} fl={fl} shift={shift} duty />
      <Operator site={site} fl={fl} shift={shift === 0 ? 1 : 0} duty={false} />
    </li>
  );
}

export function Crew({ site }: { site: Site }) {
  useTick();
  const now = world.t, shift = shiftAt(now);
  const worn = site.forklifts.filter((f) => onDuty(f, now).tired >= TIRED).length;
  return (
    <section className="card crew" aria-label={t('Crew')}>
      <header className="card__head">
        <Fold id="crew" icon="people" name={t('Crew')} />
        <h2>{t('Crew')}</h2>
        <span className="card__aside">{shift === 0 ? t('Day shift until {h}:00', { h: SHIFT_STARTS[1] }) : t('Night shift until {h}:00', { h: String(SHIFT_STARTS[0]).padStart(2, '0') })}</span>
      </header>
      <p className="shop__note">{worn ? t('{n} of them are tired. A tired operator handles pallets more slowly; a break takes {m} minutes.', { n: worn, m: BREAK_TIME / 60 })
        : t('Operators tire when the yard gives them no pause, and get better with every pallet. Each forklift has one for the day and one for the night.')}</p>
      <ul className="crew__list">{site.forklifts.map((fl) => <Machine key={fl.id} site={site} fl={fl} />)}</ul>
    </section>
  );
}
