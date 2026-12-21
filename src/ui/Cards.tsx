// The floating cards: KPIs, camera buttons, shipment tracking and the docks / forklifts / trucks list.

import { useState } from 'react';
import { world, useUI, useTick, cameraApi } from '@/state/store';
import { usePrefs, setPref } from '@/state/prefs';
import { ltr, t } from '@/i18n';
import { CARRIERS } from '@/sim/data';
import { CLASS_NAMES } from '@/sim/goods';
import { condition } from '@/sim/fleet';
import {
  siteKpis, shipState, shipSteps, bayState, forkliftState, truckState, arrivals, focusShipment, openBays,
  carrierOf, bayNo, hhmm, mins, num, routeText, batteryTone, conditionTone,
} from '@/sim/select';
import { Icon, TruckArt } from './icons';
import { Fold } from './Fold';
import type { ReactNode } from 'react';
import type { Forklift, GoodsClass, Sel, Site, Tone } from '@/sim/types';

export const Chip = ({ tone = 'idle', children }: { tone?: Tone; children: ReactNode }) => <span className={`chip chip--${tone}`}>{children}</span>;
// Goods that need special handling: a named chip, or just the sign where room is short.
const CLASS_ICON: Record<GoodsClass, string> = { chilled: 'snow', fragile: 'glass', hazmat: 'alert' };
export const ClassChip = ({ cls }: { cls?: GoodsClass | null }) => (cls ? <span className={`chip chip--cls chip--${cls}`}><Icon name={CLASS_ICON[cls]} size={11} />{t(CLASS_NAMES[cls])}</span> : null);
export const ClassMark = ({ cls }: { cls?: GoodsClass | null }) => (cls ? <span className={`clsmark clsmark--${cls}`} role="img" aria-label={t(CLASS_NAMES[cls])} title={t(CLASS_NAMES[cls])}><Icon name={CLASS_ICON[cls]} size={12} /></span> : null);

// How a forklift is, at a glance, wherever forklifts are listed: its condition (a wrench) and its battery
// (a bolt), each an icon and a percentage. Quiet while all is well, amber when it wants watching, red
// when it wants something done.
const Gauge = ({ kind, icon, n, tone, label }: { kind: 'health' | 'charge'; icon: string; n: number; tone: Tone; label: string }) => (
  <span className={`gauge gauge--${kind} gauge--${tone}`} role="img" aria-label={label} title={label}><Icon name={icon} size={12} /><span className="num">{n}%</span></span>
);
export const Health = ({ fl }: { fl: Forklift }) => <Gauge kind="health" icon="wrench" n={condition(fl)} tone={conditionTone(fl)} label={t('Condition {n}%', { n: condition(fl) })} />;
export const Charge = ({ fl }: { fl: Forklift }) => <Gauge kind="charge" icon="bolt" n={Math.round(fl.battery)} tone={batteryTone(fl)} label={t('Battery {a}%', { a: Math.round(fl.battery) })} />;

export function Bar({ value, max = 1, tone, label, mark }: { value: number; max?: number; tone?: string; label: string; mark?: number | null }) {
  const w = Math.max(0, Math.min(1, value / max));
  return (
    <span className="bar" role="img" aria-label={label}>
      <i className={tone ? `bar--${tone}` : ''} style={{ width: `${w * 100}%` }} />
      {mark != null && <b style={{ insetInlineStart: `${(mark / max) * 100}%` }} />}
    </span>
  );
}

const select = (type: Sel['type'], id: string) => (): void => useUI.getState().select({ type, id });

/* ---------- KPIs ---------- */

function Kpi({ id, icon, label, value, delta, up = true, sub }: { id: string; icon: string; label: string; value: ReactNode; delta?: string | null; up?: boolean; sub: string }) {
  return (
    <div className="card kpi">
      <Fold id={id} icon={icon} name={label} size={20} className="kpi__icon" />
      <span className="kpi__text">
        <span className="kpi__label">{label}</span>
        <span className="kpi__row">
          <b className="num">{value}</b>
          {delta && <span className={`kpi__delta${up ? '' : ' kpi__delta--down'}`}><i />{ltr(delta)}</span>}
        </span>
        <span className="kpi__sub">{sub}</span>
      </span>
    </div>
  );
}

export function Kpis({ site }: { site: Site }) {
  useTick();
  const k = siteKpis(site, world.t);
  const pp = k.otdDelta * 100;
  return (
    <section className="kpis" aria-label={t('{name} key figures', { name: site.name })}>
      <Kpi id="kpi-stock" icon="box" label={t('Stock on hand')} value={num(k.pallets)} delta={k.net ? `${k.net > 0 ? '+' : '−'}${Math.abs(k.net)}` : null} up={k.net >= 0} sub={t('pallets · {id}', { id: site.id })} />
      <Kpi id="kpi-trucks" icon="truck" label={t('Trucks on site')} value={k.trucks} delta={k.arriving ? `+${k.arriving}` : null} sub={t('{arriving} inbound · {id}', { arriving: k.arriving, id: site.id })} />
      <Kpi id="kpi-otd" icon="clock" label={t('On-time delivery')} value={`${(k.otd * 100).toFixed(1)}%`} delta={`${pp >= 0 ? '+' : '−'}${Math.abs(pp).toFixed(1)}%`} up={pp >= 0} sub={t('last 30 days · {id}', { id: site.id })} />
    </section>
  );
}

