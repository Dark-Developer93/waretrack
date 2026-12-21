// Tomorrow's dock schedule: the passing trade expected in each hour, what the bays can turn, and the
// signed customers' appointments as chips on a time line. A chip can be dragged to another half hour,
// or moved with the arrow keys.

import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { useTick, appoint } from '@/state/store';
import { tomorrow, HOURS } from '@/sim/schedule';
import { DAY_OPENS, DAY_CLOSES, LAST_SLOT, SLOT, customerName } from '@/sim/accounts';
import { hhmm } from '@/sim/select';
import { DAY_START } from '@/sim/engine';
import { HOUR } from '@/sim/units';
import { isRtl, t } from '@/i18n';
import { Icon } from './icons';
import { Fold } from './Fold';
import { ClassChip } from './Cards';
import type { HourLoad } from '@/sim/schedule';
import type { Account, Site } from '@/sim/types';

/** A chip that is pressed: whose it is, which load, where it is held, and by which pointer. */
interface Moving { account: string; i: number; at: number; pointer: number; x0: number; dragging: boolean }
type Press = PointerEvent<HTMLButtonElement>;

const SPAN = DAY_CLOSES - DAY_OPENS;
const clock = (at: number): string => hhmm(DAY_START + at);
const place = (at: number): string => `${(100 * (at - DAY_OPENS)) / SPAN}%`;
const snap = (at: number): number => Math.max(DAY_OPENS, Math.min(LAST_SLOT, Math.round(at / SLOT) * SLOT));
const SLOP = 6;  // pixels a pointer has to travel before a press becomes a drag, so a tap or a scroll moves nothing
const EDGE = 28; // near the edge of the board a drag scrolls it along