/* ---------- camera ---------- */

export function CamControls() {
  const inside = useUI((s) => s.inside);
  const sound = usePrefs((p) => p.sound);
  const btn = (icon: string, label: string, fn: () => void, pressed?: boolean) => (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} onClick={fn}><Icon name={icon} size={17} /></button>
  );
  return (
    <div className="card cam" role="group" aria-label={t('View')}>
      <Fold id="cam" icon="eye" name={t('View')} size={17} className="cam__fold" />
      {btn('plus', t('Zoom in'), () => cameraApi.zoom(1))}
      {btn('minus', t('Zoom out'), () => cameraApi.zoom(-1))}
      {btn('rotL', t('Rotate left'), () => cameraApi.rotate(-1))}
      {btn('rotR', t('Rotate right'), () => cameraApi.rotate(1))}
      {btn('home', t('Reset view'), () => { if (inside) useUI.getState().setInside(false); else cameraApi.home(); })}
      <i className="cam__sep" />
      {btn('open', inside ? t('Put the roof back') : t('Look inside the hall'), () => useUI.getState().setInside(!inside), inside)}
      {btn(sound ? 'sound' : 'mute', sound ? t('Sound on. Switch it off') : t('Sound off. Switch it on'), () => setPref({ sound: !sound }), sound)}
    </div>
  );
}

/* ---------- shipment tracking ---------- */

export function Tracking({ site }: { site: Site }) {
  useTick();
  const sel = useUI((s) => s.sel);
  const sh = focusShipment(site, sel);
  if (!sh) {
    return (
      <section className="card tracking">
        <header className="card__head"><Fold id="tracking" icon="truck" name={t('Shipment Tracking')} /><h2>{t('Shipment Tracking')}</h2></header>
        <p className="muted">{t('No shipments on the books yet. The next order will show up here.')}</p>
      </section>
    );
  }
  const now = world.t;
  const st = shipState(site, sh, now);
  const steps = shipSteps(site, sh, now);
  const carrier = carrierOf(sh);
  const reached = steps.reduce((n, s, i) => (s.state !== 'todo' ? i : n), 0);
  const where = sh.bayId && !sh.ev.departed && sh.status !== 'stocked' ? t('Bay {a}', { a: bayNo(sh.bayId) }) : sh.status === 'transit' ? t('on the road') : sh.status === 'delivered' || sh.status === 'stocked' ? t('done') : t('not on site yet');
  return (
    <section className="card tracking" aria-label={t('Shipment tracking')}>
      <header className="card__head">
        <Fold id="tracking" icon="truck" name={t('Shipment Tracking')} />
        <h2>{t('Shipment Tracking')}</h2>
        <span className="card__aside">{sh.truck} · {carrier.name}</span>
      </header>
      <div className="tracking__body">
        <ol className="steps" style={{ '--reached': reached / (steps.length - 1) }}>
          {steps.map((s, i) => (
            <li key={i} className={`step step--${s.state}`}>
              <span className="step__node"><Icon name={s.icon} size={s.state === 'now' ? 19 : 16} /></span>
              <b>{s.label}</b>
              <small className="num">{s.sub}</small>
            </li>
          ))}
        </ol>
        <button type="button" className="mini" onClick={select('shipment', sh.id)} aria-label={t('Open shipment {id}', { id: sh.id })}>
          <TruckArt cab={carrier.cab} ink={carrier.ink} />
          <span className="mini__text">
            <b>{ltr(`#${sh.id}`)}</b>
            <small>{sh.dir === 'OUT' ? t('To') : t('From')}: {sh.place}</small>
            <Chip tone={st.tone}>{st.label}</Chip>
          </span>
          <Icon name="chevR" size={16} />
          <span className="mini__foot">{site.id} · {where} · {st.note}</span>
        </button>
      </div>
    </section>
  );
}

/* ---------- docks / forklifts / trucks ---------- */

function Row({ type, id, children }: { type: Sel['type']; id: string; children: ReactNode }) {
  const active = useUI((s) => s.selKey === `${type}:${id}`);
  return <button type="button" className="row" aria-pressed={active} onClick={select(type, id)}>{children}</button>;
}

type Tab = 'docks' | 'forklifts' | 'trucks';
export function Docks({ site }: { site: Site }) {
  useTick();
  const [tab, setTab] = useState<Tab>('docks');
  const now = world.t;
  const k = siteKpis(site, now);
  const coming = arrivals(site);
  const onSite = site.trucks.filter((tr) => tr.state !== 'leaving');
  const tabs: [id: Tab, label: string, count: ReactNode][] = [['docks', t('Docks'), `${k.baysBusy}/${k.bays}`], ['forklifts', t('Forklifts'), `${k.flWorking}/${k.forklifts}`], ['trucks', t('Trucks'), onSite.length + Math.min(coming.length, 3)]];
  return (
    <section className="card docks" aria-label={t('Docks, forklifts and trucks')}>
      <header className="card__head">
        <Fold id="docks" icon="layers" name={t('Docks, forklifts and trucks')} />
        <div className="tabs" role="tablist">
          {tabs.map(([id, label, count]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{label} <span className="num">{count}</span></button>
          ))}
        </div>
        <span className="card__aside">{site.name}</span>
      </header>
      <div className="rows">
        {tab === 'docks' && (
          <>
            {openBays(site).map((bay) => {
              const st = bayState(site, bay, now);
              const sh = bay.shipmentId ? site.shipById.get(bay.shipmentId) : null;
              return (
                <Row key={bay.id} type="bay" id={bay.id}>
                  <span className="row__name"><b>{t('Bay {n}', { n: bay.n })}</b><small>{site.id}</small></span>
                  <span className="row__main">
                    {sh ? <><i className="dot" style={{ background: carrierOf(sh).ink }} /><bdi className="row__text">{sh.truck} · {carrierOf(sh).name}</bdi><ClassMark cls={sh.cls} /></> : <span className="muted">{t('No truck assigned')}</span>}
                  </span>
                  <Chip tone={st.tone}>{st.label}</Chip>
                  <span className="row__end">{st.n ? <><Bar value={st.k ?? 0} max={st.n} tone={st.tone === 'ok' ? 'ok' : undefined} label={t('{k} of {n}', { k: st.k ?? 0, n: st.n })} /><span className="num">{st.k}/{st.n}</span></> : <Icon name="chevR" size={15} />}</span>
                </Row>
              );
            })}
            {coming.slice(0, 2).map((sh) => {
              return (
                <Row key={sh.id} type="shipment" id={sh.id}>
                  <span className="row__name"><b>{sh.dir === 'IN' ? t('Inbound') : t('Collect')}</b><small>{site.id}</small></span>
                  <span className="row__main"><i className="dot" style={{ background: carrierOf(sh).ink }} /><bdi className="row__text">{sh.truck} · {carrierOf(sh).name}</bdi><ClassMark cls={sh.cls} /></span>
                  <Chip tone={sh.arriveAt - now < 30 * 60 ? (sh.late ? 'warn' : 'info') : 'idle'}>{sh.arriveAt - now < 30 * 60 ? (sh.late ? t('Running late') : t('En route')) : t('Scheduled')}</Chip>
                  <span className="row__end"><span className="num">{sh.arriveAt > now ? t('{a} min', { a: mins(sh.arriveAt - now) }) : t('now')}</span><Icon name="chevR" size={15} /></span>
                </Row>
              );
            })}
          </>
        )}
        {tab === 'forklifts' && site.forklifts.map((fl) => {
          const st = forkliftState(site, fl);
          return (
            <Row key={fl.id} type="forklift" id={fl.id}>
              <span className="row__name"><b>{fl.id}</b><small>{site.id}</small></span>
              <span className="row__main">{st.tone === 'ok' ? st.label : st.tone === 'crit' ? <span className="bad">{st.label}</span> : <span className="muted">{st.label}</span>}</span>
              <span className="row__end"><Health fl={fl} /><Charge fl={fl} /></span>
            </Row>
          );
        })}
        {tab === 'trucks' && (
          <>
            {onSite.map((tr) => {
              const sh = site.shipById.get(tr.shipmentId);
              const st = truckState(site, tr);
              return (
                <Row key={tr.id} type="shipment" id={tr.shipmentId}>
                  <span className="row__name"><b>{tr.id}</b><small>{CARRIERS[tr.carrier].name}</small></span>
                  <span className="row__main">{sh ? routeText(sh) : ''}</span>
                  <Chip tone={st.tone}>{st.label}</Chip>
                  <span className="row__end"><span className="num">{tr.bayId ? t('Bay {a}', { a: bayNo(tr.bayId) }) : t('Waiting bay')}</span></span>
                </Row>
              );
            })}
            {coming.slice(0, 3).map((sh) => (
              <Row key={sh.id} type="shipment" id={sh.id}>
                <span className="row__name"><b>{sh.truck}</b><small>{carrierOf(sh).name}</small></span>
                <span className="row__main">{routeText(sh)}</span>
                <Chip tone="idle">{t('Due {a}', { a: hhmm(sh.arriveAt) })}</Chip>
                <span className="row__end"><Icon name="chevR" size={15} /></span>
              </Row>
            ))}
            {!onSite.length && !coming.length && <p className="muted rows__empty">{t('No trucks on site or expected.')}</p>}
          </>
        )}
      </div>
    </section>
  );
}