function Row({ account, moving, setMoving }: { account: Account; moving: Moving | null; setMoving: (next: Moving | null) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const mine = moving && moving.account === account.id ? moving : null;
  // where on the time line the pointer is, in seconds after 06:00, whichever way the page reads
  const timeAt = (clientX: number): number | null => {
    const r = track.current?.getBoundingClientRect();
    if (!r?.width) return null;
    const k = (clientX - r.left) / r.width;
    return snap(DAY_OPENS + (isRtl() ? 1 - k : k) * SPAN);
  };
  const press = (e: Press, i: number, at: number): void => {
    if (!e.isPrimary || e.button !== 0) return; // one finger, or the main mouse button
    e.currentTarget.setPointerCapture(e.pointerId);
    setMoving({ account: account.id, i, at, pointer: e.pointerId, x0: e.clientX, dragging: false });
  };
  const drag = (e: Press, i: number): void => {
    if (!mine || mine.i !== i || mine.pointer !== e.pointerId) return;
    if (!mine.dragging && Math.abs(e.clientX - mine.x0) < SLOP) return;
    const board = track.current?.closest('.sched__scroll'), box = board?.getBoundingClientRect();
    if (board && box) board.scrollLeft += e.clientX > box.right - EDGE ? 10 : e.clientX < box.left + EDGE ? -10 : 0;
    const next = timeAt(e.clientX);
    if (next != null && (next !== mine.at || !mine.dragging)) setMoving({ ...mine, at: next, dragging: true });
  };
  // let go: the load is booked for where it was dropped, unless the customer already has a truck then
  const drop = (e: Press, i: number): void => {
    if (!mine || mine.i !== i || mine.pointer !== e.pointerId) return;
    if (mine.dragging && mine.at !== account.tomorrow[i]) appoint(account.id, i, mine.at);
    setMoving(null);
  };
  const cancel = (e: Press, i: number): void => { if (mine && mine.i === i && mine.pointer === e.pointerId) setMoving(null); };
  // the next half hour that way which the customer has no truck in yet
  const key = (e: KeyboardEvent<HTMLButtonElement>, i: number, at: number): void => {
    const steps: Record<string, number> = { ArrowRight: isRtl() ? -1 : 1, ArrowLeft: isRtl() ? 1 : -1, ArrowUp: 1, ArrowDown: -1 };
    const step = steps[e.key];
    if (!step) return;
    e.preventDefault();
    for (let next = at + step * SLOT; next >= DAY_OPENS && next <= LAST_SLOT; next += step * SLOT) {
      if (!account.tomorrow.includes(next)) { appoint(account.id, i, next); return; }
    }
  };
  return (
    <div className="sched__row">
      <span className="sched__who"><b>{customerName(account.customer)}</b><ClassChip cls={account.cls} /></span>
      <div className="sched__track" ref={track}>
        {account.tomorrow.map((at, i) => {
          const held = mine?.i === i;
          const shown = held ? mine.at : at;
          return (
            <button key={i} type="button" className={`sched__chip${held && mine.dragging ? ' sched__chip--held' : ''}`} style={{ insetInlineStart: place(shown) }}
              aria-label={t('{name}, load {n}: {time}. Arrow keys move it half an hour.', { name: customerName(account.customer), n: i + 1, time: clock(shown) })}
              title={clock(shown)}
              onPointerDown={(e) => press(e, i, at)} onPointerMove={(e) => drag(e, i)} onPointerUp={(e) => drop(e, i)}
              onPointerCancel={(e) => cancel(e, i)} onLostPointerCapture={(e) => cancel(e, i)}
              onKeyDown={(e) => key(e, i, at)}>
              <Icon name="truck" size={13} />
              {held && mine.dragging && <span className="sched__time num">{clock(shown)}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Schedule({ site }: { site: Site }) {
  useTick();
  const [moving, setMoving] = useState<Moving | null>(null); // set while a chip is pressed
  const day = tomorrow(site);
  // while a chip is held, its load counts in the hour it is over
  const booked = (h: HourLoad): number => {
    if (!moving?.dragging) return h.booked;
    const from = (h.hour - 6) * HOUR, inHour = (at: number): boolean => at >= from && at < from + HOUR;
    const a = day.accounts.find((x) => x.id === moving.account);
    return a ? h.booked - (inHour(a.tomorrow[moving.i]) ? 1 : 0) + (inHour(moving.at) ? 1 : 0) : h.booked;
  };
  const hours = day.hours.map((h) => { const n = booked(h); return { ...h, n, over: h.trade + n > day.capacity }; });
  const top = Math.max(day.capacity, ...hours.map((h) => h.trade + h.n)) * 1.1;
  const over = hours.filter((h) => h.over).map((h) => `${String(h.hour).padStart(2, '0')}:00`);
  return (
    <section className="card sched" aria-label={t('Tomorrow\'s dock schedule')}>
      <header className="card__head">
        <Fold id="sched" icon="calendar" name={t('Tomorrow\'s dock schedule')} />
        <h2>{t('Tomorrow\'s dock schedule')}</h2>
        <span className="card__aside">{day.season.id ? t(day.season.name ?? '') : t('An ordinary day')}</span>
      </header>
      <div className="sched__scroll">
        <div className="sched__body">
          <div className="sched__row sched__row--load">
            <span className="sched__who"><small>{t('Trucks an hour')}</small></span>
            <div className="sched__bars" role="img"
              aria-label={over.length ? t('Trucks expected in each hour of tomorrow. More than the bays can turn at {list}.', { list: over.join(', ') }) : t('Trucks expected in each hour of tomorrow. Every hour is within what the bays can turn.')}>
              <i className="sched__cap" style={{ bottom: `${(100 * day.capacity) / top}%` }} />
              {hours.map((h) => (
                <span key={h.hour} className={`sched__bar${h.over ? ' sched__bar--over' : ''}`} title={t('{h}:00 · about {a} trucks, {b} of them booked', { h: h.hour, a: (h.trade + h.n).toFixed(1), b: h.n })}>
                  {h.over && <b className="sched__flag">!</b>}
                  <i className="sched__booked" style={{ height: `${(100 * h.n) / top}%` }} />
                  <i style={{ height: `${(100 * h.trade) / top}%` }} />
                </span>
              ))}
            </div>
          </div>
          {day.accounts.map((a) => <Row key={a.id} account={a} moving={moving} setMoving={setMoving} />)}
          <div className="sched__row sched__row--axis" aria-hidden="true">
            <span className="sched__who" />
            <div className="sched__axis num">{HOURS.filter((h) => h % 2 === 1).map((h) => <span key={h} style={{ insetInlineStart: place((h - 6) * HOUR) }}>{String(h).padStart(2, '0')}</span>)}</div>
          </div>
        </div>
      </div>
      {day.accounts.length === 0
        ? <p className="sched__note">{t('No signed customer has loads tomorrow. Sign one that runs for more than a day and its appointments appear here to be moved.')}</p>
        : <p className="sched__note">{t('Drag a truck to another half hour, or focus it and use the arrow keys. Keep the bars under the line: that is what the bays can turn in an hour. The times stand for the days after too, until you move them again.')}</p>}
      <p className="legend"><span><i className="part part--none" />{t('Passing trade')}</span><span><i className="part part--loaded" />{t('Booked loads')}</span><span><i className="part part--down" />{t('More than the bays can turn')} (!)</span></p>
    </section>
  );
}
